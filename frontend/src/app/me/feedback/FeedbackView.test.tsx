import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FeedbackView } from "./FeedbackView";

const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push: vi.fn() }),
}));

const BASE_URL = "http://api.test";

const MEMBER = {
  id: 7,
  nickname: "준비생",
  jobCode: "IT_BACKEND",
  regionCodes: ["SEOUL"],
  role: "USER",
  onboarded: true,
  joinedAt: "2026-11-18T00:00:00Z",
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const problem = (status: number, code: string) =>
  new Response(JSON.stringify({ status, code, title: code }), {
    status,
    headers: { "Content-Type": "application/problem+json" },
  });

const fetchMock = vi.fn<typeof fetch>();

function serve(
  handler: (method: string, path: string, body?: string) => Response,
) {
  fetchMock.mockImplementation(async (url, init) =>
    handler(
      init?.method ?? "GET",
      String(url).replace(`${BASE_URL}/api/v1`, ""),
      init?.body as string | undefined,
    ),
  );
}

function renderView() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <FeedbackView />
    </QueryClientProvider>,
  );
}

describe("FeedbackView", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", BASE_URL);
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    fetchMock.mockReset();
    replace.mockReset();
  });

  it("빈 칸이면 보내기가 막히고, 적은 의견을 다듬어 보낸 뒤 고맙다는 안내를 보인다", async () => {
    const user = userEvent.setup();
    let sent: unknown;
    serve((method, path, body) => {
      if (path === "/me") return json(200, MEMBER);
      if (method === "POST" && path === "/feedback") {
        sent = JSON.parse(body!);
        return json(201, { id: 1 });
      }
      return json(404, {});
    });
    renderView();

    const submit = await screen.findByRole("button", { name: "보내기" });
    expect(submit).toBeDisabled();

    await user.type(screen.getByLabelText("내용"), "  찾기가 어려워요  ");
    await user.click(submit);

    expect(
      await screen.findByRole("heading", { name: "보내 주셔서 고마워요" }),
    ).toBeInTheDocument();
    expect(sent).toEqual({ content: "찾기가 어려워요" });
    expect(screen.getByRole("link", { name: "마이페이지로" })).toHaveAttribute(
      "href",
      "/me",
    );
  });

  it("하루에 보낼 수 있는 횟수를 넘으면 내일 다시 보내 달라고 안내한다", async () => {
    const user = userEvent.setup();
    serve((method, path) => {
      if (path === "/me") return json(200, MEMBER);
      if (method === "POST" && path === "/feedback")
        return problem(429, "RATE_LIMITED");
      return json(404, {});
    });
    renderView();

    await user.type(await screen.findByLabelText("내용"), "또 있어요");
    await user.click(screen.getByRole("button", { name: "보내기" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "오늘은 더 보낼 수 없어요.",
    );
  });

  it("로그인하지 않았으면 로그인 화면으로 보낸다", async () => {
    serve((_method, path) =>
      path === "/me" ? problem(401, "UNAUTHENTICATED") : json(404, {}),
    );
    renderView();

    await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/login"));
  });
});
