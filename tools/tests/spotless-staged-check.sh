#!/usr/bin/env bash
# tools/spotless-staged-check.sh 테스트 (Gradle 은 가짜 명령으로 바꾼다)
#   bash tools/tests/spotless-staged-check.sh
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
CHECK="$ROOT/tools/spotless-staged-check.sh"

pass=0; fail=0
ok()  { pass=$((pass+1)); }
bad() { fail=$((fail+1)); echo "  ✗ FAIL: $1"; }

T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
MARK="$T/called"

# 가짜 Gradle: 불렸다는 표시를 남기고 지정한 결과를 낸다
cat > "$T/fake-ok" <<EOF
#!/usr/bin/env bash
touch "$MARK"; exit 0
EOF
cat > "$T/fake-violation" <<EOF
#!/usr/bin/env bash
touch "$MARK"; echo "Run './gradlew spotlessApply' to fix all violations."; exit 1
EOF
cat > "$T/fake-broken" <<EOF
#!/usr/bin/env bash
touch "$MARK"; echo "JAVA_HOME is not set"; exit 1
EOF
chmod +x "$T"/fake-*

# 빈 저장소를 만들고 주어진 파일을 스테이징한다: repo <파일...> → 경로
repo() { local d f; d="$(mktemp -d "$T/r.XXXXXX")"
  git -C "$d" init -q
  mkdir -p "$d/backend"
  for f in "$@"; do mkdir -p "$d/$(dirname "$f")"; echo x > "$d/$f"; git -C "$d" add "$f"; done
  printf '%s' "$d"; }

# expect <0|1> <불림:yes|no> <라벨> <가짜> <저장소>   [메시지 패턴]
expect() { local want="$1" called="$2" label="$3" fake="$4" d="$5" pat="${6:-}" out rc
  rm -f "$MARK"
  out="$(cd "$d" && SPOTLESS_CHECK_CMD="$T/$fake" bash "$CHECK" 2>&1)"; rc=$?
  [ "$rc" = "$want" ] || { bad "$label (종료코드 기대=$want 실제=$rc)"; return; }
  if [ "$called" = yes ] && [ ! -e "$MARK" ]; then bad "$label (Gradle 이 불리지 않음)"; return; fi
  if [ "$called" = no ] && [ -e "$MARK" ]; then bad "$label (Gradle 이 불림)"; return; fi
  if [ -n "$pat" ] && ! printf '%s' "$out" | grep -q -- "$pat"; then bad "$label (메시지에 '$pat' 없음: $out)"; return; fi
  ok; }

echo "== ① 검사 대상 없음: Gradle 을 부르지 않는다"
expect 0 no "스테이징 없음"            fake-violation "$(repo)"
expect 0 no "프론트 파일만"            fake-violation "$(repo frontend/src/a.ts)"
expect 0 no "백엔드 비Java 파일만"     fake-violation "$(repo backend/build.gradle backend/src/main/resources/a.sql)"
expect 0 no "backend/ 밖의 Java"       fake-violation "$(repo tools/A.java)"

echo "== ② 백엔드 Java 스테이징: Gradle 을 부른다"
expect 0 yes "포맷 통과"               fake-ok        "$(repo backend/src/main/java/A.java)"
expect 1 yes "포맷 위반"               fake-violation "$(repo backend/src/main/java/A.java)" "spotlessApply 실행 후"
expect 1 yes "Gradle 실행 실패"        fake-broken    "$(repo backend/src/test/java/B.java)" "실행하지 못함"
expect 1 yes "섞인 커밋도 검사"        fake-violation "$(repo frontend/a.ts backend/src/main/java/A.java)"

echo "== ③ 삭제만 한 경우: 검사 대상 아님"
d="$(repo backend/src/main/java/A.java)"; git -C "$d" -c user.name=t -c user.email=t@t commit -qm init
git -C "$d" rm -q backend/src/main/java/A.java
expect 0 no "Java 삭제만"              fake-violation "$d"

echo
echo "통과 $pass, 실패 $fail"
[ "$fail" = 0 ]
