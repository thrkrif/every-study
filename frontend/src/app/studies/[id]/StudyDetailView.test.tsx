import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StudyDetailView } from "./StudyDetailView";

// 지도 표시는 브라우저 SDK 가 필요하므로 테스트에서는 불러오지 못한 것으로 둔다
vi.mock("@/lib/kakaoMap", async (original) => ({
  ...(await original<typeof import("@/lib/kakaoMap")>()),
  loadKakaoMaps: () => Promise.reject(new Error("테스트에는 지도가 없다")),
}));

const BASE_URL = "http://api.test";
// KST 2026-11-18(수) 10:00
const NOW = new Date("2026-11-18T01:00:00Z");

const META = {
  topics: [{ code: "JOB_PREP", name: "취업준비", children: [] }],
  jobs: [{ code: "IT", name: "IT·개발", children: [] }],
  online: {
    capacityMax: 10,
    openableDays: 6,
    recentEntryDays: 7,
    meetingServices: [
      {
        code: "DISCORD",
        name: "디스코드",
        hosts: ["discord.gg", "discord.com"],
        retired: false,
      },
      { code: "ZEP", name: "ZEP", hosts: ["zep.us"], retired: false },
      // 줌은 v0.43에 뺐다. 이미 만든 스터디는 그대로 보이고 들어갈 수 있다
      { code: "ZOOM", name: "줌", hosts: ["zoom.us"], retired: true },
    ],
  },
  regions: [
    { code: "SEOUL", name: "서울", children: [] },
    {
      code: "GYEONGGI",
      name: "경기",
      selectable: false,
      children: [
        {
          code: "GYEONGGI_SOUTH",
          name: "경기 남부",
          selectable: true,
          description: "수원·용인·화성·오산·평택·안성",
          children: [],
        },
      ],
    },
  ],
  study: {
    capacityMin: 2,
    capacityMax: 6,
    openableDays: 14,
    startMinuteUnit: 10,
    durationMinuteUnit: 10,
    durationMinMinutes: 30,
    durationMaxMinutes: 720,
    minAttendanceRates: [50],
  },
  checkin: { radiusMeters: 150 },
};

const newcomer = {
  attendanceRate: null,
  windowCount: 0,
  noShow: 0,
  late: 0,
  lateCancel: 0,
  isNewcomer: true,
};

const DETAIL = {
  id: 1,
  kind: "OFFLINE",
  meetingService: null,
  meetingUrl: null,
  title: "면접 스터디",
  description: "모의 면접을 서로 해 줘요",
  topicCode: "JOB_PREP",
  districtCode: "GYEONGGI_SOUTH",
  place: {
    name: "예시 장소 (팔달구)",
    address: "경기 수원시 팔달구",
    latitude: 37.2826,
    longitude: 127.0196,
  },
  startAt: "2026-11-20T05:00:00Z",
  durationMin: 120,
  sessionDate: "2026-11-20",
  status: "ACTIVE",
  recruiting: true,
  capacity: 4,
  memberCount: 2,
  targetJobCodes: [],
  entryCriteria: { minAttendanceRate: null },
  host: {
    userId: 7,
    nickname: "주최자",
    stats: { hostedCount: 0, leftWithinWindowCount: 0, showCountOnly: true },
  },
  members: [
    { userId: 7, nickname: "주최자", trust: newcomer },
    {
      userId: 8,
      nickname: null,
      trust: { ...newcomer, isNewcomer: false, attendanceRate: 92 },
    },
  ],
  myState: "NONE",
  scheduleEditable: false,
  checkinOpensAt: "2026-11-20T04:50:00Z",
  joinClosesAt: "2026-11-20T04:50:00Z",
  checkinClosesAt: "2026-11-20T05:20:00Z",
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const fetchMock = vi.fn<typeof fetch>();

function renderDetail(id: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <StudyDetailView id={id} now={() => NOW} />
    </QueryClientProvider>,
  );
}

