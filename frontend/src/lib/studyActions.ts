// 상세 화면의 참여·대기·나가기 버튼을 정하는 규칙 (PLAN T-024, API 4장, DESIGN 6장 상세).
// 화면(React)과 분리해 두어 상태 조합을 표로 검증한다.
import { ApiError } from "./api/errors";
import { hasFinished } from "./studyFormat";
import type { CodeOption } from "./api/meta";
import type {
  CancelType,
  HostOutcome,
  LeavePreview,
  StudyDetail,
  Trust,
} from "./api/studies";

/** 지금 보여 줄 행동. 화면은 이 값 하나로 버튼과 안내를 그린다 */
export type StudyAction =
  | { kind: "none"; text: string }
  | { kind: "login" }
  | { kind: "onboarding" }
  | { kind: "join" }
  | { kind: "join-blocked"; text: string }
  | { kind: "wait"; note: string }
  | { kind: "cancel-wait"; note: string }
  | { kind: "leave"; text: string; host: boolean };

export type ActionContext = {
  study: StudyDetail;
  now: Date;
  /** 로그인 상태. `loading` 이면 버튼을 정하지 않는다 */
  session: "loading" | "anonymous" | "member" | "error";
  /** 회원이 온보딩을 마쳤는가 */
  onboarded: boolean;
  /** 내 직군의 대분류 코드. 온보딩 전이면 null */
  jobCategory: string | null;
  /** 직군 코드 → 이름 (안내 문구용) */
  jobNames: ReadonlyMap<string, string>;
  /** 내 출석 지표. 아직 못 읽었으면 null 이고, 그때는 서버 검증에 맡긴다 */
  myAttendance: Trust | null;
};

/** 신규가 아닐 때의 내 출석률. 신규이거나 모르면 null (신규는 입장 기준을 받지 않는다, PRD 4.7) */
export function ratedAttendance(trust: Trust | null): number | null {
  if (!trust || trust.isNewcomer) return null;
  return trust.attendanceRate;
}

/** 최소 출석률 미달 안내. 내 출석률을 알면 함께 보여 준다 */
export function entryCriteriaText(
  minRate: number | null,
  myRate: number | null,
): string {
  if (minRate === null) return "최소 출석률을 충족하지 못해 참여할 수 없어요.";
  const head = `출석률 ${minRate}% 이상만 참여할 수 있는 스터디예요.`;
  return myRate === null ? head : `${head}\n내 출석률은 ${myRate}%예요.`;
}

/** 직군 코드(대분류 또는 세부 직무)에서 대분류 코드를 찾는다. 목록에 없으면 null */
export function jobCategoryOf(
  jobs: readonly CodeOption[],
  jobCode: string | null,
): string | null {
  if (!jobCode) return null;
  for (const category of jobs) {
    if (category.code === jobCode) return category.code;
    if (category.children.some((child) => child.code === jobCode)) {
      return category.code;
    }
  }
  return null;
}

/** 내보내진 사람에게 보이는 안내 (PRD 4.13 v0.35) */
export const KICKED_TEXT =
  "주최자가 내보내서 이 스터디에는 다시 참여할 수 없어요.";

/**
 * 버튼 결정. `myState` 와 시각으로 정한다. 모집 중 여부는 서버가 준 `recruiting` 을 따른다
 * (신청 마감 `joinClosesAt` 전 + 정원 여유). 대기는 신청 마감 전의 정원이 찬 스터디에서만 된다 (PRD 4.14).
 * 비대면은 열린 공부방이라 시작 뒤에도 끝나기 전이면 참여·나가기가 된다 (PRD 4.4 항목 6, v0.35).
 * 상시 공부방은 신청 마감(`joinClosesAt`)과 정원이 없어(null) 닫힐 때까지 늘 참여할 수 있고 대기가 없다 (PRD 4.15).
 */
