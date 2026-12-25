// 체크인 화면의 규칙 (PLAN T-029, PRD 4.6, API 5장). 화면(React)과 분리해 시각 경계와 오류 문구를 따로 검증한다.
import { ApiError, isApiError } from "./api/errors";
import type { StudyDetail } from "./api/studies";

/** 체크인 시간창. 버튼 상태만 정하고, 실제 판정은 서버가 한다 (API 5장) */
export type CheckinWindow = "before" | "open" | "closed";

/** 체크인이 있는 스터디(대면). 비대면은 출석 체크가 없어 체크인 시각이 null 이다 (PRD 4.6 v0.35) */
export type CheckinStudy = StudyDetail & {
  checkinOpensAt: string;
  checkinClosesAt: string;
};

export function isCheckinStudy(study: StudyDetail): study is CheckinStudy {
  return (
    study.kind === "OFFLINE" &&
    study.checkinOpensAt !== null &&
    study.checkinClosesAt !== null
  );
}

export function checkinWindowOf(
  study: Pick<CheckinStudy, "checkinOpensAt" | "checkinClosesAt">,
  now: Date,
): CheckinWindow {
  const at = now.getTime();
  if (at < new Date(study.checkinOpensAt).getTime()) return "before";
  if (at < new Date(study.checkinClosesAt).getTime()) return "open";
  return "closed";
}

/** 상세에서 체크인 화면으로 가는 버튼을 보일까. 대면의 참여자·주최자이고 체크인 시간 안일 때만이다 (비대면은 체크인 없음) */
export function showsCheckinLink(
  study: Pick<
    StudyDetail,
    "status" | "myState" | "checkinOpensAt" | "checkinClosesAt"
  >,
  now: Date,
): boolean {
  const { checkinOpensAt, checkinClosesAt } = study;
  if (checkinOpensAt === null || checkinClosesAt === null) return false;
  return (
    study.status === "ACTIVE" &&
    (study.myState === "MEMBER" || study.myState === "HOST") &&
    checkinWindowOf({ checkinOpensAt, checkinClosesAt }, now) === "open"
  );
}

/** 위치를 얻지 못한 이유. 권한 거부와 그 밖(GPS 실패·시간 초과)을 나눠 안내한다 */
export type LocationFailure = "denied" | "unavailable";

/** `GeolocationPositionError` 의 code 1 이 권한 거부다 */
export function locationFailureOf(error: unknown): LocationFailure {
  const code = (error as { code?: unknown } | null)?.code;
  return code === 1 ? "denied" : "unavailable";
}

/** 위치 한 번 받기. 체크인 버튼을 누른 순간에만 부른다 (PRD 4.6: 위치는 체크인 순간에만 사용) */
export type GetPosition = () => Promise<{
  latitude: number;
  longitude: number;
  accuracy: number;
}>;

/** GPS 응답을 기다리는 최대 시간(ms). 실내에서 첫 위치가 늦게 잡히는 것을 감안한 에이전트 결정 */
const POSITION_TIMEOUT_MS = 15_000;

export const browserPosition: GetPosition = () =>
  new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject({ code: 2 });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) =>
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
        }),
      reject,
      { enableHighAccuracy: true, timeout: POSITION_TIMEOUT_MS, maximumAge: 0 },
    );
  });

/**
 * 락 대기 초과(`LOCK_TIMEOUT`)면 같은 요청을 한 번만 다시 보낸다 (PLAN T-029, ADR-0004).
 * 두 번째도 실패하면 그 오류를 던지고, 화면이 재시도 버튼을 보인다.
 */
export async function retryOnceOnLockTimeout<T>(
  send: () => Promise<T>,
): Promise<T> {
  try {
    return await send();
  } catch (error) {
    if (!isApiError(error, "LOCK_TIMEOUT")) throw error;
    return send();
  }
}

/** 체크인·코드 발급 실패를 한 문장으로. 서버 문구가 아니라 코드로 정한다 (API 1장) */
export function checkinErrorText(error: unknown, radiusM: number): string {
  if (!(error instanceof ApiError)) return "잠시 뒤 다시 시도해 주세요.";
  switch (error.code) {
    case "CHECKIN_OUT_OF_RANGE":
      return `스터디 장소에서 ${radiusM}m 안에 있어야 체크인할 수 있어요.\n장소 가까이에서 다시 눌러 주세요.`;
    case "CHECKIN_WINDOW_CLOSED":
      return "지금은 체크인할 수 있는 시간이 아니에요.";
    case "CHECKIN_CODE_INVALID":
      return "코드가 맞지 않거나 만료됐어요.\n주최자에게 지금 코드를 다시 확인해 주세요.";
    case "HOST_NOT_CHECKED_IN":
      return "주최자가 아직 체크인하지 않았어요.\n주최자가 체크인한 뒤에 코드를 받을 수 있어요.";
    case "CHECKIN_METHOD_NOT_ALLOWED":
      return "비대면 스터디는 위치가 아니라 코드로 체크인해요.\n화면을 새로고침해 주세요.";
    case "STUDY_CLOSED":
      return "끝났거나 열리지 않은 스터디예요.";
    case "FORBIDDEN":
      return "이 스터디의 참여자만 체크인할 수 있어요.";
    case "VALIDATION_FAILED":
      return "코드 6자리 숫자를 입력해 주세요.";
    case "LOCK_TIMEOUT":
      return "요청이 몰려 처리하지 못했어요.\n다시 시도해 주세요.";
    case "RATE_LIMITED":
      return "요청이 너무 많아요.\n잠시 뒤 다시 시도해 주세요.";
    case "NETWORK_ERROR":
      return "연결이 불안정해요.\n잠시 뒤 다시 시도해 주세요.";
    default:
      return "잠시 뒤 다시 시도해 주세요.";
  }
}

/** 체크인 결과 이름 */
export function checkinResultLabel(result: "ATTENDED" | "LATE"): string {
  return result === "ATTENDED" ? "출석" : "지각";
}
