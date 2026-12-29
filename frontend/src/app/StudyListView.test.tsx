import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StudyListView } from "./StudyListView";

const BASE_URL = "http://api.test";
// KST 2026-11-18(수) 10:00
const NOW = new Date("2026-11-18T01:00:00Z");

const META = {
  topics: [
    { code: "JOB_PREP", name: "취업준비", children: [] },
    { code: "LANGUAGE", name: "어학", children: [] },
  ],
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
      { code: "ZOOM", name: "줌", hosts: ["zoom.us"], retired: false },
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
    minAttendanceRates: [50, 60, 70, 80, 90, 100],
  },
  checkin: { radiusMeters: 150 },
};

const study = (id: number, title: string) => ({
  id,
  title,
  topicCode: "JOB_PREP",
  districtCode: "GYEONGGI_SOUTH",
  startAt: "2026-11-18T05:00:00Z",
  durationMin: 120,
  capacity: 4,
  memberCount: 1,
  recruiting: true,
  targetJobCodes: ["IT"],
  entryCriteria: { minAttendanceRate: 70 },
  host: {
    userId: 7,
    nickname: "주최자",
    stats: { hostedCount: 0, leftWithinWindowCount: 0, showCountOnly: true },
  },
});

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const fetchMock = vi.fn<typeof fetch>();
/** 목록 요청의 쿼리 문자열들 */
let listQueries: URLSearchParams[];

function renderList() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <StudyListView now={() => NOW} />
    </QueryClientProvider>,
  );
}