export function actionOf(context: ActionContext): StudyAction {
  const { study, now } = context;
  const online = study.kind === "ONLINE";
  const started = new Date(study.startAt).getTime() <= now.getTime();
  const applicationOpen =
    study.joinClosesAt === null ||
    now.getTime() < new Date(study.joinClosesAt).getTime();

  if (study.status !== "ACTIVE") {
    if (study.alwaysOpen)
      return { kind: "none", text: "다른 공부방을 둘러보세요." };
    return {
      kind: "none",
      text:
        study.status === "CANCELLED"
          ? "열리지 않은 스터디예요."
          : "끝난 스터디예요.",
    };
  }
  if (hasFinished(study, now)) {
    // 진행 시간이 끝나면 서버의 종료 처리(KST 자정)를 기다리지 않고 끝난 것으로 보인다 (T-103)
    return { kind: "none", text: "끝난 스터디예요." };
  }
  if (context.session === "loading") return { kind: "none", text: "" };
  if (context.session === "anonymous") return { kind: "login" };
  if (study.myState === "KICKED") return { kind: "none", text: KICKED_TEXT };

  if (study.myState === "HOST") {
    // 시작 뒤에도 주최자는 나갈 수 있다. 대면은 승계 없이(PLAN X-13), 날짜가 있는 비대면은 끝나기 전이면 승계하고,
    // 상시 공부방은 나가면 닫힌다 (PRD 4.15 v0.41)
    return {
      kind: "leave",
      host: true,
      text: !started
        ? "내가 주최하는 스터디예요."
        : online
          ? "지금 열려 있어요."
          : "지금 진행 중이에요.\n나가도 모임은 계속돼요.",
    };
  }
  if (study.myState === "MEMBER") {
    if (online) {
      return {
        kind: "leave",
        host: false,
        text: started
          ? "지금 열려 있어요.\n나갔다가 다시 들어올 수 있어요."
          : "참여 중인 스터디예요.",
      };
    }
    return started
      ? { kind: "none", text: "참여 중인 스터디예요." }
      : { kind: "leave", host: false, text: "참여 중인 스터디예요." };
  }
  if (started && !online) {
    return { kind: "none", text: "지금 진행 중인 스터디예요." };
  }
  if (study.myState === "WAITING") {
    return applicationOpen
      ? {
          kind: "cancel-wait",
          note: "대기 중이에요.\n자리가 나면 알려 드려요.",
        }
      : { kind: "none", text: "신청이 마감됐어요." };
  }

  // myState NONE
  const full = study.capacity !== null && study.memberCount >= study.capacity;
  if (!applicationOpen) return { kind: "none", text: "신청이 마감됐어요." };
  if (full) {
    return { kind: "wait", note: "정원이 찼어요.\n자리가 나면 알려 드려요." };
  }
  if (context.session === "error") {
    return { kind: "none", text: "로그인 상태를 확인하지 못했어요." };
  }
  if (!context.onboarded) return { kind: "onboarding" };

  const targets = study.targetJobCodes;
  if (
    targets.length > 0 &&
    (context.jobCategory === null || !targets.includes(context.jobCategory))
  ) {
    const names = targets.map((code) => context.jobNames.get(code) ?? code);
    return {
      kind: "join-blocked",
      text: `희망 직군(${names.join(", ")})이 아니라 참여할 수 없어요.`,
    };
  }
  const minRate = study.entryCriteria.minAttendanceRate;
  const myRate = ratedAttendance(context.myAttendance);
  if (minRate !== null && myRate !== null && myRate < minRate) {
    return { kind: "join-blocked", text: entryCriteriaText(minRate, myRate) };
  }
  return { kind: "join" };
}

/**
 * 신청·대기·나가기 실패를 한 문장으로. 서버 문구가 아니라 코드로 정한다 (API 1장).
 * 입장 기준 미달은 스터디 기준과 내 출석률을 알면 숫자로 알려 준다.
 */
