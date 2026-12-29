import { describe, expect, it } from "vitest";
import { ApiError } from "./api/errors";
import type { CodeOption } from "./api/meta";
import type { MyState, StudyDetail } from "./api/studies";
import {
  actionErrorText,
  actionOf,
  canCancelStudy,
  canCloseRoom,
  closeRoomErrorText,
  jobCategoryOf,
  KICKED_TEXT,
  kickErrorText,
  leaveConfirmText,
  leftNotice,
  manageErrorText,
  shouldRefetchAfter,
  type ActionContext,
} from "./studyActions";

const NOW = new Date("2026-11-18T01:00:00Z");

const BASE = {
  id: 1,
  status: "ACTIVE",
  startAt: "2026-11-20T05:00:00Z",
  durationMin: 120,
  checkinOpensAt: "2026-11-20T04:50:00Z",
  joinClosesAt: "2026-11-20T04:50:00Z",
  capacity: 4,
  memberCount: 2,
  targetJobCodes: [],
  myState: "NONE",
  entryCriteria: { minAttendanceRate: null },
} as unknown as StudyDetail;

const rated = (rate: number) => ({
  attendanceRate: rate,
  windowCount: 10,
  noShow: 0,
  late: 0,
  lateCancel: 0,
  isNewcomer: false,
});

function context(
  study: Partial<StudyDetail> = {},
  rest: Partial<ActionContext> = {},
): ActionContext {
  return {
    study: { ...BASE, ...study },
    now: NOW,
    session: "member",
    onboarded: true,
    jobCategory: "IT",
    jobNames: new Map([
      ["IT", "IT·개발"],
      ["DESIGN", "디자인"],
    ]),
    myAttendance: null,
    ...rest,
  };
}

const jobs: CodeOption[] = [
  {
    code: "IT",
    name: "IT·개발",
    children: [{ code: "IT_BACKEND", name: "백엔드", children: [] }],
  },
  { code: "DESIGN", name: "디자인", children: [] },
];

describe("actionOf", () => {
  it("로그인 상태에 따라 비회원은 로그인 안내, 확인 중이면 아무것도 정하지 않는다", () => {
    expect(actionOf(context({}, { session: "anonymous" }))).toEqual({
      kind: "login",
    });
    expect(actionOf(context({}, { session: "loading" }))).toEqual({
      kind: "none",
      text: "",
    });
  });

  it("종료·파투된 스터디는 상태 설명만 보여 준다", () => {
    expect(actionOf(context({ status: "ENDED" }))).toEqual({
      kind: "none",
      text: "끝난 스터디예요.",
    });
    expect(actionOf(context({ status: "CANCELLED" }))).toEqual({
      kind: "none",
      text: "열리지 않은 스터디예요.",
    });
  });

  it.each<[MyState, string]>([
    ["NONE", "join"],
    ["MEMBER", "leave"],
    ["HOST", "leave"],
  ])("모집 중에 myState %s 이면 %s 버튼이다", (myState, kind) => {
    expect(actionOf(context({ myState })).kind).toBe(kind);
  });

  it("정원이 찼으면 대기하기, 대기 중이면 대기 취소다", () => {
    expect(actionOf(context({ memberCount: 4 })).kind).toBe("wait");
    expect(actionOf(context({ memberCount: 4, myState: "WAITING" })).kind).toBe(
      "cancel-wait",
    );
  });

  it("체크인이 열린 뒤에는 신청도 대기도 마감이다", () => {
    const late = { now: new Date("2026-11-20T04:50:00Z") };
    expect(actionOf(context({}, late))).toEqual({
      kind: "none",
      text: "신청이 마감됐어요.",
    });
    expect(actionOf(context({ memberCount: 4 }, late)).kind).toBe("none");
    expect(actionOf(context({ myState: "WAITING" }, late)).kind).toBe("none");
  });

  it("시작한 뒤에는 참여자는 나갈 수 없고 주최자만 나갈 수 있다", () => {
    const started = { now: new Date("2026-11-20T05:10:00Z") };
    expect(actionOf(context({ myState: "MEMBER" }, started))).toEqual({
      kind: "none",
      text: "참여 중인 스터디예요.",
    });
    expect(actionOf(context({ myState: "HOST" }, started))).toMatchObject({
      kind: "leave",
      host: true,
    });
    expect(actionOf(context({}, started))).toEqual({
      kind: "none",
      text: "지금 진행 중인 스터디예요.",
    });
  });

  it("온보딩 전이면 프로필 입력을 안내한다", () => {
    expect(actionOf(context({}, { onboarded: false })).kind).toBe("onboarding");
  });

  it("희망 직군이 아니면 신청 전에 이유를 알려 주고, 맞으면 신청할 수 있다", () => {
    const study = { targetJobCodes: ["DESIGN"] };
    expect(actionOf(context(study))).toEqual({
      kind: "join-blocked",
      text: "희망 직군(디자인)이 아니라 참여할 수 없어요.",
    });
    expect(actionOf(context(study, { jobCategory: "DESIGN" })).kind).toBe(
      "join",
    );
    expect(actionOf(context(study, { jobCategory: null })).kind).toBe(
      "join-blocked",
    );
  });

  it("출석률이 최소 출석률보다 낮으면 숫자와 함께 막고, 신규이거나 모르면 신청할 수 있다", () => {
    const study = { entryCriteria: { minAttendanceRate: 70 } };
    expect(actionOf(context(study, { myAttendance: rated(50) }))).toEqual({
      kind: "join-blocked",
      text: "출석률 70% 이상만 참여할 수 있는 스터디예요.\n내 출석률은 50%예요.",
    });
    expect(actionOf(context(study, { myAttendance: rated(70) })).kind).toBe(
      "join",
    );
    expect(
      actionOf(
        context(study, {
          myAttendance: { ...rated(0), attendanceRate: null, isNewcomer: true },
        }),
      ).kind,
    ).toBe("join");
    expect(actionOf(context(study)).kind).toBe("join");
  });
});