describe("StudyListView", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", BASE_URL);
    vi.stubGlobal("fetch", fetchMock);
    listQueries = [];
    fetchMock.mockImplementation(async (url) => {
      const full = new URL(String(url));
      const path = full.pathname.replace("/api/v1", "");
      if (path === "/me")
        return json(401, { status: 401, code: "UNAUTHENTICATED" });
      if (path === "/auth/refresh")
        return json(401, { status: 401, code: "UNAUTHENTICATED" });
      if (path === "/meta/options") return json(200, META);
      if (path === "/studies") {
        listQueries.push(full.searchParams);
        if (full.searchParams.get("cursor") === "next-1")
          return json(200, {
            items: [study(2, "두 번째 스터디")],
            nextCursor: null,
          });
        if (full.searchParams.get("topicCode") === "LANGUAGE")
          return json(200, {
            items: [study(3, "영어 회화")],
            nextCursor: null,
          });
        return json(200, {
          items: [study(1, "면접 스터디")],
          nextCursor: "next-1",
        });
      }
      return json(404, { status: 404, code: "NOT_FOUND" });
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it("비회원도 카드를 보고, 카드에 시각·정원·입장 기준·희망 직군이 있고 주최자 줄은 없다", async () => {
    renderList();

    const card = await screen.findByRole("link", { name: /면접 스터디/ });
    expect(card).toHaveAttribute("href", "/studies/1");
    expect(within(card).getByText("오늘 오후 2:00")).toBeInTheDocument();
    expect(within(card).getByText("출석률 70% 이상")).toBeInTheDocument();
    expect(within(card).getByText("IT·개발")).toBeInTheDocument();
    expect(
      within(card).getByRole("img", { name: /정원 4명 중 1명/ }),
    ).toBeInTheDocument();
    expect(within(card).queryByText(/첫 주최/)).not.toBeInTheDocument();
    // 내 직군 필터는 로그인한 회원에게만 보인다
    expect(
      screen.queryByRole("checkbox", { name: "내가 신청할 수 있는 스터디" }),
    ).not.toBeInTheDocument();
  });

  it("상시 공부방은 날짜 목록 위 묶음에 언제든 열려 있다는 것과 최근 입장 인원으로 보이고, 대면을 고르면 사라진다 (PRD 4.15)", async () => {
    const user = userEvent.setup();
    const base = fetchMock.getMockImplementation()!;
    const alwaysOpenQueries: URLSearchParams[] = [];
    fetchMock.mockImplementation(async (url, init) => {
      const full = new URL(String(url));
      if (full.pathname === "/api/v1/studies/always-open") {
        alwaysOpenQueries.push(full.searchParams);
        return json(200, [
          {
            ...study(5, "언제든 모각코"),
            kind: "ONLINE",
            districtCode: null,
            meetingService: "DISCORD",
            startAt: "2026-11-10T03:00:00Z",
            durationMin: null,
            capacity: null,
            memberCount: 4,
            alwaysOpen: true,
            recentEntrantCount: 2,
            joinClosesAt: null,
            targetJobCodes: [],
            entryCriteria: { minAttendanceRate: null },
          },
        ]);
      }
      return base(url, init);
    });
    renderList();

    expect(
      await screen.findByRole("heading", { name: "상시 공부방" }),
    ).toBeInTheDocument();
    const room = screen.getByRole("link", { name: /언제든 모각코/ });
    expect(within(room).getByText("언제든 열려 있어요")).toBeInTheDocument();
    expect(within(room).getByText("최근 7일 2명 입장")).toBeInTheDocument();
    expect(within(room).queryByRole("img", { name: /정원/ })).toBeNull();
    // 날짜 목록은 그 아래에 그대로 있다
    expect(
      screen.getByRole("heading", { name: "날짜가 정해진 모임" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /면접 스터디/ }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: "대면" }));
    await waitFor(() =>
      expect(
        screen.queryByRole("heading", { name: "상시 공부방" }),
      ).not.toBeInTheDocument(),
    );
    // 날짜·마감 조건은 상시 공부방 요청에 싣지 않는다
    expect(alwaysOpenQueries[0].has("date")).toBe(false);
    expect(alwaysOpenQueries[0].has("includeClosed")).toBe(false);
  });

  it("더 보기는 직전 응답의 커서로 다음 페이지를 붙인다", async () => {
    const user = userEvent.setup();
    renderList();

    await user.click(await screen.findByRole("button", { name: "더 보기" }));

    expect(
      await screen.findByRole("link", { name: /두 번째 스터디/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /면접 스터디/ }),
    ).toBeInTheDocument();
    expect(listQueries.at(-1)?.get("cursor")).toBe("next-1");
  });

  it("필터를 바꾸면 커서 없이 첫 페이지부터 다시 조회한다", async () => {
    const user = userEvent.setup();
    renderList();
    await user.click(await screen.findByRole("button", { name: "더 보기" }));
    await screen.findByRole("link", { name: /두 번째 스터디/ });

    await user.click(screen.getByRole("radio", { name: "어학" }));

    expect(
      await screen.findByRole("link", { name: /영어 회화/ }),
    ).toBeInTheDocument();
    const last = listQueries.at(-1)!;
    expect(last.get("topicCode")).toBe("LANGUAGE");
    expect(last.has("cursor")).toBe(false);
    expect(
      screen.queryByRole("link", { name: /두 번째 스터디/ }),
    ).not.toBeInTheDocument();
  });

  it("날짜 띠는 전체로 시작하고, 날짜를 고르면 그날(KST)만 요청한다", async () => {
    const user = userEvent.setup();
    renderList();
    await screen.findByRole("link", { name: /면접 스터디/ });

    const strip = screen.getByRole("radiogroup", { name: "날짜" });
    expect(within(strip).getByRole("radio", { name: "전체" })).toBeChecked();
    expect(within(strip).getAllByRole("radio")).toHaveLength(1 + 15);
    expect(listQueries.at(-1)!.has("date")).toBe(false);

    await user.click(
      within(strip).getByRole("radio", { name: "11월 20일 금요일" }),
    );

    await waitFor(() =>
      expect(listQueries.at(-1)!.get("date")).toBe("2026-11-20"),
    );
  });

  it("정렬 칩 없이 시작이 빠른 순으로 부르고, 마감 가리기는 처음에 켜져 있다가 끄면 마감도 요청한다", async () => {
    const user = userEvent.setup();
    renderList();
    await screen.findByRole("link", { name: /면접 스터디/ });

    const hideClosed = screen.getByRole("checkbox", { name: "마감 가리기" });
    expect(hideClosed).toBeChecked();
    expect(listQueries.at(-1)!.has("includeClosed")).toBe(false);
    expect(
      screen.queryByRole("checkbox", { name: "마감 포함" }),
    ).not.toBeInTheDocument();

    expect(
      screen.queryByRole("radio", { name: "최신순" }),
    ).not.toBeInTheDocument();
    expect(listQueries.at(-1)!.get("sort")).toBe("deadline");

    await user.click(hideClosed);

    await waitFor(() => {
      const last = listQueries.at(-1)!;
      expect(last.get("sort")).toBe("deadline");
      expect(last.get("includeClosed")).toBe("true");
    });
  });

  describe("내 지역만과 진행 방식 (PRD 4.3)", () => {
    const MEMBER = {
      id: 1,
      nickname: "준비생",
      jobCode: "IT",
      regionCodes: ["GYEONGGI_SOUTH", "SEOUL"],
      role: "USER",
      onboarded: true,
      joinedAt: "2026-11-01T00:00:00Z",
    };

    beforeEach(() => {
      window.localStorage.clear();
      const base = fetchMock.getMockImplementation()!;
      fetchMock.mockImplementation(async (url, init) => {
        const path = new URL(String(url)).pathname.replace("/api/v1", "");
        if (path === "/me") return json(200, MEMBER);
        return base(url, init);
      });
    });

    it("회원은 내 지역이 기본으로 켜져 내 권역들로 부르고, 지역 필터에서도 내 지역이 골라져 있다", async () => {
      renderList();

      expect(
        await screen.findByRole("button", { name: /내 지역/ }),
      ).toHaveAttribute("data-active", "true");
      await waitFor(() =>
        expect(listQueries.at(-1)?.get("regionCodes")).toBe(
          "GYEONGGI_SOUTH,SEOUL",
        ),
      );
      expect(screen.getByRole("radio", { name: "내 지역" })).toBeChecked();
    });

    it("지역 필터에서 다른 지역을 고르면 내 지역이 꺼지고, 내 지역을 다시 고르면 켜진다", async () => {
      const user = userEvent.setup();
      renderList();

      await user.click(await screen.findByRole("radio", { name: "서울" }));
      await waitFor(() =>
        expect(listQueries.at(-1)?.get("regionCodes")).toBe("SEOUL"),
      );
      expect(screen.getByRole("button", { name: /내 지역/ })).toHaveAttribute(
        "data-active",
        "false",
      );

      await user.click(screen.getByRole("radio", { name: "내 지역" }));
      await waitFor(() =>
        expect(listQueries.at(-1)?.get("regionCodes")).toBe(
          "GYEONGGI_SOUTH,SEOUL",
        ),
      );
    });

    it("내 지역 시트에서 내 지역만 보기를 끄고 적용하면 지역 없이 부르고, 다음에도 꺼진 채로 연다", async () => {
      const user = userEvent.setup();
      const { unmount } = renderList();

      await user.click(await screen.findByRole("button", { name: /내 지역/ }));
      const sheet = screen.getByRole("dialog", { name: "지역 선택" });
      await user.click(
        within(sheet).getByRole("checkbox", { name: "내 지역만 보기" }),
      );
      await user.click(within(sheet).getByRole("button", { name: "적용" }));

      await waitFor(() =>
        expect(listQueries.at(-1)?.has("regionCodes")).toBe(false),
      );
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.getByRole("group", { name: "지역" })).toBeInTheDocument();
      unmount();

      renderList();
      expect(
        await screen.findByRole("button", { name: /내 지역/ }),
      ).toHaveAttribute("data-active", "false");
    });

    it("내 지역 시트에서 지역을 빼고 적용하면 내 정보에 저장한다. 마지막 하나는 뺄 수 없다", async () => {
      const user = userEvent.setup();
      let saved: { regionCodes?: string[] } = {};
      const base = fetchMock.getMockImplementation()!;
      fetchMock.mockImplementation(async (url, init) => {
        const path = new URL(String(url)).pathname.replace("/api/v1", "");
        if (path === "/me/profile" && init?.method === "PUT") {
          saved = JSON.parse(String(init.body));
          return json(200, { ...MEMBER, regionCodes: saved.regionCodes });
        }
        return base(url, init);
      });
      renderList();

      await user.click(await screen.findByRole("button", { name: /내 지역/ }));
      const sheet = screen.getByRole("dialog", { name: "지역 선택" });
      expect(
        within(sheet).getByText("수원·용인·화성·오산·평택·안성"),
      ).toBeInTheDocument();
      await user.click(
        within(sheet).getByRole("button", { name: "서울 빼기" }),
      );
      expect(
        within(sheet).getByRole("button", { name: "경기 남부 빼기" }),
      ).toBeDisabled();
      await user.click(within(sheet).getByRole("button", { name: "적용" }));

      await waitFor(() =>
        expect(saved).toEqual({
          nickname: "준비생",
          jobCode: "IT",
          regionCodes: ["GYEONGGI_SOUTH"],
        }),
      );
      await waitFor(() =>
        expect(listQueries.at(-1)?.get("regionCodes")).toBe("GYEONGGI_SOUTH"),
      );
    });

    it("진행 방식을 비대면으로 고르면 kind=ONLINE 으로 부른다", async () => {
      const user = userEvent.setup();
      renderList();

      await user.click(await screen.findByRole("radio", { name: "비대면" }));
      await waitFor(() =>
        expect(listQueries.at(-1)?.get("kind")).toBe("ONLINE"),
      );
    });
  });
});
