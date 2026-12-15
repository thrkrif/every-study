import { apiFetch } from "./client";
import type { AttendanceVerdict } from "./profile";

/** 이의 처리 상태 (DATA-MODEL 5장) */
export type AppealStatus = "OPEN" | "ACCEPTED" | "REJECTED";

/** 내 이의 한 건 (`POST /attendance-events/{id}/appeals`, `GET /me/appeals`) */
export type Appeal = {
  id: number;
  attendanceEventId: number;
  studyId: number;
  studyTitle: string;
  verdictType: AttendanceVerdict;
  reason: string;
  status: AppealStatus;
  dueAt: string;
  createdAt: string;
  decidedAt: string | null;
};

export type AppealPage = { items: Appeal[]; nextCursor: string | null };

export const APPEAL_REASON_MAX = 500;
export const APPEAL_PAGE_SIZE = 20;

export function fileAppeal(eventId: number, reason: string): Promise<Appeal> {
  return apiFetch<Appeal>(`/attendance-events/${eventId}/appeals`, {
    method: "POST",
    body: { reason },
  });
}

export function fetchMyAppeals(
  cursor: string | undefined,
  signal?: AbortSignal,
): Promise<AppealPage> {
  const params = new URLSearchParams({ size: String(APPEAL_PAGE_SIZE) });
  if (cursor) params.set("cursor", cursor);
  return apiFetch<AppealPage>(`/me/appeals?${params}`, { signal });
}