describe("jobCategoryOf", () => {
  it("세부 직무 코드에서 대분류를 찾고, 목록에 없으면 null 이다", () => {
    expect(jobCategoryOf(jobs, "IT_BACKEND")).toBe("IT");
    expect(jobCategoryOf(jobs, "DESIGN")).toBe("DESIGN");
    expect(jobCategoryOf(jobs, "NOPE")).toBeNull();
    expect(jobCategoryOf(jobs, null)).toBeNull();
  });
});

describe("actionErrorText", () => {
  const error = (code: string, until?: string) =>
    new ApiError({ status: 409, code, until });

  it("오류 코드별 안내를 낸다", () => {
    expect(actionErrorText(error("STUDY_FULL"))).toContain("대기하기");
    expect(actionErrorText(error("ENTRY_CRITERIA_NOT_MET"))).toContain(
      "최소 출석률",
    );
    expect(
      actionErrorText(error("ENTRY_CRITERIA_NOT_MET"), {
        minRate: 70,
        myRate: 55.5,
      }),
    ).toBe(
      "출석률 70% 이상만 참여할 수 있는 스터디예요.\n내 출석률은 55.5%예요.",
    );
    expect(
      actionErrorText(error("ENTRY_CRITERIA_NOT_MET"), {
        minRate: 70,
        myRate: null,
      }),
    ).toBe("출석률 70% 이상만 참여할 수 있는 스터디예요.");
    expect(actionErrorText(error("LOCK_TIMEOUT"))).toContain("한 번 더");
    expect(actionErrorText(error("JOB_NOT_ALLOWED"))).toContain("희망 직군");
    expect(
      actionErrorText(new ApiError({ status: 0, code: "NETWORK_ERROR" })),
    ).toContain("연결");
    expect(actionErrorText(new Error("x"))).toContain("다시 시도");
  });

  it("이용 제한은 끝나는 시각(KST)을 알려 준다", () => {
    expect(
      actionErrorText(error("USER_RESTRICTED", "2026-11-25T05:00:00Z")),
    ).toBe("이용 제한 중이라 11월 25일 오후 2:00까지 신청할 수 없어요.");
    expect(actionErrorText(error("USER_RESTRICTED"))).toBe(
      "이용 제한 중이라 신청할 수 없어요.",
    );
  });
});

