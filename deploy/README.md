# 배포 (PLAN T-013)

VM 1대에 Docker Compose로 MySQL·백엔드·프론트·Caddy(HTTPS)를 띄운다 ([ARCHITECTURE 9장](../docs/ARCHITECTURE.md)). 프론트는 `https://<도메인>`, API는 `https://api.<도메인>`이다. 둘 다 같은 등록 도메인 아래라 로그인 쿠키가 first-party로 오간다 ([ADR-0002](../docs/adr/0002-auth-token-cookie.md)).

| 파일 | 내용 |
|---|---|
| `compose.yaml` | 서버에서 도는 서비스. MySQL과 백엔드는 밖으로 포트를 열지 않고, Caddy만 80·443을 연다 |
| `Caddyfile` | 루트 도메인 → 프론트, `api.` → 백엔드, `app.` → 루트로 이동(예전 주소 호환). 인증서는 Caddy가 Let's Encrypt에서 자동으로 받고 갱신한다 |
| `grafana/dashboard.json` | Grafana 대시보드. 아래 "대시보드와 알림" |
| `config.alloy` | 수집기(Grafana Alloy) 설정. 무엇을 보내고 로그에서 무엇을 가리는지. 아래 "모니터링" |
| `deploy.sh` | 수동 배포: 내 컴퓨터에서 이미지를 빌드해 서버로 보내고 다시 띄운다. 레지스트리를 쓰지 않는다 |
| `remote-deploy.sh`, `CD.md` | **자동 배포(CD)**: `main` 병합이나 수동 실행 때 GitHub Actions가 이미지를 ECR에 올리고 AWS SSM으로 서버에 시킨다. 준비와 동작은 [CD.md](CD.md) |
| `../backend/Dockerfile`, `../frontend/Dockerfile` | 운영 이미지 |

백업·복구 같은 운영 마감은 T-065에서 한다.

## 사람이 준비할 것 (PLAN H-6, H-7)

1. **VM**: 메모리 2GB 이상(MySQL·백엔드 JVM·프론트가 함께 돈다). 리눅스에 Docker Engine과 Compose 플러그인을 설치하고, 방화벽(보안 그룹)에서 22(SSH), 80, 443(TCP·UDP)을 연다. EC2로 만드는 순서는 아래 "EC2로 서버 만들기".
2. **SSH**: 내 컴퓨터에서 키로 접속되게 하고 `~/.ssh/config`에 이름을 붙여 두면 편하다(예: `every-study-vm`). 접속 사용자가 `sudo` 없이 `docker`를 쓸 수 있어야 한다(`docker` 그룹).
3. **도메인과 DNS**: 도메인을 사서 A 레코드 세 개를 VM의 공인 IP로 둔다: `app.<도메인>`, `api.<도메인>`, 루트(`@`, 호스트 칸을 `@`로 둔다). 루트가 정식 주소다. `app.`으로 오면 Caddy가 루트로 넘긴다. Cloudflare DNS를 쓰면 프록시(주황 구름)는 끈다(Caddy가 인증서를 직접 받는다).
4. **OAuth 리다이렉트 URI** (H-7): 카카오·구글 콘솔에 `https://api.<도메인>/login/oauth2/code/kakao`, `https://api.<도메인>/login/oauth2/code/google`을 추가한다. 구글은 승인된 JavaScript 원본에 `https://<도메인>`도 둔다.
5. **카카오맵** (H-2·H-7): 지도를 쓸 때만. JavaScript SDK 도메인에 `https://<도메인>`을 추가한다. 지도를 켜지 않은 임시 환경에서는 `NEXT_PUBLIC_SAMPLE_PLACES=true`로 빌드해 예시 장소로 시험한다.

## EC2로 서버 만들기 (예: 서울 리전 t4g.small)

처음 사용자가 적을 때의 기준이다. 메모리 예산은 대략 OS·Docker 200MB, MySQL 400~500MB, 백엔드 700MB 안팎(힙 512MB + JVM 나머지), 프론트 150MB, Caddy 30MB로 2GB 안에 들어가고, 순간적으로 몰리는 몫은 스왑 2GB가 받는다. 모니터링을 켜면 수집기가 최대 256MB를 더 쓴다(아래 "모니터링").

