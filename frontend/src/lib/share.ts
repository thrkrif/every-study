/**
 * 스터디 링크 공유 (PRD 4.3 v0.35, PLAN T-127).
 * 휴대폰처럼 기기 공유 창이 있으면 그것을 열고, 없으면 링크를 클립보드에 복사한다.
 * 회의 링크는 싣지 않는다. 공유하는 것은 스터디 페이지 주소뿐이다.
 */

export type ShareResult = "shared" | "copied" | "cancelled" | "failed";

type ShareTarget = { title: string; url: string };

type ShareNavigator = {
  share?: (data: { title?: string; url?: string }) => Promise<void>;
  clipboard?: { writeText: (text: string) => Promise<void> };
};

export async function shareLink(
  target: ShareTarget,
  nav: ShareNavigator = navigator,
): Promise<ShareResult> {
  if (typeof nav.share === "function") {
    try {
      await nav.share({ title: target.title, url: target.url });
      return "shared";
    } catch (error) {
      // 사용자가 공유 창을 닫은 경우. 복사로 넘어가지 않는다
      if (error instanceof DOMException && error.name === "AbortError")
        return "cancelled";
      // 그 밖의 실패(권한 등)는 복사로 대신한다
    }
  }
  if (nav.clipboard?.writeText) {
    try {
      await nav.clipboard.writeText(target.url);
      return "copied";
    } catch {
      return "failed";
    }
  }
  return "failed";
}