describe("shouldRefetchAfter", () => {
  it("화면 상태가 서버와 어긋난 오류만 다시 읽는다", () => {
    expect(
      shouldRefetchAfter(new ApiError({ status: 409, code: "STUDY_FULL" })),
    ).toBe(true);
    expect(
      shouldRefetchAfter(new ApiError({ status: 409, code: "LOCK_TIMEOUT" })),
    ).toBe(false);
    expect(shouldRefetchAfter(new Error("x"))).toBe(false);
  });
});

describe("leaveConfirmText", () => {
  it("참여자: 사전 취소도 3시간 안 취소의 불이익을 먼저 알리고 지금은 영향 없다고 덧붙인다. 직전 취소는 기록 안내", () => {
    const early = leaveConfirmText({
      cancelType: "EARLY",
      penaltyApplies: false,
    }).lines;
    expect(early[0]).toContain("출석률이 깎일 수 있어요");
    expect(early.join(" ")).toContain("영향이 없어요");
    expect(
      leaveConfirmText({ cancelType: "LATE", penaltyApplies: true }).lines.join(
        " ",
      ),
    ).toContain("직전 취소");
  });

  it("주최자: 승계·감점·파투·시작 후를 각각 안내한다", () => {
    const transferred = leaveConfirmText({
      hostOutcome: "TRANSFERRED",
      penaltyApplies: true,
    });
    expect(transferred.lines.join(" ")).toContain("무작위");
    expect(transferred.lines.join(" ")).toContain("-1점");
    expect(
      leaveConfirmText({
        hostOutcome: "TRANSFERRED",
        penaltyApplies: false,
      }).lines.join(" "),
    ).not.toContain("-1점");
    expect(
      leaveConfirmText({ hostOutcome: "CANCELLED", penaltyApplies: false })
        .confirm,
    ).toBe("스터디 취소");
    expect(
      leaveConfirmText({
        hostOutcome: "LEFT_AFTER_START",
        penaltyApplies: false,
      }).lines.join(" "),
    ).toContain("새 주최자를 정하지 않아요");
  });
});

describe("leftNotice", () => {
  it("결과별 한 줄을 돌려준다", () => {
    expect(leftNotice({ cancelType: "EARLY" })).toBe("참여를 취소했어요.");
    expect(leftNotice({ outcome: "CANCELLED" })).toBe("스터디를 취소했어요.");
    expect(leftNotice({ outcome: "TRANSFERRED" })).toContain("새 주최자");
    expect(leftNotice({ outcome: "CLOSED" })).toBe("공부방을 닫았어요.");
  });

  it("상시 공부방 주최자가 나가면 승계 없이 닫힌다고 확인한다 (PRD 4.15 v0.41)", () => {
    const text = leaveConfirmText(
      { hostOutcome: "CLOSED", penaltyApplies: false },
      true,
    );
    expect(text.title).toBe("공부방을 닫을까요?");
    expect(text.confirm).toBe("공부방 닫기");
    expect(text.lines.join(" ")).toContain("다시 열 수 없어요");
    expect(text.lines.join(" ")).not.toContain("주최자가 돼요");
  });
});

