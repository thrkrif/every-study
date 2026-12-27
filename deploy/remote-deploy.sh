#!/usr/bin/env bash
# 서버에서 도는 배포 스크립트 (PLAN T-013, GitHub Actions 의 deploy.yml 이 AWS SSM 으로 실행한다).
#
#   TARGET=<all|backend|frontend|config> BACKEND_IMAGE=<ECR 주소:태그> FRONTEND_IMAGE=<ECR 주소:태그> \
#   REGISTRY=<ECR 레지스트리> AWS_REGION=<리전> bash remote-deploy.sh <설정 파일이 있는 디렉토리>
#
# - 첫 인자: compose.yaml·Caddyfile·config.alloy 를 풀어 둔 임시 디렉토리. 서버의 배포 디렉토리(기본 ~/every-study)로 복사한다.
# - TARGET: 새 이미지로 바꿀 서비스. config 는 이미지 없이 설정 파일만 반영한다.
# - 수집기(alloy)는 환경 파일에 COMPOSE_PROFILES=monitoring 이 있을 때만 띄운다. 실패해도 서비스 배포는 성공으로 본다.
# - 서버 환경 파일(.env)은 읽기만 하고 이미지 키(BACKEND_IMAGE, FRONTEND_IMAGE)만 고친다. 값을 출력하지 않는다.
# - 새 이미지로 띄운 뒤 상태 확인에 실패하면 이전 이미지로 되돌린다. DB 스키마(Flyway)는 되돌리지 않으니
#   스키마를 바꾼 배포가 실패하면 사람이 확인한다.
set -euo pipefail

SRC="${1:?설정 파일이 있는 디렉토리를 첫 인자로 주세요}"
DIR="${DEPLOY_DIR:-$HOME/every-study}"
TARGET="${TARGET:-all}"

say() { printf '[remote-deploy] %s\n' "$*"; }
fail() { printf '[remote-deploy] 실패: %s\n' "$*" >&2; exit 1; }

case "$TARGET" in all | backend | frontend | config) ;; *) fail "TARGET 은 all, backend, frontend, config 중 하나입니다 (지금: $TARGET)" ;; esac

# 이미지 주소는 레지스트리 주소/이름:태그 모양만 받는다 (환경 파일에 그대로 쓰기 때문)
image_ok() { [[ "$1" =~ ^[a-z0-9.-]+(:[0-9]+)?(/[a-z0-9._-]+)+:[A-Za-z0-9._-]+$ ]]; }

mkdir -p "$DIR"
cd "$DIR"
[ -f .env ] || fail "$DIR/.env 가 없습니다 (deploy/README.md '서버 환경 파일')"

# .env 한 키를 고친다. 없으면 덧붙인다. 같은 파일에 덮어써서(cat >) 권한·소유자를 그대로 둔다 (sed -i 는 OS 마다 문법이 다르다)
get_env() { grep -E "^$1=" .env | head -n1 | cut -d= -f2- || true; }
rewrite_env() { # rewrite_env <sed 식>
  local tmp
  tmp="$(mktemp "${TMPDIR:-/tmp}/env.XXXXXX")"
  sed "$1" .env > "$tmp"
  cat "$tmp" > .env
  rm -f "$tmp"
}
set_env() {
  if grep -qE "^$1=" .env; then
    rewrite_env "s|^$1=.*|$1=$2|"
  else
    printf '%s=%s\n' "$1" "$2" >> .env
  fi
}

# 되돌릴 때: 이전 값이 있었으면 그 값으로, 없었으면(수동 배포한 로컬 이미지를 쓰던 때) 키를 지워 compose 기본값으로 돌린다
restore_env() {
  if [ -n "$2" ]; then set_env "$1" "$2"; else rewrite_env "/^$1=/d"; fi
}

# 설정 파일 반영. Caddyfile·config.alloy 는 컨테이너가 파일 하나를 그대로 마운트하므로 새 파일로 바꾸지 않고 같은 파일에 덮어쓴다
caddy_changed=false
if [ -f Caddyfile ] && ! cmp -s "$SRC/Caddyfile" Caddyfile; then caddy_changed=true; fi
# compose.yaml 이 바뀌면(로그 설정 등) 이미지가 그대로인 서비스도 다시 만들어야 새 설정이 적용된다
compose_changed=false
if [ ! -f compose.yaml ] || ! cmp -s "$SRC/compose.yaml" compose.yaml; then compose_changed=true; fi
alloy_changed=false
if [ -f config.alloy ] && ! cmp -s "$SRC/config.alloy" config.alloy; then alloy_changed=true; fi
cp "$SRC/compose.yaml" compose.yaml
for f in Caddyfile config.alloy; do
  if [ -f "$f" ]; then cat "$SRC/$f" > "$f"; else cp "$SRC/$f" "$f"; fi
