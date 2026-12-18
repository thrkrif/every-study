import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GetPosition } from "@/lib/checkin";
import { CheckinView } from "./CheckinView";

const BASE_URL = "http://api.test";
// 체크인 시간: KST 13:50 ~ 14:30 (시작 14:00)
const BEFORE = new Date("2026-11-20T04:40:00Z");
const OPEN = new Date("2026-11-20T04:55:00Z");
const CLOSED = new Date("2026-11-20T05:30:00Z");

const META = {
  topics: [],
  jobs: [],
  regions: [],
  online: { meetingServices: [] },
  study: {
    capacityMin: 2,
    capacityMax: 6,
    openableDays: 14,
    startMinuteUnit: 10,
    durationMinuteUnit: 10,
    durationMinMinutes: 30,
    minAttendanceRates: [50],
  },
  checkin: { radiusMeters: 150 },
};

const ME = {
  id: 8,
  nickname: "참여자",
  jobCode: "IT",
  regionCodes: ["SEOUL"],
  role: "USER",
  onboarded: true,
  joinedAt: "2026-11-01T00:00:00Z",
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
  kind: "OFFLINE",
  meetingService: null,
  meetingUrl: null,
  id: 1,
  title: "면접 스터디",
  description: "소개",
  topicCode: "JOB_PREP",
  districtCode: "SEOUL",
  place: {
    name: "강남역 스터디카페",
    address: "서울 강남구",
    latitude: 37.4979,
    longitude: 127.0276,
  },
  startAt: "2026-11-20T05:00:00Z",
  durationMin: 120,
  sessionDate: "2026-11-20",
  status: "ACTIVE",
  recruiting: false,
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
    { userId: 8, nickname: "참여자", trust: newcomer },
  ],
  myState: "MEMBER",
  scheduleEditable: false,
  checkinOpensAt: "2026-11-20T04:50:00Z",
  checkinClosesAt: "2026-11-20T05:30:00Z",
};

const NOT_CHECKED_IN = { mine: { checkedIn: false } };

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
const problem = (status: number, code: string) =>
  json(status, { status, code });

const fetchMock = vi.fn<typeof fetch>();

const calls = (method: string, path: string) =>
  fetchMock.mock.calls.filter(
    ([url, init]) =>
      new URL(String(url)).pathname === `/api/v1${path}` &&
      (init?.method ?? "GET") === method,
  );
const bodyOf = (call: Parameters<typeof fetch>) =>
  JSON.parse(String(call[1]?.body));

const HERE = { latitude: 37.498, longitude: 127.0277, accuracy: 12.4 };

function renderCheckin(
  now: Date,
  getPosition: GetPosition = vi.fn(async () => HERE),
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <CheckinView id="1" now={() => now} getPosition={getPosition} />
    </QueryClientProvider>,
  );
  return getPosition;
}