describe("StudyDetailView", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", BASE_URL);
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockImplementation(async (url) => {
      const path = new URL(String(url)).pathname.replace("/api/v1", "");
      if (path === "/me" || path === "/auth/refresh")
        return json(401, { status: 401, code: "UNAUTHENTICATED" });
      if (path === "/meta/options") return json(200, META);
      if (path === "/studies/1") return json(200, DETAIL);
      return json(404, { status: 404, code: "NOT_FOUND" });
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it("비회원도 상세를 보고, 참여는 로그인 안내로 바뀐다", async () => {
    renderDetail("1");

    expect(
      await screen.findByRole("heading", { name: "면접 스터디" }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText("11월 20일 금요일 오후 2:00").length,
    ).toBeGreaterThan(0);
    expect(screen.getByText(/신청 마감 오후 1:50/)).toBeInTheDocument();
    expect(screen.getByText("모의 면접을 서로 해 줘요")).toBeInTheDocument();
    expect(screen.getByText("입장 기준 없음")).toBeInTheDocument();
    expect(screen.getByText("직군 무관")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "카카오맵에서 보기" }),
    ).toHaveAttribute(
      "href",
      expect.stringContaining("map.kakao.com/link/map/"),
    );
    // 참여자: 주최 표시, 탈퇴한 사용자, 출석 지표
    expect(
      screen.getByRole("heading", { name: "참여자 2명" }),
    ).toBeInTheDocument();
    expect(screen.getByText("주최")).toBeInTheDocument();
    expect(screen.getByText("탈퇴한 사용자")).toBeInTheDocument();
    expect(screen.getByText("출석률 92%")).toBeInTheDocument();
    // 참여자 이름은 공개 프로필로 이동한다 (T-036)
    expect(screen.getByRole("link", { name: "주최자" })).toHaveAttribute(
      "href",
      "/users/7",
    );
    expect(screen.getByRole("link", { name: "탈퇴한 사용자" })).toHaveAttribute(
      "href",
      "/users/8",
    );
    // 로그인 상태를 확인한 뒤에 버튼이 정해진다
    expect(
      await screen.findByRole("link", { name: "로그인하고 참여하기" }),
    ).toHaveAttribute(
      "href",
      expect.stringMatching(/^\/login\?next=%2Fstudies%2F\d+$/),
    );
  });

  it("비대면은 회의 서비스를 보여 주고, 링크가 없으면(참여 전) 참여 뒤에 보인다고 안내한다", async () => {
    const online = {
      ...DETAIL,
      kind: "ONLINE",
      districtCode: null,
      place: null,
      meetingService: "DISCORD",
      meetingUrl: null,
    };
    fetchMock.mockImplementation(async (url) => {
      const path = new URL(String(url)).pathname.replace("/api/v1", "");
      if (path === "/me" || path === "/auth/refresh")
        return json(401, { status: 401, code: "UNAUTHENTICATED" });
      if (path === "/meta/options") return json(200, META);
      if (path === "/studies/1") return json(200, online);
      return json(404, { status: 404, code: "NOT_FOUND" });
    });
    renderDetail("1");

    expect(
      await screen.findByRole("heading", { name: "회의" }),
    ).toBeInTheDocument();
    // 회의 칸에는 "비대면 · 디스코드"를 다시 쓰지 않는다. 참여 조건 칩에 있다 (2026-12-30)
    expect(screen.queryByText(/비대면 · 디스코드/)).not.toBeInTheDocument();
    expect(
      screen.getByText("참여가 확정되면 회의 링크가 보여요."),
    ).toBeInTheDocument();
    // 진행 방식과 회의 서비스는 참여 조건 칩 줄에 둔다 (T-093)
    const conditions = within(
      screen.getByRole("heading", { name: "참여 조건" }).closest("section")!,
    );
    expect(conditions.getByText("비대면")).toHaveAttribute(
      "data-tone",
      "online",
    );
    expect(conditions.getByText("디스코드")).toHaveAttribute(
      "data-tone",
      "online",
    );
    expect(
      screen.queryByRole("link", { name: "디스코드 들어가기" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "카카오맵에서 보기" }),
    ).not.toBeInTheDocument();
  });

  it("비대면 링크를 받은 참여자는 새 창으로 회의에 들어간다", async () => {
    fetchMock.mockImplementation(async (url) => {
      const path = new URL(String(url)).pathname.replace("/api/v1", "");
      if (path === "/me" || path === "/auth/refresh")
        return json(401, { status: 401, code: "UNAUTHENTICATED" });
      if (path === "/meta/options") return json(200, META);
      if (path === "/studies/1")
        return json(200, {
          ...DETAIL,
          kind: "ONLINE",
          districtCode: null,
          place: null,
          meetingService: "ZOOM",
          meetingUrl: "https://zoom.us/j/1",
        });
      return json(404, { status: 404, code: "NOT_FOUND" });
    });
    renderDetail("1");

    const link = await screen.findByRole("link", { name: "줌 들어가기" });
    expect(link).toHaveAttribute("href", "https://zoom.us/j/1");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("없는 스터디면 목록으로 돌아가는 안내를 보여 준다", async () => {
    renderDetail("999");

    expect(
      await screen.findByText(/스터디를 찾을 수 없어요/),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "목록으로" })).toHaveAttribute(
      "href",
      "/",
    );
  });

  it("주소의 id 가 숫자가 아니면 요청하지 않고 없는 스터디로 본다", async () => {
    renderDetail("abc");

    expect(screen.getByText(/스터디를 찾을 수 없어요/)).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(([url]) => String(url).includes("/studies/")),
    ).toBe(false);
  });

  describe("참여·대기·나가기", () => {
    const ME = {
      id: 9,
      nickname: "나",
      jobCode: "IT",
      regionCodes: ["GYEONGGI_SOUTH"],
      role: "USER",
      onboarded: true,
      joinedAt: "2026-11-01T00:00:00Z",
    };

    /** 로그인한 회원으로 응답하고, 주어진 상세·추가 경로를 돌려준다 */
    function mockMember(
      detail: Record<string, unknown>,
      extra: (path: string, method: string) => Response | undefined = () =>
        undefined,
    ) {
      fetchMock.mockImplementation(async (url, init) => {
        const path = new URL(String(url)).pathname.replace("/api/v1", "");
        const method = init?.method ?? "GET";
        const custom = extra(path, method);
        if (custom) return custom;
        if (path === "/me") return json(200, ME);
        if (path === "/meta/options") return json(200, META);
        if (path === "/studies/1") return json(200, detail);
        return json(404, { status: 404, code: "NOT_FOUND" });
      });
    }

    const calls = (method: string, path: string) =>
      fetchMock.mock.calls.filter(
        ([url, init]) =>
          new URL(String(url)).pathname === `/api/v1${path}` &&
          (init?.method ?? "GET") === method,
      );

    it("모집 중이면 참여하기를 눌러 신청하고 결과를 알린다", async () => {
      mockMember(DETAIL, (path, method) =>
        path === "/studies/1/members" && method === "POST"
          ? new Response(null, { status: 201 })
          : undefined,
      );
      renderDetail("1");

      await userEvent.click(
        await screen.findByRole("button", { name: "참여하기" }),
      );

      expect(await screen.findByText("참여했어요.")).toBeInTheDocument();
      expect(calls("POST", "/studies/1/members")).toHaveLength(1);
      // 참여 직후 카드는 비대면에만 띄운다
      expect(screen.queryByRole("dialog")).toBeNull();
      // 신청 뒤 상세를 다시 읽는다
      await waitFor(() =>
        expect(calls("GET", "/studies/1").length).toBeGreaterThan(1),
      );
    });

    it("체크인 시간에는 참여자에게 체크인 화면으로 가는 주요 버튼을 보인다", async () => {
      // 지금(NOW)이 체크인 시간 안이고, 시작 5분 전이다
      mockMember({
        ...DETAIL,
        myState: "MEMBER",
        recruiting: false,
        startAt: "2026-11-18T01:05:00Z",
        checkinOpensAt: "2026-11-18T00:55:00Z",
        joinClosesAt: "2026-11-18T00:55:00Z",
        checkinClosesAt: "2026-11-18T01:35:00Z",
      });
      renderDetail("1");

      const checkin = await screen.findByRole("link", { name: "체크인하기" });
      expect(checkin).toHaveAttribute("href", "/studies/1/checkin");
      expect(checkin).toHaveAttribute("data-variant", "primary");
      expect(screen.getByRole("link", { name: "채팅" })).toHaveAttribute(
        "data-variant",
        "secondary",
      );
    });

    it("체크인 시간 전에는 체크인 버튼이 없다", async () => {
      mockMember({ ...DETAIL, myState: "MEMBER" });
      renderDetail("1");

      expect(
        await screen.findByRole("link", { name: "채팅" }),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("link", { name: "체크인하기" }),
      ).not.toBeInTheDocument();
    });

    it("정원이 찼으면 대기하기로 바뀌고, 대기 중이면 대기 취소가 나온다", async () => {
      mockMember({ ...DETAIL, memberCount: 4, recruiting: false });
      const first = renderDetail("1");
      expect(
        await screen.findByRole("button", { name: "대기하기" }),
      ).toBeInTheDocument();
      expect(screen.getByText(/정원이 찼어요/)).toBeInTheDocument();
      first.unmount();

      mockMember({
        ...DETAIL,
        memberCount: 4,
        recruiting: false,
        myState: "WAITING",
      });
      renderDetail("1");
      expect(
        await screen.findByRole("button", { name: "대기 취소" }),
      ).toBeInTheDocument();
    });

    it("신청이 STUDY_FULL 로 거절되면 안내하고 상세를 다시 읽는다", async () => {
      mockMember(DETAIL, (path, method) =>
        path === "/studies/1/members" && method === "POST"
          ? json(409, { status: 409, code: "STUDY_FULL" })
          : undefined,
      );
      renderDetail("1");

      await userEvent.click(
        await screen.findByRole("button", { name: "참여하기" }),
      );

      expect(await screen.findByRole("alert")).toHaveTextContent(
        /정원이 찼어요/,
      );
      await waitFor(() =>
        expect(calls("GET", "/studies/1").length).toBeGreaterThan(1),
      );
    });

    it.each([
      ["ENTRY_CRITERIA_NOT_MET", /최소 출석률|출석률 .*% 이상/],
      ["LOCK_TIMEOUT", /한 번 더 눌러/],
    ])("신청이 %s 로 거절되면 그 이유를 알려 준다", async (code, text) => {
      mockMember(DETAIL, (path, method) =>
        path === "/studies/1/members" && method === "POST"
          ? json(409, { status: 409, code })
          : undefined,
      );
      renderDetail("1");

      await userEvent.click(
        await screen.findByRole("button", { name: "참여하기" }),
      );

      expect(await screen.findByRole("alert")).toHaveTextContent(text);
      // 다시 눌러 볼 수 있다
      expect(screen.getByRole("button", { name: "참여하기" })).toBeEnabled();
    });

    it("이용 제한이면 끝나는 날을 알려 준다", async () => {
      mockMember(DETAIL, (path, method) =>
        path === "/studies/1/members" && method === "POST"
          ? json(403, {
              status: 403,
              code: "USER_RESTRICTED",
              until: "2026-11-25T05:00:00Z",
            })
          : undefined,
      );
      renderDetail("1");

      await userEvent.click(
        await screen.findByRole("button", { name: "참여하기" }),
      );

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "11월 25일 오후 2:00까지",
      );
    });

    it("희망 직군이 아니면 신청 버튼 대신 이유를 보여 준다", async () => {
      mockMember({ ...DETAIL, targetJobCodes: ["DESIGN"] });
      renderDetail("1");

      expect(
        await screen.findByText(
          /희망 직군\(DESIGN\)이 아니라 참여할 수 없어요/,
        ),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "참여하기" }),
      ).not.toBeInTheDocument();
    });

    it("참여자가 나가려면 사전 조회 결과를 확인한 뒤에 나간다", async () => {
      mockMember({ ...DETAIL, myState: "MEMBER" }, (path, method) => {
        if (path === "/studies/1/leave-preview")
          return json(200, { cancelType: "LATE", penaltyApplies: true });
        if (path === "/studies/1/members/me" && method === "DELETE")
          return json(200, { cancelType: "LATE" });
        return undefined;
      });
      renderDetail("1");

      await userEvent.click(
        await screen.findByRole("button", { name: "참여 취소" }),
      );
      const dialog = await screen.findByRole("alertdialog");
      expect(dialog).toHaveTextContent("직전 취소로 기록돼요");
      expect(calls("DELETE", "/studies/1/members/me")).toHaveLength(0);

      await userEvent.click(
        screen.getAllByRole("button", { name: "참여 취소" })[0],
      );

      expect(await screen.findByText("참여를 취소했어요.")).toBeInTheDocument();
      expect(calls("DELETE", "/studies/1/members/me")).toHaveLength(1);
    });

    it("돌아가기를 누르면 나가지 않는다", async () => {
      mockMember({ ...DETAIL, myState: "MEMBER" }, (path) =>
        path === "/studies/1/leave-preview"
          ? json(200, { cancelType: "EARLY", penaltyApplies: false })
          : undefined,
      );
      renderDetail("1");

      await userEvent.click(
        await screen.findByRole("button", { name: "참여 취소" }),
      );
      await userEvent.click(
        await screen.findByRole("button", { name: "돌아가기" }),
      );

      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(calls("DELETE", "/studies/1/members/me")).toHaveLength(0);
    });

    it("들어온 이의 보기 링크는 주최자에게도 없다 (주최자 의견 절차 없음, T-100)", async () => {
      mockMember({ ...DETAIL, myState: "HOST" });
      renderDetail("1");
      await screen.findByRole("heading", { name: "참여자 2명" });
      expect(
        screen.queryByRole("link", { name: "들어온 이의 보기" }),
      ).not.toBeInTheDocument();
    });

    // 시작한 스터디: 나(9)는 참여자, 주최자(7)와 탈퇴한 사용자(8)가 함께 있다
    const STARTED = {
      ...DETAIL,
      recruiting: false,
      startAt: "2026-11-18T00:30:00Z",
      checkinOpensAt: "2026-11-18T00:20:00Z",
      joinClosesAt: "2026-11-18T00:20:00Z",
      checkinClosesAt: "2026-11-18T00:50:00Z",
      members: [
        ...DETAIL.members,
        { userId: 9, nickname: "나", trust: newcomer },
      ],
      memberCount: 3,
    };

    it("함께 참여한 사람은 시작 뒤 다른 참여자를 신고하고, 스터디 신고는 보이지 않는다", async () => {
      mockMember({ ...STARTED, myState: "MEMBER" });
      renderDetail("1");

      await userEvent.click(
        await screen.findByRole("button", { name: "주최자 신고" }),
      );

      expect(
        screen.getByRole("form", { name: "주최자 님 신고" }),
      ).toBeInTheDocument();
      // 나 자신과 탈퇴한 사용자는 신고 버튼이 없다
      expect(
        screen.queryByRole("button", { name: "나 신고" }),
      ).not.toBeInTheDocument();
      expect(screen.getAllByRole("button", { name: /신고$/ })).toHaveLength(1);
      expect(
        screen.queryByRole("button", { name: "이 스터디 신고" }),
      ).not.toBeInTheDocument();
    });

    describe("비대면 상시 공부방 (PRD 4.15 v0.40)", () => {
      // 어제 열었고 정원·진행 시간·신청 마감이 없다
      const ALWAYS_OPEN = {
        ...DETAIL,
        kind: "ONLINE",
        place: null,
        districtCode: null,
        meetingService: "DISCORD",
        meetingUrl: "https://discord.gg/room",
        startAt: "2026-11-17T03:00:00Z",
        durationMin: null,
        sessionDate: "2026-11-17",
        capacity: null,
        alwaysOpen: true,
        recentEntrantCount: 3,
        checkinOpensAt: null,
        checkinClosesAt: null,
        joinClosesAt: null,
        myState: "MEMBER",
        members: [
          { userId: 7, nickname: "주최자", trust: newcomer },
          { userId: 9, nickname: "나", trust: newcomer },
        ],
      };

      it("일시·정원 막대 대신 언제든 열려 있다는 것과 최근 입장 인원을 보인다", async () => {
        mockMember(ALWAYS_OPEN);
        renderDetail("1");

        expect(
          (await screen.findAllByText("언제든 열려 있어요")).length,
        ).toBeGreaterThan(0);
        // 상시 공부방은 정원이 없어 나가기 안내를 두지 않는다 (2026-12-30 사용자 결정)
        expect(
          screen.queryByText(/공부를 마쳤다면 모두의 스터디에서도/),
        ).toBeNull();
        expect(screen.queryByText(/디스코드 채널에서 나갈 때/)).toBeNull();
        expect(
          screen.getAllByText("최근 7일 동안 3명이 디스코드 채널에 들어왔어요")
            .length,
        ).toBeGreaterThan(0);
        expect(screen.queryByRole("img", { name: /정원/ })).toBeNull();
      });

      it("디스코드 채널 인원은 알 수 없어 꽉 찼을 수 있다고 서비스의 인원 한계와 함께 알리고, 비대면 스터디 만들기를 보인다 (v0.43)", async () => {
        mockMember(ALWAYS_OPEN);
        renderDetail("1");

        expect(
          await screen.findByText(
            "디스코드 채널에 지금 몇 명이 있는지는 모두의 스터디에서 알 수 없어요.\n그래서 디스코드 채널이 이미 꽉 찼을 수도 있어요.\n디스코드 음성 채널은 한 명이라도 카메라를 켜면 25명, 카메라 없이 화면 공유만 하면 50명까지 들어올 수 있어요.\n음성만 쓰면 인원 제한이 없어요.\n들어가지 못하면 직접 비대면 스터디를 열 수 있어요.",
            { normalizer: (text) => text },
          ),
        ).toBeInTheDocument();
        expect(
          screen.getByRole("link", { name: "비대면 스터디 만들기" }),
        ).toHaveAttribute("href", "/studies/new?kind=online");
        expect(
          screen.queryByText(
            "지금 누가 있는지는 디스코드 채널에서 볼 수 있어요.",
          ),
        ).toBeNull();
      });

      it("주최자에게는 인원 안내와 만들기 대신 지금 누가 있는지는 디스코드 채널에서 본다고 안내한다", async () => {
        mockMember({ ...ALWAYS_OPEN, myState: "HOST" });
        renderDetail("1");

        expect(
          await screen.findByText(
            "지금 누가 있는지는 디스코드 채널에서 볼 수 있어요.",
          ),
        ).toBeInTheDocument();
        expect(
          screen.queryByRole("link", { name: "비대면 스터디 만들기" }),
        ).toBeNull();
      });

      it("비회원도 ZEP의 동시 10명 한계를 보고, 비대면 스터디 만들기는 로그인을 거쳐 간다", async () => {
        fetchMock.mockImplementation(async (url) => {
          const path = new URL(String(url)).pathname.replace("/api/v1", "");
          if (path === "/me" || path === "/auth/refresh")
            return json(401, { status: 401, code: "UNAUTHENTICATED" });
          if (path === "/meta/options") return json(200, META);
          if (path === "/studies/1")
            return json(200, {
              ...ALWAYS_OPEN,
              meetingService: "ZEP",
              meetingUrl: null,
              myState: "NONE",
            });
          return json(404, { status: 404, code: "NOT_FOUND" });
        });
        renderDetail("1");

        expect(
          await screen.findByText(
            /ZEP 무료 스페이스는 동시에 10명까지 들어올 수 있어요\./,
          ),
        ).toBeInTheDocument();
        expect(
          screen.getByRole("link", { name: "비대면 스터디 만들기" }),
        ).toHaveAttribute(
          "href",
          `/login?next=${encodeURIComponent("/studies/new?kind=online")}`,
        );
      });

      it("상시 공부방에 참여하면 디스코드 채널 인원 안내가 있는 카드를 띄우고, 확인을 누르면 닫힌다 (2026-12-30)", async () => {
        let joined = false;
        mockMember(
          { ...ALWAYS_OPEN, myState: "NONE", meetingUrl: null },
          (path, method) => {
            if (path === "/studies/1/members" && method === "POST") {
              joined = true;
              return new Response(null, { status: 201 });
            }
            if (path === "/studies/1" && joined) return json(200, ALWAYS_OPEN);
            return undefined;
          },
        );
        renderDetail("1");

        await userEvent.click(
          await screen.findByRole("button", { name: "참여하기" }),
        );
        const card = await screen.findByRole("dialog", { name: "참여했어요" });
        expect(within(card).getByRole("note")).toHaveTextContent(
          "디스코드 채널에 지금 몇 명이 있는지는 모두의 스터디에서 알 수 없어요.",
        );
        await userEvent.click(
          within(card).getByRole("button", { name: "확인" }),
        );
        expect(screen.queryByRole("dialog")).toBeNull();
      });

      it("디스코드 들어가기를 누르면 링크를 열면서 입장을 남긴다", async () => {
        mockMember(ALWAYS_OPEN, (path, method) =>
          path === "/studies/1/meeting-entries" && method === "POST"
            ? new Response(null, { status: 204 })
            : undefined,
        );
        renderDetail("1");

        const links = await screen.findAllByRole("link", {
          name: "디스코드 들어가기",
        });
        expect(links[0]).toHaveAttribute("href", "https://discord.gg/room");
        await userEvent.click(links[0]);

        await waitFor(() =>
          expect(calls("POST", "/studies/1/meeting-entries")).toHaveLength(1),
        );
      });

      it("모르는 사람에게는 자리 수 대신 언제든 들어오고 나갈 수 있다고 안내한다", async () => {
        mockMember({ ...ALWAYS_OPEN, myState: "NONE", meetingUrl: null });
        renderDetail("1");

        expect(
          await screen.findByRole("button", { name: "참여하기" }),
        ).toBeInTheDocument();
        expect(
          screen.getByText("언제든 들어오고 나갈 수 있어요."),
        ).toBeInTheDocument();
        expect(screen.queryByText(/자리 남았어요/)).toBeNull();
      });

      it("닫힌 공부방은 열려 있다는 말과 최근 입장 인원 대신 닫혔다고 알린다", async () => {
        mockMember({ ...ALWAYS_OPEN, status: "ENDED" });
        renderDetail("1");

        expect(
          (await screen.findAllByText("닫힌 공부방이에요")).length,
        ).toBeGreaterThan(0);
        expect(
          screen.getByText("주최자가 공부방을 닫았어요."),
        ).toBeInTheDocument();
        expect(
          screen.getByText("다른 공부방을 둘러보세요."),
        ).toBeInTheDocument();
        expect(screen.queryByText("언제든 열려 있어요")).toBeNull();
        expect(screen.queryByText(/에 들어왔어요/)).toBeNull();
      });

      it("주최자의 버튼은 공부방 닫기이고, 나가면 승계 없이 닫힌다고 확인한 뒤에 닫는다 (v0.41)", async () => {
        mockMember(
          {
            ...ALWAYS_OPEN,
            myState: "HOST",
            host: { ...DETAIL.host, userId: 9, nickname: "나" },
          },
          (path, method) => {
            if (path === "/studies/1/leave-preview")
              return json(200, {
                hostOutcome: "CLOSED",
                penaltyApplies: false,
              });
            if (path === "/studies/1/members/me" && method === "DELETE")
              return json(200, { outcome: "CLOSED" });
            return undefined;
          },
        );
        renderDetail("1");

        await userEvent.click(
          await screen.findByRole("button", { name: "공부방 닫기" }),
        );
        const dialog = await screen.findByRole("alertdialog", {
          name: "공부방을 닫을까요?",
        });
        expect(dialog).toHaveTextContent("주최자가 나가면 공부방이 닫혀요");
        expect(dialog).toHaveTextContent("다시 열 수 없어요");
        expect(screen.queryByRole("button", { name: "나가기" })).toBeNull();
        expect(calls("DELETE", "/studies/1/members/me")).toHaveLength(0);

        await userEvent.click(
          screen.getByRole("button", { name: "공부방 닫기" }),
        );

        expect(
          await screen.findByText("공부방을 닫았어요."),
        ).toBeInTheDocument();
        expect(calls("DELETE", "/studies/1/members/me")).toHaveLength(1);
      });

      it("주최자에게는 내보내기 옆에 디스코드 채널과 막는 곳이 다르다는 안내를 보인다", async () => {
        mockMember({
          ...ALWAYS_OPEN,
          myState: "HOST",
          host: { ...DETAIL.host, userId: 9, nickname: "나" },
          members: [
            { userId: 9, nickname: "나", trust: newcomer },
            { userId: 10, nickname: "방해꾼", trust: newcomer },
          ],
        });
        renderDetail("1");

        expect(
          await screen.findByRole("button", { name: "방해꾼 내보내기" }),
        ).toBeInTheDocument();
        // 두 내보내기의 차이와, 이미 받은 링크로 돌아올 수 있으니 디스코드에서 차단하라는 것까지 문장마다 줄을 바꿔 알린다 (2026-12-30)
        expect(
          screen.getByText(
            "디스코드 채널에서 방해하는 사람은 거기서 내보내 주세요.\n모두의 스터디에서 내보내면 채팅방에서도 내보내지고, 해당 스터디에 다시 들어올 수 없어요.\n하지만 이미 받은 링크로 디스코드 채널에는 다시 들어갈 수 있어요.\n막으려면 디스코드에서 '차단'해 주세요.",
            { normalizer: (text) => text },
          ),
        ).toBeInTheDocument();
      });
    });

    describe("비대면 열린 공부방 (PRD 4.13·4.14 v0.35)", () => {
      // 00:30 에 시작해 02:30 에 끝난다. 지금(NOW)은 01:00
      const OPEN_ONLINE = {
        ...DETAIL,
        kind: "ONLINE",
        place: null,
        districtCode: null,
        meetingService: "DISCORD",
        meetingUrl: "https://discord.gg/abc",
        startAt: "2026-11-18T00:30:00Z",
        sessionDate: "2026-11-18",
        checkinOpensAt: null,
        checkinClosesAt: null,
        joinClosesAt: "2026-11-18T02:30:00Z",
        myState: "HOST",
        host: { ...DETAIL.host, userId: 9, nickname: "나" },
        members: [
          { userId: 9, nickname: "나", trust: newcomer },
          { userId: 10, nickname: "방해꾼", trust: newcomer },
        ],
      };

      it("열려 있으면 참여자에게 디스코드 들어가기가 주요 버튼이고, 주최자 이탈 지표는 보이지 않는다", async () => {
        mockMember(OPEN_ONLINE);
        renderDetail("1");

        const meeting = await screen.findAllByRole("link", {
          name: "디스코드 들어가기",
        });
        expect(
          meeting.some(
            (link) => link.getAttribute("data-variant") === "primary",
          ),
        ).toBe(true);
        expect(screen.getByRole("link", { name: "채팅" })).toHaveAttribute(
          "data-variant",
          "secondary",
        );
        expect(screen.queryByText(/직전 이탈/)).not.toBeInTheDocument();
      });

      it("참여자에게는 공부를 마치면 나가기로 자리를 비워 달라는 안내를 파란 띠로 보이고, 버튼 이름도 나가기다 (2026-12-30)", async () => {
        mockMember({
          ...OPEN_ONLINE,
          myState: "MEMBER",
          host: { ...DETAIL.host, userId: 7, nickname: "주최자" },
          members: [
            { userId: 7, nickname: "주최자", trust: newcomer },
            { userId: 9, nickname: "나", trust: newcomer },
          ],
        });
        renderDetail("1");

        const notice = await screen.findByText(
          "공부를 마쳤다면, 디스코드 채널에서 나갈 때 모두의 스터디에서도 '나가기'를 눌러 주세요.\n그래야 기다리는 사람이 해당 스터디에 참여할 수 있어요.",
          { normalizer: (text) => text },
        );
        expect(notice).toHaveAttribute("role", "note");
        // 나가기 버튼 가까이에서도 한 줄로 한 번 더 알린다 (2026-12-30)
        expect(
          screen.getByText(
            "공부를 마쳤다면 모두의 스터디에서도 '나가기'를 눌러 주세요.",
          ),
        ).toHaveAttribute("role", "note");
        expect(
          screen.getAllByRole("button", { name: "나가기" }).length,
        ).toBeGreaterThan(0);
        expect(
          screen.queryByRole("button", { name: "참여 취소" }),
        ).not.toBeInTheDocument();
      });

      it("주최자와 참여하지 않은 사람에게는 자리 비우기 안내가 없다", async () => {
        mockMember(OPEN_ONLINE);
        const { unmount } = renderDetail("1");
        await screen.findAllByRole("link", { name: "디스코드 들어가기" });
        expect(screen.queryByText(/디스코드 채널에서 나갈 때/)).toBeNull();
        expect(
          screen.queryByText(/공부를 마쳤다면 모두의 스터디에서도/),
        ).toBeNull();
        unmount();

        mockMember({ ...OPEN_ONLINE, myState: "NONE", meetingUrl: null });
        renderDetail("1");
        await screen.findByRole("button", { name: "참여하기" });
        expect(screen.queryByText(/디스코드 채널에서 나갈 때/)).toBeNull();
      });

      it("비대면에 참여하면 자리 비우기 안내와 디스코드 들어가기·확인이 있는 카드를 띄우고, 디스코드 들어가기를 누르면 입장을 남기고 닫힌다 (2026-12-30)", async () => {
        let joined = false;
        const member = {
          ...OPEN_ONLINE,
          myState: "MEMBER",
          host: { ...DETAIL.host, userId: 7, nickname: "주최자" },
          members: [
            { userId: 7, nickname: "주최자", trust: newcomer },
            { userId: 9, nickname: "나", trust: newcomer },
          ],
        };
        mockMember(
          {
            ...member,
            myState: "NONE",
            meetingUrl: null,
            members: [member.members[0]],
          },
          (path, method) => {
            if (path === "/studies/1/members" && method === "POST") {
              joined = true;
              return new Response(null, { status: 201 });
            }
            if (path === "/studies/1/meeting-entries" && method === "POST")
              return new Response(null, { status: 204 });
            if (path === "/studies/1" && joined) return json(200, member);
            return undefined;
          },
        );
        renderDetail("1");

        await userEvent.click(
          await screen.findByRole("button", { name: "참여하기" }),
        );
        const card = await screen.findByRole("dialog", { name: "참여했어요" });
        expect(within(card).getByRole("note")).toHaveTextContent(
          "공부를 마쳤다면, 디스코드 채널에서 나갈 때 모두의 스터디에서도 '나가기'를 눌러 주세요.",
        );
        // 참여한 뒤 상세를 다시 읽어 받은 회의 링크로 들어간다
        const enter = await within(card).findByRole("link", {
          name: "디스코드 들어가기",
        });
        expect(enter).toHaveAttribute("href", "https://discord.gg/abc");
        expect(enter).toHaveAttribute("target", "_blank");
        expect(
          within(card).getByRole("button", { name: "확인" }),
        ).toBeInTheDocument();
        await userEvent.click(enter);

        await waitFor(() =>
          expect(calls("POST", "/studies/1/meeting-entries")).toHaveLength(1),
        );
        expect(screen.queryByRole("dialog")).toBeNull();
      });

      it("열려 있으면 지금 열려 있음과 끝나는 시각까지 들어올 수 있다고 보인다", async () => {
        mockMember({ ...OPEN_ONLINE, myState: "NONE" });
        renderDetail("1");

        expect(
          (await screen.findAllByText("지금 열려 있음")).length,
        ).toBeGreaterThan(0);
        expect(
          screen.getByText(/오전 11:30까지 언제든 들어올 수 있어요/),
        ).toBeInTheDocument();
        expect(
          screen.queryByRole("button", { name: /내보내기$/ }),
        ).not.toBeInTheDocument();
      });

      it("주최자는 확인 창을 거쳐 참여자를 내보내고, 디스코드 채널에서도 차단하라는 안내를 받는다", async () => {
        mockMember(OPEN_ONLINE, (path, method) =>
          path === "/studies/1/members/10" && method === "DELETE"
            ? new Response(null, { status: 204 })
            : undefined,
        );
        renderDetail("1");

        await userEvent.click(
          await screen.findByRole("button", { name: "방해꾼 내보내기" }),
        );
        const dialog = screen.getByRole("alertdialog", {
          name: "방해꾼 님을 내보낼까요?",
        });
        expect(dialog).toHaveTextContent("다시 참여할 수 없어요");
        // 나 자신(주최자)은 내보낼 수 없다
        expect(
          screen.queryByRole("button", { name: "나 내보내기" }),
        ).not.toBeInTheDocument();

        await userEvent.click(
          within(dialog).getByRole("button", { name: "내보내기" }),
        );

        expect(await screen.findByText(/내보냈어요/)).toBeInTheDocument();
        expect(
          screen.getByText(/디스코드 채널에서도 막아 주세요/),
        ).toBeInTheDocument();
        // 디스코드는 추방하면 같은 링크로 다시 들어올 수 있어 차단을 쓰라고 한다 (PRD 4.13 v0.40).
        // 그 스터디의 서비스에서 막는 방법만 보이고 ZEP 안내는 없다 (PRD 4.15 v0.48)
        expect(screen.getByText(/'차단'을/)).toHaveTextContent(
          "'추방'하면 링크로 다시 들어올 수 있어 '차단'을 쓰세요.",
        );
        expect(screen.queryByText(/강퇴/)).not.toBeInTheDocument();
        expect(screen.queryByText(/초대 링크를 새로/)).not.toBeInTheDocument();
        expect(calls("DELETE", "/studies/1/members/10")).toHaveLength(1);
      });

      it("대면 스터디의 주최자에게는 내보내기가 없다", async () => {
        mockMember({
          ...DETAIL,
          myState: "HOST",
          host: { ...DETAIL.host, userId: 9, nickname: "나" },
          members: OPEN_ONLINE.members,
        });
        renderDetail("1");

        expect(
          await screen.findByRole("heading", { name: "참여자 2명" }),
        ).toBeInTheDocument();
        expect(
          screen.queryByRole("button", { name: /내보내기$/ }),
        ).not.toBeInTheDocument();
      });

      it("내보내진 사람은 버튼 없이 다시 참여할 수 없다는 안내를 본다", async () => {
        mockMember({ ...OPEN_ONLINE, myState: "KICKED", meetingUrl: null });
        renderDetail("1");

        expect(
          (await screen.findAllByText(/다시 참여할 수 없어요/)).length,
        ).toBeGreaterThan(0);
        expect(
          screen.queryByRole("button", { name: "참여하기" }),
        ).not.toBeInTheDocument();
      });
    });

    it("시작 전에는 참여자도 다른 참여자를 신고할 수 없다", async () => {
      mockMember({ ...DETAIL, myState: "MEMBER" });
      renderDetail("1");

      await screen.findByRole("heading", { name: "참여자 2명" });
      expect(
        screen.queryByRole("button", { name: "주최자 신고" }),
      ).not.toBeInTheDocument();
    });

    it("참여하지 않은 회원에게는 스터디 신고만 보인다", async () => {
      mockMember({ ...STARTED, myState: "NONE" });
      renderDetail("1");

      expect(
        await screen.findByRole("button", { name: "이 스터디 신고" }),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "주최자 신고" }),
      ).not.toBeInTheDocument();
    });

    it("주최자는 남은 참여자가 없으면 취소된다는 안내를 확인한 뒤 나간다", async () => {
      mockMember({ ...DETAIL, myState: "HOST" }, (path, method) => {
        if (path === "/studies/1/leave-preview")
          return json(200, { hostOutcome: "CANCELLED", penaltyApplies: false });
        if (path === "/studies/1/members/me" && method === "DELETE")
          return json(200, { outcome: "CANCELLED" });
        return undefined;
      });
      renderDetail("1");

      await userEvent.click(
        await screen.findByRole("button", { name: "주최 그만두기" }),
      );
      expect(await screen.findByRole("alertdialog")).toHaveTextContent(
        "스터디가 취소돼요",
      );
      await userEvent.click(
        screen.getByRole("button", { name: "스터디 취소" }),
      );

      expect(
        await screen.findByText("스터디를 취소했어요."),
      ).toBeInTheDocument();
    });
  });
});
