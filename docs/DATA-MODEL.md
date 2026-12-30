---
status: draft
version: "0.56"
based_on:
  - docs/PRD.md@0.48
  - docs/ARCHITECTURE.md@0.39
covers:
  - backend/src/main/java/com/everystudy/user/**
  - backend/src/main/java/com/everystudy/auth/**
  - backend/src/main/java/com/everystudy/study/**
  - backend/src/main/java/com/everystudy/chat/**
  - backend/src/main/java/com/everystudy/notification/**
  - backend/src/main/java/com/everystudy/trust/**
  - backend/src/main/java/com/everystudy/attendance/**
  - backend/src/main/java/com/everystudy/feedback/**
  - backend/src/main/java/com/everystudy/common/audit/**
  - backend/src/main/resources/db/migration/**
---

# 데이터 명세

테이블, 컬럼, 제약, 인덱스를 정한다. **정책 수치(시간, 반경, 점수, 기간)는 PRD가 원본이므로 여기에 값을 적지 않고** `PRD 4.6`처럼 위치만 가리킨다. 구조 원칙(락, 아웃박스, UTC 등)은 [ARCHITECTURE 4~5장](ARCHITECTURE.md)을 따른다. 실제 DDL은 구현 시 Flyway 마이그레이션(`V<번호>__<설명>.sql`)으로 만든다.

## 1. 공통 규칙

| 항목 | 규칙 |
|---|---|
| DB / 문자셋 | MySQL 8, `utf8mb4` (ADR-0001) |
| 기본키 | `id BIGINT AUTO_INCREMENT`. 복합키가 자연스러운 연결 테이블만 복합 PK |
| 시각 | `DATETIME(6)`, **UTC** 저장. 컬럼 이름은 `*_at` |
| 날짜 | KST 기준 날짜는 `DATE` (`session_date`). 설명은 해당 컬럼에 적는다 |
| 열거형 | `VARCHAR`에 대문자 코드 저장 (MySQL `ENUM` 미사용: 값 추가가 마이그레이션이 되는 것을 피함). 허용 값은 코드의 enum과 `CHECK` 제약으로 맞춘다 |
| 고정 목록 | 주제, 직군, 지역은 테이블이 아니라 **코드 값**이다. 원본은 백엔드 `common/code`의 enum이고, 목록 자체는 `GET /meta/options`로 내려준다 (API 4장). 값 추가는 코드 변경이다. 이미 저장된 코드는 지우거나 이름을 바꾸지 않는다 |
| 계층 코드 | **직군**은 대분류 → 세부 직무 2단계(예: `IT` → `IT_BACKEND`), **지역**은 **권역** 20개다(PRD 4.3). 경기만 5개 권역(`GYEONGGI_SOUTH` 남부, `GYEONGGI_SOUTHWEST` 서남부, `GYEONGGI_SOUTHEAST` 동남부, `GYEONGGI_NORTHWEST` 북서부, `GYEONGGI_NORTHEAST` 북동부)으로 나누고 화면에서 "경기" 아래에 묶으며, 나머지는 시·도 하나씩이다(예: `SEOUL`, `DAEJEON_SEJONG`). "경기"는 화면의 묶음일 뿐 저장하는 코드가 아니다. 컬럼에는 코드 하나만 저장하고, 상위 단계는 코드가 안다(상위 코드 컬럼을 따로 두지 않는다) |
| 신규 허용 열 삭제 (2026-12-14) | 입장 기준의 신규 허용/불허를 없애면서(PRD 4.7 v0.25) `study.allow_newcomer` 열을 `V22` 마이그레이션으로 지웠다 |
| 권역 변경 (2026-12-14) | 출시 전에 `GYEONGGI`를 5개 권역으로 나누면서(PRD v0.27) 코드를 지웠다. 이미 저장된 스터디는 장소 주소의 시 이름으로 권역을 정하고, 정할 수 없거나 회원의 값이면 `GYEONGGI_SOUTH`로 옮긴다(출시 전 개발 데이터뿐이라 정확도보다 단순함을 택함, 에이전트 결정). 회원의 지역은 `user.district_code`를 `region_codes`로 바꿔 여러 개를 담는다 (`V23`, PLAN T-082) |
| 지역 단위 변경 (2026-11-26) | 지역은 처음에 시·도 → 시 → 구(수원 4개 구)였다. 출시 전에 시·도 한 단계로 바꾸면서 구 코드(`SUWON_*`)를 지웠고, 이미 저장된 값은 `V21` 마이그레이션이 `GYEONGGI`로 옮긴다. 컬럼 이름 `district_code`와 API 필드 `districtCode`는 바꾸지 않았다(값은 시·도 코드) |
| 삭제 | 기본은 물리 삭제 없이 상태 컬럼을 바꾼다. 예외는 각 테이블에 적는다 |
| 낙관적 잠금 | 쓰지 않는다. 멤버 구성은 `study` 행 비관적 락으로 직렬화한다 (ADR-0004) |
| `created_at` / `updated_at` | 모든 테이블에 `created_at`. 수정이 있는 테이블만 `updated_at` |
| 좌표 | `DECIMAL(9,6)` 위도·경도 (ADR-0001) |

## 2. 테이블 지도

```
user ── social_account, refresh_token, user_activity_day, notification_setting, push_subscription, notification
 │
 ├─ study ── study_target_job, study_member, study_waiting, host_transfer, checkin_code
 │     │      └─ chat_room ── chat_message, chat_notice, chat_read_state
 │     └─ checkin, attendance_event ── appeal
 │
 ├─ user_trust_summary, host_penalty_event, user_sanction
 └─ report, block, feedback, notification_outbox, audit_log
```

## 3. 회원

### `user`
| 컬럼 | 타입 | 설명 |
|---|---|---|
| id | BIGINT PK | |
| nickname | VARCHAR(20) NULL | 온보딩에서 정한다. 탈퇴 시 비운다 (화면은 "탈퇴한 사용자") |
| email | VARCHAR(255) NULL | 운영자 판별(`role`)에 쓴다. 이메일 알림은 보내지 않는다(PRD 4.5 v0.32). 소셜 공급자가 확인한 이메일만 저장하고, 없으면 `NULL`. 탈퇴 시 삭제 |
| region_codes | VARCHAR(255) NULL | 내 지역. **권역** 코드 1개 이상(상한 없음, 권역 20개를 모두 골라도 212자. `V26`이 100자에서 넓힘)을 화면 순서로 쉼표로 이어 저장한다(예: `GYEONGGI_SOUTH,BUSAN`). 온보딩에서 정한다. 탈퇴 시 비운다 (PRD 4.1) |
| job_code | VARCHAR(30) NULL | 내 직군. 대분류 코드, 또는 세부 직무를 골랐으면 그 코드 하나. 온보딩에서 정한다 (대분류는 필수, 세부는 선택. PRD 4.1) |
| role | VARCHAR(10) | `USER` / `ADMIN`. `ADMIN`은 설정 목록(`everystudy.admin.emails`, 환경변수 `ADMIN_EMAILS`)에 있는 이메일로 소셜 로그인할 때 올라간다 (PLAN D-10). 내리는 일은 운영 DB 에서 직접 한다 |
| status | VARCHAR(12) | `ACTIVE` / `WITHDRAWN` |
| created_at, withdrawn_at | DATETIME(6) | |

- 닉네임은 **중복 불허**(`UNIQUE (nickname)`, 확정). 온보딩 전과 탈퇴 후에는 값이 `NULL`이라 충돌하지 않는다. 비교는 컬럼 정렬 규칙(`utf8mb4_0900_ai_ci`)을 따라 영문 대소문자를 구분하지 않는다(`Mate`와 `mate`는 같은 닉네임). 형식은 2~20자의 한글(완성형)·영문·숫자·밑줄이다 (API 3장).
- **온보딩 전 회원** (확정, 2026-11-17, 2026-12-14 내 지역 반영): 소셜 로그인으로 처음 들어오면 `nickname`·`job_code`·`region_codes`가 `NULL`인 행을 만든다. 셋이 모두 채워져야 온보딩을 마친 것으로 본다(별도 컬럼을 두지 않는다).
- **내 지역을 열 하나에 두는 이유** (에이전트 결정, PLAN T-082): 서버는 회원의 지역으로 검색하지 않는다(목록의 "내 지역만"은 클라이언트가 코드를 보낸다). 별도 테이블은 조인과 테스트 준비만 늘린다. 회원 지역으로 찾는 기능이 생기면 테이블로 나눈다.
- **이메일** (확정, PLAN D-9): 구글은 `email_verified`가 참인 이메일, 카카오는 선택 동의 항목(`account_email`)으로 받은 이메일 중 유효·인증된 것만 저장한다. 동의하지 않았거나 확인되지 않은 이메일이면 `NULL`로 가입된다. 다시 로그인할 때 공급자가 확인된 이메일을 주면 그 값으로 맞추고, 주지 않으면 기존 값을 둔다.
- 탈퇴(T-062): 개인정보 컬럼(닉네임·이메일·직군·지역)만 비우고 행과 `id`는 남기며 `status=WITHDRAWN`, `withdrawn_at`을 채운다. 다른 테이블의 `user_id`는 그대로 둔다 (PRD 4.1, ARCHITECTURE 5장). 한 트랜잭션에서 진행 중 스터디에 나가기 규칙을 적용하고(참여자 취소 기록, 주최자 승계·파투(비대면은 승계하지 않아 상시 공부방은 닫기, 시간을 정한 비대면은 파투, PRD 4.13·4.15 v0.41·v0.42), 대기 행 삭제. 이미 시작한 스터디의 참여자는 출석 판정에 맡기고 그대로 둔다), 미발송 아웃박스를 모든 채널에서 취소하고, `social_account`를 지우고, 리프레시 토큰을 모두 폐기한다. 탈퇴 뒤에 다른 기능이 만든 알림도 발송 단계에서 `CANCELLED`로 걸러진다. 같은 소셜 계정으로 다시 로그인하면 새 회원이다.

### `social_account`
| 컬럼 | 타입 | 설명 |
|---|---|---|
| id | BIGINT PK | |
| user_id | BIGINT FK | |
| provider | VARCHAR(10) | `KAKAO` / `GOOGLE` |
| provider_user_id | VARCHAR(100) | 공급자의 사용자 식별값 |

- `UNIQUE (provider, provider_user_id)`. **탈퇴 시 이 행을 삭제**한다 (식별값 삭제, PRD 4.1).
- 한 사용자가 여러 공급자를 연결할 수 있는지는 MVP에서 1:1로 둔다 (한 `user`에 `social_account` 1행, 제안).

### `refresh_token` (ADR-0002)
| 컬럼 | 타입 | 설명 |
|---|---|---|
| id | BIGINT PK | |
| user_id | BIGINT FK | |
| family_id | CHAR(36) | 로그인 한 번에 하나(UUID). 재사용 탐지 시 가족 전체를 폐기 |
| token_hash | CHAR(64) UNIQUE | 토큰 원문은 저장하지 않고 SHA-256 해시(16진수)만 |
| expires_at | DATETIME(6) | 발급 시각 + 리프레시 수명. 회전으로 생긴 토큰은 회전한 시각부터 다시 센다 |
| used_at | DATETIME(6) NULL | 회전으로 소진된 시각. 값이 있는 토큰이 다시 오면 재사용이다 |
| revoked_at | DATETIME(6) NULL | 폐기된 시각 (로그아웃, 재사용 탐지, 탈퇴한 회원의 갱신 시도). 계열 단위로 채운다 |

- 쓸 수 있는 토큰은 `used_at`과 `revoked_at`이 모두 `NULL`이고 `expires_at` 전인 행이다. 계열 하나에 그런 행은 많아야 하나다.
- 인덱스 `(user_id)`, `(family_id)`. 만료된 행은 스케줄러가 주기적으로 지운다 (스케줄러 작업 목록에 포함, ARCHITECTURE 4.7).

### `user_activity_day` (PLAN T-120, ARCHITECTURE 9.1)
| 컬럼 | 타입 | 설명 |
|---|---|---|
| activity_date | DATE | 활동한 날. KST 기준 |
| user_id | BIGINT FK | |

- PK `(activity_date, user_id)`: 회원마다 하루 한 행이다. 기간으로 세는 조회가 대부분이라 날짜가 앞이다. 인덱스 `(user_id)`.
- 로그인한 회원이 `/api/v1/**`를 부르면 남긴다(비회원 제외). 접속 시각, 주소, IP는 남기지 않는다. 열어 둔 화면이 스스로 보내는 요청도 활동으로 센다.
- 기록에 실패해도 원래 요청은 그대로 처리하고 다음 요청에서 다시 시도한다.
- 보관 기간은 설정 `everystudy.user.activity.retention-days`이고 지난 행은 지운다. 탈퇴해도 행은 기간이 지날 때까지 둔다(PLAN D-32).
- DAU와 MAU(오늘을 포함한 최근 30일). 같은 기준의 숫자와 리텐션을 백엔드가 5분마다 지표로 내보낸다(`user.service.UserMetrics`, PLAN T-123). 서버 시간대가 UTC라 `CURDATE()`를 쓰지 않고 한국 날짜로 바꾼다.

```sql
-- 날짜별 DAU
SELECT activity_date, COUNT(*) AS dau FROM user_activity_day GROUP BY activity_date ORDER BY activity_date;
-- MAU
SELECT COUNT(DISTINCT user_id) AS mau FROM user_activity_day
WHERE activity_date > DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+09:00')) - INTERVAL 30 DAY;
```

## 4. 스터디

### `study`
하루 한 번의 모임이므로 일정과 장소를 이 테이블에 둔다 (ARCHITECTURE 5장). 비대면 상시 공부방(PRD 4.15 v0.40)은 날짜 없이 닫힐 때까지 열려 있어 `duration_min`·`capacity`가 `NULL`이다. 둘이 `NULL`이면 상시 공부방이다(따로 표시 열을 두지 않는다).

| 컬럼 | 타입 | 설명 |
|---|---|---|
| id | BIGINT PK | |
| host_id | BIGINT FK(user) | 현재 주최자. 승계되면 바뀜 |
| kind | VARCHAR(10) | `OFFLINE`(대면) / `ONLINE`(비대면). 개설 후 바뀌지 않는다 (PRD 4.2) |
| title | VARCHAR(60) | 입력은 2~40자 (API 4장). 컬럼은 여유를 둔다 |
| description | TEXT | 소개는 선택이라 비우면 빈 문자열 (API 4장) |
| topic_code | VARCHAR(30) | |
| district_code | VARCHAR(20) NULL | **권역** 코드. 개설 때 서버가 장소 주소로 정한다. 비대면은 `NULL` |
| place_name | VARCHAR(100) NULL | 카카오맵에서 고른 장소명. 비대면은 `NULL` |
| place_address | VARCHAR(200) NULL | 비대면은 `NULL` |
| latitude, longitude | DECIMAL(9,6) NULL | 체크인 거리 계산 기준. 비대면은 `NULL` |
| meeting_url | VARCHAR(500) NULL | 비대면 회의 링크. 대면은 `NULL`. 참여자에게만 내준다 (API 4장) |
| meeting_service | VARCHAR(20) NULL | 회의 서비스 코드(`DISCORD`/`ZEP`. `ZOOM`은 PRD v0.43 전, `GOOGLE_MEET`은 v0.37 전에 만든 스터디에만 있다). 개설·링크 수정 때 링크의 호스트로 정해 저장한다(나중에 허용 호스트 설정이 바뀌어도 표시가 흔들리지 않게). 누구나 본다. 대면은 `NULL` |
| start_at | DATETIME(6) | 시작 시각 (UTC). 상시 공부방은 연 시각이다. 그래서 "시작한 스터디"를 보는 조건(신고 대상 검사 등)은 상시 공부방을 연 때부터 시작한 것으로 본다 (PRD 4.15) |
| duration_min | SMALLINT NULL | 진행 시간(분). 최대 720(12시간)이고 자정을 넘겨도 된다 (PRD 4.2 v0.36). 상시 공부방은 `NULL` (V31) |
| session_date | DATE | `start_at`의 **KST 날짜**. 종료 처리와 목록 조회에 쓴다. 일정을 수정하면(PRD 4.2, 주최자 혼자일 때만) 같은 트랜잭션에서 다시 계산한다. 상시 공부방은 연 날이다 |
| capacity | TINYINT NULL | 정원 (주최자 포함). 범위는 PRD 4.14(대면 2~6, 시간을 정한 비대면 2~10, 상한은 설정값). 상시 공부방은 `NULL`(정원 없음, V31) |
| min_attendance_rate | TINYINT NULL | 입장 기준: 최소 출석률(%). `NULL`이면 기준 없음. 비대면은 늘 `NULL`(PRD 4.2, v0.35) |
| status | VARCHAR(10) | `ACTIVE` / `ENDED` / `CANCELLED` (PRD 4.14) |
| cancel_reason | VARCHAR(20) NULL | `HOST_LEFT`(주최자만 남고 포기), `OPERATOR`(강제 종료, T-054) |
| judged_at | DATETIME(6) NULL | 출석 판정 완료 시각. 노쇼 후보 판정 작업의 멱등 표시. 비대면은 판정하지 않아 `NULL`로 남는다(작업이 `kind = 'OFFLINE'`만 본다) |
| voided_at | DATETIME(6) NULL | 주최자 미도착으로 **세션 무효** 처리한 시각 (PRD 4.6) |
| ended_at | DATETIME(6) NULL | 종료 처리 시각 |
| created_at, updated_at | DATETIME(6) | |

- "모집 중 / 마감"은 저장하지 않는다. `status='ACTIVE'`, 체크인 오픈 전(비대면은 끝나는 시각 전), 현재 참여자 수 < `capacity`로 **계산**한다 (ARCHITECTURE 4.2, PRD 4.14). 상시 공부방은 `ACTIVE`면 늘 모집 중이다.
- 인덱스
  - `(status, district_code, start_at)` 목록 탐색. 날짜 목록은 상시 공부방을 빼고(`duration_min IS NOT NULL`) 늘 `status = ACTIVE AND start_at > 현재`(비대면은 끝나는 시각 > 현재, 열려 있는 동안 보이게, PRD 4.14 v0.35)로 시작하고 지역은 권역 코드로 거른다 (API 4장). 진행 방식을 고르지 않으면 비대면을 함께 넣으려고 `kind = 'ONLINE' OR district_code IN (…)`로 묶는다(T-086). 이 OR 때문에 지역 조건은 인덱스 범위가 아니라 거르기로 쓰이지만, 시작 전 `ACTIVE` 스터디만 보므로 소규모(ARCHITECTURE 1장)에서는 충분하다. 느려지면 진행 방식별 두 질의의 합으로 나눈다 날짜 조건(`date`)도 `session_date` 대신 `start_at` 구간(그날 KST 0시 이상, 다음 날 0시 미만)으로 걸어 이 인덱스를 그대로 쓴다
  - 상시 공부방 목록(`GET /studies/always-open`)은 `status = 'ACTIVE' AND kind = 'ONLINE' AND duration_min IS NULL`을 읽고 최근 입장 인원(`study_member.last_entered_at`)으로 정렬한다. 상한 개수(설정값)까지라 따로 인덱스를 두지 않는다
  - `(host_id, status)` 주최 스터디 조회. 내 스터디 목록(`GET /me/studies`)은 `study_member (user_id, status)`에서 시작해 `study`로 조인한다
  - `(status, session_date)` 종료 처리 작업 (`ACTIVE`이고 `session_date`가 오늘(KST) 이전)
  - `(status, judged_at, start_at)` 출석 판정 작업
- `CHECK` (진행 방식, PLAN T-084): `kind = 'OFFLINE'`이면 `district_code`·장소 열이 모두 있고 `meeting_url`·`meeting_service`가 없다. `kind = 'ONLINE'`이면 그 반대다.
- `CHECK` (v0.35, V29 `ck_study_online_no_entry_criteria`): `kind = 'ONLINE'`이면 `min_attendance_rate IS NULL`. V29가 이전 비대면의 값을 비웠다.
- `CHECK`: `capacity BETWEEN 2 AND 6`은 쓰지 않는다. 상한이 설정값이라 DB 제약이 아니라 애플리케이션에서 검사한다 (PRD 4.14). 하한 2만 `CHECK (capacity >= 2)`로 둔다(`NULL`이면 통과).
- `CHECK` (v0.40, V31 `ck_study_always_open`): `duration_min`과 `capacity`는 함께 비거나 함께 차고, 비우는 것은 `kind = 'ONLINE'`뿐이다. 시간을 정한 비대면(v0.40 전에 만든 것과 v0.42부터 "시간 정해 열기"로 만든 것)은 둘 다 차 있다.

### `study_target_job`
| 컬럼 | 타입 | 설명 |
|---|---|---|
| study_id | BIGINT FK | |
| job_code | VARCHAR(30) | 희망 직군 **대분류** 코드 (세부 직무는 아직 받지 않는다. PRD 4.2). **행이 없으면 직군 무관**이다(`ANY` 같은 코드를 두지 않는다) |

- PK `(study_id, job_code)`. **참여 조건**이다: 행이 있으면 내 직군의 대분류가 그중 하나여야 신청할 수 있다 (PRD 4.4).

### `study_member`
| 컬럼 | 타입 | 설명 |
|---|---|---|
| id | BIGINT PK | |
| study_id | BIGINT FK | |
| user_id | BIGINT FK | |
| status | VARCHAR(10) | `ACTIVE` / `LEFT` / `KICKED`(비대면 주최자가 내보냄, PRD 4.13 v0.35) |
| joined_at | DATETIME(6) | 참여 확정 시각 |
| left_at | DATETIME(6) NULL | |
| cancel_type | VARCHAR(10) NULL | 나갈 때 판정: `EARLY`(사전) / `LATE`(직전). 기준 시간은 PRD 4.6. 비대면과 `KICKED`는 `NULL` |
| last_entered_at | DATETIME(6) NULL | 마지막으로 회의방 들어가기를 누른 시각 (PRD 4.15, V31). 상시 공부방의 최근 입장 인원 = `status = 'ACTIVE' AND last_entered_at >= 지금 - 설정 일수`인 행 수. 들어갈 때마다 쌓지 않고 마지막 시각만 둔다(개인정보를 적게). 대면은 늘 `NULL` |

- `UNIQUE (study_id, user_id)` (ADR-0004 이중 방어선). **주최자도 `study_member`에 `ACTIVE`로 들어간다.** 정원 계산과 채팅 권한을 한 규칙으로 처리하기 위해서다. 주최자 여부는 `study.host_id`로 판단한다.
- 나간 뒤 다시 신청하면 같은 행을 `ACTIVE`로 되돌린다 (재신청 허용, 확정). 나간 이력은 `attendance_event`에 남아 있다(대면만. 비대면은 남기지 않는다).
- `KICKED`는 되돌리지 않는다. 그 스터디의 참여 신청·대기를 막는 표시다(PRD 4.4). `left_at`에 내보낸 시각을 넣는다. 마이그레이션 V29가 상태 `CHECK`를 고쳤다.
- 인덱스 `(user_id, status)` 내 참여 스터디.

### `study_waiting`
| 컬럼 | 타입 | 설명 |
|---|---|---|
| study_id | BIGINT FK | |
| user_id | BIGINT FK | |
| created_at | DATETIME(6) | |

- PK `(study_id, user_id)`. 대기 취소는 **행 삭제**. 체크인이 열린 뒤의 행은 무효로 보고(조회·알림에서 걸러 냄) 스터디 종료·파투 처리 때 지운다 (PRD 4.14, PLAN X-16). 대기 순번은 없다.
- 자리가 났을 때 알림 대상은 이 테이블의 해당 스터디 행 중 **그 시점에 신청 자격(이용 제한·입장 기준·희망 직군)이 남은 사람**이다 (PRD 4.14, PLAN X-20). 자격을 잃은 사람의 행은 지우지 않는다.

### `host_transfer`
| 컬럼 | 타입 | 설명 |
|---|---|---|
| id | BIGINT PK | |
| study_id | BIGINT FK | |
| from_user_id, to_user_id | BIGINT FK | |
| created_at | DATETIME(6) | |

- 승계 이력(추가만). 같은 트랜잭션에서 `study.host_id`를 바꾼다 (ADR-0004). 파투와 시작 후 나가기에는 행을 만들지 않는다.
- 주최자가 나가면 그 `study_member` 행은 `LEFT`가 되고 `cancel_type`은 `NULL`이다(참여 취소가 아니라 주최 포기이며 `attendance_event`도 만들지 않는다, PLAN X-13).

## 5. 출석

### `checkin`
| 컬럼 | 타입 | 설명 |
|---|---|---|
| id | BIGINT PK | |
| study_id | BIGINT FK | |
| user_id | BIGINT FK | 주최자도 같은 테이블 |
| checked_in_at | DATETIME(6) | **서버 시각** |
| method | VARCHAR(12) | `LOCATION` / `CODE` / `ONLINE_HOST`(비대면 주최자: 코드 발급과 함께 체크인, PRD 4.6) |
| result | VARCHAR(10) | `ATTENDED` / `LATE` |
| distance_m | SMALLINT NULL | 판정 시 거리. `CODE`·`ONLINE_HOST`면 `NULL` |
| accuracy_m | SMALLINT NULL | 클라이언트가 보고한 GPS 정확도 |

- `UNIQUE (study_id, user_id)`로 멱등 (ARCHITECTURE 4.4). **원본 좌표는 저장하지 않고** 거리·정확도·방식만 남긴다 (PRD 8장).

### `checkin_code`
| 컬럼 | 타입 | 설명 |
|---|---|---|
| study_id | BIGINT PK FK | 스터디당 1개 |
| code | CHAR(6) | 일회용 코드 (6자리 숫자) |
| issued_at, expires_at | DATETIME(6) | `expires_at`은 체크인 마감 시각 |

- 주최자 체크인이 성공한 뒤에만 발급한다 (PRD 4.6). 재발급하면 같은 행을 덮어써 이전 코드는 무효가 된다. 입력 실패 횟수 제한(5회)은 서버 1대 가정으로 메모리에서 센다 (서버 증설 시 DB·외부 저장소로 이동, ADR-0005).

### `attendance_event` (추가만, 수정·삭제 없음)
| 컬럼 | 타입 | 설명 |
|---|---|---|
| id | BIGINT PK | |
| study_id | BIGINT FK | |
| user_id | BIGINT FK | 대상 참여자 (주최자의 불참은 `host_penalty_event`) |
| type | VARCHAR(20) | 아래 표 |
| occurred_at | DATETIME(6) | |
| note | VARCHAR(200) NULL | 운영자 정정 사유 등 |

| type | 의미 | 지표 반영 (PRD 4.7) |
|---|---|---|
| `ATTENDED` | 출석 | 분자·분모 |
| `LATE` | 지각 | 분자에 0.5, 분모에 1 |
| `NO_SHOW_CANDIDATE` | 노쇼 후보 (통지, 이의 기간 시작) | 반영 안 함 |
| `NO_SHOW` | 노쇼 확정 | 분모 |
| `NO_SHOW_CLEARED` | 이의 인정으로 노쇼·지각 판정 취소 | 직전 판정을 무효화 |
| `EARLY_CANCEL` | 사전 취소 | 분모 제외 |
| `LATE_CANCEL` | 직전 취소 | 분모 |
| `VOIDED` | 주최자 귀책(세션 무효, 주최자 포기)·파투로 진행 안 됨 | 분모 제외 |
| `EXCLUDED` | 출석을 세지 않는 스터디의 판정을 덮는 정정 (v0.35 전 비대면, ARCHITECTURE 4.5) | 분모 제외, 창도 차지하지 않음 |

- **현재 판정은 (study_id, user_id)의 가장 최근 이벤트**다. 이의 인정 시 정정 이벤트를 **추가**한다 (ARCHITECTURE 4.5).
- 판정 작업을 재실행해도 중복이 생기지 않게 **`UNIQUE (study_id, user_id, verdict_key)`**를 둔다 (PLAN X-9, 마이그레이션 V7). `verdict_key`는 `type`이 `ATTENDED`·`LATE`·`NO_SHOW_CANDIDATE`·`NO_SHOW`·`VOIDED`·`EXCLUDED`(V29에서 생성식에 더함)일 때만 그 값을 갖고, 그 밖(`NO_SHOW_CLEARED`, `EARLY_CANCEL`, `LATE_CANCEL`)은 `NULL`인 **생성 컬럼**이다. MySQL은 부분 유일 인덱스가 없어, `NULL`은 중복을 허용하는 유일 키의 성질을 쓴다. 그래서 나가기→재신청→재나가기의 취소 이벤트는 여러 번 쌓이고, 정정(`NO_SHOW_CLEARED`)은 `appeal` 쪽에서 1회를 보장한다 (이의는 판정당 1회). 취소 이벤트의 중복 방지는 `study` 락으로 충분하다.
- `EARLY_CANCEL`·`LATE_CANCEL`은 나가기(T-018)가 `study_member.cancel_type`과 같은 트랜잭션에서 기록한다. 테이블은 `trust` 모듈 소속이고 `study`는 `trust.service`로만 기록한다.
- 인덱스 `(user_id, occurred_at)` 최근 N회 집계.
- **v0.35 정리 (V29)**: 마이그레이션이 `kind = 'ONLINE'`인 스터디에 이벤트가 있는 `(study_id, user_id)`마다 `EXCLUDED`를 한 건 추가한다(`occurred_at`은 마이그레이션 시각, 이미 있으면 건너뜀). 집계는 시작할 때 다시 맞춘다(ARCHITECTURE 4.5).

### `appeal`
| 컬럼 | 타입 | 설명 |
|---|---|---|
| id | BIGINT PK | |
| attendance_event_id | BIGINT FK UNIQUE | 대상 판정. 판정당 이의 1건 |
| study_id, user_id | BIGINT FK | |
| reason | VARCHAR(500) | |
| evidence_url | VARCHAR(500) NULL | 증빙 (MVP는 텍스트만 받고 이 컬럼은 비워 둔다, 파일 업로드는 후속) |
| status | VARCHAR(10) | `OPEN` / `ACCEPTED` / `REJECTED` |
| decided_by | BIGINT NULL FK(user) | 운영자 |
| due_at | DATETIME(6) | 이의 기간 마감 (PRD 4.9) |
| created_at, decided_at | DATETIME(6) | |

- **대상 판정 (T-034)**: `NO_SHOW_CANDIDATE`와 `LATE` 이벤트만 이의를 낼 수 있다. 노쇼 확정(`NO_SHOW`)은 이의 기간이 끝난 뒤에만 생기므로 대상이 아니다. 신청 시점에 그 이벤트가 (스터디, 사용자)의 **현재 판정**이어야 한다(정정·확정 이벤트가 뒤따르면 신청할 수 없다).
- **운영자 결정 (T-056)**: 결정은 이의 행을 잠그고 `OPEN`일 때 한 번만 한다(이미 결정됐거나 대상 판정이 더는 현재 판정이 아니면 `APPEAL_CLOSED`). `decided_by`, `decided_at`을 기록하고 사유(`note`)는 감사 로그(`APPEAL_DECIDE`)·정정 이벤트의 `note`·신청자 알림(`APPEAL_RESULT`)에 남긴다.
  - **인정**: `NO_SHOW_CLEARED`를 추가하고, 대상이 `LATE`였으면 이어서 `ATTENDED` 정정 이벤트를 추가한다(X-12). 집계를 다시 만들고, 정정된 판정이 난 시각 이후에 시작된 자동 제한·정지 중 정정된 기록으로는 그 단계에 이르지 않는 것을 해제한다(`revoked_at`, 감사 로그 `SANCTION_REVOKE`). 제한을 먼저, 그다음 정지를 본다.
  - **기각**: 대상이 `NO_SHOW_CANDIDATE`면 이의 기간을 기다리지 않고 바로 `NO_SHOW`를 추가하고 참여자 제재를 판정한다(T-035a와 같은 서비스). 대상이 `LATE`면 판정이 그대로 유지된다.
- **운영자 개별 정정 (T-057, X-7)**: 이의 없이 운영자가 현재 판정이 `NO_SHOW_CANDIDATE`·`LATE`·`NO_SHOW`인 이벤트를 바로잡는다. 이의 인정과 같은 정정 이벤트를 남긴다(`NO_SHOW_CLEARED`, 출석으로 정정하면 이어서 `ATTENDED`). 사유(`note`, 200자)를 이벤트·감사 로그(`ATTENDANCE_CORRECT`)에 남긴다. 이미 정정됐거나 그 밖의 종류이거나 열린 이의가 있으면 거부한다(이의는 이의 결정으로 처리).
- **반복 기각 제한 (T-058, D-11)**: 신청 때 그 사용자의 최근 90일(`appeal-reject-window-days`) 기각 결정이 3회(`appeal-reject-limit`) 이상이면 가장 최근 기각 결정 시각 + 30일(`appeal-restrict-days`) 동안 `APPEAL_RESTRICTED`로 거부한다. 별도 테이블 없이 `appeal.decided_at`과 `status=REJECTED`로 계산한다.
- **기한**: `due_at` = 대상 이벤트의 `occurred_at` + `everystudy.attendance.appeal-window-hours`(PRD 4.9). 정각까지는 받고 1초라도 넘으면 `APPEAL_CLOSED`. 노쇼 후보 통지의 만료와 같은 기준이다.
- 소속 모듈은 `attendance`다(ARCHITECTURE 3장). 주최자 1차 의견(`host_opinion`)과 주최자의 스터디별 이의 조회는 없앴다(PRD 4.9 v0.31, T-098, 마이그레이션 `V27`이 컬럼을 지운다). 주최자는 판정의 책임자가 아니고, 운영자가 필요하면 따로 묻는다.
## 6. 신뢰 지표와 제재

### `user_trust_summary` (캐시)
| 컬럼 | 타입 | 설명 |
|---|---|---|
| user_id | BIGINT PK | |
| counted | SMALLINT | 집계 대상 세션 수 (최근 N회) |
| attended, late, no_show, late_cancel | SMALLINT | |
| rate | DECIMAL(5,2) NULL | 출석률. 지각은 출석 0.5회로 계산한다(PRD 4.7). 신규 조건이면 `NULL` |
| recalculated_at | DATETIME(6) | |

- 원본은 `attendance_event`다. 이벤트가 쌓일 때 갱신하고, 정책이 바뀌면 전체 재계산한다 (PRD 4.7).
- **집계 규칙 (T-032, X-12)**: 세션마다 현재 판정(가장 최근 이벤트, 발생 시각이 같으면 나중에 쌓인 것) 하나만 본다. 분모에 드는 판정(`ATTENDED`, `LATE`, `NO_SHOW`, `LATE_CANCEL`) 중 **판정 발생 시각이 가장 최근인 10회**(`everystudy.trust.recent-sessions`)가 `counted`다. 노쇼 후보·`NO_SHOW_CLEARED`·사전 취소·세션 무효는 세지 않고 창도 차지하지 않는다. 지각 이의가 인정되면 `NO_SHOW_CLEARED`와 함께 `ATTENDED` 정정 이벤트를 추가해 출석으로 센다(X-12, T-056). `counted`가 신규 기준 미만이면 `rate`는 `NULL`이다.
- 갱신은 이벤트를 남기는 같은 트랜잭션에서 그 사용자의 집계를 이벤트로 다시 만드는 방식이다(`trust.service.TrustSummaryService`). 같은 계산으로 전체 재계산(`recalculateAll`)도 하므로 두 결과가 같다. 같은 사용자의 이벤트가 동시에 두 트랜잭션에서 쌓이면 나중에 커밋한 쪽이 이른 쪽의 이벤트를 못 본 채 덮어쓸 수 있으니, 이상이 보이면 전체 재계산으로 바로잡는다(MVP). 신규 여부는 `counted`가 기준 미만인지로 판단한다. **행이 없으면(출석 기록이 아직 없으면) 신규**다. `rate`가 `NULL`이어도 신규로 본다.

### `host_penalty_event`
| 컬럼 | 타입 | 설명 |
|---|---|---|
| id | BIGINT PK | |
| host_id | BIGINT FK | |
| study_id | BIGINT FK | |
| points | TINYINT | 감점 (값은 PRD 4.13B) |
| reason | VARCHAR(20) | `LEFT_WITHIN_WINDOW`(3시간 이내 이탈) / `ABSENT`(미도착) |
| occurred_at | DATETIME(6) | |

- `UNIQUE (study_id, host_id, reason)`로 중복 부과를 막는다. `LEFT_WITHIN_WINDOW`는 승계로 이어지는(남은 참여자가 있는) 이탈일 때만 만든다. 롤링 기간 합계는 **조회 시 계산**한다 (ARCHITECTURE 4.5). 표시용 "주최 N회 중 직전 이탈 N회"는 `study`와 이 테이블로 센다.

### `user_sanction`
| 컬럼 | 타입 | 설명 |
|---|---|---|
| id | BIGINT PK | |
| user_id | BIGINT FK | |
| kind | VARCHAR(20) | `JOIN_RESTRICT`(참여 신청 제한) / `SUSPEND`(이용 정지) / `HOST_RESTRICT`(개설 제한) |
| source | VARCHAR(10) | `AUTO` / `OPERATOR` |
| reason | VARCHAR(200) | |
| starts_at, ends_at | DATETIME(6) | 기간은 PRD 4.8, 4.13C |
| revoked_at | DATETIME(6) NULL | 운영자 해제 |
| created_by | BIGINT NULL FK(user) | 수동 조치자 |
| review_required | BOOLEAN | 운영자 검토 대상이면 `TRUE`(기본 `FALSE`). 주최자 합계가 검토 단계(PRD 4.13C)에 이른 개설 제한에만 켠다. 조회·검토 처리는 T-055 |

- 신청·개설 시점에 `starts_at <= now < ends_at AND revoked_at IS NULL`인 행이 있는지 검사한다. 참여 신청을 막는 것은 `JOIN_RESTRICT`와 `SUSPEND`이고, 여럿이면 가장 늦은 `ends_at`을 `USER_RESTRICTED`의 `until`로 준다. 경고 단계는 제재가 아니라 알림이므로 행을 만들지 않는다.
- **자동 부여(T-035a)**: 노쇼 확정과 지각 기록 때 같은 트랜잭션에서 단계를 판정한다 (PRD 4.8). `source=AUTO`이고 `created_by`는 `NULL`, `reason`은 단계 이름 수준의 짧은 문구다. 같은 단계는 중복해서 만들지 않는다: 해제되지 않은 자동 `JOIN_RESTRICT`가 있으면 제한을 다시 걸지 않고, 유효한 `SUSPEND`가 있으면 정지를 다시 걸지 않는다. "재발"은 해제되지 않은 자동 `JOIN_RESTRICT` 중 가장 늦은 `starts_at` 이후 확정된 노쇼·지각으로 센다 (PLAN D-15).
- **주최자 개설 제한(T-035b)**: 감점이 기록되는 같은 트랜잭션에서 90일 롤링 합계로 판정한다(`HostPenaltyRecorder`). 합계가 경고 단계면 행 없이 `HOST_WARNING` 알림만, 개설 제한 단계면 `HOST_RESTRICT`, 검토 단계면 더 긴 `HOST_RESTRICT`에 `review_required=TRUE`. 이미 더 늦게 끝나는 유효한 개설 제한이 있으면 다시 걸지 않는다. 개설은 `HOST_RESTRICT`와 `SUSPEND`가 막고 `JOIN_RESTRICT`는 막지 않는다.
- **운영자 조치 (T-055)**: 수동 이용 정지는 `kind=SUSPEND`, `source=OPERATOR`, `created_by`=운영자, `reason`=운영자가 적은 사유, 기간은 1~365일이다. 제재 해제(자동·수동)는 `revoked_at`을 채우는 것이고 바로 효력이 없어진다. 이미 해제된 제재를 다시 해제해도 같다. 운영자 검토 대상은 `review_required=TRUE`인 제재이고 `GET /admin/sanctions?reviewRequired=true`로 본다. 이용 정지는 참여 신청과 스터디 개설을 막는다(PRD 4.8, T-035a).
- 인덱스 `(user_id, kind, ends_at)`.

## 7. 알림

### `notification` (알림 센터, 화면 12)
| 컬럼 | 타입 | 설명 |
|---|---|---|
| id | BIGINT PK | |
| user_id | BIGINT FK | |
| type | VARCHAR(30) | `STUDY_CANCELLED`, `HOST_ASSIGNED`, `WAITING_OPENED`, `CHECKIN_OPEN`, `NO_SHOW_NOTICE`, `SANCTION_WARNING`, `SANCTION_APPLIED`, `HOST_WARNING`, `CHECKIN_REMINDER_DAY`, `CHECKIN_REMINDER_HOUR`, `CHAT_MESSAGE`, `APPEAL_RESULT`, `STUDY_OPENED`(비대면 시작), `KICKED`(내보내짐) (뒤의 둘은 v0.35, V29). 종류를 더하면 `CHECK`도 고친다 |
| study_id | BIGINT NULL FK | 연결 대상 |
| title | VARCHAR(100) | 중복을 견디는 문장 (ADR-0005) |
| body | VARCHAR(300) | 같음 |
| dedupe_key | VARCHAR(100) UNIQUE | 예: `CHECKIN_OPEN:{studyId}:{userId}`. 같은 키로 두 번 기록하면 한 건만 남는다(알림·아웃박스 모두) |
| visible_at | DATETIME(6) | 알림 센터에 보이기 시작하는 시각 = 발송 예정 시각. 바로 보내는 알림은 기록 시각 (PLAN X-10) |
| read_at | DATETIME(6) NULL | |
| created_at | DATETIME(6) | |

- 알림 센터는 `visible_at <= now`인 건만 `visible_at DESC, id DESC`로 보여 준다. 아직 보이지 않는 예약 알림은 읽음 처리도 할 수 없다(`404`). 인덱스 `(user_id, visible_at, id)`.
- 알림과 아웃박스는 변경을 일으킨 쪽 트랜잭션에서 `notification` 공개 서비스로 함께 기록한다 (ARCHITECTURE 3장). 중복 확인 뒤 기록하므로 같은 키를 동시에 기록하는 쪽은 키의 대상(예: `study` 행)을 잠근다.

### `notification_outbox` (ADR-0005)
채널별로 한 행이다.

| 컬럼 | 타입 | 설명 |
|---|---|---|
| id | BIGINT PK | |
| notification_id | BIGINT FK | |
| channel | VARCHAR(10) | `PUSH` / `EMAIL` |
| dedupe_key | VARCHAR(100) UNIQUE | 알림의 키에 `:{채널}`을 붙인 값. 예: `CHECKIN_OPEN:{studyId}:{userId}:PUSH` |
| status | VARCHAR(10) | `PENDING` / `SENT` / `FAILED` / `CANCELLED` / `SKIPPED`(수신 설정이 꺼져 있어 보내지 않음, PLAN D-6) |
| scheduled_at | DATETIME(6) | 예정 발송 시각 (일정 알림은 미리 기록). 알림의 `visible_at`과 같다 |
| attempts | TINYINT | 처음 0 |
| next_attempt_at | DATETIME(6) | 백오프. 처음은 `scheduled_at` |
| expires_at | DATETIME(6) | 유효 기한(`scheduled_at` 이상). 이 시각이 지난 `PENDING` 건은 발송하지 않고 `CANCELLED`로 바꾼다 (서버 중단 후 늦은 알림 방지, ARCHITECTURE 4.6) |
| last_error | VARCHAR(300) NULL | |
| sent_at | DATETIME(6) NULL | |
| created_at | DATETIME(6) | |

- 워커는 `status='PENDING' AND next_attempt_at <= now`를 한 번에 상한 건수만큼 읽는다. 인덱스 `(status, next_attempt_at)`.
- **일정 알림 취소(T-040)**: 참여자가 나가거나 스터디가 취소되면 미발송 일정 알림(`CHECKIN_REMINDER_DAY`·`_HOUR`·`CHECKIN_OPEN`)을 취소한다. 예정 시각이 아직 오지 않아 알림 센터에 보이지 않는 `PENDING` 행은 알림과 함께 **삭제**해 같은 키로 다시 예약할 수 있게 하고, 예정 시각이 지났지만 아직 안 나간 `PENDING` 행은 `CANCELLED`로 바꾼다. 이미 보낸 알림은 남긴다. 주최자 혼자일 때 일정을 수정하면 주최자 몫을 같은 방식으로 지우고 새로 만든다 (ARCHITECTURE 4.6).
- **일정 알림 유효 기한(PLAN D-18)**: 하루 전 알림은 1시간 전 알림 시각까지, 1시간 전 알림은 체크인 오픈까지, 체크인 오픈 알림은 체크인 마감까지다.
- 수신 설정은 발송 시점에 읽는다. 꺼져 있으면 보내지 않고 `SKIPPED`로 바꾼다(취소와 구분). 이미 `SKIPPED`가 된 건은 설정을 다시 켜도 보내지 않는다. 알림 센터의 알림(`notification`)은 채널 설정과 무관하게 남는다.

### `notification_setting`
PK `(user_id, channel)`, `enabled BOOLEAN`, `updated_at DATETIME(6)`. 행이 없으면 기본값(켜짐, 제안). 채널은 `PUSH`/`EMAIL`.

### `push_subscription`
| 컬럼 | 타입 | 설명 |
|---|---|---|
| id | BIGINT PK | |
| user_id | BIGINT FK | |
| endpoint_hash | CHAR(64) UNIQUE | 엔드포인트 URL의 해시 (URL이 길어 유일 제약용) |
| endpoint | TEXT | |
| p256dh, auth | VARCHAR(200) | 웹 푸시 키 |
| created_at | DATETIME(6) | |

- 푸시 서비스가 만료·삭제로 응답한 구독은 행을 지운다 (ADR-0005).

## 8. 채팅

### `chat_room`
| 컬럼 | 타입 | 설명 |
|---|---|---|
| id | BIGINT PK | |
| study_id | BIGINT UNIQUE FK | 스터디 생성 시 같은 트랜잭션에서 함께 만든다 (PRD 4.12). `chat` 모듈이 개설 이벤트를 받아 만든다 (PLAN X-8) |
| status | VARCHAR(10) | `OPEN` / `CLOSED` |
| closed_at | DATETIME(6) NULL | |
| purge_after | DATETIME(6) NULL | 이 시각 이후 메시지 영구 삭제 (보관 기간은 PRD 4.14) |
| purged_at | DATETIME(6) NULL | 삭제 완료 표시 (재실행해도 결과가 같게) |
| created_at | DATETIME(6) | |

### `chat_message`
| 컬럼 | 타입 | 설명 |
|---|---|---|
| id | BIGINT PK | 커서 페이징 기준 |
| room_id | BIGINT FK | |
| sender_id | BIGINT NULL FK | 시스템 메시지는 `NULL` |
| kind | VARCHAR(10) | `TEXT` / `SYSTEM` (입장·나감·새 주최자 안내) |
| content | VARCHAR(1000) | 참여자가 보낸 `TEXT`는 앞뒤 공백을 자르고 1자 이상이어야 한다 (T-047) |
| deleted_at | DATETIME(6) NULL | 운영자 삭제 (내용은 비운다) |
| created_at | DATETIME(6) | |

- 방을 닫을 때(스터디가 끝나는 시각이 지나 닫기 작업이 닫을 때(T-108), 또는 `StudyEnded`·`StudyCancelled`) `status=CLOSED`, `closed_at`, `purge_after = closed_at + 보관 기간`을 같은 트랜잭션에서 기록하고, 이미 닫힌 방은 그대로 둔다. 삭제 작업은 방 하나에서 한 번에 상한 건수만 지우고, 메시지가 없어지면 공지·읽음 위치도 지운 뒤 `purged_at`을 남긴다 (T-049).
- 비대면 상시 공부방은 끝이 없어 방이 열려 있는 동안에도 **보낸 지 보관 기간(PRD 4.15, 설정 `everystudy.chat.always-open-retention`)이 지난 메시지**를 같은 삭제 작업이 방마다 상한 건수씩 지운다. 공지·읽음 위치는 그대로 둔다. 읽음 위치는 메시지 `id`라 앞쪽 메시지가 지워져도 안 읽은 수 계산이 맞다.
- 인덱스 `(room_id, id)`. 이전 대화 조회는 `id < before`를 최근 순으로 읽는다. 삭제 작업은 `chat_room.purge_after <= now AND purged_at IS NULL`인 방의 메시지를 상한 건수씩 지운다.

### `chat_notice`
`room_id` PK, `content VARCHAR(500)`, `updated_by`, `updated_at`. 방당 공지 1건 (PRD 4.12). 공지를 지우는 기능은 없고 고쳐 쓰기만 한다 (T-046).

### `chat_read_state`
PK `(room_id, user_id)`, `last_read_message_id BIGINT`. "읽지 않음" 개수는 `id > last_read_message_id`로 세되, 지워진 메시지·내가 보낸 메시지·내가 차단한 사람의 메시지는 빼고 시스템 메시지는 센다 (T-046). 읽음 위치는 올리기만 하고(`GREATEST`) 방의 마지막 메시지 번호를 넘지 않게 맞춘다. 행이 없으면 0이다.

## 9. 신고와 운영

### `report`
| 컬럼 | 타입 | 설명 |
|---|---|---|
| id | BIGINT PK | |
| reporter_id | BIGINT FK | |
| target_type | VARCHAR(10) | `STUDY` / `USER` / `MESSAGE` |
| target_id | BIGINT | |
| reason | VARCHAR(30) | 고정 분류 6종(PLAN D-4): `SPAM_AD`(광고·홍보), `ABUSE`(욕설·비방), `INAPPROPRIATE_RECRUIT`(부적절한 모집), `HARASSMENT`(괴롭힘·성적 불쾌감), `FRAUD`(사기·위장), `OTHER`(기타, `detail` 필수) |
| detail | VARCHAR(500) NULL | |
| status | VARCHAR(10) | `OPEN` / `DISMISSED` / `RESOLVED` |
| handled_by | BIGINT NULL FK | |
| handle_note | VARCHAR(300) NULL | 사유 (PRD 4.11 조치 1) |
| created_at, handled_at | DATETIME(6) | |

- **접수 규칙 (T-053)**: 소속 모듈은 `chat`이다. 같은 신고자가 같은 대상에 `OPEN` 신고가 있으면 거부한다(`ALREADY_REPORTED`, 처리된 뒤에는 다시 신고할 수 있다). 메시지 신고는 그 방의 `ACTIVE` 참여자만 하고, 내 메시지·시스템 메시지·지워진 메시지는 신고할 수 없다. 사용자 신고는 자기 자신을 못 하고, 이미 시작한 스터디에 함께 참여했던 사람만 한다(`study_member`가 둘 다 있고 `start_at`이 지났으며, 각자 지금 `ACTIVE`이거나 `left_at`이 `start_at` 이후. PRD 4.11 v0.31, T-099). **비대면은 `study_member`가 둘 다 있고 `start_at`이 지났으면 상태(`LEFT`·`KICKED` 포함)와 나간 시각을 보지 않는다**(PRD 4.11 v0.35. 다시 참여하면 `left_at`이 덮여 함께 있던 시간을 정확히 알 수 없고, 방해한 뒤 나가는 경우를 막는다). 운영자는 `OPEN` 신고만 한 번 반려(`DISMISSED`)하거나 처리 완료(`RESOLVED`)하고, 처리 완료는 표시일 뿐 실제 조치(강제 종료·메시지 삭제·이용 정지)는 각 운영자 API로 따로 한다.
- **강제 종료 (T-054)**: 운영자 강제 종료는 `study`를 `CANCELLED`(`cancel_reason=OPERATOR`)로 바꾸고 대기 행을 지우며 참여자·대기자에게 `STUDY_CANCELLED` 알림을 보낸다. 참여자의 `VOIDED`는 여기서 남기지 않고 체크인 마감 뒤 판정 작업(T-031)이 남긴다. 예약 알림 취소와 채팅방 폐쇄는 `StudyCancelled`를 받은 쪽이 한다. 이미 운영자가 강제 종료한 스터디에 다시 부르면 아무것도 하지 않는다.
- 메시지 신고 시점에 내용 사본을 남기지는 않는다. 보관 기간 안에 처리한다 (PRD 4.14 "신고 대응용 보관"). 인덱스 `(status, created_at)`.

### `feedback` (PLAN T-134, PRD 4.10 v0.39)
| 컬럼 | 타입 | 설명 |
|---|---|---|
| id | BIGINT PK | |
| user_id | BIGINT FK | 보낸 회원 |
| content | VARCHAR(1000) | 의견 내용. 앞뒤 공백을 지우고 줄바꿈을 `\n`으로 맞춰 저장한다 |
| created_at | DATETIME(6) | |

- 소속 모듈은 `feedback`이다. 회원이 최근 24시간에 남긴 행이 `everystudy.feedback.daily-limit`(5)개면 거부한다(`429 RATE_LIMITED`). 그래서 인덱스 `(user_id, created_at)`.
- 바꾸거나 지우지 않는다. 탈퇴해도 행은 둔다(회원 번호와 내용뿐이고 서비스 개선 기록이다). 내용에 개인정보가 있을 수 있어 로그에 남기지 않는다.
- 저장이 커밋되면 운영자에게 디스코드로 알린다(ARCHITECTURE 3장 `AFTER_COMMIT`). 알림이 빠져도 행은 남는다.

### `block`
PK `(blocker_id, blocked_id)`, `created_at`. 채팅 메시지 숨김용 최소 기능 (PRD 4.12). 소속 모듈은 `chat`이고 차단·해제는 멱등이다 (T-046).

### `audit_log`
| 컬럼 | 타입 | 설명 |
|---|---|---|
| id | BIGINT PK | |
| actor_id | BIGINT FK | 운영자 또는 시스템(`NULL`) |
| action | VARCHAR(40) | 예: `REPORT_DISMISS`, `STUDY_FORCE_END`, `MESSAGE_DELETE`, `SANCTION_GRANT`, `SANCTION_REVOKE`, `APPEAL_DECIDE`, `ATTENDANCE_CORRECT` |
| target_type, target_id | VARCHAR, BIGINT | |
| detail | JSON NULL | 변경 전후 값 |
| created_at | DATETIME(6) | |

- 채팅 메시지 삭제(`MESSAGE_DELETE`)는 행을 남기고 `content`를 빈 문자열로 만들며 `deleted_at`을 채운다. 감사 로그에는 메시지 내용을 남기지 않는다(방·보낸 사람·사유만).
- 추가만 한다. 자동 감점·제재·판정 확정과 운영자 조치는 모두 여기에 남긴다 (PRD 4.6·4.11·8장, PLAN D-17). 주최자는 출석을 바꿀 수 없으므로 주최자 행위는 없다.
- `action`은 코드의 `AuditAction` 이름이고 `CHECK`를 두지 않는다(종류가 늘 때마다 마이그레이션을 만들지 않으려고). `detail`에는 개인정보·토큰을 넣지 않는다. 기록은 `common.audit.AuditLogger`(공개 서비스)가 호출한 트랜잭션 안에서만 한다. 조회·권한은 T-052.
- 인덱스: `(target_type, target_id, id)`, `(actor_id, id)`.

## 10. 스케줄러가 읽는 조건 (ADR-0005)

작업은 "시각이 지났고 아직 처리되지 않은 건"을 조회한다. 인덱스는 위 표에 있다.

| 작업 | 대상 조건 |
|---|---|
| 알림 워커 | `notification_outbox.status='PENDING' AND next_attempt_at <= now`. `expires_at < now`인 건은 발송하지 않고 취소 |
| 출석 판정 (주최자 미도착 무효 + 노쇼 후보, PLAN X-30) | `study.kind = 'OFFLINE' AND study.judged_at IS NULL AND start_at + (체크인 마감) < now`(상태 무관, 비대면은 대상 아님 v0.35). 파투면 참여자 `VOIDED`, 주최자 `checkin`이 없으면 `voided_at` 기록과 참여자 `VOIDED`, 있으면 미체크인 참여자 `NO_SHOW_CANDIDATE`. 끝나면 `judged_at` 기록 |
| 이의 기간 경과 확정 | `NO_SHOW_CANDIDATE`이고 이의 없는 채 기간 경과 |
| 스터디 종료 처리 | `study.status='ACTIVE' AND session_date < 오늘(KST) AND start_at + duration_min분 <= 지금` (세션 날짜 다음날 00:00, 자정을 넘겨 진행 중이면 끝나는 시각 뒤). 상시 공부방은 `duration_min`이 `NULL`이라 대상이 아니다 |
| 채팅 보관 만료 삭제 | `chat_room.purge_after <= now AND purged_at IS NULL` |
| 상시 공부방 채팅 정리 | `chat_room.status = 'OPEN'`이고 스터디가 상시 공부방인 방의 `chat_message.created_at < now - 보관 기간` (PRD 4.15) |
| 토큰 정리 | `refresh_token.expires_at < now` |
| 하루 활동 기록 정리 | `user_activity_day.activity_date < 오늘(KST) - 보관 일수` |

## 11. 결정 현황

**확정 (2026-11-13)**: 닉네임 중복 불허, 나갔다가 재신청 허용(같은 행 재활성화, 직전 취소 기록은 이벤트에 남음), 이의 증빙은 텍스트만, 만료 리프레시 토큰 정리, 참여자가 있으면 일정·장소 수정 불가, 스터디 숨김 없음.

**구현하며 정할 항목**
1. ~~신고 사유 분류 목록~~ 결정됨 (PLAN D-4: 6종)
2. ~~수신 설정으로 건너뛴 알림의 상태 표기~~ 결정됨 (PLAN D-6: `SKIPPED` 추가)
3. ~~일회용 코드 자릿수와 수명~~ 결정됨 (PLAN D-7: 6자리 숫자, 체크인 마감까지, 5회 실패 시 입력 불가)