컨테이너마다 메모리 한도(`compose.yaml`의 `mem_limit`)를 둔다: MySQL 640MB, 백엔드 900MB(서버 환경 파일의 `BACKEND_MEM_LIMIT`), 프론트 256MB, Caddy 128MB, 수집기 256MB. 2026-12-24에 잰 평소 사용량(MySQL 330MB, 백엔드 476MB, 프론트 79MB, Caddy 27MB, 수집기 82MB)의 약 2배다. 한도를 넘으면 그 컨테이너만 강제로 종료되고 `restart: unless-stopped`로 다시 뜬다. 한도는 상한일 뿐 미리 잡아 두는 몫이 아니어서 합이 서버 메모리보다 커도 된다. 한도 없이 두면 한 컨테이너가 메모리를 다 쓸 때 커널이 아무 프로세스나(대개 가장 큰 MySQL이나 백엔드) 골라 죽인다.

1. **요금 알림부터**: AWS Budgets에서 월 예산 알림(예: $30)을 만든다. 2026-11 기준 t4g.small + 디스크 20GB + 공인 IPv4로 대략 월 $21에 부가세가 붙는다. 정확한 단가는 AWS 요금 계산기로 확인한다.
2. **인스턴스**: 리전 아시아 태평양(서울), AMI는 Ubuntu Server LTS **64비트(Arm)**, 유형 `t4g.small`(2 vCPU, 2GB), 스토리지 gp3 20GB. 키 페어를 새로 만들어 내려받는다(`chmod 400`). Arm이라 Apple Silicon Mac에서 이미지를 바로 빌드한다(`deploy.sh`가 서버 CPU를 보고 맞춘다).
3. **보안 그룹**: 인바운드 22(TCP, **내 IP만**), 80(TCP), 443(TCP), 443(UDP, HTTP/3). 나머지는 열지 않는다(MySQL은 밖으로 열 필요가 없다).
4. **탄력적 IP**: 하나 할당해 인스턴스에 연결하고, DNS A 레코드는 이 주소로 둔다. 자동 공인 IP는 인스턴스를 멈췄다 켜면 바뀐다.
5. **접속 설정** (내 컴퓨터 `~/.ssh/config`):
   ```
   Host every-study-vm
     HostName <탄력적 IP>
     User ubuntu
     IdentityFile ~/.ssh/<키 파일>.pem
   ```
6. **스왑 2GB** (서버에서 한 번):
   ```bash
   sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
   sudo mkswap /swapfile && sudo swapon /swapfile
   echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab   # 재부팅 뒤에도 켜지게
   free -h                                                       # Swap 2.0Gi 확인
   ```
7. **Docker**: Docker 공식 문서의 Ubuntu 설치 방법(apt 저장소)으로 Docker Engine과 Compose 플러그인을 설치한 뒤, `sudo usermod -aG docker ubuntu` 하고 다시 접속한다. `docker compose version`이 나오면 된다. Docker는 부팅 때 자동으로 켜지고, 컨테이너는 `restart: unless-stopped`로 함께 올라온다.

백엔드 힙은 서버 환경 파일의 `BACKEND_HEAP`(기본 `512m`)으로 바꾼다. 인스턴스를 키우면 함께 올리고, 컨테이너 한도 `BACKEND_MEM_LIMIT`(기본 `900m`)도 같은 만큼 올린다.

새벽 시간대에 인스턴스를 멈춰 비용을 줄이는 방법은 지금 쓰지 않는다. 멈춰도 디스크·탄력적 IP 요금은 계속 나가 절약이 작고(하루 6시간이면 월 $4 정도), 예약 알림(ADR-0005)이 그 시간에 빠질 수 있다. 알림 기능이 생긴 뒤 다시 판단한다(PLAN T-065 메모).

## 서버 환경 파일

