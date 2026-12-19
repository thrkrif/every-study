// 채팅 목록의 표시 규칙 (DESIGN 6장 채팅 목록, PLAN T-107). 화면과 분리해 문구를 표로 검증한다.
import type { ChatRoomLastMessage } from "./api/chat";

/** 마지막 메시지 한 줄 미리보기. 메시지가 없으면 "아직 대화가 없어요" */
export function chatPreview(last: ChatRoomLastMessage | null): string {
  if (!last) return "아직 대화가 없어요";
  if (last.deleted) return "삭제된 메시지예요";
  if (last.hidden) return "숨긴 메시지예요";
  const content = last.content ?? "";
  if (last.kind === "SYSTEM") return content;
  if (last.mine) return `나: ${content}`;
  return `${last.senderNickname ?? "탈퇴한 사용자"}: ${content}`;
}

/** 안 읽은 수 배지 글자. 99 를 넘으면 "99+" */
export function badgeText(count: number): string {
  return count > 99 ? "99+" : String(count);
}