describe("CheckinView", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", BASE_URL);
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  function mock({
    detail = DETAIL,
    me = ME,
    attendance = NOT_CHECKED_IN,
    extra = () => undefined,
  }: {
    detail?: Record<string, unknown>;
    me?: Record<string, unknown>;
    attendance?: unknown;
    extra?: (path: string, method: string) => Response | undefined;
  } = {}) {
    fetchMock.mockImplementation(async (url, init) => {
      const path = new URL(String(url)).pathname.replace("/api/v1", "");
      const method = init?.method ?? "GET";
      const custom = extra(path, method);
      if (custom) return custom;
      if (path === "/me") return json(200, me);
      if (path === "/meta/options") return json(200, META);
      if (path === "/studies/1" && method === "GET") return json(200, detail);
      if (path === "/studies/1/attendance") return json(200, attendance);
      return problem(404, "NOT_FOUND");
    });
  }

  it("체크인 시간 전에는 버튼이 막히고 여는 시각을 알려 준다", async () => {
    mock();
    renderCheckin(BEFORE);

    expect(
      await screen.findByRole("button", { name: "체크인하기" }),
    ).toBeDisabled();
    expect(
      screen.getByText("오후 1:50부터 체크인할 수 있어요."),
    ).toBeInTheDocument();
  });

  it("체크인 시간이 지나면 버튼 없이 안내만 한다", async () => {
    mock();
    renderCheckin(CLOSED);

    expect(
      await screen.findByText(/체크인 시간이 지났어요/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "체크인하기" }),
    ).not.toBeInTheDocument();
  });

  it("화면을 열 때는 위치를 묻지 않고 버튼을 누를 때 한 번 받아 보낸다", async () => {
    let checkedIn = false;
    mock({
      extra: (path, method) => {
        if (path === "/studies/1/checkins" && method === "POST") {
          checkedIn = true;
          return json(200, { result: "ATTENDED", distanceM: 42 });
        }
        if (path === "/studies/1/attendance" && checkedIn) {
          return json(200, {
            mine: {
              checkedIn: true,
              result: "ATTENDED",
              method: "LOCATION",
              checkedInAt: "2026-11-20T04:55:00Z",
            },
          });
        }
        return undefined;
      },
    });
    const getPosition = renderCheckin(OPEN);
    const user = userEvent.setup();

    const button = await screen.findByRole("button", { name: "체크인하기" });
    expect(getPosition).not.toHaveBeenCalled();

    await user.click(button);

    expect(
      await screen.findByText("출석으로 체크인했어요"),
    ).toBeInTheDocument();
    expect(getPosition).toHaveBeenCalledTimes(1);
    const [post] = calls("POST", "/studies/1/checkins");
    expect(bodyOf(post)).toEqual({
      latitude: 37.498,
      longitude: 127.0277,
      accuracyM: 12.4,
    });
    expect(screen.getByText(/장소에서 42m/)).toBeInTheDocument();
    expect(screen.getByText(/위치로 체크인/)).toBeInTheDocument();
  });

  it("위치 권한을 거부하면 코드 입력으로 바꾸고 코드로 체크인한다", async () => {
    mock({
      extra: (path, method) =>
        path === "/studies/1/checkins/code" && method === "POST"
          ? json(200, { result: "LATE" })
          : undefined,
    });
    renderCheckin(
      OPEN,
      vi.fn(() => Promise.reject({ code: 1 })),
    );
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "체크인하기" }));

    expect(
      await screen.findByText(/위치 권한이 꺼져 있어요/),
    ).toBeInTheDocument();
    expect(calls("POST", "/studies/1/checkins")).toHaveLength(0);
    const submit = screen.getByRole("button", { name: "코드로 체크인" });
    expect(submit).toBeDisabled();

    await user.type(screen.getByLabelText("체크인 코드"), "12a3456");
    await user.click(submit);

    expect(
      await screen.findByText("지각으로 체크인했어요."),
    ).toBeInTheDocument();
    expect(bodyOf(calls("POST", "/studies/1/checkins/code")[0])).toEqual({
      code: "123456",
    });
  });

  it("GPS 를 잡지 못해도 코드 입력으로 바꾼다", async () => {
    mock();
    renderCheckin(
      OPEN,
      vi.fn(() => Promise.reject({ code: 3 })),
    );
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "체크인하기" }));

    expect(
      await screen.findByText(/위치를 확인하지 못했어요/),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("체크인 코드")).toBeInTheDocument();
  });

  it("반경 밖이면 반경을 알려 주고, 코드 입력으로 넘기지 않는다", async () => {
    mock({
      extra: (path, method) =>
        path === "/studies/1/checkins" && method === "POST"
          ? problem(422, "CHECKIN_OUT_OF_RANGE")
          : undefined,
    });
    renderCheckin(OPEN);
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "체크인하기" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "스터디 장소에서 150m 안에 있어야 체크인할 수 있어요.",
    );
    expect(screen.queryByLabelText("체크인 코드")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "체크인하기" }),
    ).toBeInTheDocument();
  });

  it("LOCK_TIMEOUT 이면 한 번 자동으로 다시 보내고 성공한다", async () => {
    let tries = 0;
    mock({
      extra: (path, method) => {
        if (path === "/studies/1/checkins" && method === "POST") {
          tries += 1;
          return tries === 1
            ? problem(409, "LOCK_TIMEOUT")
            : json(200, { result: "ATTENDED", distanceM: 10 });
        }
        return undefined;
      },
    });
    renderCheckin(OPEN);
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "체크인하기" }));

    expect(
      await screen.findByText(/출석으로 체크인했어요/),
    ).toBeInTheDocument();
    expect(tries).toBe(2);
    expect(
      screen.queryByRole("button", { name: "다시 시도" }),
    ).not.toBeInTheDocument();
  });

  it("LOCK_TIMEOUT 이 두 번이면 재시도 버튼이 같은 위치로 다시 보낸다", async () => {
    let tries = 0;
    mock({
      extra: (path, method) => {
        if (path === "/studies/1/checkins" && method === "POST") {
          tries += 1;
          return tries <= 2
            ? problem(409, "LOCK_TIMEOUT")
            : json(200, { result: "ATTENDED", distanceM: 10 });
        }
        return undefined;
      },
    });
    const getPosition = renderCheckin(OPEN);
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "체크인하기" }));

    const retry = await screen.findByRole("button", { name: "다시 시도" });
    expect(tries).toBe(2);
    expect(screen.getByRole("alert")).toHaveTextContent("요청이 몰려");

    await user.click(retry);

    expect(
      await screen.findByText(/출석으로 체크인했어요/),
    ).toBeInTheDocument();
    expect(tries).toBe(3);
    expect(getPosition).toHaveBeenCalledTimes(1);
  });

  it("체크인한 주최자는 코드를 받아 보여 주고 참여자 체크인 여부를 본다", async () => {
    mock({
      detail: { ...DETAIL, myState: "HOST" },
      me: { ...ME, id: 7, nickname: "주최자" },
      attendance: {
        mine: {
          checkedIn: true,
          result: "ATTENDED",
          method: "LOCATION",
          checkedInAt: "2026-11-20T04:52:00Z",
        },
        members: [
          { userId: 7, nickname: "주최자", checkedIn: true },
          { userId: 8, nickname: null, checkedIn: false },
        ],
      },
      extra: (path, method) =>
        path === "/studies/1/checkin-code" && method === "PUT"
          ? json(200, { code: "482913", expiresAt: "2026-11-20T05:30:00Z" })
          : undefined,
    });
    renderCheckin(OPEN);
    const user = userEvent.setup();

    expect(
      await screen.findByRole("heading", { name: "체크인 1/2명" }),
    ).toBeInTheDocument();
    expect(screen.getByText("탈퇴한 사용자")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "코드 보여 주기" }));

    expect(await screen.findByLabelText("발급한 코드")).toHaveTextContent(
      "482913",
    );
    expect(screen.getByText(/오후 2:30까지 쓸 수 있어요/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "새 코드 받기" }),
    ).toBeInTheDocument();
  });

  it("주최자가 위치를 거부하면 코드 입력 대신 위치 권한을 켜라고 안내한다", async () => {
    mock({ detail: { ...DETAIL, myState: "HOST" } });
    renderCheckin(
      OPEN,
      vi.fn(() => Promise.reject({ code: 1 })),
    );
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "체크인하기" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "위치 권한을 허용해 주세요",
    );
    expect(screen.queryByLabelText("체크인 코드")).not.toBeInTheDocument();
  });

  describe("비대면", () => {
    const ONLINE = {
      ...DETAIL,
      kind: "ONLINE",
      place: null,
      districtCode: null,
      meetingService: "DISCORD",
      meetingUrl: "https://discord.gg/abc",
    };

    it("주최자는 한 번 눌러 체크인하고 코드를 받는다", async () => {
      let issued = false;
      mock({
        detail: { ...ONLINE, myState: "HOST" },
        extra: (path, method) => {
          if (path === "/studies/1/checkin-code" && method === "PUT") {
            issued = true;
            return json(200, {
              code: "135790",
              expiresAt: "2026-11-20T05:30:00Z",
            });
          }
          if (path === "/studies/1/attendance" && issued) {
            return json(200, {
              mine: {
                checkedIn: true,
                result: "ATTENDED",
                method: "ONLINE_HOST",
                checkedInAt: "2026-11-20T04:55:00Z",
              },
              members: [
                { userId: 7, nickname: "주최자", checkedIn: true },
                { userId: 8, nickname: "참여자", checkedIn: false },
              ],
            });
          }
          return undefined;
        },
      });
      const getPosition = renderCheckin(OPEN);
      const user = userEvent.setup();

      expect(
        screen.queryByRole("button", { name: "체크인하기" }),
      ).not.toBeInTheDocument();
      await user.click(
        await screen.findByRole("button", { name: "체크인하고 코드 받기" }),
      );

      expect(await screen.findByLabelText("발급한 코드")).toHaveTextContent(
        "135790",
      );
      expect(
        await screen.findByText("출석으로 체크인했어요"),
      ).toBeInTheDocument();
      // 체크인 현황에 주최자의 방법(ONLINE_HOST)이 보인다
      expect(screen.getByText(/코드 발급으로 체크인/)).toBeInTheDocument();
      expect(
        screen.getByText("화상 통화에서 참여자에게 알려 주세요."),
      ).toBeInTheDocument();
      expect(getPosition).not.toHaveBeenCalled();
      expect(calls("POST", "/studies/1/checkins")).toHaveLength(0);
    });

    it("참여자는 위치를 묻지 않고 처음부터 코드를 입력한다", async () => {
      mock({
        detail: ONLINE,
        extra: (path, method) =>
          path === "/studies/1/checkins/code" && method === "POST"
            ? json(200, { result: "ATTENDED" })
            : undefined,
      });
      const getPosition = renderCheckin(OPEN);
      const user = userEvent.setup();

      await user.type(await screen.findByLabelText("체크인 코드"), "246810");
      await user.click(screen.getByRole("button", { name: "코드로 체크인" }));

      expect(
        await screen.findByText("출석으로 체크인했어요."),
      ).toBeInTheDocument();
      expect(getPosition).not.toHaveBeenCalled();
      expect(
        screen.queryByRole("button", { name: "위치로 다시 시도" }),
      ).not.toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: "회의 들어가기" }),
      ).toHaveAttribute("href", "https://discord.gg/abc");
    });

    it("주최자 체크인 전이면 주최자를 기다리라고 안내한다", async () => {
      mock({
        detail: ONLINE,
        extra: (path, method) =>
          path === "/studies/1/checkins/code" && method === "POST"
            ? problem(422, "HOST_NOT_CHECKED_IN")
            : undefined,
      });
      renderCheckin(OPEN);
      const user = userEvent.setup();

      await user.type(await screen.findByLabelText("체크인 코드"), "246810");
      await user.click(screen.getByRole("button", { name: "코드로 체크인" }));

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "주최자가 아직 체크인하지 않았어요.",
      );
    });
  });

  it("참여자가 아니면 체크인할 수 없다고 안내한다", async () => {
    mock({ detail: { ...DETAIL, myState: "NONE" } });
    renderCheckin(OPEN);

    expect(
      await screen.findByText("이 스터디의 참여자만 체크인할 수 있어요."),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(calls("GET", "/studies/1/attendance")).toHaveLength(0),
    );
  });
});
