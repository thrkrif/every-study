import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatListView } from "./ChatListView";

const BASE_URL = "http://api.test";
// KST 2026-12-18(금) 17:00
const NOW = new Date("2026-12-18T08:00:00Z");

const ME = {
  id: 1,
  nickname: "나",
  jobCode: "IT",
  regionCodes: ["GYEONGGI_SOUTH"],
  role: "USER",
  onboarded: true,
  joinedAt: "2026-11-17T00:00:00Z",
};

const META = {
  topics: [],
  jobs: [],
  online: { capacityMax: 10, meetingServices: [] },
  regions: [
    {
      code: "GYEONGGI",
      name: "경기",
      selectable: false,
      children: [
        {
          code: "GYEONGGI_SOUTH",
          name: "경기 남부",
          selectable: true,
          description: "수원",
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

const ROOMS = {
  totalUnread: 3,
  items: [
    {
      studyId: 17,
      title: "구글 미트 면접 스터디",
      kind: "ONLINE",
      topicCode: "JOB_PREP",
      districtCode: null,
      startAt: "2026-12-18T01:00:00Z",
      unreadCount: 3,
      lastMessage: {
        id: 9,
        kind: "TEXT",
        senderNickname: "하윙",
        mine: false,
        content: "다음 주에도 같은 시간 괜찮아요?",
        hidden: false,
        deleted: false,
        createdAt: "2026-12-18T06:12:00Z",
      },
    },
    {
      studyId: 13,
      title: "아침 7시 출근 전 공부 인증",
      kind: "OFFLINE",
      topicCode: "ETC",
      districtCode: "GYEONGGI_SOUTH",
      startAt: "2026-12-18T22:00:00Z",
      unreadCount: 0,
      lastMessage: null,
    },
  ],
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const fetchMock = vi.fn<typeof fetch>();

function renderView() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <ChatListView now={() => NOW} />
    </QueryClientProvider>,
  );
}

describe("ChatListView", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", BASE_URL);
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  function mock(rooms: unknown, me: unknown = ME) {
    fetchMock.mockImplementation(async (url) => {
      const path = new URL(String(url)).pathname.replace("/api/v1", "");
      if (path === "/me")
        return me
          ? json(200, me)
          : json(401, { status: 401, code: "UNAUTHENTICATED" });
      if (path === "/auth/refresh")
        return json(401, { status: 401, code: "UNAUTHENTICATED" });
      if (path === "/meta/options") return json(200, META);
      if (path === "/me/chat-rooms") return json(200, rooms);
      return json(404, { status: 404, code: "NOT_FOUND" });
    });
  }

  it("방마다 채팅방 링크, 일시·진행 방식, 미리보기, 시각, 안 읽은 수를 보인다", async () => {
    mock(ROOMS);
    renderView();

    const first = await screen.findByRole("link", {
      name: /구글 미트 면접 스터디/,
    });
    expect(first).toHaveAttribute("href", "/studies/17/chat");
    expect(first).toHaveAttribute("data-unread", "true");
    expect(
      within(first).getByText("하윙: 다음 주에도 같은 시간 괜찮아요?"),
    ).toBeInTheDocument();
    expect(within(first).getByText("오후 3:12")).toBeInTheDocument();
    expect(within(first).getByText(/비대면/)).toBeInTheDocument();
    expect(within(first).getByText("안 읽은 메시지 3개")).toBeInTheDocument();

    const second = screen.getByRole("link", { name: /아침 7시/ });
    expect(second).toHaveAttribute("data-unread", "false");
    expect(within(second).getByText("아직 대화가 없어요")).toBeInTheDocument();
    expect(within(second).getByText(/경기 남부/)).toBeInTheDocument();
    expect(
      within(second).queryByText(/안 읽은 메시지/),
    ).not.toBeInTheDocument();
  });

  it("방이 없으면 안내와 스터디 찾기 버튼을 보인다", async () => {
    mock({ totalUnread: 0, items: [] });
    renderView();

    expect(
      await screen.findByText("참여한 스터디의 채팅방이 여기에 모여요."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "스터디 찾기" })).toHaveAttribute(
      "href",
      "/",
    );
  });

  it("비회원에게는 로그인을 안내한다", async () => {
    mock(ROOMS, null);
    renderView();

    expect(
      await screen.findByText("로그인하면 채팅을 볼 수 있어요."),
    ).toBeInTheDocument();
  });
});