export function actionErrorText(
  error: unknown,
  criteria: {
    minRate: number | null;
    myRate: number | null;
    /** 비대면은 시작 뒤에도 나갈 수 있어 "끝난" 경우만 막힌다 */
    online?: boolean;
  } = {
    minRate: null,
    myRate: null,
  },
): string {
  if (!(error instanceof ApiError)) return "잠시 뒤 다시 시도해 주세요.";
  switch (error.code) {
    case "STUDY_FULL":
      return "방금 정원이 찼어요.\n대기하기를 누르면 자리가 날 때 알려 드려요.";
    case "STUDY_NOT_FULL":
      return "자리가 생겼어요.\n참여하기를 눌러 주세요.";
    case "STUDY_NOT_RECRUITING":
      return "신청이 마감됐어요.";
    case "ALREADY_JOINED":
      return "이미 참여 중이에요.";
    case "ALREADY_WAITING":
      return "이미 대기 중이에요.";
    case "ENTRY_CRITERIA_NOT_MET":
      return entryCriteriaText(criteria.minRate, criteria.myRate);
    case "JOB_NOT_ALLOWED":
      return "희망 직군이 아니라 참여할 수 없어요.";
    case "KICKED_FROM_STUDY":
      return KICKED_TEXT;
    case "USER_RESTRICTED":
      return error.until
        ? `이용 제한 중이라 ${formatUntil(error.until)}까지 신청할 수 없어요.`
        : "이용 제한 중이라 신청할 수 없어요.";
    case "ONBOARDING_REQUIRED":
      return "닉네임·직군·지역을 먼저 입력해 주세요.";
    case "SESSION_STARTED":
      return criteria.online
        ? "끝난 스터디라 나갈 수 없어요."
        : "이미 시작했거나 끝난 스터디라 나갈 수 없어요.";
    case "STUDY_CLOSED":
      return "끝났거나 열리지 않은 스터디예요.";
    case "LOCK_TIMEOUT":
      return "요청이 몰렸어요.\n한 번 더 눌러 주세요.";
    case "NETWORK_ERROR":
      return "연결이 불안정해요.\n잠시 뒤 다시 시도해 주세요.";
    default:
      return "잠시 뒤 다시 시도해 주세요.";
  }
}

/** 오류 뒤에 상세를 다시 읽어야 하는가 (화면의 상태가 서버와 어긋났을 때) */
export function shouldRefetchAfter(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    [
      "STUDY_FULL",
      "STUDY_NOT_FULL",
      "STUDY_NOT_RECRUITING",
      "ALREADY_JOINED",
      "ALREADY_WAITING",
      "SESSION_STARTED",
      "STUDY_CLOSED",
      "KICKED_FROM_STUDY",
    ].includes(error.code ?? "")
  );
}

