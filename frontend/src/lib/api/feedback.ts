import { apiFetch } from "./client";

/** 의견 한 건의 최대 글자 수. 서버 설정 `everystudy.feedback.content-max-length` 와 같고, 최종 검사는 서버가 한다 (API 7장) */
export const FEEDBACK_MAX = 1000;

/** 의견 보내기 (PRD 4.10 FR-1003). 회원당 최근 24시간에 5번까지이고, 넘으면 `RATE_LIMITED` 다 */
export function sendFeedback(content: string): Promise<{ id: number }> {
  return apiFetch<{ id: number }>("/feedback", {
    method: "POST",
    body: { content },
  });
}