describe("진행 방식에 맞춘 문구 (T-090)", () => {
  it("비대면 주최자가 나가면 참여자가 있어도 취소된다고 알리고, 대면은 무작위 승계를 알린다 (PRD 4.13 v0.42)", () => {
    const online = leaveConfirmText(
      { hostOutcome: "CANCELLED", penaltyApplies: false },
      true,
    );
    expect(online.title).toBe("스터디를 취소할까요?");
    expect(online.confirm).toBe("스터디 취소");
    expect(online.lines.join(" ")).toContain("참여 중인 분들에게 알리고");
    expect(online.lines.join(" ")).not.toContain("남은 참여자가 없어서");
    expect(
      leaveConfirmText({ hostOutcome: "TRANSFERRED", penaltyApplies: false })
        .lines[0],
    ).toContain("남은 사람 중 한 명이 무작위로 주최자가 돼요");
  });

  it("비대면 일정 잠금 오류에는 장소를 말하지 않는다", () => {
    const locked = new ApiError({ status: 409, code: "SCHEDULE_LOCKED" });
    expect(manageErrorText(locked, 2, true)).toContain("일정은 바꿀 수 없어요");
    expect(manageErrorText(locked, 2, true)).not.toContain("장소");
    expect(manageErrorText(locked, 2)).toContain("일정·장소는 바꿀 수 없어요");
  });
});

describe("진행 시간이 끝난 스터디 (T-103)", () => {
  it("참여자·주최자 모두에게 끝났다고만 보인다 (나가기·참여 버튼 없음)", () => {
    // 3시간 전에 시작한 2시간짜리. 서버는 아직 ACTIVE 다
    const finished = {
      startAt: "2026-11-17T22:00:00Z",
      status: "ACTIVE" as const,
    };
    for (const myState of ["MEMBER", "HOST", "NONE"] as const) {
      expect(actionOf(context({ ...finished, myState }))).toEqual({
        kind: "none",
        text: "끝난 스터디예요.",
      });
    }
  });
});

describe("비대면 열린 공부방 (PRD 4.4 항목 6·4.13 v0.35)", () => {
  // 2026-11-18 01:00 에 시작해 03:00 에 끝난다. 지금은 시작 30분 뒤
  const OPEN_NOW = new Date("2026-11-18T01:30:00Z");
  const ONLINE = {
    kind: "ONLINE",
    startAt: "2026-11-18T01:00:00Z",
    durationMin: 120,
    checkinOpensAt: null,
    checkinClosesAt: null,
    joinClosesAt: "2026-11-18T03:00:00Z",
  } as Partial<StudyDetail>;

  it("시작 뒤에도 끝나기 전이면 참여할 수 있다", () => {
    expect(actionOf(context(ONLINE, { now: OPEN_NOW }))).toEqual({
      kind: "join",
    });
  });

  it("참여자는 시작 뒤에도 나갈 수 있고, 주최자는 나가면 승계된다고 알린다", () => {
    expect(
      actionOf(context({ ...ONLINE, myState: "MEMBER" }, { now: OPEN_NOW })),
    ).toMatchObject({ kind: "leave", host: false });
    expect(
      actionOf(context({ ...ONLINE, myState: "HOST" }, { now: OPEN_NOW })),
    ).toMatchObject({
      kind: "leave",
      host: true,
      text: "지금 열려 있어요.",
    });
  });

  it("내보내진 사람에게는 버튼 없이 다시 참여할 수 없다고 알린다", () => {
    expect(
      actionOf(context({ ...ONLINE, myState: "KICKED" }, { now: OPEN_NOW })),
    ).toEqual({ kind: "none", text: KICKED_TEXT });
    expect(
      actionErrorText(new ApiError({ status: 403, code: "KICKED_FROM_STUDY" })),
    ).toBe(KICKED_TEXT);
    expect(
      shouldRefetchAfter(
        new ApiError({ status: 403, code: "KICKED_FROM_STUDY" }),
      ),
    ).toBe(true);
  });

  it("끝나는 시각이 지나면 끝난 스터디다", () => {
    expect(
      actionOf(context(ONLINE, { now: new Date("2026-11-18T03:00:00Z") })),
    ).toEqual({ kind: "none", text: "끝난 스터디예요." });
  });

  it("나가기 확인은 기록·감점이 없다고 알리고, 나간 뒤에는 다시 들어올 수 있다고 한다", () => {
    expect(leaveConfirmText({ penaltyApplies: false }, true)).toEqual({
      title: "나갈까요?",
      lines: [
        "기록이나 감점은 없어요.",
        "열려 있는 동안 언제든 다시 들어올 수 있어요.",
      ],
      confirm: "나가기",
    });
    expect(leftNotice({})).toBe(
      "나갔어요.\n열려 있는 동안 다시 들어올 수 있어요.",
    );
    expect(leftNotice({ cancelType: "EARLY" })).toBe("참여를 취소했어요.");
  });

  it("내보내기 실패를 코드로 안내한다", () => {
    expect(
      kickErrorText(new ApiError({ status: 404, code: "NOT_FOUND" })),
    ).toBe("이미 나간 분이에요.");
    expect(
      kickErrorText(new ApiError({ status: 409, code: "STUDY_CLOSED" })),
    ).toBe("끝났거나 열리지 않은 스터디예요.");
  });
});

