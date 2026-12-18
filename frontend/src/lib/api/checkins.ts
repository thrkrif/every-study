import { apiFetch } from "./client";

/** 체크인 결과. 시각으로 서버가 판정한다 (PRD 4.6) */
export type CheckinResult = "ATTENDED" | "LATE";

/** 체크인 방법 (API 5장 체크인 현황) */
export type CheckinMethod = "LOCATION" | "CODE" | "ONLINE_HOST";

export type LocationCheckinInput = {
  latitude: number;
  longitude: number;
  /** 휴대폰이 알려 준 위치 오차(m). 서버는 저장만 하고 판정에 쓰지 않는다 */
  accuracyM: number;
};

/** 위치 체크인 (`POST /studies/{id}/checkins`). 이미 했으면 처음 결과를 다시 준다 */
export function checkInByLocation(
  studyId: number,
  input: LocationCheckinInput,
): Promise<{ result: CheckinResult; distanceM: number }> {
  return apiFetch(`/studies/${studyId}/checkins`, {
    method: "POST",
    body: input,
  });
}

/** 코드 체크인. 위치를 쓸 수 없을 때의 대체 수단이다 */
export function checkInByCode(
  studyId: number,
  code: string,
): Promise<{ result: CheckinResult }> {
  return apiFetch(`/studies/${studyId}/checkins/code`, {
    method: "POST",
    body: { code },
  });
}

/** 일회용 코드 발급 (주최자). 다시 부르면 새 코드가 되고 이전 코드는 무효다 */
export function issueCheckinCode(
  studyId: number,
): Promise<{ code: string; expiresAt: string }> {
  return apiFetch(`/studies/${studyId}/checkin-code`, { method: "PUT" });
}

export type MyCheckin =
  | { checkedIn: false }
  | {
      checkedIn: true;
      result: CheckinResult;
      method: CheckinMethod;
      checkedInAt: string;
    };

/** 체크인 현황 (`GET /studies/{id}/attendance`). `members` 는 주최자에게만 있다 */
export type AttendanceStatus = {
  mine: MyCheckin;
  members?: { userId: number; nickname: string | null; checkedIn: boolean }[];
};

export function fetchAttendance(
  studyId: number,
  signal?: AbortSignal,
): Promise<AttendanceStatus> {
  return apiFetch(`/studies/${studyId}/attendance`, { signal });
}
