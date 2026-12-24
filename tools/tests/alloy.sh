#!/usr/bin/env bash
# deploy/config.alloy 자체 테스트 (PLAN T-122). Docker 가 필요하다.
#   bash tools/tests/alloy.sh
# 가짜 컨테이너 로그를 진짜 수집기로 읽어 로컬 Loki 에 보낸 뒤, 개인정보·토큰이 가려졌는지 저장된 내용으로 확인한다.
# 외부로는 아무것도 보내지 않는다. 컨테이너와 네트워크는 끝나면 지운다.
set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ID="alloy-test-$$"
ALLOY_IMAGE="$(sed -n 's/^ *image: \(grafana\/alloy:[^ ]*\).*/\1/p' "$ROOT/deploy/compose.yaml")"
LOKI_IMAGE=grafana/loki:3.5.0
CURL_IMAGE=curlimages/curl:8.11.1

pass=0
failed=0
check() { # check <이름> <조건 종료코드>
  if [ "$2" -eq 0 ]; then pass=$((pass + 1)); printf '  통과: %s\n' "$1"; else failed=$((failed + 1)); printf '  실패: %s\n' "$1"; fi
}
cleanup() {
  docker rm -f "$ID-alloy" "$ID-loki" >/dev/null 2>&1
  docker volume rm "$ID-logs" >/dev/null 2>&1
  docker network rm "$ID" >/dev/null 2>&1
}
trap cleanup EXIT

now="$(date -u +%Y-%m-%dT%H:%M:%S)"
line() { # line <서비스> <초 아래 순번> <JSON 문자열로 쓴 로그 내용>
  printf '{"log":"%s\\n","stream":"stdout","attrs":{"tag":"%s"},"time":"%s.%03dZ"}\n' "$3" "$1" "$now" "$2"
}

echo "설정 문법"
docker run --rm -i --entrypoint sh "$ALLOY_IMAGE" -c 'cat > /tmp/c.alloy && alloy validate /tmp/c.alloy' < "$ROOT/deploy/config.alloy"
check "alloy validate" $?

docker network create "$ID" >/dev/null || exit 1
docker volume create "$ID-logs" >/dev/null || exit 1
docker run -d --name "$ID-loki" --network "$ID" --network-alias loki "$LOKI_IMAGE" >/dev/null || exit 1

{
  line backend 1 "2026-01-01T00:00:00.000Z ERROR 1 --- [http-1] c.e.Sample : 첫 오류 hong@example.com"
  line backend 2 "java.lang.IllegalStateException: lat=37.566535 lng=126.977969"
  line backend 3 "\\tat com.everystudy.Sample.run(Sample.java:10)"
  line backend 4 "2026-01-01T00:00:01.000Z WARN 1 --- [http-2] c.e.Sample : jwt eyJhbGciOiJI.eyJzdWIiOiIx.c2lnbmF0dXJl"
  line backend 5 "2026-01-01T00:00:02.000Z WARN 1 --- [http-2] c.e.Sample : Authorization: Bearer secret-bearer-value"
  line backend 6 "2026-01-01T00:00:03.000Z WARN 1 --- [http-2] c.e.Sample : Duplicate entry 'secret-nickname' for key 'user.nickname'"
  line backend 7 "2026-01-01T00:00:04.000Z INFO 1 --- [http-2] c.e.Sample : 스케줄 작업 판정: 12건 처리"
  line caddy 8 '{\"level\":\"error\",\"request\":{\"remote_ip\":\"203.0.113.7\",\"client_ip\":\"203.0.113.7\",\"uri\":\"/login/oauth2/code/kakao?code=secret-code&state=secret-state\"},\"status\":502}'
  line mysql 9 "[Note] [Entrypoint]: GENERATED ROOT PASSWORD: secret-root"
  line mysql 10 "[System] ready for connections"
  line other 11 "다른 컨테이너의 로그"
} | docker run --rm -i --user 0:0 -v "$ID-logs:/logs" --entrypoint sh "$CURL_IMAGE" -c 'mkdir -p /logs/abc && cat > /logs/abc/abc-json.log'