done

prev_backend="$(get_env BACKEND_IMAGE)"
prev_frontend="$(get_env FRONTEND_IMAGE)"

# 이미지 받기: 실패하면 .env 를 바꾸기 전에 멈춘다
if [ "$TARGET" != config ]; then
  [ -n "${REGISTRY:-}" ] && [ -n "${AWS_REGION:-}" ] || fail "REGISTRY, AWS_REGION 이 필요합니다"
  command -v aws >/dev/null || fail "서버에 AWS CLI 가 없습니다 (deploy/CD.md 서버 준비)"
  say "ECR 에 로그인합니다"
  aws ecr get-login-password --region "$AWS_REGION" | docker login --username AWS --password-stdin "$REGISTRY" >/dev/null
  for t in backend frontend; do
    if [ "$TARGET" = all ] || [ "$TARGET" = "$t" ]; then
      var="$(echo "$t" | tr a-z A-Z)_IMAGE"
      image="${!var:-}"
      [ -n "$image" ] || fail "$var 가 비어 있습니다"
      image_ok "$image" || fail "$var 모양이 올바르지 않습니다"
      say "$t 이미지를 받습니다: ${image##*/}"
      docker pull -q "$image" >/dev/null
      set_env "$var" "$image"
    fi
  done
fi

# 띄우기. 백엔드·프론트 중 하나만 바꾸고 compose.yaml 이 그대로면 그것만 다시 만든다.
# compose.yaml 이 바뀌면 서비스 전체를 띄워, 설정이 달라진 컨테이너를 compose 가 다시 만들게 한다.
# 수집기 문제로 서비스 배포가 멈추지 않게, 서비스 이름을 적어 수집기를 뺀다
up() {
  if [ "$compose_changed" = false ] && { [ "$TARGET" = backend ] || [ "$TARGET" = frontend ]; }; then
    docker compose up -d --no-deps "$TARGET"
  else
    docker compose up -d mysql backend frontend caddy
  fi
}

# 수집기는 서비스가 정상인 것을 확인한 뒤 따로 띄운다. 설정이 바뀌었으면 새로 만들어야 다시 읽는다
start_collector() {
  local key args=(up -d --no-deps)
  case ",$(get_env COMPOSE_PROFILES)," in *,monitoring,*) ;; *) return 0 ;; esac
  for key in GRAFANA_CLOUD_METRICS_URL GRAFANA_CLOUD_METRICS_USER GRAFANA_CLOUD_LOGS_URL GRAFANA_CLOUD_LOGS_USER GRAFANA_CLOUD_TOKEN; do
    if [ -z "$(get_env "$key")" ]; then
      say "경고: $key 가 비어 있어 수집기를 띄우지 않습니다 (deploy/README.md 모니터링)"
      return 0
    fi
  done
  if [ "$alloy_changed" = true ]; then args+=(--force-recreate); fi
  say "수집기를 띄웁니다"
  docker compose "${args[@]}" alloy || say "경고: 수집기를 띄우지 못했습니다. 서비스는 정상입니다"
}
say "서비스를 띄웁니다"
up

if [ "$caddy_changed" = true ] && docker compose ps --status running --services | grep -x caddy >/dev/null; then
  say "Caddyfile 이 바뀌어 다시 읽습니다"
  docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile
fi

# 상태 확인: 로그인 전에도 열리는 공개 API 와 프론트 첫 화면이 HTTPS 로 응답하는지 (백엔드는 시작에 30초~1분)
domain="$(get_env APP_DOMAIN)"
[ -n "$domain" ] || fail "APP_DOMAIN 을 .env 에서 찾지 못했습니다"
healthy=false
for _ in $(seq 1 40); do
  if curl -fsS -o /dev/null --max-time 5 "https://api.$domain/api/v1/meta/options" \
    && curl -fsS -o /dev/null --max-time 5 "https://$domain/"; then
    healthy=true
    break
  fi
  sleep 5
done

if [ "$healthy" = true ]; then
  start_collector
  docker image prune -f >/dev/null
  say "배포 완료: https://$domain"
  exit 0
fi

say "상태 확인에 실패했습니다. 컨테이너 상태와 백엔드 로그 끝부분:"
docker compose ps || true
docker compose logs --tail 40 backend || true

if [ "$TARGET" != config ]; then
  say "이전 이미지로 되돌립니다"
  restore_env BACKEND_IMAGE "$prev_backend"
  restore_env FRONTEND_IMAGE "$prev_frontend"
  up || true
fi
fail "배포 뒤 상태 확인에 실패했습니다 (되돌림을 시도했습니다. Flyway 스키마 변경은 되돌리지 않습니다)"
