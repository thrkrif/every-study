import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HeaderMenu } from "./HeaderMenu";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
}));

const BASE_URL = "http://api.test";
const ME = {
  id: 1,
  nickname: "준비생",
  jobCode: "IT",
  regionCodes: ["GYEONGGI_SOUTH"],
  role: "USER",
  onboarded: true,
  joinedAt: "2026-11-17T00:00:00Z",
};

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const fetchMock = vi.fn<typeof fetch>();
let loggedIn: boolean;
let role: "USER" | "ADMIN";
let unread: number;
let chatUnread: number;

function renderMenu() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <HeaderMenu />
    </QueryClientProvider>,
  );
}

describe("HeaderMenu", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", BASE_URL);
    vi.stubGlobal("fetch", fetchMock);
    loggedIn = true;
    role = "USER";
    unread = 0;
    chatUnread = 0;
    fetchMock.mockImplementation(async (url, init) => {
      const path = new URL(String(url)).pathname.replace("/api/v1", "");
      if (path === "/auth/logout" && init?.method === "POST") {
        loggedIn = false;
        return new Response(null, { status: 204 });
      }
      if (path === "/me" && loggedIn) return json(200, { ...ME, role });
      if (path === "/me/notifications/unread-count" && loggedIn)
        return json(200, { count: unread });
      if (path === "/me/chat-rooms" && loggedIn)
        return json(200, { totalUnread: chatUnread, items: [] });
      return json(401, { status: 401, code: "UNAUTHENTICATED" });
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    fetchMock.mockReset();
    push.mockReset();
  });

  it("비회원에게는 로그인을 보여 준다", async () => {
    loggedIn = false;
    renderMenu();

    expect(await screen.findByRole("link", { name: "로그인" })).toHaveAttribute(
      "href",
      "/login",
    );
  });

  it("회원이 로그아웃하면 서버에 알리고 비회원 메뉴로 바뀐 뒤 목록으로 간다", async () => {
    const user = userEvent.setup();
    renderMenu();
    expect(
      await screen.findByRole("link", { name: "스터디 만들기" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "로그아웃" }));

    expect(
      await screen.findByRole("link", { name: "로그인" }),
    ).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(([url]) =>
        String(url).endsWith("/auth/logout"),
      ),
    ).toBe(true);
    expect(push).toHaveBeenCalledWith("/");
  });

  it("회원에게 건의하기 링크를 보여 준다", async () => {
    renderMenu();
    expect(
      await screen.findByRole("link", { name: "건의하기" }),
    ).toHaveAttribute("href", "/me/feedback");
  });

  it("운영자에게만 운영 링크를 보여 준다", async () => {
    const first = renderMenu();
    await screen.findByRole("link", { name: "마이페이지" });
    expect(
      screen.queryByRole("link", { name: "운영" }),
    ).not.toBeInTheDocument();
    first.unmount();

    role = "ADMIN";
    renderMenu();
    expect(await screen.findByRole("link", { name: "운영" })).toHaveAttribute(
      "href",
      "/admin",
    );
  });

  it("휴대폰용 메뉴 버튼은 나머지 항목을 펼치고, 항목을 누르면 접힌다", async () => {
    const user = userEvent.setup();
    renderMenu();
    const toggle = await screen.findByRole("button", { name: "메뉴" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");

    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");

    await user.click(screen.getByRole("link", { name: "내 스터디" }));
    expect(toggle).toHaveAttribute("aria-expanded", "false");
  });

  it("안 읽은 알림·채팅이 있으면 각 링크에, 메뉴 버튼에는 합계를 보인다", async () => {
    unread = 3;
    chatUnread = 2;
    renderMenu();

    expect(await screen.findByText("안 읽은 알림 3개")).toBeInTheDocument();
    expect(await screen.findByText("안 읽은 채팅 2개")).toBeInTheDocument();
    expect(
      await screen.findByText("안 읽은 알림·채팅 5개"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /알림/ })).toHaveTextContent("3");
    expect(screen.getByRole("link", { name: /채팅/ })).toHaveAttribute(
      "href",
      "/chats",
    );
    expect(screen.getByRole("button", { name: /메뉴/ })).toHaveTextContent("5");
  });

  it("안 읽은 알림이 없으면 배지를 그리지 않는다", async () => {
    renderMenu();

    await screen.findByRole("link", { name: "알림" });
    expect(screen.queryByText(/안 읽은 알림/)).not.toBeInTheDocument();
  });

  it("99개를 넘으면 99+ 로 줄인다", async () => {
    unread = 120;
    renderMenu();

    expect(await screen.findAllByText("99+")).toHaveLength(2);
    expect(screen.getByText("안 읽은 알림 120개")).toBeInTheDocument();
  });
});