describe("시간을 정한 비대면 (PRD 4.15 v0.42)", () => {
  // 모레 오후 2시부터 2시간. 신청 마감은 끝나는 시각이다
  const TIMED = {
    ...BASE,
    kind: "ONLINE",
    alwaysOpen: false,
    startAt: "2026-11-20T05:00:00Z",
    durationMin: 120,
    joinClosesAt: "2026-11-20T07:00:00Z",
    myState: "HOST",
    status: "ACTIVE",
  } as StudyDetail;

  it("주최자는 참여자가 있어도 끝나기 전이면 스터디를 취소할 수 있다. 대면은 혼자일 때만이다", () => {
    expect(canCancelStudy({ ...TIMED, memberCount: 3 }, NOW)).toBe(true);
    expect(canCancelStudy({ ...TIMED, memberCount: 1 }, NOW)).toBe(true);
    expect(
      canCancelStudy(
        { ...TIMED, memberCount: 3 },
        new Date("2026-11-20T07:00:00Z"),
      ),
    ).toBe(false);
    expect(
      canCancelStudy({ ...TIMED, memberCount: 3, myState: "MEMBER" }, NOW),
    ).toBe(false);
    expect(
      canCancelStudy({ ...TIMED, kind: "OFFLINE", memberCount: 3 }, NOW),
    ).toBe(false);
  });
});

describe("비대면 상시 공부방 (PRD 4.15 v0.40)", () => {
  // 열흘 전에 열었고 진행 시간·정원·신청 마감이 없다
  const ROOM = {
    kind: "ONLINE",
    alwaysOpen: true,
    startAt: "2026-11-08T01:00:00Z",
    durationMin: null,
    capacity: null,
    memberCount: 30,
    checkinOpensAt: null,
    checkinClosesAt: null,
    joinClosesAt: null,
  } as Partial<StudyDetail>;

  it("몇 명이 있든 정원·마감 없이 참여할 수 있고 대기는 없다", () => {
    expect(actionOf(context(ROOM))).toEqual({ kind: "join" });
  });

  it("참여자는 언제든 나갈 수 있다", () => {
    expect(actionOf(context({ ...ROOM, myState: "MEMBER" }))).toMatchObject({
      kind: "leave",
      host: false,
    });
  });

  it("주최자는 스터디 취소 대신 언제든 공부방을 닫는다", () => {
    const hosted = {
      ...BASE,
      ...ROOM,
      myState: "HOST" as MyState,
      memberCount: 1,
    } as StudyDetail;
    expect(canCancelStudy(hosted, NOW)).toBe(false);
    expect(canCloseRoom(hosted)).toBe(true);
    expect(canCloseRoom({ ...hosted, myState: "MEMBER" })).toBe(false);
    expect(canCloseRoom({ ...hosted, status: "ENDED" })).toBe(false);
    expect(canCloseRoom({ ...hosted, alwaysOpen: false })).toBe(false);
  });

  it("닫기 실패를 코드로 알린다", () => {
    expect(
      closeRoomErrorText(new ApiError({ status: 409, code: "STUDY_CLOSED" })),
    ).toBe("이미 닫힌 공부방이에요.");
    expect(
      closeRoomErrorText(new ApiError({ status: 403, code: "FORBIDDEN" })),
    ).toBe("주최자만 닫을 수 있어요.");
  });
});
