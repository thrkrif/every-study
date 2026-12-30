import { SiteFooter } from "@/components/SiteFooter";
import { ReturnAfterLogin } from "./ReturnAfterLogin";
import { StudyListView } from "./StudyListView";

// 첫 화면은 스터디 목록이다. 비회원도 본다 (PRD 3장, 4.3). 로그인은 헤더에서 연다.
// 로그인 전에 보던 화면이 있으면 ReturnAfterLogin 이 그리로 보낸다 (T-127).
// 맨 아래에는 개인정보 처리방침 링크를 둔다 (DESIGN 5장 하단 안내, PLAN T-066).
export default function HomePage() {
  return (
    <>
      <ReturnAfterLogin />
      <StudyListView />
      <SiteFooter />
    </>
  );
}
