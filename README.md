<div align="center">

<img src="docs/brand/mark/mark.svg" width="72" alt="모두의 스터디 로고">

# 모두의 스터디

**혼자 하던 공부, 이제 같이 해요**

취업 준비생이 내 지역에서, 또는 온라인으로 함께 공부할 사람을 만나는 스터디 매칭 서비스

[**every-study.kr 바로 가기**](https://every-study.kr)

</div>

![스터디 목록 화면](docs/images/readme/list-desktop.png)

## 왜 만들었나

스터디는 약속한 사람이 오지 않으면 무너집니다. 모두의 스터디는 사람이 사람을 평가하는 대신 **출석 기록만으로 만든 출석률**을 보여 주어, 모임이 약속대로 열리게 합니다.

## 서비스 화면

|                        스터디 찾기                        |                         스터디 상세                         |                     소셜 로그인                      |
| :-------------------------------------------------------: | :---------------------------------------------------------: | :--------------------------------------------------: |
| <img src="docs/images/readme/list-mobile.png" width="260" alt="모바일 스터디 목록"> | <img src="docs/images/readme/detail-mobile.png" width="260" alt="모바일 스터디 상세"> | <img src="docs/images/readme/login-mobile.png" width="260" alt="모바일 로그인"> |
|       날짜·지역·주제·직군으로 거르고 바로 참여한다        |          소개와 참여 조건을 보고 링크로 공유한다          |            카카오·구글 계정으로 시작한다             |

## 주요 기능

| 기능                 | 설명                                                                                               |
| -------------------- | -------------------------------------------------------------------------------------------------- |
| **대면 스터디**      | 장소와 시간을 정해 모이고, 현장에서 위치나 일회용 코드로 출석을 체크한다                           |
| **비대면 스터디**    | 디스코드·ZEP 링크로 만난다. 늘 열려 있는 상시 공부방과 시간을 정한 모임 중에 고른다                |
| **출석률**           | 대면 출석 기록으로 계산한다. 주최자는 최소 출석률을 참여 조건으로 걸 수 있다                       |
| **선착순 참여·대기** | 승인 없이 바로 확정되고, 정원이 차면 대기했다가 자리가 날 때 알림을 받는다                         |
| **채팅·알림**        | 스터디마다 실시간 채팅방이 열리고, 일정과 상태 변화를 알림 센터로 알려 준다                        |
| **신고·이의 신청**   | 잘못된 출석 판정에는 이의를 신청할 수 있고, 운영자가 확인해 기록을 바로잡는다                      |

전체 기능과 정책은 [PRD](docs/PRD.md)에 있습니다.

## 아키텍처

### 시스템 구성

```mermaid
flowchart LR
    user["브라우저<br/>모바일 웹"]
    oauth["카카오 · 구글<br/>OAuth2"]
    map["카카오맵"]
    grafana["Grafana Cloud"]

    subgraph ec2["AWS EC2 1대 · Docker Compose"]
        caddy["Caddy<br/>HTTPS · 역프록시"]
        front["Next.js<br/>프론트엔드"]
        back["Spring Boot<br/>모듈러 모놀리스"]
        db[("MySQL 8.4")]
        alloy["Grafana Alloy<br/>지표 · 로그 수집"]
    end

    user -->|"HTTPS · WebSocket"| caddy
    user -->|"장소 검색"| map
    caddy -->|"every-study.kr"| front
    caddy -->|"api.every-study.kr"| back
    back --> db
    back -->|"로그인"| oauth
    alloy -->|"지표 읽기"| back
    alloy --> grafana
```

### 배포

```mermaid
flowchart LR
    merge["main 병합"] --> plan["바뀐 경로만<br/>배포 대상으로"]
    plan --> build["GitHub Actions<br/>Arm 이미지 빌드"]
    build --> ecr["AWS ECR"]
    ecr --> ssm["AWS SSM<br/>서버에 배포 지시"]
    ssm --> check{"상태 확인"}
    check -->|"성공"| done["배포 완료"]
    check -->|"실패"| rollback["이전 이미지로<br/>되돌림"]
```

배포에 SSH를 쓰지 않고, 저장해 둔 AWS 키 대신 GitHub OIDC(OpenID Connect)로 배포 역할을 빌려 씁니다.

### 설계에서 신경 쓴 점

- **정원 동시성**: 참여·취소·정원 변경을 스터디 행 락(`SELECT … FOR UPDATE`)으로 직렬화해, 신청이 몰려도 정원을 넘지 않는다. ([ADR-0004](docs/adr/0004-concurrency-and-consistency.md))
- **알림 유실 방지**: 비즈니스 변경과 알림을 한 트랜잭션에 기록하는 트랜잭션 아웃박스를 쓴다. ([ADR-0005](docs/adr/0005-realtime-notification-scheduling.md))
- **모듈 경계**: 배포 단위는 하나로 두되 기능별 모듈로 나누고, 의존 규칙을 ArchUnit 테스트로 강제한다. ([ADR-0003](docs/adr/0003-modular-monolith.md))
- **다시 계산할 수 있는 출석률**: 출석은 이벤트로 추가만 하고 고치지 않아, 정책이 바뀌거나 이의가 인정되면 다시 계산한다. ([ARCHITECTURE](docs/ARCHITECTURE.md))
- **인증**: 토큰을 `HttpOnly` 쿠키로만 다루고, CSRF 토큰과 `Origin` 검사로 요청을 보호한다. ([ADR-0002](docs/adr/0002-auth-token-cookie.md))

## 기술 스택

| 영역       | 기술                                                                          |
| ---------- | ----------------------------------------------------------------------------- |
| 백엔드     | Java 21, Spring Boot 4.1, Spring Data JPA, Spring Security, WebSocket(STOMP)  |
| 프론트엔드 | Next.js 16, React 19, TypeScript, TanStack Query                              |
| 데이터     | MySQL 8.4, Flyway                                                             |
| 테스트     | JUnit, Testcontainers, ArchUnit, Vitest, Testing Library                      |
| 인프라     | AWS EC2 · ECR · SSM, Docker Compose, Caddy, GitHub Actions                    |
| 모니터링   | Micrometer, Grafana Alloy, Grafana Cloud                                      |

## 더 알아보기

| 문서                                     | 내용                              |
| ---------------------------------------- | --------------------------------- |
| [문서 지도](docs/README.md)              | 기능 명세, 설계, 결정 기록의 입구 |
| [로컬 실행](docs/guides/local-run.md)    | 내 컴퓨터에서 전체 서비스 띄우기  |
| [백엔드](backend/README.md)              | API 서버 준비와 명령              |
| [프론트엔드](frontend/README.md)         | 웹 앱 구조와 명령                 |
| [배포](deploy/README.md)                 | 운영 서버와 모니터링              |
