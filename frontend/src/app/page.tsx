import { ReturnAfterLogin } from "./ReturnAfterLogin";
import { StudyListView } from "./StudyListView";

// 첫 화면은 스터디 목록이다. 비회원도 본다 (PRD 3장, 4.3). 로그인은 헤더에서 연다.
// 로그인 전에 보던 화면이 있으면 ReturnAfterLogin 이 그리로 보낸다 (T-127).
export default function HomePage() {
  return (
    <>
      <ReturnAfterLogin />
      <StudyListView />
    </>
  );
}