/** 이용 제한 종료 시각을 "11월 25일 오후 2:00" 로 */
function formatUntil(until: string): string {
  const kst = new Date(new Date(until).getTime() + 9 * 60 * 60 * 1000);
  const hour = kst.getUTCHours();
  const minute = String(kst.getUTCMinutes()).padStart(2, "0");
  const period = hour < 12 ? "오전" : "오후";
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${kst.getUTCMonth() + 1}월 ${kst.getUTCDate()}일 ${period} ${hour12}:${minute}`;
}

/** 나가기 확인 창의 제목과 설명 (사전 조회 결과로 정한다) */
export function leaveConfirmText(
  preview: LeavePreview,
  online = false,
): {
  title: string;
  lines: string[];
  confirm: string;
} {
  if (preview.hostOutcome) {
    return hostLeaveText(preview.hostOutcome, preview.penaltyApplies, online);
  }
  return participantLeaveText(
    preview.cancelType,
    preview.penaltyApplies,
    online,
  );
}

function participantLeaveText(
  cancelType: CancelType | undefined,
  penaltyApplies: boolean,
  online: boolean,
) {
  if (online) {
    // 비대면은 출석이 없어 언제 나가도 기록·감점이 없다 (PRD 4.4 항목 6, v0.35)
    return {
      title: "나갈까요?",
      lines: [
        "기록이나 감점은 없어요.",
        "열려 있는 동안 언제든 다시 들어올 수 있어요.",
      ],
      confirm: "나가기",
    };
  }
  const lines =
    cancelType === "LATE" || penaltyApplies
      ? [
          "시작 3시간 안이라 직전 취소로 기록돼요.",
          "출석률에 반영되니 꼭 필요할 때만 취소해 주세요.",
        ]
      : [
          // 사전 취소여도 "3시간 안에 취소하면 불이익"을 먼저 알린다 (2026-12-15 사용자 요청, T-096)
          "시작 3시간 안에 취소하면 직전 취소로 기록돼 출석률이 깎일 수 있어요.",
          "지금은 시작까지 3시간 넘게 남아 출석률에 영향이 없어요.",
        ];
  return { title: "참여를 취소할까요?", lines, confirm: "참여 취소" };
}

function hostLeaveText(
  outcome: HostOutcome,
  penaltyApplies: boolean,
  online: boolean,
) {
  if (outcome === "CLOSED") {
    // 상시 공부방은 승계하지 않고 닫는다. 회의방은 주최자 계정의 것이라 넘겨받아도 관리할 수 없다 (PRD 4.15 v0.41)
    return {
      title: "공부방을 닫을까요?",
      lines: [
        "주최자가 나가면 공부방이 닫혀요.\n참여 중인 분들에게 알리고 채팅방도 닫혀요.",
        "닫은 공부방은 다시 열 수 없어요.\n기록이나 감점은 없어요.",
      ],
      confirm: "공부방 닫기",
    };
  }
  if (outcome === "CANCELLED") {
    if (online) {
      // 비대면은 승계하지 않아 주최자가 나가면 참여자가 있어도 취소된다 (PRD 4.13 v0.42)
      return {
        title: "스터디를 취소할까요?",
        lines: [
          "주최자가 나가면 비대면 스터디는 취소돼요.\n참여 중인 분들에게 알리고 채팅방도 닫혀요.",
          "취소한 스터디는 되돌릴 수 없어요.\n기록이나 감점은 없어요.",
        ],
        confirm: "스터디 취소",
      };
    }
    return {
      title: "스터디를 취소할까요?",
      lines: [
        "남은 참여자가 없어서 스터디가 취소돼요.",
        "대기 중인 분들에게는 취소 소식이 가요.",
      ],
      confirm: "스터디 취소",
    };
  }
  if (outcome === "LEFT_AFTER_START") {
    return {
      title: "주최에서 나갈까요?",
      lines: [
        "이미 시작해서 새 주최자를 정하지 않아요.",
        "모임은 그대로 진행되고, 체크인 전이라면 미도착 규칙이 적용돼요.",
      ],
      confirm: "나가기",
    };
  }
  const lines = [
    "주최자가 나가면 남은 사람 중 한 명이 무작위로 주최자가 돼요.\n일정과 장소는 그대로예요.",
  ];
  if (penaltyApplies) {
    lines.push("시작 3시간 안이라 주최자 지표에 -1점이 기록돼요.");
  }
  return {
    title: "주최를 넘기고 나갈까요?",
    lines,
    confirm: "주최 넘기고 나가기",
  };
}

/** 나가기를 마친 뒤 알릴 한 줄 */
export function leftNotice(result: {
  cancelType?: CancelType;
  outcome?: HostOutcome;
}): string {
  switch (result.outcome) {
    case "TRANSFERRED":
      return "나갔어요.\n새 주최자가 정해졌어요.";
    case "CANCELLED":
      return "스터디를 취소했어요.";
    case "LEFT_AFTER_START":
      return "나갔어요.\n모임은 그대로 진행돼요.";
    case "CLOSED":
      return "공부방을 닫았어요.";
    default:
      // 비대면 참여자는 취소 구분이 없다 (cancelType 없음)
      return result.cancelType
        ? "참여를 취소했어요."
        : "나갔어요.\n열려 있는 동안 다시 들어올 수 있어요.";
  }
}

/**
 * 스터디 관리(수정·정원 변경) 실패를 한 문장으로 (PLAN T-026). `memberCount` 는 정원 감소 안내에 쓴다.
 * 필드 오류(`VALIDATION_FAILED`)는 서버가 준 칸별 문구를 이어 붙인다.
 */
export function manageErrorText(
  error: unknown,
  memberCount: number,
  online = false,
): string {
  if (!(error instanceof ApiError)) return "잠시 뒤 다시 시도해 주세요.";
  switch (error.code) {
    case "SCHEDULE_LOCKED":
      return `참여자가 있거나 이미 시작해서 ${online ? "일정은" : "일정·장소는"} 바꿀 수 없어요.\n새 스터디를 만들어 주세요.`;
    case "CAPACITY_BELOW_MEMBERS":
      return `지금 참여자가 ${memberCount}명이라 그보다 적게 줄일 수 없어요.`;
    case "STUDY_CLOSED":
      return "끝났거나 열리지 않은 스터디는 바꿀 수 없어요.";
    case "FORBIDDEN":
      return "주최자만 바꿀 수 있어요.";
    case "VALIDATION_FAILED":
      return error.fieldErrors.length > 0
        ? error.fieldErrors.map((field) => field.message).join(" ")
        : "입력한 값을 확인해 주세요.";
    case "LOCK_TIMEOUT":
      return "요청이 몰렸어요.\n한 번 더 눌러 주세요.";
    case "NETWORK_ERROR":
      return "연결이 불안정해요.\n잠시 뒤 다시 시도해 주세요.";
    default:
      return "잠시 뒤 다시 시도해 주세요.";
  }
}

/** 내보내기 실패를 한 문장으로 (API 4장) */
export function kickErrorText(error: unknown): string {
  if (!(error instanceof ApiError)) return "잠시 뒤 다시 시도해 주세요.";
  switch (error.code) {
    case "NOT_FOUND":
      return "이미 나간 분이에요.";
    case "STUDY_CLOSED":
      return "끝났거나 열리지 않은 스터디예요.";
    case "KICK_NOT_ALLOWED":
      return "대면 스터디에서는 내보낼 수 없어요.";
    case "FORBIDDEN":
      return "주최자만 내보낼 수 있어요.";
    case "LOCK_TIMEOUT":
      return "요청이 몰렸어요.\n한 번 더 눌러 주세요.";
    case "NETWORK_ERROR":
      return "연결이 불안정해요.\n잠시 뒤 다시 시도해 주세요.";
    default:
      return "잠시 뒤 다시 시도해 주세요.";
  }
}

/**
 * 주최자가 스터디를 취소할 수 있는가: 나가면 파투되는 때. 대면은 나 말고 참여자가 없고 시작 전일 때, 시간을 정한
 * 비대면은 승계하지 않으므로 참여자가 있어도 끝나기 전이면 (PRD 4.13 v0.42). 서버는 주최자 나가기로 처리한다
 * (PRD 4.13A, API 4장). 관리 화면의 "스터디 취소"와 상세의 버튼 이름에 쓴다.
 * 상시 공부방은 참여자가 있어도 "공부방 닫기"로 닫으므로 여기서는 늘 `false` 다 (PRD 4.15, `canCloseRoom`).
 */
export function canCancelStudy(
  study: Pick<
    StudyDetail,
    | "myState"
    | "memberCount"
    | "status"
    | "kind"
    | "joinClosesAt"
    | "startAt"
    | "alwaysOpen"
  >,
  now: Date,
): boolean {
  if (study.alwaysOpen) return false;
  if (study.myState !== "HOST") return false;
  if (study.kind !== "ONLINE" && study.memberCount > 1) return false;
  if (study.status !== "ACTIVE") return false;
  const until = study.kind === "ONLINE" ? study.joinClosesAt : study.startAt;
  return until !== null && now.getTime() < new Date(until).getTime();
}

/** 주최자가 상시 공부방을 닫을 수 있는가: 진행 중이면 참여자가 있어도 언제든 (PRD 4.15) */
export function canCloseRoom(
  study: Pick<StudyDetail, "myState" | "status" | "alwaysOpen">,
): boolean {
  return (
    study.alwaysOpen && study.myState === "HOST" && study.status === "ACTIVE"
  );
}

/** 공부방 닫기 실패를 한 문장으로 (API 4장 `POST /studies/{id}/close`) */
export function closeRoomErrorText(error: unknown): string {
  if (!(error instanceof ApiError)) return "잠시 뒤 다시 시도해 주세요.";
  switch (error.code) {
    case "STUDY_CLOSED":
      return "이미 닫힌 공부방이에요.";
    case "FORBIDDEN":
      return "주최자만 닫을 수 있어요.";
    case "LOCK_TIMEOUT":
      return "요청이 몰렸어요.\n한 번 더 눌러 주세요.";
    case "NETWORK_ERROR":
      return "연결이 불안정해요.\n잠시 뒤 다시 시도해 주세요.";
    default:
      return "잠시 뒤 다시 시도해 주세요.";
  }
}
