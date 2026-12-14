#!/usr/bin/env bash
# pre-commit 에서 부르는 이 프로젝트 전용 검사: 스테이징된 백엔드 Java 파일이 있으면 Spotless 포맷을 검사한다.
#   bash tools/spotless-staged-check.sh   (저장소 안 어디서든)
# 종료코드: 0=통과 또는 검사 대상 없음, 1=포맷 위반 또는 Gradle 실행 실패
#
# - 백엔드 Java 를 스테이징하지 않은 커밋은 Gradle 을 실행하지 않는다.
# - 고치지 않고 검사만 한다. 훅이 파일을 고치면 스테이징한 내용과 커밋되는 내용이 어긋난다.
# - spotlessCheck 는 작업 트리를 검사한다. 스테이징한 내용과 작업 트리가 다르면 결과가 다를 수 있고,
#   최종 확인은 CI(backend job 의 spotlessCheck)가 한다.
# - 테스트용: SPOTLESS_CHECK_CMD 로 backend/ 에서 실행할 명령을 바꿀 수 있다.
set -u

root="$(git rev-parse --show-toplevel)" || exit 1
staged="$(git -C "$root" diff --cached --name-only --diff-filter=ACMR -- 'backend/*.java')"
[ -z "$staged" ] && exit 0

cmd="${SPOTLESS_CHECK_CMD:-./gradlew spotlessCheck -q}"
if out="$(cd "$root/backend" && $cmd 2>&1)"; then
  exit 0
fi

if printf '%s' "$out" | grep -q 'spotlessApply'; then
  printf '✖ 백엔드 Java 포맷이 palantir-java-format 과 다름 (Spotless)\n' >&2
  printf '  → cd backend && ./gradlew spotlessApply 실행 후 다시 git add 하고 커밋하세요.\n' >&2
else
  printf '✖ 포맷 검사(./gradlew spotlessCheck)를 실행하지 못함\n' >&2
  printf '%s\n' "$out" | tail -n 15 >&2
  printf '  → Java 21·Gradle 실행 환경을 확인하세요.\n' >&2
fi
exit 1