서버의 배포 디렉토리(기본 `~/every-study`)에 `.env`를 만든다. 사람이 직접 쓰고, 저장소에 올리지 않는다. 키 이름은 저장소 루트의 `.env.example` "운영 배포" 묶음에 있다.

```bash
ssh every-study-vm
mkdir -p ~/every-study && cd ~/every-study
nano .env      # 아래 키를 채운다
chmod 600 .env
```

필요한 키: `APP_DOMAIN`, `ACME_EMAIL`, `MYSQL_USER`, `MYSQL_PASSWORD`, `JWT_SECRET`, `KAKAO_CLIENT_ID`, `KAKAO_CLIENT_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`. 선택 키는 `BACKEND_HEAP`, `BACKEND_MEM_LIMIT`, 의견 알림 웹훅 `FEEDBACK_DISCORD_WEBHOOK_URL`(디스코드 의견 채널의 웹후크 주소, 비우면 의견은 저장만 된다)과 모니터링 키(아래 "모니터링"). 빠진 키가 있으면 `docker compose`가 키 이름을 알려 주고 멈춘다. 로컬과 다른 값(특히 `JWT_SECRET`, `MYSQL_PASSWORD`)을 새로 만들어 쓴다.

## 배포 (내 컴퓨터에서, 저장소 루트)

```bash
# 처음, 또는 둘 다 바꿨을 때
DEPLOY_HOST=every-study-vm APP_DOMAIN=example.com NEXT_PUBLIC_SAMPLE_PLACES=true bash deploy/deploy.sh all

# 하나만 다시 배포
DEPLOY_HOST=every-study-vm APP_DOMAIN=example.com bash deploy/deploy.sh backend
DEPLOY_HOST=every-study-vm APP_DOMAIN=example.com NEXT_PUBLIC_SAMPLE_PLACES=true bash deploy/deploy.sh frontend
```

- 서버 CPU(amd64·arm64)를 확인해 그에 맞는 이미지를 만든다. Apple Silicon Mac에서 amd64 이미지를 만들면 시간이 더 걸린다.
- 백엔드는 시작할 때 Flyway가 DB 스키마를 맞춘다.
- 처음 배포하면 Caddy가 인증서를 받느라 1~2분 걸릴 수 있다. DNS가 아직 퍼지지 않았으면 실패하고 다시 시도한다.

## 모니터링 (PLAN T-122, 선택)

서버에는 수집기(Grafana Alloy) 하나만 두고, 화면·저장·알림은 Grafana Cloud 무료 플랜이 맡는다([ARCHITECTURE 9.1](../docs/ARCHITECTURE.md)). 서버 환경 파일에 `COMPOSE_PROFILES=monitoring`이 없으면 수집기 없이 배포된다.

**켜기**

1. Grafana Cloud에서 값 다섯 개를 준비한다.

   | 키 | 값 |
   |---|---|
   | `GRAFANA_CLOUD_METRICS_URL` | 스택 Details > Prometheus의 remote write 주소. `/api/prom/push`로 끝난다 |
   | `GRAFANA_CLOUD_METRICS_USER` | 같은 화면의 사용자 번호(숫자) |
   | `GRAFANA_CLOUD_LOGS_URL` | 스택 Details > Loki의 주소 뒤에 `/loki/api/v1/push`를 붙인 것 |
   | `GRAFANA_CLOUD_LOGS_USER` | 같은 화면의 사용자 번호(숫자). 지표 번호와 다르다 |
   | `GRAFANA_CLOUD_TOKEN` | Access Policies에서 범위를 `metrics:write`, `logs:write` 두 개만 고른 정책의 토큰 |