# 운영과 같은 조건: 특권 없음, 메모리 상한. 지표는 받을 곳이 없어 보내지 못해도 된다
docker create --name "$ID-alloy" --network "$ID" --user 0:0 --cap-drop ALL --security-opt no-new-privileges:true --memory 256m \
  -e GRAFANA_CLOUD_METRICS_URL=http://127.0.0.1:9/push -e GRAFANA_CLOUD_METRICS_USER=1 \
  -e GRAFANA_CLOUD_LOGS_URL=http://loki:3100/loki/api/v1/push -e GRAFANA_CLOUD_LOGS_USER=1 -e GRAFANA_CLOUD_TOKEN=test \
  -v /proc:/host/proc:ro -v /sys:/host/sys:ro -v "$ID-logs:/host/containers:ro" \
  "$ALLOY_IMAGE" run --storage.path=/data --disable-reporting /etc/alloy/config.alloy >/dev/null || exit 1
docker cp -q "$ROOT/deploy/config.alloy" "$ID-alloy:/etc/alloy/config.alloy" || exit 1

request() { docker run --rm --network "$1" "$CURL_IMAGE" -sS --max-time 10 "${@:2}" 2>/dev/null; }
for _ in $(seq 1 60); do
  if request "$ID" -f http://loki:3100/ready >/dev/null; then break; fi
  sleep 1
done
docker start "$ID-alloy" >/dev/null || exit 1

# 보낼 것은 모두 7건이다(백엔드 5, Caddy 1, MySQL 1). 다 들어올 때까지 기다린다 (여러 줄 묶음은 3초 뒤에 나온다)
raw=""
for _ in $(seq 1 40); do
  raw="$(request "$ID" -G http://loki:3100/loki/api/v1/query_range --data-urlencode 'query={instance="every-study"}' --data-urlencode limit=100)"
  [ "$(jq '[.data.result[].values[]] | length' <<<"$raw" 2>/dev/null || echo 0)" -ge 7 ] 2>/dev/null && break
  sleep 1
done
# Loki 는 JSON 안의 < 를 \u003c 로 적으므로 풀어서 비교한다
logs="$(jq -r '.data.result[] | (.stream | tojson), .values[][1]' <<<"$raw")"
has() { grep -qF -- "$1" <<<"$logs"; }

echo "로그가 도착함"
has '12건 처리'; check "평범한 로그는 그대로" $?
has '"service":"backend"' && has '"service":"caddy"' && has '"service":"mysql"'; check "서비스 이름 라벨" $?
[ "$(jq '[.data.result[].values[][1] | select(contains("첫 오류") and contains("Sample.java:10"))] | length' <<<"$raw")" = 1 ]; check "자바 예외를 한 건으로 묶음" $?
! has '다른 컨테이너'; check "다른 컨테이너 로그는 보내지 않음" $?
! has 'filename'; check "파일 경로 라벨 없음" $?

echo "가리기"
has '<email>' && ! has 'hong@example.com'; check "이메일" $?
has '<coord>' && ! has '37.566535' && ! has '126.977969'; check "좌표" $?
has '<token>' && ! has 'eyJ' && ! has 'secret-bearer'; check "토큰" $?
has '<value>' && ! has 'secret-nickname'; check "DB 중복 오류의 입력값" $?
has '<query>' && ! has 'secret-code' && ! has 'secret-state'; check "주소 쿼리 (OAuth code)" $?
has '<ip>' && ! has '203.0.113.7'; check "접속자 IP" $?
has 'ready for connections' && ! has 'secret-root'; check "MySQL root 비밀번호" $?

echo "VM 지표"
metrics="$(request "container:$ID-alloy" http://127.0.0.1:12345/api/v0/component/prometheus.exporter.unix.vm/metrics)"
for name in node_cpu_seconds_total node_memory_MemAvailable_bytes node_load1 'node_filesystem_avail_bytes{.*mountpoint="/"'; do
  grep -q "^$name" <<<"$metrics"; check "${name%%\{*}" $?
done

echo
if [ "$failed" -gt 0 ]; then
  echo "저장된 로그 (모두 가짜 값):"
  printf '%s\n' "$logs"
  docker logs --tail 30 "$ID-alloy" 2>&1
fi
echo "통과 $pass, 실패 $failed"
[ "$failed" -eq 0 ]
