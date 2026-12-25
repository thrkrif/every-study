/**
 * 로그인 뒤 돌아갈 화면 (PRD 4.3 링크 공유, PLAN T-127).
 *
 * 소셜 로그인은 공급자 화면을 거쳐 서버가 `/` 또는 `/onboarding` 으로 돌려보낸다(API 2장).
 * 서버 흐름을 바꾸지 않고, 로그인 전에 돌아갈 주소를 이 탭의 sessionStorage 에 적어 두었다가
 * 목록(`/`)에 도착하면 꺼내 이동한다. 온보딩을 마친 뒤에도 목록으로 오므로 같은 경로를 탄다.
 * 다른 사이트로 보내지 않도록 이 서비스 안의 경로(`/`로 시작, `//`·`/\` 제외)만 받는다.
 */

const KEY = "everystudy.returnTo";

/** 돌아갈 수 있는 경로면 그대로, 아니면 undefined */
export function safeReturnPath(
  value: string | null | undefined,
): string | undefined {
  if (!value || !value.startsWith("/")) return undefined;
  if (value.startsWith("//") || value.startsWith("/\\")) return undefined;
  if (
    value === "/" ||
    value.startsWith("/login") ||
    value.startsWith("/onboarding")
  )
    return undefined;
  return value;
}

/** 로그인 화면 주소. 돌아갈 경로가 있으면 `?next=` 로 붙인다 */
export function loginHref(returnPath?: string): string {
  const path = safeReturnPath(returnPath);
  return path ? `/login?next=${encodeURIComponent(path)}` : "/login";
}

function storage(): Storage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.sessionStorage;
  } catch {
    return undefined; // 저장소를 막은 브라우저
  }
}

export function rememberReturnTo(value: string | null | undefined): void {
  const path = safeReturnPath(value);
  const store = storage();
  if (!store) return;
  if (path) store.setItem(KEY, path);
  else store.removeItem(KEY);
}

/** 적어 둔 경로를 꺼내고 지운다. 한 번만 쓰인다 */
export function takeReturnTo(): string | undefined {
  const store = storage();
  if (!store) return undefined;
  const value = store.getItem(KEY);
  store.removeItem(KEY);
  return safeReturnPath(value);
}
