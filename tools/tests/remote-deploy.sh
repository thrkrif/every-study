#!/usr/bin/env bash
# deploy/remote-deploy.sh 자체 테스트. docker·aws·curl 을 가짜로 바꿔 서버 없이 돈다.
#   bash tools/tests/remote-deploy.sh
set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
WORK="${TMPDIR:-/tmp}/remote-deploy-test.$$"
mkdir -p "$WORK/bin" "$WORK/src"
trap 'rm -f "$WORK"/bin/* "$WORK"/src/* "$WORK"/*.log "$WORK"/fail-health 2>/dev/null; rm -rf "$WORK" 2>/dev/null' EXIT

pass=0
failed=0
check() { # check <이름> <조건 종료코드>
  if [ "$2" -eq 0 ]; then pass=$((pass + 1)); printf '  통과: %s\n' "$1"; else failed=$((failed + 1)); printf '  실패: %s\n' "$1"; fi
}

# 가짜 명령: 호출을 기록하고, curl 은 fail-health 파일이 있으면 실패한다
cat > "$WORK/bin/docker" <<'EOF'
#!/usr/bin/env bash
echo "docker $*" >> "$FAKE_LOG"
if [ "$1" = compose ] && [ "$2" = ps ] && [[ "$*" == *"--services"* ]]; then echo caddy; fi
if [ "$1" = login ]; then cat >/dev/null; fi
if [ -e "$FAKE_FAIL-alloy" ] && [[ "$*" == *" alloy" ]]; then exit 1; fi
exit 0
EOF
cat > "$WORK/bin/aws" <<'EOF'
#!/usr/bin/env bash
echo "aws $*" >> "$FAKE_LOG"
echo fake-token
EOF
cat > "$WORK/bin/curl" <<'EOF'
#!/usr/bin/env bash
echo "curl $*" >> "$FAKE_LOG"
[ ! -e "$FAKE_FAIL" ]
EOF
printf '#!/usr/bin/env bash\nexit 0\n' > "$WORK/bin/sleep"
chmod +x "$WORK"/bin/*

cp "$ROOT/deploy/compose.yaml" "$ROOT/deploy/Caddyfile" "$ROOT/deploy/config.alloy" "$WORK/src/"

new_env() {
  mkdir -p "$WORK/srv"
  printf 'APP_DOMAIN=example.test\nJWT_SECRET=do-not-print\nBACKEND_IMAGE=%s\n' "$1" > "$WORK/srv/.env"
  chmod 600 "$WORK/srv/.env"
}

run() { # run <TARGET> — 환경변수는 호출 전에 export
  FAKE_LOG="$WORK/calls.log" FAKE_FAIL="$WORK/fail-health" PATH="$WORK/bin:$PATH" \
    DEPLOY_DIR="$WORK/srv" TARGET="$1" REGISTRY=123.dkr.ecr.ap-northeast-2.amazonaws.com AWS_REGION=ap-northeast-2 \
    BACKEND_IMAGE="${BACKEND_IMAGE:-}" FRONTEND_IMAGE="${FRONTEND_IMAGE:-}" \
    bash "$ROOT/deploy/remote-deploy.sh" "$WORK/src" > "$WORK/out.log" 2>&1
}

NEW_BACKEND=123.dkr.ecr.ap-northeast-2.amazonaws.com/every-study-backend:newsha
OLD_BACKEND=123.dkr.ecr.ap-northeast-2.amazonaws.com/every-study-backend:oldsha

mkdir -p "$WORK/srv"; cp "$ROOT/deploy/compose.yaml" "$WORK/srv/"   # 이미 배포된 서버처럼 같은 compose.yaml 을 둔다

echo "백엔드 배포 성공"
: > "$WORK/calls.log"; rm -f "$WORK/fail-health"
new_env "$OLD_BACKEND"
BACKEND_IMAGE="$NEW_BACKEND" run backend; rc=$?
[ "$rc" -eq 0 ] || sed -n '1,30p' "$WORK/out.log"   # 실패 원인을 바로 볼 수 있게
check "종료 코드 0" "$rc"
grep -q "^BACKEND_IMAGE=$NEW_BACKEND\$" "$WORK/srv/.env"; check ".env 의 백엔드 이미지가 새 값" $?
grep -q '^JWT_SECRET=do-not-print$' "$WORK/srv/.env"; check "다른 키는 그대로" $?
! grep -q 'do-not-print' "$WORK/out.log"; check "출력에 비밀값이 없음" $?
grep -q 'docker compose up -d --no-deps backend' "$WORK/calls.log"; check "백엔드만 다시 띄움" $?
[ "$(stat -c '%a' "$WORK/srv/.env" 2>/dev/null || stat -f '%Lp' "$WORK/srv/.env")" = 600 ]; check ".env 권한 600 유지" $?

echo "compose.yaml 이 바뀐 백엔드 배포 → 서비스 전체를 띄움"
: > "$WORK/calls.log"; new_env "$OLD_BACKEND"; echo "# 예전 설정" > "$WORK/srv/compose.yaml"
BACKEND_IMAGE="$NEW_BACKEND" run backend; rc=$?
check "종료 코드 0" "$rc"
grep -q 'docker compose up -d mysql backend frontend caddy$' "$WORK/calls.log"; check "로그 설정 등이 바뀐 컨테이너도 다시 만들도록 전체를 띄움" $?
! grep -q 'up -d --no-deps backend' "$WORK/calls.log"; check "백엔드만 띄우지 않음" $?
cmp -s "$ROOT/deploy/compose.yaml" "$WORK/srv/compose.yaml"; check "새 compose.yaml 이 서버에 반영됨" $?

echo "상태 확인 실패 → 이전 이미지로 되돌림"
: > "$WORK/calls.log"; touch "$WORK/fail-health"
new_env "$OLD_BACKEND"
BACKEND_IMAGE="$NEW_BACKEND" run backend; rc=$?
[ "$rc" -ne 0 ]; check "종료 코드가 실패" $?
grep -q "^BACKEND_IMAGE=$OLD_BACKEND\$" "$WORK/srv/.env"; check ".env 가 이전 값으로 복원" $?

echo "이전 값이 없던 서버(수동 배포 이미지)에서 실패 → 키 삭제"
: > "$WORK/calls.log"
mkdir -p "$WORK/srv"; printf 'APP_DOMAIN=example.test\n' > "$WORK/srv/.env"; chmod 600 "$WORK/srv/.env"
BACKEND_IMAGE="$NEW_BACKEND" run backend; rc=$?
[ "$rc" -ne 0 ]; check "종료 코드가 실패" $?
! grep -q '^BACKEND_IMAGE=' "$WORK/srv/.env"; check "키를 지워 기본값으로" $?

echo "잘못된 이미지 주소는 거절"
rm -f "$WORK/fail-health"; new_env "$OLD_BACKEND"
BACKEND_IMAGE='evil;rm -rf /' run backend; rc=$?
[ "$rc" -ne 0 ]; check "거절됨" $?
grep -q "^BACKEND_IMAGE=$OLD_BACKEND\$" "$WORK/srv/.env"; check ".env 가 바뀌지 않음" $?

echo "config 만 반영"
: > "$WORK/calls.log"; new_env "$OLD_BACKEND"
run config; rc=$?
check "종료 코드 0" "$rc"
! grep -q 'docker pull' "$WORK/calls.log"; check "이미지를 받지 않음" $?
grep -q "^BACKEND_IMAGE=$OLD_BACKEND\$" "$WORK/srv/.env"; check "이미지 키 그대로" $?
grep -q 'docker compose up -d mysql backend frontend caddy$' "$WORK/calls.log"; check "서비스만 이름으로 띄움" $?
! grep -q ' alloy$' "$WORK/calls.log"; check "모니터링을 켜지 않으면 수집기를 띄우지 않음" $?

monitoring_env() { # monitoring_env <토큰>
  new_env "$OLD_BACKEND"
  printf 'COMPOSE_PROFILES=monitoring\nGRAFANA_CLOUD_METRICS_URL=https://m.test\nGRAFANA_CLOUD_METRICS_USER=1\nGRAFANA_CLOUD_LOGS_URL=https://l.test\nGRAFANA_CLOUD_LOGS_USER=2\nGRAFANA_CLOUD_TOKEN=%s\n' "$1" >> "$WORK/srv/.env"
}

echo "모니터링 켬"
: > "$WORK/calls.log"; monitoring_env do-not-print-token
run config; rc=$?
check "종료 코드 0" "$rc"
grep -q 'docker compose up -d --no-deps alloy$' "$WORK/calls.log"; check "수집기를 띄움" $?
! grep -q 'do-not-print' "$WORK/out.log"; check "출력에 토큰이 없음" $?

: > "$WORK/calls.log"; echo '// 예전 설정' > "$WORK/srv/config.alloy"
run config
grep -q 'docker compose up -d --no-deps --force-recreate alloy$' "$WORK/calls.log"; check "설정이 바뀌면 수집기를 새로 만듦" $?
cmp -s "$ROOT/deploy/config.alloy" "$WORK/srv/config.alloy"; check "새 수집기 설정이 서버에 반영됨" $?

touch "$WORK/fail-health-alloy"
run config; rc=$?
check "수집기가 실패해도 배포는 성공" "$rc"
grep -q '수집기를 띄우지 못했습니다' "$WORK/out.log"; check "실패를 경고로 알림" $?
rm -f "$WORK/fail-health-alloy"

: > "$WORK/calls.log"; monitoring_env ""
run config; rc=$?
check "토큰이 비어도 배포는 성공" "$rc"
! grep -q ' alloy$' "$WORK/calls.log"; check "토큰이 비면 수집기를 띄우지 않음" $?
grep -q 'GRAFANA_CLOUD_TOKEN 가 비어' "$WORK/out.log"; check "빠진 키 이름을 알림" $?

echo
echo "통과 $pass, 실패 $failed"
[ "$failed" -eq 0 ]