2. 서버의 `.env`에 위 다섯 줄과 `COMPOSE_PROFILES=monitoring`을 적는다. 토큰은 여기에만 둔다.
3. 이 설정이 든 커밋이 이미 배포돼 있으면 서버에서 `docker compose up -d --no-deps alloy`, 아니면 다음 배포 때 함께 뜬다.
4. `docker compose logs alloy`에 `401`이나 `error`가 없는지, 2분쯤 뒤 Grafana의 Explore에서 지표 `up`(`job`이 `vm`, `backend`)과 로그 `{instance="every-study"}`가 보이는지 확인한다.
5. 서비스를 쓰는 시간대에 `free -h`와 `docker stats --no-stream`으로 메모리 여유를 적어 둔다.

**대시보드와 알림** (PLAN T-123)

- **대시보드**: Grafana > Dashboards > New > Import에 `deploy/grafana/dashboard.json`을 올린다. 위쪽 선택 칸에서 지표는 `grafanacloud-<스택>-prom`, 로그는 `grafanacloud-<스택>-logs`를 고른다. 바꾼 대시보드는 Export한 JSON으로 이 파일을 갈아 끼운다.
- **서비스 숫자**(DAU·WAU·MAU, 리텐션, 오늘 가입·개설·참여, 출석률·노쇼율)는 백엔드가 5분마다 DB에서 세어 `everystudy_*` 지표로 내보낸다. 정의는 `UserMetrics`, `StudyMetrics`, `AttendanceRateMetrics`의 설명에 있다. Grafana Cloud는 14일만 보관하므로 그보다 긴 추세는 DB에서 센다(DATA-MODEL 3장). 회원 ID는 내보내지 않는다.
- **비로그인 방문자**(`everystudy_visitors_anonymous`, PLAN T-150): 오늘(한국 날짜) 들어온 비로그인 방문자 수. DAU 칸에 "비로그인"으로 함께 보인다. 개인정보를 남기지 않으려고 DB 에 쓰지 않고 백엔드 메모리에서만 센다. IP 와 브라우저 정보를 그날만 쓰는 무작위 키로 섞어 같은 기기를 한 번만 세고, 키는 다음 날 버린다. 같은 날 로그인한 기기는 뺀다. 그래서 주·월 단위의 고유 방문자는 없고, 배포로 백엔드가 다시 뜨면 그날 숫자가 조금 부풀 수 있다(어림값). 정의는 `AnonymousVisitorCounter`의 설명에 있다. 대시보드 JSON 이 바뀌었으니 Import 로 다시 올린다.
- **알림 받을 곳**: 디스코드 채널(사용자 결정, 2026-12-24). 채널 설정 > 연동 > 웹후크에서 웹후크를 만들고 URL을 복사한 뒤, Grafana > Alerting > Contact points > Add contact point에서 Integration을 Discord로 고르고 URL을 붙여 넣어 Test로 확인한다. URL은 비밀값이라 저장소에 적지 않는다. 슬랙으로 바꿀 때는 Contact point만 바꾸면 되고 알림 규칙은 그대로 둔다.
- **알림**: Grafana > Alerting > Alert rules에서 만들고, 받을 곳은 위 Contact point로 둔다.

  | 알림 | 조건 (PromQL) | 대기 | 대응 |
  |---|---|---|---|
  | 서버 다운 | Testing & synthetics > Synthetics에서 HTTP 검사: `https://api.<도메인>/api/v1/meta/options`, 2분마다, 위치 2곳 | 두 곳 모두 실패 | 서버와 컨테이너 상태(`docker compose ps`), EC2 상태 |
  | 수집 끊김 | `up{job="backend"} == 0 or absent(up{job="backend"})`, `absent(node_load1{job="vm"})` | 10분 | 백엔드가 죽었거나 수집기·토큰 문제. `docker compose logs alloy` |
  | 5xx 증가 | `sum(rate(http_server_requests_seconds_count{job="backend",status=~"5.."}[5m])) / sum(rate(http_server_requests_seconds_count{job="backend"}[5m])) > 0.05 and sum(rate(http_server_requests_seconds_count{job="backend"}[5m])) > 0.02` | 5분 | 대시보드의 "백엔드 오류·경고" 로그 |
  | 디스크 부족 | `node_filesystem_avail_bytes{job="vm",mountpoint="/"} / node_filesystem_size_bytes{job="vm",mountpoint="/"} < 0.15` | 10분 | `docker system df`, 안 쓰는 이미지 정리(`docker image prune`) |
  | 커넥션 대기 | `max(hikaricp_connections_pending{job="backend"}) > 0` | 5분 | 느린 API·긴 트랜잭션. 대시보드의 API 오류와 응답 시간 |
  | 메모리 부족 | `node_memory_MemAvailable_bytes{job="vm"} / node_memory_MemTotal_bytes{job="vm"} < 0.1` | 10분 | `docker stats --no-stream`. 계속되면 인스턴스를 키운다 |

  5xx 조건 뒷부분은 요청이 거의 없을 때 한두 건으로 울리지 않게 하는 하한이다(분당 1건 남짓).

