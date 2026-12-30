---
status: draft
version: "0.66"
based_on:
  - docs/PRD.md@0.49
  - docs/ARCHITECTURE.md@0.40
  - docs/DATA-MODEL.md@0.56
covers:
  - backend/src/main/java/com/everystudy/auth/web/**
  - backend/src/main/java/com/everystudy/user/web/**
  - backend/src/main/java/com/everystudy/meta/web/**
  - backend/src/main/java/com/everystudy/study/web/**
  - backend/src/main/java/com/everystudy/notification/web/**
  - backend/src/main/java/com/everystudy/attendance/web/**
  - backend/src/main/java/com/everystudy/feedback/web/**
---

# API 명세

백엔드 REST API와 채팅(WebSocket) 인터페이스의 **경로, 권한, 요청·응답 모양, 오류**를 정한다. 정책 수치는 PRD가 원본이라 값을 적지 않는다. 인증·CSRF의 이유는 [ADR-0002](adr/0002-auth-token-cookie.md), 테이블은 [DATA-MODEL](DATA-MODEL.md)을 본다. 상세 필드는 구현 시 OpenAPI(springdoc)로 생성하고, 이 문서는 그 골격과 규칙의 원본이다. 생성된 문서(`/v3/api-docs`)와 Swagger UI(`/swagger-ui/index.html`)는 개발용이라 `local`에서만 열고 `prod`에서는 끈다(`404`).

## 1. 공통 규칙

| 항목 | 규칙 |
|---|---|
| 기본 경로 | `/api/v1`. 인증 흐름은 `/oauth2/...`(Spring Security) |
| 형식 | JSON(UTF-8). 필드는 `camelCase` |
| 시각 | ISO-8601 UTC (`2026-11-25T05:00:00Z`). 화면 표시만 KST로 바꾼다. 날짜(`sessionDate`)는 KST 날짜 `YYYY-MM-DD` |
| 인증 | `Authorization` 헤더를 쓰지 않는다. `HttpOnly` 쿠키의 액세스 토큰 (ADR-0002) |
| CSRF | 상태 변경(POST/PUT/PATCH/DELETE)은 `X-XSRF-TOKEN` 헤더가 `XSRF-TOKEN` 쿠키 값과 같아야 한다. 쿠키는 2장 (ADR-0002) |
| 오리진 | 브라우저 요청은 프론트 오리진 하나만 허용한다(CORS, 쿠키 포함). 다른 `Origin`의 요청은 `403`으로 거절하고 처리하지 않는다 |
| 멱등 | `PUT`, `DELETE`는 멱등. `POST` 중 체크인은 `(스터디, 사용자)`당 1회로 멱등 |
| 페이징 | 목록은 **커서 방식**: `?cursor=<opaque>&size=20` → `{ "items": [...], "nextCursor": "..."|null }`. 채팅은 `before=<messageId>` |
| 식별자 | JSON에서도 숫자 `id`. 서버는 소유·권한을 항상 다시 검사한다 |
| 버전 | 호환이 깨지는 변경만 `/v2`. 필드 추가는 같은 버전에서 허용 |

### 요구사항 열 (요구사항 추적)
엔드포인트 표마다 **요구사항** 열을 둔다. 그 오퍼레이션이 구현하는 [PRD 4장](PRD.md) 기능 ID(`FR-0103` 형식)를 쉼표로 적는다. **한 오퍼레이션이 기능 여럿에 쓰이면 모두 적는다**(예: `PUT /me/profile`은 온보딩 `FR-0102`와 정보 수정 `FR-0103`). 어느 기능에도 쓰이지 않는 오퍼레이션은 `없음: <이유>`로 적는다. `bash tools/docs-check.sh` 6번이 열이 있는지, 칸이 비지 않았는지, 적은 ID가 PRD FR 표에 있는지 검사한다.

- **PRD에 없는 기능은 적지 않는다.** 붙일 FR이 없다면 이 문서가 PRD에 없는 기능을 더하려는 것이다. PRD FR 표를 먼저 고치거나 [PLAN](PLAN.md) 7장에 X로 등록해 결정을 받는다([docs/README](README.md) 3장 규칙 6).
- **설명에 쓰임새를 적었으면 그 쓰임새의 FR도 적는다.** 새 오퍼레이션은 FR이 없으면 검사에 걸리지만, 이미 있는 오퍼레이션에 쓰임새를 얹으면 검사는 통과한다. 프로필 "수정"이 온보딩용 `PUT /me/profile`에 얹혀 PRD 없이 들어왔던 일(PLAN T-072·T-073)이 그 경우라서, 이 규칙은 사람이 리뷰에서 본다.
- 화면은 이 열에 적지 않는다. FR마다 화면은 PRD FR 표가 정하고, FR마다 백엔드·프론트 작업이 있는지는 PLAN의 FR 줄로 검사한다(PLAN T-075).

### 권한 표기
`공개` 비회원 가능 · `회원` 로그인 · `참여자` 해당 스터디 `ACTIVE` 멤버 · `주최자` 해당 스터디 현재 주최자 · `운영자` `role=ADMIN` · `쿠키` 액세스 토큰 없이 리프레시 쿠키로 동작(2장).

**기본은 `회원`이다.** 서버는 `공개`로 명시해 연 경로만 비회원에게 열고, 나머지는 모두 로그인을 요구한다. 그래서 없는 경로도 로그인하지 않았으면 `404`가 아니라 `401`이다.

### 오류 형식 (RFC 9457 problem details)
```json
{ "type": "about:blank", "title": "정원이 찼습니다", "status": 409,
  "code": "STUDY_FULL", "detail": "...", "traceId": "..." }
```
`type`이 기본값(`about:blank`)이면 응답에서 생략되고(RFC 9457), 요청 경로가 `instance`로 들어간다. `code`는 클라이언트 분기용 안정 값이다. 사용자 문구는 `title`/`detail`이 아니라 클라이언트가 `code`로 정한다.

| status | code | 의미 |
|---|---|---|
| 400 | `VALIDATION_FAILED` | 입력 오류(본문 필드, 쿼리·경로 파라미터의 형식·누락·제약 위반, 읽을 수 없는 JSON 본문). `errors: [{field, message}]` 포함. 어느 필드인지 알 수 없으면(깨진 JSON) 빈 배열 |
| 401 | `UNAUTHENTICATED` | 로그인 필요, 액세스 토큰 만료·위조 (클라이언트는 `/auth/refresh` 후 1회 재시도). `/auth/refresh`가 이 코드를 주면 다시 로그인해야 한다 |
| 403 | `FORBIDDEN` / `CSRF_INVALID` | 권한 없음 / CSRF 헤더 없음·불일치 (클라이언트는 CSRF 쿠키를 다시 읽어 1회 재시도) |
| 403 | `USER_RESTRICTED` | 제재로 신청·대기·개설 불가. `until` 포함 |
| 403 | `KICKED_FROM_STUDY` | 이 스터디의 주최자가 나를 내보내 다시 참여·대기할 수 없음 (PRD 4.4, v0.35) |
| 403 | `ONBOARDING_REQUIRED` | 온보딩(닉네임·직군·내 지역)을 마치지 않아 쓸 수 없는 기능 (스터디 개설 등). 클라이언트는 온보딩 화면으로 보낸다 |
| 404 | `NOT_FOUND` | 대상 없음 |
| 409 | `NICKNAME_TAKEN` | 다른 회원이 쓰는 닉네임 (영문 대소문자 무시). 클라이언트는 닉네임 입력란에 안내한다 |
| 409 | `STUDY_FULL` | 정원 참 → 클라이언트는 대기 안내 |
| 409 | `STUDY_NOT_RECRUITING` | 종료·파투 상태이거나 체크인 오픈 이후(비대면은 끝나는 시각 이후) |
| 409 | `ALREADY_JOINED` / `ALREADY_WAITING` | 중복 |
| 409 | `APPEAL_CLOSED` | 이의를 받는 기간(PRD 4.9)이 지났음 |
| 409 | `APPEAL_NOT_ALLOWED` | 이의 대상이 아닌 판정(출석·취소 등), 또는 이미 정정·확정이 뒤따른 판정 |
| 403 | `APPEAL_RESTRICTED` | 이의가 반복해서 기각되어 한동안 새 이의를 낼 수 없음(PRD 4.9). `until` 포함 |
| 409 | `ALREADY_REPORTED` | 같은 대상에 이미 열린 신고가 있음 |
| 409 | `REPORT_ALREADY_HANDLED` | 이미 처리된 신고 |
| 409 | `ALREADY_APPEALED` | 이 판정에 이미 이의를 냈음 (판정당 1회) |
| 409 | `CHAT_CLOSED` | 채팅방이 닫혀(`CLOSED`) 이전 대화·공지·읽음을 쓸 수 없음 (방 상태 조회는 된다, PRD 4.14) |
| 409 | `SESSION_STARTED` | 이미 시작했거나 종료·파투된 스터디라 참여자가 나갈 수 없음 (PRD 4.6). 비대면은 끝나는 시각 이후 |
| 409 | `STUDY_NOT_FULL` | 정원에 여유가 있어 대기할 수 없음 (참여 신청을 안내) |
| 409 | `ENTRY_CRITERIA_NOT_MET` | 입장 기준(최소 출석률) 미충족. 신규는 해당하지 않는다 |
| 409 | `JOB_NOT_ALLOWED` | 내 직군의 대분류가 스터디의 희망 직군에 없음 (PRD 4.4) |
| 409 | `CAPACITY_BELOW_MEMBERS` | 정원을 현재 참여자 수 미만으로 줄이려 함 |
| 409 | `SCHEDULE_LOCKED` | 참여자가 있거나 이미 시작해 일정·장소·회의 링크를 수정할 수 없음 (PRD 4.2, 회의 링크는 v0.38). 새 스터디를 만들도록 안내 |
| 409 | `STUDY_CLOSED` | 종료·파투된 스터디는 수정·정원 변경할 수 없음 |
| 409 | `LOCK_TIMEOUT` | 락 대기 초과. 재시도 가능 (ADR-0004) |
| 422 | `CHECKIN_OUT_OF_RANGE` | 반경 밖 |
| 422 | `CHECKIN_WINDOW_CLOSED` | 체크인 가능 시간 아님 |
| 422 | `CHECKIN_CODE_INVALID` | 코드 오류·만료·시도 초과 |
| 422 | `HOST_NOT_CHECKED_IN` | 주최자 체크인 전이라 코드 체크인 불가 |
| 422 | `CHECKIN_METHOD_NOT_ALLOWED` | 비대면 스터디의 체크인·코드 발급·체크인 현황 (비대면은 출석 체크가 없다, PRD 4.6 v0.35) |
| 422 | `KICK_NOT_ALLOWED` | 대면 스터디의 내보내기 (대면에는 강퇴가 없다, PRD 4.13) |
| 429 | `RATE_LIMITED` | 호출 제한. 응답 헤더 `Retry-After`(초)에 다시 시도할 수 있는 시점을 준다. 대상과 한도는 9장 |
| 500 | `INTERNAL_ERROR` | 서버가 처리하지 못한 오류. 원인은 응답에 넣지 않는다(`detail` 없음). `traceId`로 서버 로그를 찾는다 |

표에 없는 HTTP 표준 오류(허용하지 않는 메서드 `405`, 받을 수 없는 응답 형식 `406`, 지원하지 않는 본문 형식 `415` 등)는 `code` 없이 같은 형식(`status`, `title`, `traceId`)으로 응답한다. 클라이언트는 `status`로 구분한다.

허용하지 않은 `Origin`의 요청에 대한 `403`만 예외로 problem details가 아니다(본문은 짧은 평문). 브라우저는 다른 오리진의 응답 본문을 스크립트에 주지 않으므로 클라이언트가 읽을 일이 없다.

## 2. 인증

| 메서드 경로 | 권한 | 요구사항 | 설명 |
|---|---|---|---|
| `GET /oauth2/authorization/kakao`, `/google` | 공개 | FR-0101 | 소셜 로그인 시작 (리다이렉트) |
| `GET /login/oauth2/code/{provider}` | 공개 | FR-0101 | 콜백. 쿠키 발급 후 프론트로 리다이렉트. 신규 사용자는 온보딩 화면으로 |
| `POST /api/v1/auth/refresh` | 쿠키 | FR-0101 | 리프레시 회전. 새 토큰 쿠키 한 쌍 발급, `204` |
| `POST /api/v1/auth/logout` | 쿠키 | FR-0101 | 리프레시 토큰 폐기, 쿠키 삭제. `204` |

**소셜 로그인 흐름** (화면은 `fetch`가 아니라 페이지 이동으로 시작한다)

1. 프론트가 브라우저를 `GET /oauth2/authorization/{provider}`로 보낸다 → 서버가 공급자 동의 화면으로 리다이렉트.
2. 공급자가 `GET /login/oauth2/code/{provider}`로 돌려보낸다 → 서버가 회원을 찾거나 만들고 아래 쿠키를 내려준 뒤 프론트로 리다이렉트한다.

| 결과 | 리다이렉트 대상 (프론트 오리진 기준) |
|---|---|
| 온보딩을 마친 회원 | `/` |
| 온보딩 전 회원(신규 포함) | `/onboarding` |
| 실패(동의 취소, 잘못된 `state`, 공급자 오류) | `/login?error=social_login_failed` (쿠키 없음) |

**토큰 쿠키** (ADR-0002. 값은 JS로 읽을 수 없다)

| 쿠키 | 내용 | `Path` | 수명 | 공통 속성 |
|---|---|---|---|---|
| `access_token` | 액세스 JWT | `/` | 액세스 수명 | `HttpOnly; Secure; SameSite=Lax` |
| `refresh_token` | 리프레시 토큰(불투명 값) | `/api/v1/auth` | 리프레시 수명 | 같음 |

- 리프레시 쿠키는 갱신과 로그아웃이 읽으므로 두 경로를 묶는 `/api/v1/auth`로 제한한다.
- 같은 소셜 계정은 항상 같은 회원이다. 응답 본문에는 토큰이나 회원 정보를 싣지 않는다(내 정보는 3장 `GET /me`).
- 액세스 토큰은 쿠키로만 받는다. `Authorization` 헤더의 토큰은 보지 않는다.

**갱신** (`POST /api/v1/auth/refresh`)

- 성공하면 새 `access_token`·`refresh_token` 쿠키를 내려준다. 쓴 리프레시 토큰은 다시 쓸 수 없고, 새 리프레시 토큰의 수명은 그 시점부터 다시 센다.
- 액세스 토큰이 만료된 상태에서 부르는 경로라 액세스 쿠키는 보지 않는다. CSRF 헤더는 필요하다.
- 아래 경우는 `401 UNAUTHENTICATED`이고 토큰 쿠키를 지운다. 클라이언트는 로그인 화면으로 보낸다.

| 경우 | 서버가 하는 일 |
|---|---|
| 리프레시 쿠키가 없음, 모르는 값, 만료, 이미 폐기됨 | 거절만 한다 |
| **이미 쓴 토큰이 다시 옴** (재사용 탐지) | 탈취로 보고 같은 로그인(계열)의 토큰을 모두 폐기한다. 그 로그인으로 받은 최신 토큰도 못 쓰게 된다 |
| 탈퇴한 회원 | 그 계열을 폐기한다 |

- 클라이언트는 갱신을 **한 번에 하나만** 보낸다(동시에 여러 요청이 `401`을 받아도 갱신은 한 번). 같은 리프레시 토큰으로 두 번 보내면 두 번째가 재사용으로 처리돼 로그아웃된다.

**로그아웃** (`POST /api/v1/auth/logout`)

- 리프레시 쿠키가 속한 로그인(계열)의 토큰을 모두 폐기하고 `access_token`·`refresh_token`·`XSRF-TOKEN` 쿠키를 지운다. 다른 기기의 로그인은 남는다.
- 액세스 토큰이 만료됐어도, 리프레시 쿠키가 없거나 이미 무효여도 `204`다. CSRF 헤더는 필요하다.
- 이미 발급된 액세스 토큰은 서버에서 무효로 만들지 않는다. 쿠키가 지워지고, 길어도 액세스 수명 뒤에는 만료된다.

**CSRF 토큰** (이중 제출 쿠키)

| 쿠키 | 내용 | `Path` | 속성 |
|---|---|---|---|
| `XSRF-TOKEN` | CSRF 토큰. JS가 읽어 `X-XSRF-TOKEN` 헤더로 보낸다 | `/` | `Secure; SameSite=Lax` (`HttpOnly` 아님). `Domain`은 토큰 쿠키와 같다 |

- 서버는 이 쿠키가 없는 요청이면 응답에 새 쿠키를 내려준다(조회 요청과 오류 응답 포함). 받기 위한 전용 경로는 없다.
- 로그인과 로그아웃은 이전 CSRF 쿠키를 지운다. 그 뒤 첫 요청의 응답에서 새 쿠키를 받는다.
- 상태 변경 요청에 헤더가 없거나 쿠키와 다르면 `403 CSRF_INVALID`이고 요청은 처리되지 않는다. 갱신·로그아웃도 같다. 쿠키 없이 보낸 첫 요청이 이렇게 거절되면 그 응답에 쿠키가 실려 오므로, 클라이언트는 쿠키를 다시 읽어 한 번 재시도한다.

## 3. 내 정보

| 메서드 경로 | 권한 | 요구사항 | 설명 |
|---|---|---|---|
| `GET /api/v1/me` | 회원 | FR-0102, FR-0103, FR-0106 | 프로필, `onboarded` 여부. 이용 제한 현황은 제재 작업(PLAN T-035a)에서 더한다 |
| `PUT /api/v1/me/profile` | 회원 | FR-0102, FR-0103, FR-0106 | 온보딩·수정: `nickname`, `jobCode`, `regionCodes`. 바뀐 내 정보를 돌려준다 |
| `DELETE /api/v1/me` | 회원 | FR-0104 | 탈퇴 (PRD 4.1). 진행 중 스터디에 나가기 규칙을 먼저 적용하고(참여 취소·주최자 승계·파투, 대기 삭제) 개인정보 삭제·미발송 알림 취소·토큰 폐기를 한 트랜잭션으로 처리한다. `204`, 로그인 쿠키를 지우고 새 CSRF 토큰을 받게 한다. 이미 탈퇴했어도 `204`(멱등). 이미 시작한 스터디의 참여자는 그대로 두고 출석 판정에 맡긴다. 이미 발급된 액세스 토큰은 만료(최대 15분)까지 일부 API 에서 통과할 수 있고 `GET /me`는 `401`이다 |
| `GET /api/v1/me/studies?role=host\|member&state=upcoming\|past&cursor&size` | 회원 | FR-1001 | 내 스터디 (마이페이지). 내가 `ACTIVE` 참여자인 스터디만 나온다(나간 스터디·대기 중인 스터디 제외). `role` 생략 시 주최·참여 모두, `host`는 지금 내가 주최자인 것, `member`는 주최자가 아닌 참여. `state` 기본 `upcoming`: 아직 끝나지 않은 진행 중(`ACTIVE`이고 시작 + 진행 시간 전)은 시작이 빠른 순, `past`: 종료·파투(`ENDED`/`CANCELLED`)이거나 **진행 시간이 지난 것**(서버 종료 처리는 KST 자정이라 그 전에도, T-104)은 최근 것부터. `cursor`·`size`(1~50, 기본 20)는 목록과 같고 다른 `state`의 커서는 `400`. 응답 `{ items: [{ id, title, kind, topicCode, districtCode, startAt, durationMin, capacity, memberCount, alwaysOpen, status, role }], nextCursor }` (`role`은 `HOST`/`MEMBER`). `alwaysOpen: true`는 비대면 상시 공부방이고 `startAt`은 연 시각, `durationMin`·`capacity`는 `null`이며 닫힐 때까지 `upcoming`에 있다(PRD 4.15). 잘못된 `role`·`state`·`size`는 `400 VALIDATION_FAILED` |
| `GET /api/v1/me/attendance?cursor&size` | 회원 | FR-1002 | 지난 출석 기록. 스터디마다 **현재 판정** 하나씩, 최근에 쌓인 판정부터(커서, `size` 1~50 기본 20). 응답 `{ items: [{ eventId, studyId, studyTitle, type, occurredAt, appealable, appealDueAt, appealId }], nextCursor }`. `type`은 현재 판정(DATA-MODEL 5장). `appealable`은 이의 대상 판정이고 아직 내지 않았고 기한 안일 때만 `true`, `appealDueAt`은 이의 대상 판정에만 값이 있고 `appealId`는 이미 낸 이의가 있을 때만 값이 있다. `eventId`가 이의 신청 경로(5장)의 값이다 |
| `GET /api/v1/me/notifications` | 회원 | FR-0506 | 알림 센터 (커서). `POST /{id}/read`, `POST /read-all` (아래) |
| `GET /api/v1/me/notifications/unread-count` | 회원 | FR-0506 | 헤더 배지용 안 읽은 수 `{ "count": 3 }`. 보이는 시각이 지난 내 알림 중 안 읽은 것만 센다(예약 알림 제외) |
| `GET/PUT /api/v1/me/notification-settings` | 회원 | FR-0505 | 채널별 on/off. 응답 `{ "push": true, "email": true }`(저장된 값이 없으면 둘 다 `true`). **`email`은 쓰지 않는다**(PRD 4.5 v0.32, 이메일 알림 없음): 값은 저장되지만 아무 알림도 이메일로 나가지 않는다. 화면에서는 보이지 않으며, 필드를 걷어내는 일은 웹 푸시(T-042) 때 함께 정한다. `PUT`은 보낸 채널만 바꾸고(`null`·생략은 유지) 바뀐 전체 설정을 돌려준다. 꺼진 채널은 발송 시점에 건너뛴다(알림 센터에는 남음) |
| `PUT /api/v1/me/push-subscription` · `DELETE` | 회원 | FR-0504 | 웹 푸시 구독 등록·해지 |
| `GET /api/v1/users/{id}` | 공개 | FR-0105, FR-0701, FR-1303 | 공개 프로필: 닉네임, 직군, 지역, 출석 지표, 주최 지표, 가입일 (PRD 4.1). 응답은 아래 **공개 프로필 응답** |

**내 정보 응답** (`GET /me`, `PUT /me/profile`)
```json
{ "id": 42, "nickname": "준비생", "jobCode": "IT_BACKEND", "regionCodes": ["GYEONGGI_SOUTH"],
  "role": "USER", "onboarded": true, "joinedAt": "2026-11-17T05:00:00Z" }
```
- 온보딩 전에는 `nickname`·`jobCode`가 `null`, `regionCodes`가 `[]`이고 `onboarded: false`다. 셋을 모두 저장하면 `true`가 된다.
- 탈퇴한 회원은 액세스 토큰이 남아 있어도 `401 UNAUTHENTICATED`다.

**온보딩·수정 요청** (`PUT /me/profile`) — 온보딩과 이후 수정이 같은 경로이고, 세 값을 모두 보낸다.

| 필드 | 규칙 |
|---|---|
| `nickname` | 2~20자의 한글(완성형)·영문·숫자·밑줄(`_`). 앞뒤 공백은 서버가 잘라 낸다. 다른 회원이 쓰면 `409 NICKNAME_TAKEN` |
| `jobCode` | 직군 대분류(필수), 또는 그 아래 세부 직무를 골랐으면 그 코드. `/meta/options`의 `jobs` 어느 단계의 코드든 된다 |
| `regionCodes` | 내 지역. **권역** 코드 1개 이상(상한 없음, PRD 4.1 v0.30), 중복 없음 (`/meta/options`의 `regions`에서 `selectable: true`인 코드). 순서는 저장하지 않고 응답은 `regions` 순서다 (PRD 4.1) |

형식이 틀리면 `400 VALIDATION_FAILED`이고 `errors`에 필드가 담긴다.

**알림 센터** (`GET /me/notifications?cursor=&size=20`, size 1~50)
```json
{ "items": [ { "id": 7, "type": "CHECKIN_OPEN", "studyId": 3, "title": "체크인이 열렸어요",
               "body": "장소에 도착하면 체크인해 주세요", "read": false, "notifiedAt": "2026-11-25T04:30:00Z" } ],
  "nextCursor": null }
```
- 보이기 시작한 시각(`notifiedAt`)이 지난 내 알림만, 최근 것부터 준다. 미리 예약된 일정 알림은 그 시각 전에는 보이지 않는다 (PLAN X-10, DATA-MODEL 7장). `studyId`는 없으면 `null`.
- `POST /me/notifications/{id}/read`: `204`. 이미 읽었어도 `204`. 남의 알림, 아직 보이지 않는 알림, 없는 알림은 `404 NOT_FOUND`.
- `POST /me/notifications/read-all`: 보이는 내 알림을 모두 읽음으로 바꾸고 `204`.

**출석 지표 응답** (PRD 4.7)
```json
{ "attendanceRate": 92, "windowCount": 10, "noShow": 0, "late": 1, "lateCancel": 0, "isNewcomer": false }
```
신규면 `attendanceRate: null`, `isNewcomer: true`. 주최 지표는 `{ "hostedCount": 7, "leftWithinWindowCount": 1, "showCountOnly": false }` (5회 미만이면 `showCountOnly: true`, PRD 4.13D).
- `attendanceRate`는 출석률(%)을 **내림한 정수**다(89.99 → 89). 입장 기준 "최소 출석률 N%"를 채운 사람만 N 이상으로 보이게 하려는 것이다. 출석 기록이 없으면 `windowCount`와 건수가 모두 0이고 신규다.
- `hostedCount`는 **끝난(`ENDED`) 스터디 중 지금 주최자인 것**과 **시작 직전에 나가 다른 사람에게 승계한 것**(`leftWithinWindowCount`)의 합이다. 파투·진행 중인 스터디는 세지 않는다. 승계한 스터디는 더는 그 사람이 주최자가 아니라 둘이 겹치지 않는다.

**공개 프로필 응답** (`GET /users/{id}`, 비회원도 가능)
```json
{ "id": 42, "nickname": "준비생", "jobCode": "IT_BACKEND", "regionCodes": ["GYEONGGI_SOUTH"],
  "joinedAt": "2026-11-17T05:00:00Z",
  "attendance": { "attendanceRate": 92, "windowCount": 10, "noShow": 0, "late": 1, "lateCancel": 0, "isNewcomer": false },
  "hostStats": { "hostedCount": 7, "leftWithinWindowCount": 1, "showCountOnly": false } }
```
- 탈퇴한 회원은 `nickname`·`jobCode`가 `null`, `regionCodes`가 `[]`이다(화면은 "탈퇴한 사용자"). 지표와 `joinedAt`은 그대로 준다.
- 없는 회원과 온보딩을 마치지 않은 회원은 `404 NOT_FOUND`다. 이메일 같은 개인정보는 없다.

## 4. 스터디

| 메서드 경로 | 권한 | 요구사항 | 설명 |
|---|---|---|---|
| `GET /api/v1/meta/options` | 공개 | FR-0102, FR-0106, FR-0201, FR-0203, FR-0301, FR-0303 | 주제·직군·지역 코드 목록, 정원 범위, 개설 가능 일수, 체크인 반경 등 **클라이언트가 알아야 할 설정값** (원본은 PRD/설정). 아래 응답 |
| `GET /api/v1/studies` | 공개 | FR-0301, FR-0303, FR-1303 | 목록. 기본은 모집 중만. 아래 "목록 조회". 비대면 상시 공부방은 나오지 않는다(아래 상시 공부방 목록) |
| `GET /api/v1/studies/always-open?topicCode&jobCode&myJob` | 공개 | FR-0605 | **비대면 상시 공부방 목록** (PRD 4.15). 목록 위 묶음에 쓴다. 진행 중인 상시 공부방을 최근 입장 인원(`recentEntrantCount`)이 많은 순, 같으면 새로 연 순(`id` 역순)으로 `online.alwaysOpenListLimit`(설정값 20)개까지. 페이지·날짜·지역·마감 조건이 없다. `topicCode`·`jobCode`·`myJob`은 날짜 목록과 같다. 응답은 목록 항목의 배열 `[{ ... }]` |
| `POST /api/v1/studies` | 회원 | FR-0201, FR-0203, FR-0702 | 개설. 채팅방을 함께 만든다. `201`과 `Location`, 본문 `{ "id": 1 }`. 온보딩 전이면 `403 ONBOARDING_REQUIRED`, 개설 제한·이용 정지 중이면 `403 USER_RESTRICTED`(`until` 포함, 온보딩 검사 다음·입력 검증 앞) |
| `GET /api/v1/studies/{id}` | 공개 | FR-0203, FR-0302, FR-0701 | 상세. 참여자 닉네임·지표 포함(비회원도 열람). 로그인 시 내 상태(`myState`) 포함. 종료·파투된 스터디도 주소로 열면 보인다. 없으면 `404 NOT_FOUND` |
| `PATCH /api/v1/studies/{id}` | 주최자 | FR-0202, FR-0203, FR-0605 | 본문 `{ title?, description?, meetingUrl?, startAt?, durationMin?, place? }`, 보낸 항목만 바꾸고 고친 **상세**를 `200`으로 돌려준다(`scheduleEditable`로 클라이언트가 입력란을 잠근다). 제목·소개는 진행 중이면 언제든 수정 가능(대면에 `meetingUrl`, 비대면에 `place`를 보내면 `400`). **일정·장소·회의 링크(`startAt`, `durationMin`, `place`, `meetingUrl`)는 주최자 외 `ACTIVE` 참여자가 없고 시작 전일 때만** 수정 가능하고(회의 링크는 PRD 4.2 v0.38), 아니면 `409 SCHEDULE_LOCKED`(같이 보낸 제목·소개도 바뀌지 않는다). 장소를 바꾸면 권역도 새 주소로 다시 정하고, 정할 수 없으면 `400`(`place.address`). 일정은 개설과 같은 규칙으로 검사해(바꾸지 않은 항목은 지금 값과 합쳐서) 어긋나면 `400 VALIDATION_FAILED`. 주최자(`host_id`이고 `ACTIVE`)가 아니면 `403`, 종료·파투면 `409 STUDY_CLOSED`. **상시 공부방**(PRD 4.15): 일정(`startAt`·`durationMin`)을 보내면 `400`(필드 `startAt`), `meetingUrl`은 참여자가 있어도 언제든 바꾸고 링크가 달라지면 채팅방에 "회의 링크가 바뀌었어요" 시스템 메시지를 남긴다(링크는 남기지 않는다) |
| `PUT /api/v1/studies/{id}/capacity` | 주최자 | FR-1401 | `{ "capacity": 5 }`. 증액·감소하고 고친 **상세**를 `200`으로 돌려준다. 범위(`capacityMin`~`capacityMax`) 밖이면 `400 VALIDATION_FAILED`, 현재 `ACTIVE` 참여자 수(주최자 포함) 미만이면 `409 CAPACITY_BELOW_MEMBERS`. 정원이 찼던 스터디에서 자리가 생기게 늘리면 자격이 남은 대기자에게 알림(PLAN X-20). 권한·종료 처리는 PATCH와 같다. 상시 공부방은 정원이 없어 `400`(필드 `capacity`) |
| `POST /api/v1/studies/{id}/close` | 주최자 | FR-0605 | **상시 공부방 닫기** (PRD 4.15). 참여자가 있어도 언제든 → 상태 `ENDED`, 닫은 뒤의 **상세**를 `200`으로 돌려준다. 남은 참여자에게 `STUDY_CANCELLED` 알림(제목 "공부방이 닫혔어요"), 채팅방 폐쇄. 검사 순서: 없음 `404` → 지금의 주최자가 아니거나 상시 공부방이 아님 `403 FORBIDDEN` → 종료·파투 `409 STUDY_CLOSED`. 락 대기 초과면 `409 LOCK_TIMEOUT` |
| `POST /api/v1/studies/{id}/meeting-entries` | 참여자 | FR-0605 | **회의방 들어가기 기록** (PRD 4.15). 내 참여 행의 마지막 입장 시각을 지금으로 바꾸고 `204`. 상시 공부방의 `recentEntrantCount`를 이것으로 센다. 화면은 회의 링크를 여는 것과 함께 보내고 결과를 기다리지 않는다. 비대면이 아니거나 `ACTIVE` 참여자가 아니면 `403 FORBIDDEN`, 종료·파투면 `409 STUDY_CLOSED`, 없으면 `404` |

**메타 옵션 응답** (`GET /meta/options`)
```json
{ "topics":  [{ "code": "JOB_PREP", "name": "취업준비", "children": [] }],
  "jobs":    [{ "code": "IT", "name": "IT·개발",
                "children": [{ "code": "IT_BACKEND", "name": "백엔드", "children": [] }] }],
  "regions": [{ "code": "SEOUL", "name": "서울", "selectable": true, "children": [] },
              { "code": "GYEONGGI", "name": "경기", "selectable": false,
                "children": [{ "code": "GYEONGGI_SOUTH", "name": "경기 남부", "selectable": true,
                               "description": "수원·용인·화성·오산·평택·안성", "children": [] }] }],
  "study":   { "capacityMin": 2, "capacityMax": 6, "openableDays": 14,
               "startMinuteUnit": 10, "durationMinuteUnit": 10, "durationMinMinutes": 30, "durationMaxMinutes": 720,
               "minAttendanceRates": [50, 60, 70, 80, 90, 100] },
  "checkin": { "radiusMeters": 150 },
  "online":  { "capacityMax": 10, "openableDays": 6, "recentEntryDays": 1,
               "meetingServices": [{ "code": "DISCORD", "name": "디스코드", "hosts": ["discord.gg", "discord.com"], "retired": false },
                                   { "code": "ZEP", "name": "ZEP", "hosts": ["zep.us"], "retired": false },
                                   { "code": "ZOOM", "name": "줌", "hosts": ["zoom.us"], "retired": true }] } }
```
- 지역은 권역이다(PRD 4.3). `selectable: false`인 항목("경기")은 화면에서 묶는 이름일 뿐 저장·요청에 쓰지 않는다. `description`은 권역에 드는 시 이름이다(없으면 생략).
- `online.openableDays`·`online.capacityMax`는 **시간을 정한 비대면**의 개설·일정 수정 범위와 정원 상한이다(PRD 4.2 v0.38, 4.14 v0.35, 4.15 v0.42). 상시 공부방은 날짜·정원이 없어 쓰지 않는다(PRD 4.15). 대면은 `study.openableDays`·`study.capacityMax`이고 정원 하한은 `study.capacityMin`이다.
- `online.recentEntryDays`는 상시 공부방의 최근 입장 인원을 세는 일수다(PRD 4.15, 설정 `everystudy.study.online.recent-entry-days`). 화면 문구에 쓴다(1이면 "최근 24시간", 그보다 크면 "최근 N일". PRD 4.15 v0.47에 7에서 1로 바꿨다). 상시 공부방 목록의 최대 개수(`always-open-list-limit`)는 응답에 싣지 않는다.
- `online.meetingServices`는 회의 서비스(디스코드·ZEP, 그리고 `retired: true`인 줌·구글 미트)와 그 호스트다. **`retired: true`인 서비스는 새 링크로 받지 않는다**(개설·링크 수정 400). 이미 만든 스터디의 이름 표시에만 쓰고, 화면은 개설의 서비스 선택지에서 뺀다(PRD 4.2 v0.37, 줌은 v0.43). 호스트 자신 또는 그 하위 도메인(`www.discord.com`)을 받는다. 화면은 `code`를 이 목록의 `name`으로 보여 준다. 목록의 원본은 설정 `everystudy.study.online.meeting-services`다.
- 목록의 순서는 화면에 보일 순서다. 코드는 저장·요청에 쓰고, 화면에는 `name`을 쓴다.
- 수치는 서버 설정값이라 바뀔 수 있다. 클라이언트는 값을 따로 갖지 않고 이 응답을 쓴다. 다른 설정값은 그 기능의 작업에서 더한다.

**개설 요청**
```json
{ "kind": "OFFLINE", "title": "...", "description": "...", "topicCode": "...",
  "targetJobCodes": ["IT"], "place": { "name": "...", "address": "...", "latitude": 37.26, "longitude": 127.03 },
  "meetingUrl": null,
  "startAt": "2026-11-25T05:00:00Z", "durationMin": 120, "capacity": 4,
  "minAttendanceRate": 70 }
```
검증 (실패하면 `400 VALIDATION_FAILED`와 필드. 수치는 `/meta/options`의 `study`와 같은 설정값이다):

| 필드 | 규칙 |
|---|---|
| `title` | 2~40자. 앞뒤 공백은 잘라 낸다 |
| `description` | 선택. 2000자 이하. 앞뒤 공백은 잘라 내고, 생략하거나 공백만 쓰면 빈 문자열로 저장한다 (PRD 4.2) |
| `topicCode` | 주제 코드 |
| `kind` | `OFFLINE`(대면) / `ONLINE`(비대면). 생략하면 `OFFLINE` (PRD 4.2) |
| (지역) | 요청에 받지 않는다. 대면이면 서버가 `place.address`의 시·도와 시·군·구 이름으로 권역을 정한다. 정할 수 없는 주소는 `place.address` 오류. 예전 요청의 `districtCode`는 무시한다 |
| `meetingUrl` | 비대면만 필수, 대면이면 보내면 안 된다. 500자 이하 `https` 주소이고 호스트가 `/meta/options`의 `online.meetingServices` 중 하나(하위 도메인 포함). 서버가 이 호스트로 `meetingService`를 정해 저장한다 |
| `alwaysOpen` | 비대면만. 생략하거나 `true`면 **상시 공부방**(날짜·정원 없음), `false`면 **시간을 정한 비대면**이다 (PRD 4.15 v0.42). 대면은 생략하거나 `false`이고, `true`면 `400`(필드 `alwaysOpen`) |
| `targetJobCodes` | 직군 **대분류** 코드 목록(세부 직무는 거절). 생략하거나 비우면 직군 무관. 고르면 참여 조건이다 (PRD 4.2·4.4) |
| `place` | 대면만 필수, 비대면이면 보내면 안 된다. `name` 100자, `address` 200자 이하. 좌표는 소수점 6자리로 저장한다 |
| `startAt` | **대면과 시간을 정한 비대면만 필수**. 현재 이후. 시작 날짜(KST)가 오늘부터 개설 가능 일수 뒤까지(오늘이 11일이고 14일이면 25일까지. 시간을 정한 비대면은 `online.openableDays`, 6이면 17일까지). `startMinuteUnit`분 단위이고 초가 없다. 상시 공부방은 날짜가 없어(PRD 4.15) `startAt`·`durationMin`·`capacity`를 보내도 쓰지 않고, 서버가 연 시각을 `startAt`으로 둔다 |
| `durationMin` | 대면과 시간을 정한 비대면만 필수. `durationMinMinutes`분 이상 `durationMaxMinutes`분(720, 12시간) 이하, `durationMinuteUnit`분 단위. 자정을 넘겨도 된다 (PRD 4.2 v0.36) |
| `capacity` | 대면과 시간을 정한 비대면만 필수. `capacityMin`~`capacityMax`(시간을 정한 비대면은 `online.capacityMax`) (주최자 포함, PRD 4.2). 상시 공부방은 정원이 없다 (PRD 4.15) |
| `minAttendanceRate` | `null`(기준 없음) 또는 `minAttendanceRates` 중 하나. 신규는 이 기준과 관계없이 참여할 수 있다 (PRD 4.7). **비대면은 보내면 안 된다**(`400`, 필드 `minAttendanceRate`, PRD 4.2 v0.35) |

개설하면 주최자가 `ACTIVE` 참여자로 들어가고 채팅방이 함께 만들어진다. 셋 중 하나라도 실패하면 아무것도 만들어지지 않는다.

**목록 조회** (`GET /studies`) — 이미 시작했거나 끝난(종료·파투) 스터디는 어떤 조건에도 나오지 않는다 (PRD 4.3). **시간을 정한 비대면은 끝나는 시각 전까지 나온다**(시작 뒤에는 "지금 열려 있음", PRD 4.14 v0.35). **비대면 상시 공부방은 날짜가 없어 이 목록에 나오지 않고** `GET /studies/always-open`으로 따로 읽는다(PRD 4.15)

| 파라미터 | 뜻 |
|---|---|
| `regionCodes` | 권역 코드를 쉼표로(예: `GYEONGGI_SOUTH,SEOUL`). 그 권역의 대면 스터디. 생략하면 전체. "내 지역만"은 클라이언트가 내 지역 코드로 부른다 |
| `kind` | `OFFLINE` / `ONLINE`. 생략하면 둘 다. 모르는 권역 코드가 하나라도 있으면 `400`(필드 `regionCodes`). 목록 항목에는 `kind`와 `meetingService`(비대면의 회의 서비스 코드, 대면은 `null`)가 있다. **비대면 스터디는 `regionCodes`와 관계없이 나온다**(`kind=OFFLINE`이면 빠진다, PRD 4.3) |
| `topicCode` | 주제 |
| `jobCode` | 직군 **대분류**. 그 직군이 희망 직군에 명시된 스터디만(직군 무관 스터디는 빠진다) |
| `myJob=true` | 내 직군이 신청할 수 있는 스터디만: 희망 직군이 없거나 내 대분류가 있음. 로그인 필요(아니면 `401`), 직군이 없으면 `403 ONBOARDING_REQUIRED` |
| `includeClosed=true` | 시작 전인 마감 스터디(정원 참, 체크인 오픈 후)도 함께. 기본은 모집 중만 |
| `date` | `YYYY-MM-DD`. 그날(한국 시간) 0시부터 다음 날 0시 전에 시작하는 스터디만. 생략하면 전체. 목록 위 날짜 띠가 쓴다 |
| `sort` | `latest`(기본, 개설 순의 역순) 또는 `deadline`(마감임박순 = 시작이 빠른 순, 같으면 `id` 순) |
| `cursor`, `size` | 커서는 직전 응답의 `nextCursor`. 다른 `sort`의 커서는 `400`. `size`는 1~50, 기본 20 |

잘못된 값은 `400 VALIDATION_FAILED`이고 `errors`에 파라미터 이름이 담긴다.

```json
{ "items": [{ "id": 1, "kind": "OFFLINE", "title": "모각코", "topicCode": "DEVELOPMENT", "districtCode": "GYEONGGI_SOUTH",
              "startAt": "2026-11-25T05:00:00Z", "durationMin": 120, "capacity": 4, "memberCount": 2,
              "alwaysOpen": false, "recentEntrantCount": null,
              "recruiting": true, "targetJobCodes": ["IT"],
              "entryCriteria": { "minAttendanceRate": 70 },
              "host": { "userId": 7, "nickname": "주최자",
                        "stats": { "hostedCount": 0, "leftWithinWindowCount": 0, "showCountOnly": true } } }],
  "nextCursor": null }
```

목록 항목의 `alwaysOpen`·`recentEntrantCount`는 상세와 같다. 상시 공부방 목록의 항목도 같은 모양이다.

**상세 응답 필드** (`GET /studies/{id}`)

| 필드 | 뜻 |
|---|---|
| `id`, `kind`, `title`, `description`, `topicCode`, `districtCode`, `targetJobCodes`, `entryCriteria` | 개설 때 정한 값. `districtCode`는 권역 코드이고 비대면이면 `null` |
| `place` | `{ name, address, latitude, longitude }`. 비대면이면 `null` |
| `meetingService` | 비대면 회의 서비스 코드(`DISCORD`/`ZEP`. PRD v0.43 전에 만든 스터디는 `ZOOM`, v0.37 전에 만든 스터디는 `GOOGLE_MEET`도). **누구나(비회원 포함) 본다**. 대면이면 `null` (PRD 4.2) |
| `meetingUrl` | 비대면 회의 링크. 내가 `ACTIVE` 참여자(주최자 포함)일 때만 값이 있고, 아니면(비회원 포함) `null`. 대면이면 늘 `null` (PRD 4.2) |
| `startAt`, `durationMin`, `sessionDate` | 일정. `sessionDate`는 KST 날짜. 상시 공부방은 `startAt`이 연 시각, `sessionDate`가 그 KST 날짜이고 `durationMin`이 `null`이다 |
| `alwaysOpen` | 비대면 상시 공부방인가 (PRD 4.15). `true`면 화면은 날짜·정원 대신 "상시"와 `recentEntrantCount`를 보인다. 시간을 정한 비대면과 대면은 `false` |
| `recentEntrantCount` | 상시 공부방의 **최근 입장 인원**: `ACTIVE` 참여자(주최자 포함) 가운데 최근 `online.recentEntryDays`일 안에 회의방 들어가기(`POST /studies/{id}/meeting-entries`)를 누른 사람 수. 상시 공부방이 아니면 `null` |
| `status` | `ACTIVE` / `ENDED` / `CANCELLED` |
| `recruiting` | 모집 중(파생): `ACTIVE`이고 `joinClosesAt` 전이고 정원에 여유가 있음. 상시 공부방은 마감·정원이 없어 `ACTIVE`면 늘 `true` |
| `joinClosesAt` | 신청·대기가 닫히는 시각. 대면은 `checkinOpensAt`, 비대면은 끝나는 시각(`startAt + durationMin`) (PRD 4.4, v0.35). 목록 항목에도 있다. 화면은 비대면이 `startAt` 뒤 `joinClosesAt` 전이면 "지금 열려 있음"을 보인다. 상시 공부방은 `null`(마감 없음) |
| `capacity`, `memberCount` | 정원과 `ACTIVE` 참여자 수(주최자 포함). 상시 공부방은 `capacity`가 `null`(정원 없음) |
| `host` | `{ userId, nickname, stats }`. 주최 지표 형식은 3장 |
| `members` | `[{ userId, nickname, trust }]` 참여 순서대로, 주최자 포함. 출석 지표 형식은 3장. `ACTIVE` 참여자만(내보내진 사람은 빠진다) |
| `myState` | `NONE` / `MEMBER` / `WAITING` / `HOST` / `KICKED`(주최자가 나를 내보냄, 다시 참여 불가, v0.35). 비회원은 `NONE` |
| `scheduleEditable` | 일정·장소를 고칠 수 있나: `ACTIVE`이고 시작 전이며 주최자 외 참여자가 없음 (PRD 4.2). 상시 공부방은 늘 `false` |
| `checkinOpensAt`, `checkinClosesAt` | 체크인 시간창 (PRD 4.6). 대면의 신청·대기는 `checkinOpensAt`에 닫힌다. **비대면은 `null`**(출석 체크 없음) |
| `waitingCount` | **주최자에게만** 있는 필드. 다른 사람의 응답에는 아예 없다 |

- 탈퇴한 회원의 `nickname`은 `null`이다. 화면은 "탈퇴한 사용자"로 표시한다.
- 주최자·참여자의 출석 지표와 주최 지표는 3장의 응답 모양 그대로 실제 집계 값이다. 출석 기록이 없으면 신규(`isNewcomer: true`), 주최 지표는 0과 `showCountOnly: true`다.
- 체크인 오픈 이후에는 남은 대기 행이 `myState`(`WAITING`)와 `waitingCount`에 반영되지 않는다 (PLAN X-16).

`myState`는 클라이언트가 버튼을 정하는 근거다: `NONE`+모집 중 → "참여", `NONE`+정원 참 → "대기하기", `WAITING` → "대기 취소", `MEMBER` → "나가기", `KICKED` → 버튼 없이 "이 스터디에는 다시 참여할 수 없어요".

### 참여·대기

| 메서드 경로 | 권한 | 요구사항 | 설명 |
|---|---|---|---|
| `POST /api/v1/studies/{id}/members` | 회원 | FR-0401 | 참여 신청 → 즉시 확정 `201`, 본문 없음(결과는 상세의 `myState`). 오류 `STUDY_NOT_RECRUITING`, `STUDY_FULL`, `USER_RESTRICTED`, `ENTRY_CRITERIA_NOT_MET`, `JOB_NOT_ALLOWED`, `ALREADY_JOINED` (검증 순서는 PRD 4.4). 내보내진 사람은 스터디 상태 검사 전에 `403 KICKED_FROM_STUDY`(v0.35). 비대면은 끝나는 시각 전까지(상시 공부방은 닫힐 때까지, 정원 없음) 받고, 나갔던 사람은 같은 호출로 다시 참여한다. 그 밖에 온보딩 전이면 `403 ONBOARDING_REQUIRED`(검증보다 먼저, PLAN X-19), 스터디가 없으면 `404 NOT_FOUND`, 락 대기 초과면 `409 LOCK_TIMEOUT`(재시도) |
| `DELETE /api/v1/studies/{id}/members/me` | 참여자 | FR-0402, FR-1301 | 나가기 = 참여 취소 → `200 { cancelType }`(`EARLY`/`LATE`). 오류 `FORBIDDEN`(참여 중이 아님), `SESSION_STARTED`(참여자: 시작 후·종료·파투, 주최자: 종료·파투), `NOT_FOUND`, `LOCK_TIMEOUT`. **주최자가 호출하면 주최 포기**로 `200 { outcome }`을 돌려주고 `cancelType`은 없다: 시작 전 남은 참여자가 있으면 `TRANSFERRED`(무작위 1명 승계, 시작 3시간 이내면 감점 PRD 4.13B), 주최자만 남았으면 `CANCELLED`(파투, 감점 없음), 시작 후면 `LEFT_AFTER_START`(승계 없음, PLAN X-13). **비대면** (v0.35): 참여자는 끝나는 시각 전이면 시작 뒤에도 나갈 수 있고 응답은 `200 {}`(`cancelType` 생략, 기록·감점 없음). 주최자는 끝나는 시각 전이면 시작 뒤에도 참여자가 남아 있어도 승계하지 않고 `CANCELLED`(파투, 감점 없음, 남은 참여자·대기자에게 `STUDY_CANCELLED` 알림, 채팅방 폐쇄, v0.42. v0.38~v0.41에는 `TRANSFERRED`)이고, 끝난 뒤는 `SESSION_STARTED`(참여자)·`LEFT_AFTER_START`(주최자). 상시 공부방은 끝나는 시각이 없어 참여자는 닫힐 때까지 이 규칙의 "끝나기 전"이다. **상시 공부방의 주최자** (v0.41)는 승계 없이 `POST /studies/{id}/close`와 똑같이 닫고(`ENDED`, 참여자 알림, 채팅방 폐쇄) `200 { outcome: "CLOSED" }`를 돌려준다. 회원 탈퇴의 스터디 정리도 같다 |
| `DELETE /api/v1/studies/{id}/members/{userId}` | 주최자 | FR-1304 | **비대면 주최자의 내보내기** (PRD 4.13, v0.35) → `204`. 검사 순서: 스터디 없음 `404` → 주최자가 아님 `403 FORBIDDEN` → 대면 `422 KICK_NOT_ALLOWED` → 종료·파투·끝나는 시각 이후(상시 공부방은 끝나는 시각이 없다) `409 STUDY_CLOSED` → 자기 자신 `400 VALIDATION_FAILED` → 대상이 `ACTIVE` 참여자가 아님 `404`. 락 대기 초과면 `409 LOCK_TIMEOUT`. 대상은 `KICKED`가 되어 회의 링크·채팅방이 막히고 그 스터디에 다시 참여·대기할 수 없다. 대상에게 `KICKED` 알림, 자리가 새로 났으면 대기자 알림(8장) |
| `GET /api/v1/studies/{id}/leave-preview` | 참여자 | FR-0402, FR-1301 | 나가기 확인용 사전 조회 (아래) |
| `GET /api/v1/studies/{id}/members` | 참여자 | 없음: 화면은 상세(`GET /studies/{id}`)의 `members`를 쓴다 | 참여자 목록과 지표(상세의 `members`와 같은 형식). 그 스터디의 `ACTIVE` 참여자(주최자 포함)가 아니면 `403 FORBIDDEN` |
| `POST /api/v1/studies/{id}/waiting` | 회원 | FR-1402 | 대기 등록 → `201`, 본문 없음. 정원이 차 있을 때만 가능하다(정원 없는 상시 공부방은 늘 `STUDY_NOT_FULL`). 오류 `KICKED_FROM_STUDY`(v0.35), `STUDY_NOT_RECRUITING`, `ALREADY_JOINED`, `STUDY_NOT_FULL`(여유 있음 → 신청 안내), `USER_RESTRICTED`, `ENTRY_CRITERIA_NOT_MET`, `JOB_NOT_ALLOWED`(참여 신청과 같은 자격 검사, PRD 4.14), `ALREADY_WAITING` (이 순서로 검사). 그 밖에 `ONBOARDING_REQUIRED`, `NOT_FOUND`, `LOCK_TIMEOUT` |
| `DELETE /api/v1/studies/{id}/waiting/me` | 회원 | FR-1402 | 대기 취소 → `204`. 대기 중이 아니어도 `204`(멱등) |

- 나가기 확인용 사전 조회: `GET /api/v1/studies/{id}/leave-preview` → `{ cancelType, hostOutcome, penaltyApplies }`(주최자는 `hostOutcome`(`TRANSFERRED`/`CANCELLED`/`LEFT_AFTER_START`/`CLOSED`. 상시 공부방 주최자는 늘 `CLOSED`(v0.41), 시간을 정한 비대면 주최자는 끝나기 전이면 늘 `CANCELLED`(v0.42))만, 참여자는 `cancelType`만 담기고 없는 쪽은 생략한다. 주최자의 `penaltyApplies`는 주최자 감점이 붙는지다. 비참여자는 `403`, 참여자의 시작 후·종료·파투와 주최자의 종료·파투는 `409 SESSION_STARTED`). 클라이언트가 "직전 취소는 기록에 반영됩니다" 같은 안내를 띄우는 데 쓴다. 비대면은 참여자가 `{ penaltyApplies: false }`(`cancelType` 생략), 주최자의 `penaltyApplies`가 늘 `false`다.
- 모집 마감 토글 API는 **없다** (PRD 4.14). 대면의 강퇴 API도 없다 (PRD 9장). 비대면의 내보내기만 있다(위 표).

## 5. 출석

| 메서드 경로 | 권한 | 요구사항 | 설명 |
|---|---|---|---|
| `POST /api/v1/studies/{id}/checkins` | 참여자 | FR-0601 | 위치 체크인(대면만, 비대면이면 `422 CHECKIN_METHOD_NOT_ALLOWED`). 본문 `{ "latitude", "longitude", "accuracyM" }`. 판정은 서버. 성공 시 `{ "result": "ATTENDED"\|"LATE", "distanceM": 42 }`. 이미 했으면 같은 결과를 `200`으로 반환(멱등) |
| `POST /api/v1/studies/{id}/checkins/code` | 참여자 | FR-0602 | 코드 체크인 `{ "code": "123456" }`(대면만). 위치 거부·GPS 실패 시의 유일한 대체 수단. 성공 시 `{ "result": "ATTENDED"\|"LATE" }`(`distanceM` 없음), 이미 했으면 같은 결과를 `200`으로 반환(멱등) |
| `PUT /api/v1/studies/{id}/checkin-code` | 주최자 | FR-0602 | 일회용 코드 발급(재발급, 이전 코드는 무효, 대면만). 주최자 체크인 후에만, 아니면 `HOST_NOT_CHECKED_IN`. (v0.27~v0.34의 비대면 주최자 체크인 `ONLINE_HOST`는 v0.35에 없앴다) 응답 `{ "code": "123456", "expiresAt": "..." }` |
| `GET /api/v1/studies/{id}/attendance` | 참여자 | FR-0601 | 체크인 현황(대면만, 비대면이면 `422 CHECKIN_METHOD_NOT_ALLOWED`). 참여자는 자기 것, 주최자는 전원의 **체크인 여부만** 본다 (노쇼 확정 권한 없음, PRD 4.6) |

- 위치 체크인 검사 순서(PLAN X-27): 스터디 없음 `404` → 참여자가 아님 `403` → 이미 체크인했으면 처음 결과 `200` → 종료·파투 `409 STUDY_CLOSED` → 시간창 `422 CHECKIN_WINDOW_CLOSED` → 반경 `422 CHECKIN_OUT_OF_RANGE`. `accuracyM`은 필수이며 저장만 하고 판정에 쓰지 않는다. 락 대기 시간이 지나면 `LOCK_TIMEOUT`.
- 비대면 스터디의 체크인·코드 체크인·코드 발급·체크인 현황 검사 순서 (v0.35): 스터디 없음 `404` → (발급은 주최자가 아님, 그 밖은 참여자가 아님) `403` → 비대면 `422 CHECKIN_METHOD_NOT_ALLOWED`.
- 코드 체크인·발급 검사 순서(PLAN X-28): 스터디 없음 `404` → (발급은 주최자가 아님, 체크인은 참여자가 아님) `403` → (체크인만) 이미 체크인했으면 처음 결과 `200` → 종료·파투 `409 STUDY_CLOSED` → 시간창 `422 CHECKIN_WINDOW_CLOSED` → 주최자 미체크인 `422 HOST_NOT_CHECKED_IN` → (체크인만) 코드 오류·만료·발급 전·시도 초과 `422 CHECKIN_CODE_INVALID`. 코드는 6자리 숫자이고 체크인 마감 시각까지 유효하다. 한 사람이 한 스터디에서 5번 틀리면 그 뒤로는 맞는 코드도 `CHECKIN_CODE_INVALID`다. `code`가 6자리 숫자가 아니면 `400 VALIDATION_FAILED`이고 실패 횟수에 세지 않는다. 주최자 화면은 코드를 다시 불러오는 API가 없으므로 `PUT`을 다시 부르면 새 코드가 된다.
- 체크인 현황 응답(`method`는 `LOCATION`/`CODE`. 지난 비대면 기록의 `ONLINE_HOST`는 비대면이 `422`라 나오지 않는다): `{ "mine": { "checkedIn": true, "result": "ATTENDED", "method": "LOCATION", "checkedInAt": "..." }, "members": [ { "userId", "nickname", "checkedIn" } ] }`. 체크인 전에는 `mine`에 `checkedIn: false`만 있고, `members`는 주최자에게만 담긴다.

체크인 시간창과 판정 경계는 서버가 PRD 4.6 설정으로 판단하며, 클라이언트는 `GET /studies/{id}`의 `checkinOpensAt`, `checkinClosesAt`으로 버튼 상태만 정한다.

### 이의 신청 (PRD 4.9)

| 메서드 경로 | 권한 | 요구사항 | 설명 |
|---|---|---|---|
| `POST /api/v1/attendance-events/{eventId}/appeals` | 본인 | FR-0901 | `{ "reason": "..." }`(공백 제외 1~500자). 판정당 1회, 기한 후 `409 APPEAL_CLOSED`. 성공 `201`과 이의 응답 |
| `GET /api/v1/me/appeals?cursor&size` | 회원 | FR-0901 | 내 이의 내역, 최근 신청부터(커서). 응답 `{ items: [이의], nextCursor }` |

- **이의 응답**: `{ id, attendanceEventId, studyId, studyTitle, verdictType, reason, status, dueAt, createdAt, decidedAt }`. 주최자 의견 칸은 없다(PRD 4.9 v0.31: 주최자는 의견 제출 절차가 없고, 주최자용 이의 목록·의견 경로도 T-098에서 없앴다). `status`는 `OPEN`/`ACCEPTED`/`REJECTED`, `verdictType`은 이의를 낸 판정 종류(`NO_SHOW_CANDIDATE`·`LATE`).
- **이의 대상**: 노쇼 후보(`NO_SHOW_CANDIDATE`)와 지각(`LATE`) 판정만. 기한은 판정이 쌓인 시각부터 PRD 4.9의 기간이다 (DATA-MODEL 5장).
- 검사 순서(신청): 판정 없음 `404` → 내 판정 아님 `403` → 이의 대상 종류 아님 `409 APPEAL_NOT_ALLOWED` → 반복 기각으로 제한 중 `403 APPEAL_RESTRICTED`(`until`) → 이미 냄 `409 ALREADY_APPEALED` → 기한 지남 `409 APPEAL_CLOSED` → 정정·확정이 뒤따름 `409 APPEAL_NOT_ALLOWED`. 사유가 비었거나 500자를 넘으면 `400 VALIDATION_FAILED`.

최종 결정은 운영자 API(7장).

## 6. 채팅

REST는 이력 조회와 부가 기능, 실시간 송수신은 STOMP이다 (ADR-0005).

| 메서드 경로 | 권한 | 요구사항 | 설명 |
|---|---|---|---|
| `GET /api/v1/studies/{id}/chat` | 참여자 | FR-1201, FR-1202, FR-1203 | 방 상태(`OPEN`/`CLOSED`), 공지, 내 읽지 않음 수 |
| `GET /api/v1/studies/{id}/chat/messages?before=&size=` | 참여자 | FR-1201 | 이전 대화 (커서). 차단한 사용자 메시지는 숨김 처리 표시 |
| `PUT /api/v1/studies/{id}/chat/notice` | 주최자 | FR-1202 | 공지 고정·수정 |
| `PUT /api/v1/studies/{id}/chat/read` | 참여자 | FR-1203 | `{ "lastReadMessageId": 123 }` |
| `GET /api/v1/me/chat-rooms` | 회원 | FR-1206 | 채팅 목록과 헤더 배지 (아래 **채팅 목록**). 페이징 없음 |

- **방 상태** 응답: `{ status, notice: { content, updatedAt } | null, unreadCount }`. 참여자(`ACTIVE`)만 쓴다: 스터디 없음 `404`, 참여자 아님·나간 사람 `403`. 닫힌 방도 상태는 준다(`status: "CLOSED"`).
- **이전 대화**: `before`(메시지 id, 1 이상, 없으면 맨 끝)보다 앞선 메시지를 **최근 것부터** `size`(1~100, 기본 30)건. 응답 `{ items: [{ id, kind, senderId, senderNickname, content, hidden, deleted, createdAt }], nextCursor }`이고 `nextCursor`는 다음 요청의 `before`로 넘길 문자열(더 없으면 `null`). `kind`는 `TEXT`/`SYSTEM`(시스템 메시지는 `senderId`가 `null`). 내가 차단한 사람의 메시지는 `hidden: true`, 운영자가 지운 메시지는 `deleted: true`이고 둘 다 `content`가 `null`이다. 닫힌 방은 `409 CHAT_CLOSED`.
- **공지**: `{ "content": "..." }`(공백 제외 1~500자)를 보내면 고정하고, 다시 보내면 고쳐 쓴다(지우는 API는 없다). 응답 `{ content, updatedAt }`. 현재 주최자이면서 `ACTIVE` 참여자일 때만 되고, 시작 후 나간 주최자는 `403`이다 (PLAN X-13). 닫힌 방은 `409 CHAT_CLOSED`.
- **채팅 목록** (`GET /me/chat-rooms`, PRD 4.12 v0.33): 내가 `ACTIVE` 참여자(주최 포함)이고 방이 `OPEN`인 것만. 응답 `{ "totalUnread": 4, "items": [ { "studyId", "title", "kind", "topicCode", "districtCode", "startAt", "alwaysOpen", "unreadCount", "lastMessage": { "id", "kind", "senderNickname", "mine", "content", "hidden", "deleted", "createdAt" } | null } ] }`. `lastMessage`는 그 방의 가장 최근 메시지이고 모양은 이전 대화와 같다(차단한 사람의 메시지는 `hidden: true`이고 `content`는 비운다, 지워진 메시지는 `deleted: true`). 탈퇴한 보낸 사람은 `senderNickname: null`. 정렬은 `lastMessage.createdAt` 최근 순, 메시지가 없는 방은 그 뒤에 `startAt` 빠른 순. `unreadCount`는 방 상태의 것과 같은 규칙(DATA-MODEL `chat_read_state`), `totalUnread`는 그 합이다. 방이 없으면 `{ "totalUnread": 0, "items": [] }`. `alwaysOpen: true`면 비대면 상시 공부방이고 `startAt`은 연 시각이다(화면은 일시 대신 "상시", PRD 4.15).
- **읽음**: `lastReadMessageId`(0 이상)를 올리기만 하고 방의 마지막 메시지 번호를 넘으면 그 번호로 맞춘다. `204`. 닫힌 방은 `409 CHAT_CLOSED`.
- **차단**(7장 `blocks`): `PUT`·`DELETE` 모두 `204`이고 멱등이다. 자기 자신은 `400 VALIDATION_FAILED`, 없는 사용자는 `404`.

**WebSocket (STOMP)**
| 항목 | 값 |
|---|---|
| 연결 | `GET /ws` 핸드셰이크. 인증은 쿠키 (ADR-0002), 허용 오리진 검사 |
| 구독 | `/topic/studies/{id}/chat` : 새 메시지, 공지 변경, 방 폐쇄 이벤트 |
| 전송 | `/app/studies/{id}/chat` : `{ "content": "..." }` |
| 개인 | `/user/queue/events` : 강제 구독 종료 등 본인 대상 이벤트 |

- 전송과 구독마다 서버가 `ACTIVE` 참여 여부를 검사하고, 거부는 STOMP `ERROR`로 보낸다. 방이 `CLOSED`면 전송을 거부한다 (PRD 4.14).
- **연결**: `/ws`의 핸드셰이크는 쿠키로 인증한다. 쿠키가 없거나 토큰이 틀리면 `401`, `Origin`이 프론트 오리진이 아니면 `403`이고 연결되지 않는다. 연결된 STOMP 세션의 사용자는 쿠키의 회원이며 STOMP 헤더의 계정 정보는 쓰지 않는다 (ADR-0002 결정 5). 목적지는 이 장의 표에 있는 것만 쓸 수 있고 그 밖의 구독·전송은 거부한다.
- **`ERROR` 프레임**: `message` 헤더에 오류 코드가 실린다: 참여자가 아님·나감 `FORBIDDEN`, 없는 스터디 `NOT_FOUND`, 닫힌 방에 전송 `CHAT_CLOSED`, 허용되지 않은 목적지 `FORBIDDEN`.
- **방 주제 이벤트**(`/topic/studies/{id}/chat`): `{ "type": "MESSAGE", "message": { ...이전 대화의 메시지와 같은 모양 } }`, `{ "type": "NOTICE", "notice": { content, updatedAt } }`(공지 변경). `{ "type": "ROOM_CLOSED" }`(방 폐쇄: 스터디가 끝나는 시각(시작 + 진행 시간, 최대 1분 늦게)·종료·파투, PRD 4.14 v0.34. 상시 공부방은 주최자가 닫기·파투·강제 종료로 닫힐 때). 이 이벤트를 보낸 뒤 서버가 방의 구독을 모두 끊는다. 서버는 DB에 저장해 커밋한 뒤에 보낸다. 주제는 모든 구독자가 같아서 차단 숨김은 서버가 가릴 수 없으니 클라이언트가 `senderId`로 가리고, 다시 불러오면 REST가 가려서 준다.
- **시스템 메시지**: 참여 확정("OO님이 입장했어요"), 나가기("OO님이 나갔어요", 주최자·시작 후 나간 주최자 포함), 승계("OO님이 새 주최자가 됐어요")는 `kind: SYSTEM`(`senderId` `null`) 메시지로 저장되어 방 주제로 전달된다. 변경과 같은 트랜잭션에서 저장하므로 롤백되면 남지 않는다 (PLAN X-8).
- **구독 종료**: 나가면 서버가 그 사용자의 방 구독을 끊고 본인의 `/user/queue/events`로 `{ "type": "SUBSCRIPTION_ENDED", "studyId": 1, "reason": "LEFT" }`를 보낸다. 이후 전송은 `FORBIDDEN`으로 거부된다. 서버 1대의 내장 브로커 기준이다.
- **전송 본문**: 앞뒤 공백을 자르고 1~1000자. 어긋나면 저장하지 않고 보낸 사람의 `/user/queue/events`에만 `{ "type": "SEND_REJECTED", "code": "VALIDATION_FAILED" }`를 보낸다(연결은 유지).
- 메시지는 DB 저장 후 전달하고, 클라이언트는 재연결 시 `GET messages`로 빠진 구간을 채운다.

## 7. 신고·차단·운영자

| 메서드 경로 | 권한 | 요구사항 | 설명 |
|---|---|---|---|
| `POST /api/v1/reports` | 회원 | FR-1101 | `{ "targetType": "STUDY\|USER\|MESSAGE", "targetId", "reason", "detail" }`. `reason`은 `SPAM_AD`·`ABUSE`·`INAPPROPRIATE_RECRUIT`·`HARASSMENT`·`FRAUD`·`OTHER`(그 밖은 `400`, `OTHER`는 `detail` 필수, `detail` 500자 이하). `201`과 `{ "id" }`. 없는 대상·시스템/지워진 메시지 `404`, 내 메시지·자기 자신 `400`, 그 방 참여자가 아닌 메시지 신고 `403`, **사용자 신고는 이미 시작한 스터디에 함께 참여(참여·주최)했던 사람만**이고 아니면 `403`(시작 전에 나간 사람은 함께 있지 않았던 것으로 본다, PRD 4.11 v0.31. **비대면은 그 스터디에 한 번이라도 참여했으면 나갔거나 내보내진 사람도 된다**, v0.35, DATA-MODEL 9장), 같은 대상에 열린 신고가 있으면 `409 ALREADY_REPORTED` |
| `PUT /api/v1/blocks/{userId}` · `DELETE` | 회원 | FR-1205 | 사용자 차단·해제 |
| `POST /api/v1/feedback` | 회원 | FR-1003 | 의견 보내기 `{ "content": "..." }`. 앞뒤 공백을 지운 내용이 비었거나 1,000자(`everystudy.feedback.content-max-length`)를 넘으면 `400 VALIDATION_FAILED`(필드 `content`). 최근 24시간에 5번(`daily-limit`) 보냈으면 `429 RATE_LIMITED`(`Retry-After` 없음). `201`과 `{ "id" }`. 저장이 커밋되면 운영자에게 디스코드로 알린다(내용·회원 번호·시각, 실패해도 `201`) |
| `GET /api/v1/admin/reports?status=open&cursor=&size=20` | 운영자 | FR-1102 | 신고 큐, 최근 신고부터. `status`는 `open`(기본)·`dismissed`·`resolved`·`all`(그 밖은 `400`). 항목 `{ id, reporterId, reporterNickname, targetType, targetId, targetSummary(스터디 제목·닉네임·메시지 앞 100자, 대상이 없으면 null), reason, detail, status, handledBy, handleNote, createdAt, handledAt }`, 응답 `{ items, nextCursor }` |
| `POST /api/v1/admin/reports/{id}/dismiss` · `/resolve` | 운영자 | FR-1102 | 반려 또는 처리 완료 `{ "note": "..." }`(`note` 필수 300자 이하). `200`과 처리된 신고, 없으면 `404`, 이미 처리됐으면 `409 REPORT_ALREADY_HANDLED`. 감사 로그 `REPORT_DISMISS`·`REPORT_RESOLVE`. 처리 완료는 표시일 뿐 실제 조치는 아래 API로 따로 한다 |
| `POST /api/v1/admin/studies/{id}/force-end` | 운영자 | FR-1103 | 강제 종료 = 파투(`cancel_reason=OPERATOR`) `{ "note": "..." }`(`note` 필수 200자 이하, 감사 로그 `STUDY_FORCE_END`). `204`. 참여자 지표 영향 없음(체크인 마감 뒤 판정 작업이 `VOIDED`를 남김). 대기 행 삭제, 참여자·대기자에게 `STUDY_CANCELLED` 알림, 채팅방 폐쇄. 이미 강제 종료됐으면 `204`(멱등), 정상 종료·주최자 포기 파투면 `409 STUDY_CLOSED`, 없으면 `404` |
| `DELETE /api/v1/admin/chat-messages/{id}` | 운영자 | FR-1104 | 메시지 삭제 `{ "note": "..." }`(`note` 필수 200자 이하). 내용을 비우고 지운 시각만 남긴다(이전 대화 조회는 `deleted: true`, 내용 없음). `204`, 이미 지웠으면 `204`(멱등), 없는 메시지·시스템 메시지는 `404`. 감사 로그 `MESSAGE_DELETE`(내용 없음) |
| `POST /api/v1/admin/users/{id}/suspensions` · `DELETE .../{sid}` | 운영자 | FR-1105 | 이용 정지 부여 `{ "days": 7, "note": "..." }`(1~365일, `note` 필수). `200`과 제재 `{ id, userId, kind, source, reason, startsAt, endsAt, revokedAt, createdBy, reviewRequired, active }`, 없는 회원 `404`. 대상에게 `SANCTION_APPLIED` 알림. 해제 `DELETE`는 `{ "note" }` 본문, `204`(멱등), 그 회원의 제재가 아니면 `404`. 감사 로그 `SANCTION_GRANT`·`SANCTION_REVOKE` |
| `GET /api/v1/admin/appeals?status=open&cursor=&size=20` | 운영자 | FR-0903 | 이의 목록, 최근 신청부터. `status`는 `open`(기본)·`accepted`·`rejected`·`all`(그 밖은 `400`). 항목 `{ id, studyId, studyTitle, userId, applicantNickname, verdictType, reason, status, dueAt, createdAt, decidedAt }`, 응답 `{ items, nextCursor }` |
| `POST /api/v1/admin/appeals/{id}/decision` | 운영자 | FR-0903 | 이의 최종 결정 `{ "accept": true, "note": "..." }`(`note` 필수, 150자 이하, 신청자 알림에 실린다). `200`과 결정된 이의. 인정: 판정 무효화(지각이면 출석 정정)와 지표 재계산, 근거를 잃은 자동 제재 해제. 기각: 노쇼 후보는 즉시 확정과 제재 판정. 이미 결정된 이의는 `409 APPEAL_CLOSED` |
| `POST /api/v1/admin/attendance-events/{eventId}/corrections` | 운영자 | FR-1106 | 개별 출석 정정 `{ "result": "ATTENDED" \| "CLEARED", "note": "..." }`(`note` 필수 200자 이하). `ATTENDED`는 출석으로 집계, `CLEARED`는 판정 무효화. 대상은 현재 판정이 `NO_SHOW_CANDIDATE`·`LATE`·`NO_SHOW`인 이벤트이며 이미 정정됐거나 열린 이의가 있으면 `409 CORRECTION_NOT_ALLOWED`, 없으면 `404`. 응답 `{ eventId, studyId, userId, verdict }`. 지표 재계산과 근거를 잃은 자동 제재 해제, 감사 로그 `ATTENDANCE_CORRECT` |
| `GET /api/v1/admin/sanctions?userId=&activeOnly=false&reviewRequired=false&cursor=&size=20` | 운영자 | FR-1105, FR-1302 | 제재 조회(자동·수동), 최근 것부터 커서. `userId`로 회원을, `activeOnly`로 지금 유효한 것만, `reviewRequired`로 운영자 검토 대상(주최자 합계가 검토 단계)만 거른다. 응답 `{ items, nextCursor }` |
| `DELETE /api/v1/admin/sanctions/{id}` | 운영자 | FR-1105 | 자동·수동 제재 해제 `{ "note" }`. `204`(멱등), 없으면 `404`. 해제하면 바로 신청·개설을 다시 할 수 있다 |
| `GET /api/v1/admin/audit-logs?cursor=&size=50&action=&targetType=` | 운영자 | 없음: 화면을 둘지 미정 (PLAN X-31) | 감사 로그. 최근 것부터 커서(`size` 1~100). `action`은 알려진 행위 이름만(아니면 `400`), `targetType`은 그대로 비교한다. 응답 `{ "items": [ { id, actorId(시스템이면 null), action, targetType, targetId, detail, createdAt } ], "nextCursor": null }` |

- 모든 운영자 쓰기 API는 `audit_log`에 기록한다. 응답 코드는 `204` 또는 변경된 리소스.
- 운영자 API는 일반 API와 **경로 접두사(`/admin`)로 분리**하고 `role=ADMIN`을 필수로 검사한다. 비회원은 `401`, 일반 회원은 `403`이다. 역할은 액세스 토큰에 들어 있어(ADR-0002) 운영자 지정·해제는 토큰이 갱신될 때(최대 15분) 반영된다.

## 8. 서버가 내보내는 이벤트와 알림

API가 아니라 서버 내부에서 만드는 알림 목록이다. 문구와 채널 발송은 [ARCHITECTURE 4.6](ARCHITECTURE.md), 저장은 [DATA-MODEL 7장](DATA-MODEL.md)을 따른다.

| type | 대상 | 시점 | 생성 지점 | `dedupe_key` |
|---|---|---|---|---|
| `STUDY_CANCELLED` | 대기자(참여자가 주최자뿐일 때)·참여자 | 스터디 취소(파투, 강제 종료) | 주최자 나가기 파투(`StudyLeaveService`), 강제 종료는 T-054 | `STUDY_CANCELLED:{studyId}:{userId}` |
| `CHECKIN_REMINDER_DAY`, `_HOUR`, `CHECKIN_OPEN`, `STUDY_OPENED` | 참여자 | 전날(시작 24시간 전), 1시간 전, 체크인 오픈(대면) 또는 시작 시각(비대면 `STUDY_OPENED` "지금 열렸어요", v0.35) (PRD 4.5). 참여 확정 때 예약하고(주최자는 개설 때) 나가기·내보내기·파투 때 미발송 건을 취소한다. 이미 지난 시각의 건은 만들지 않는다 | `StudyScheduleNotifier` (T-040) | `{type}:{studyId}:{userId}` |
| `KICKED` | 내보내진 사람 | 비대면 주최자의 내보내기 (PRD 4.13, v0.35). "주최자가 내보냈어요", 이 스터디에는 다시 참여할 수 없다는 안내 | 내보내기 서비스 (T-125) | `KICKED:{studyId}:{userId}` |
| `WAITING_OPENED` | 대기자 | 자리 발생, 정원 증액. 알림 시점에 신청 자격이 남은 대기자만 (PRD 4.14, PLAN X-20) | `WaitingNotifier` | `WAITING_OPENED:{studyId}:{userId}:{원인}:{시각ms}` (자리가 날 때마다 새 알림) |
| `HOST_ASSIGNED` | 새 주최자 | 승계 | `StudyLeaveService` | `HOST_ASSIGNED:{studyId}:{userId}:{시각ms}` (같은 사람이 다시 주최자가 될 수 있다) |
| `NO_SHOW_NOTICE` | 해당 참여자 | 노쇼 후보 통지, 이의 기간 안내 | `AttendanceJudgementService` | `NO_SHOW_NOTICE:{studyId}:{userId}` |
| `APPEAL_RESULT` | 신청자 | 이의 결정 | `AppealDecisionService` (T-056) | `APPEAL_RESULT:{appealId}` |
| `CHAT_MESSAGE` | 방의 다른 참여자 | 채팅 새 메시지 (PRD 4.12, PLAN D-12). **푸시만** 보내고 이메일은 없다. 보낸 사람 본인·방을 열어 둔(구독 중인) 사람·보낸 사람을 차단한 사람·나간 사람은 제외. 방·사람마다 5분(설정 `everystudy.chat.notify-window`) 시간 창에 한 건으로 묶는다. 메시지 내용은 싣지 않는다 | `ChatMessageNotifier` (T-050) | `CHAT_MESSAGE:{studyId}:{userId}:{창 번호}` |
| `HOST_WARNING` | 주최자 | 90일 감점 합계가 경고 단계 (PRD 4.13C, 행 없이 알림만) | `HostPenaltyRecorder` (T-035b) | `HOST_WARNING:{studyId}:{userId}` |
| `SANCTION_WARNING` | 대상자 | 참여자 경고: 노쇼 확정, 최근 5회 중 지각 3회 (PRD 4.8, 제재 행 없이 알림만) | `ParticipantSanctionService` (T-035a) | `SANCTION_WARNING:{studyId}:{userId}` |
| `SANCTION_APPLIED` | 대상자 | 제재 부여: 참여 신청 제한·이용 정지·주최자 개설 제한 | `ParticipantSanctionService`, `HostPenaltyRecorder` | `SANCTION_APPLIED:{studyId}:{userId}`, 주최자는 `SANCTION_APPLIED:HOST:{studyId}:{userId}` |

- 같은 원인을 두 번 기록해도 알림은 한 건, 아웃박스는 채널마다 한 행이다(`dedupe_key`가 같으면 기록하지 않는다, DATA-MODEL 7장). 아웃박스 키는 알림 키에 `:{채널}`을 붙인다.
- 알림은 늦게 받거나 두 번 받을 수 있으므로(ADR-0005) 문구는 "방금"처럼 받은 시각에 기대는 표현을 쓰지 않는다. 시각이 필요하면 "M월 d일 HH:mm" 같은 절대 시각을 쓴다. 소스 점검 테스트(`NotificationCatalogTest`)가 이를 지킨다.
- 새 종류를 더하면 이 표에 생성 지점과 키를 함께 적는다. 표에 빠진 종류는 같은 테스트가 잡는다.

## 9. 결정 현황

**확정 (2026-11-13)**: 대기 등록은 정원이 찼을 때만(`STUDY_NOT_FULL`), 참여자가 있으면 일정·장소 수정 불가(`SCHEDULE_LOCKED`, 일정을 바꾸려면 주최자가 방을 나가 새 스터디를 만든다), 숨김 스터디 없음, 비회원도 상세에서 참여자 닉네임·지표 열람(비회원은 참여할 수 없고 프로필도 공개, PRD 4.3).

**구현하며 정할 항목**
1. ~~호출 제한(`429`) 대상과 수치~~ 결정됨 (PLAN D-5, 모두 설정 `everystudy.rate-limit.*`): 체크인 코드 입력 회원당 분당 10회, 참여 신청 회원당 분당 20회, 신고 회원당 시간당 20회, 채팅 전송 회원당 분당 60회(REST·STOMP 공통), 비회원 스터디 목록·상세 조회 IP당 분당 120회(로그인한 회원은 제한 없음). 고정 시간 창이고 서버 1대의 메모리에서 센다.