- **무료 한도와 비교** (2026-12 측정): 지표는 백엔드 기본 약 200개 + API 하나마다 응답 종류당 9개 + VM 약 300개다. API 53개가 응답 2~3종씩이면 2천 개 안팎이고, 모든 API가 응답 8종을 내도 5천 개 아래라 한도 1만 개 안에 든다. 로그는 접근 기록을 남기지 않아 오류·작업 기록뿐이다. 서버 다운 검사는 2분마다 2곳이면 월 약 4만 3천 회로 무료 10만 회 안이다. 사용량은 Grafana > Administration > Usage(또는 Billing)에서 본다.

**끄기**: `.env`에서 `COMPOSE_PROFILES` 줄을 지우고 `docker compose rm -sf alloy`.

**보내는 것**

- VM: CPU, 메모리, 디스크, 부하. 네트워크 사용량은 없다(컨테이너 안에서는 호스트 것이 보이지 않는다).
- 백엔드: 요청 수·응답 시간·상태 코드, DB 커넥션, JVM. 1분마다 읽는다.
- 로그: MySQL, 백엔드, 프론트, Caddy. 보내기 전에 이메일, 토큰, 주소의 쿼리(OAuth code 포함), 좌표, DB 중복 오류의 입력값, Caddy 로그의 접속자 IP를 가린다. **정해 둔 모양만 가리므로** 로그를 남기는 코드에서 개인정보를 넣지 않는 규칙(ARCHITECTURE 7장)이 먼저다. 가리는 규칙은 `bash tools/tests/alloy.sh`가 검사한다(CI에서도 돈다).

**안전장치**

- 수집기에는 `docker.sock`과 호스트의 `/`를 연결하지 않고 특권도 모두 뺐다. 다만 로그를 읽으려고 연결한 Docker 컨테이너 폴더에는 컨테이너 환경변수(시크릿)가 든 설정 파일도 있다. 읽기 전용이고 설정에서는 `*-json.log`만 읽는다. 그래서 수집기 이미지는 버전을 고정하고, 올릴 때 변경 내용을 확인한다.
- 메모리는 256MB, CPU는 0.5개로 묶었다. 수집기가 멈추거나 뜨지 못해도 서비스와 자동 배포에는 영향이 없다(배포 기록에 경고만 남는다).
- 컨테이너 로그는 서비스마다 10MB 3개까지만 서버에 남는다.

## 확인과 문제 해결 (서버에서, 배포 디렉토리)

| 하려는 일 | 명령 |
|---|---|
| 상태 | `docker compose ps` |
| 기록 | `docker compose logs -f backend` (`frontend`, `caddy`, `mysql`) |
| 다시 시작 | `docker compose restart backend` |
| 모두 끄기 (데이터는 볼륨에 남음) | `docker compose down` |

- 로그인 뒤 다시 로그인 화면으로 돌아오면: `AUTH_COOKIE_DOMAIN`이 `APP_DOMAIN`과 같은지(compose가 맞춰 넣는다), 브라우저 주소가 `<도메인>`(루트)인지 확인한다.
- 공급자가 `redirect_uri_mismatch`를 주면: 콘솔에 등록한 주소가 `https://api.<도메인>/login/oauth2/code/<공급자>`와 글자까지 같은지 확인한다.
