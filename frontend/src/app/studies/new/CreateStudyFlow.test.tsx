import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import { pickWheel } from "@/components/wheelTesting";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlaceResult } from "@/lib/kakaoMap";
import { CreateStudyFlow } from "./CreateStudyFlow";

const push = vi.fn();
const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace }),
}));
// 지도 표시는 브라우저 SDK 가 필요하므로 테스트에서는 불러오지 못한 것으로 둔다
vi.mock("@/lib/kakaoMap", async (original) => ({
  ...(await original<typeof import("@/lib/kakaoMap")>()),
  loadKakaoMaps: () => Promise.reject(new Error("테스트에는 지도가 없다")),
}));

const BASE_URL = "http://api.test";
// KST 2026-11-18(수) 10:00
const NOW = new Date("2026-11-18T01:00:00Z");

const META = {
  topics: [
    { code: "JOB_PREP", name: "취업준비", children: [] },
    { code: "LANGUAGE", name: "어학", children: [] },
  ],
  jobs: [
    { code: "IT", name: "IT·개발", children: [] },
    { code: "PUBLIC", name: "공무원·공공", children: [] },
  ],
  online: {
    capacityMax: 10,
    openableDays: 6,
    meetingServices: [
      {
        code: "DISCORD",
        name: "디스코드",
        hosts: ["discord.gg", "discord.com"],
        retired: false,
      },
      { code: "ZEP", name: "ZEP", hosts: ["zep.us"], retired: false },
      // 줌은 v0.43에 뺐다. 이미 만든 스터디의 이름 표시에만 남는다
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
    minAttendanceRates: [50, 60, 70, 80, 90, 100],
  },
  checkin: { radiusMeters: 150 },
};

const ME = {
  id: 1,
  nickname: "준비생",
  jobCode: "IT",
  regionCodes: ["GYEONGGI_SOUTH"],
  role: "USER",
  onboarded: true,
  joinedAt: "2026-11-17T00:00:00Z",
};

const CAFE: PlaceResult = {
  id: "1",
  name: "수원역 스터디카페",
  address: "경기 수원시 팔달구 매산로1가 18",
  roadAddress: "경기 수원시 팔달구 덕영대로 924",
  latitude: 37.266,
  longitude: 127.0,
};
const OUTSIDE: PlaceResult = {
  id: "2",
  name: "기흥 카페",
  address: "일본 도쿄도 신주쿠구 1",
  roadAddress: "",
  latitude: 37.3,
  longitude: 127.1,
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const fetchMock = vi.fn<typeof fetch>();
let createResponse: () => Response;
let sentBody: Record<string, unknown> | undefined;

function renderFlow(initialKind?: "OFFLINE" | "ONLINE") {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <CreateStudyFlow
        now={() => NOW}
        initialKind={initialKind}
        searchPlaces={async (keyword) =>
          keyword.includes("기흥") ? [OUTSIDE] : [CAFE]
        }
      />
    </QueryClientProvider>,
  );
}

const next = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole("button", { name: "다음" }));

/** 장소 단계에서 대면 장소(수원역 스터디카페)를 고르고 일시 단계로 넘어간다 */
async function pickOfflinePlace(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("장소 검색"), "수원역");
  await user.click(screen.getByRole("button", { name: "찾기" }));
  await user.click(
    await screen.findByRole("button", { name: /수원역 스터디카페/ }),
  );
  await next(user);
}

async function fillUntilReview(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByLabelText("제목"), "면접 스터디");
  await user.type(
    screen.getByLabelText("소개 (선택)"),
    "모의 면접을 서로 해 주고 피드백해요",
  );
  await next(user);

  await user.click(screen.getByRole("radio", { name: "취업준비" }));
  await user.click(screen.getByRole("checkbox", { name: "IT·개발" }));
  await next(user);

  await user.type(screen.getByLabelText("장소 검색"), "수원역");
  await user.click(screen.getByRole("button", { name: "찾기" }));
  await user.click(
    await screen.findByRole("button", { name: /수원역 스터디카페/ }),
  );
  await next(user);

  await user.selectOptions(
    screen.getByRole("combobox", { name: "날짜" }),
    "2026-11-20",
  );
  await pickWheel(user, "시작 시각", {
    "오전/오후": "오후",
    시: "2시",
    분: "30분",
  });
  await next(user);

  await user.click(
    screen.getByRole("button", { name: "정원 (나를 포함) 늘리기" }),
  );
  await user.click(screen.getByRole("radio", { name: "70% 이상" }));
  await next(user);
}

describe("CreateStudyFlow", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", BASE_URL);
    vi.stubGlobal("fetch", fetchMock);
    sentBody = undefined;
    createResponse = () => json(201, { id: 42 });
    fetchMock.mockImplementation(async (url, init) => {
      const path = String(url).replace(`${BASE_URL}/api/v1`, "");
      if (path === "/me") return json(200, ME);
      if (path === "/meta/options") return json(200, META);
      if (path === "/studies" && init?.method === "POST") {
        sentBody = JSON.parse(init.body as string);
        return createResponse();
      }
      return json(404, { status: 404, code: "NOT_FOUND" });
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    fetchMock.mockReset();
    push.mockReset();
    replace.mockReset();
  });

  it("입력을 차례로 받아 개설하고 상세로 이동한다", async () => {
    const user = userEvent.setup();
    renderFlow();

    await fillUntilReview(user);
    expect(
      screen.getByRole("heading", { name: "이대로 만들까요?" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "만들기" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/studies/42"));
    expect(sentBody).toEqual({
      kind: "OFFLINE",
      title: "면접 스터디",
      description: "모의 면접을 서로 해 주고 피드백해요",
      topicCode: "JOB_PREP",
      targetJobCodes: ["IT"],
      place: {
        name: "수원역 스터디카페",
        address: "경기 수원시 팔달구 덕영대로 924",
        latitude: 37.266,
        longitude: 127.0,
      },
      startAt: "2026-11-20T05:30:00Z",
      durationMin: 120,
      capacity: 5,
      minAttendanceRate: 70,
    });
  });

  it("상시 공부방 상세에서 비대면 스터디 만들기로 오면 진행 방식이 비대면으로 골라져 있다", async () => {
    const user = userEvent.setup();
    renderFlow("ONLINE");

    await user.type(await screen.findByLabelText("제목"), "모각코");
    await next(user);
    await user.click(screen.getByRole("radio", { name: "취업준비" }));
    await next(user);

    expect(screen.getByRole("radio", { name: "비대면" })).toBeChecked();
    expect(screen.queryByLabelText("장소 검색")).not.toBeInTheDocument();
  });

  it("비대면을 고르면 회의 서비스를 고르고 그 서비스의 안내로 링크를 받으며, 받지 않는 링크는 막는다", async () => {
    const user = userEvent.setup();
    renderFlow();

    await user.type(await screen.findByLabelText("제목"), "화상 면접 스터디");
    await next(user);
    await user.click(screen.getByRole("radio", { name: "취업준비" }));
    await next(user);
    await user.click(screen.getByRole("radio", { name: "비대면" }));
    expect(screen.queryByLabelText("장소 검색")).not.toBeInTheDocument();
    // 열어 두는 시간의 기본은 계속 열어 두는 상시 공부방이다 (PRD 4.15 v0.42)
    expect(screen.getByRole("radio", { name: "계속 열어 두기" })).toBeChecked();
    // 서비스를 고르기 전에는 링크 칸이 없고, 넘어가려 하면 서비스를 고르라고 한다
    expect(screen.queryByLabelText("회의 링크")).not.toBeInTheDocument();
    await next(user);
    expect(
      screen.getAllByText("회의 서비스를 골라 주세요.").length,
    ).toBeGreaterThan(0);

    // 줌은 무료 회의가 40분마다 끊겨 더 받지 않는다 (PRD 4.2 v0.43)
    expect(screen.queryByRole("radio", { name: "줌" })).not.toBeInTheDocument();
    // 서비스를 고르면 그 서비스의 예시와 링크 받는 방법, 함께 들어올 수 있는 인원이 보인다 (PRD 4.15 v0.43)
    await user.click(screen.getByRole("radio", { name: "ZEP" }));
    expect(screen.getByLabelText("회의 링크")).toHaveAttribute(
      "placeholder",
      "https://zep.us/play/스페이스코드",
    );
    expect(screen.getByText(/'초대 링크 복사'/)).toBeInTheDocument();
    expect(
      screen.getByText("ZEP 무료 스페이스는 동시에 10명까지 들어올 수 있어요."),
    ).toBeInTheDocument();
    // ZEP을 고르면 디스코드의 추방·차단 안내는 없다
    expect(screen.queryByText(/'추방'하면/)).not.toBeInTheDocument();
    // 무료 스페이스는 로그인·비밀번호로 막을 수 없고, 로그인하지 않은 사람은 강퇴해도 돌아올 수 있다고 알린다 (PRD 4.13 v0.44)
    expect(
      screen.getByText(
        "ZEP은 '강퇴'로 내보내요.\n무료 스페이스는 로그인 없이 링크만으로 들어오고, 비밀번호를 걸 수 없어요.\n로그인하지 않은 사람은 강퇴해도 인터넷(와이파이·데이터)을 바꾸면 다시 들어올 수 있어요.\n방해하는 사람을 확실히 막아야 한다면 계정으로 차단할 수 있는 디스코드가 나아요.",
        { normalizer: (text) => text },
      ),
    ).toBeInTheDocument();
    await user.type(
      screen.getByLabelText("회의 링크"),
      "https://example.com/x",
    );
    await next(user);
    expect(screen.getAllByText(/ZEP 링크가 아니에요/).length).toBeGreaterThan(
      0,
    );

    // 다른 서비스의 링크를 붙여 넣으면 그 서비스로 바뀐다
    await user.clear(screen.getByLabelText("회의 링크"));
    await user.type(
      screen.getByLabelText("회의 링크"),
      "https://discord.gg/abc",
    );
    expect(screen.getByRole("radio", { name: "디스코드" })).toBeChecked();
    // 계속 열려 있는 방이라 초대 링크를 만료되지 않게 만들라고 안내한다 (PRD 4.15)
    expect(screen.getAllByText(/만료되지 않음/).length).toBeGreaterThan(0);
    // 디스코드는 카메라·화면 공유·음성만 쓸 때의 인원을 문장마다 줄을 바꿔 알린다
    expect(
      screen.getByText(
        "디스코드 음성 채널은 한 명이라도 카메라를 켜면 25명, 카메라 없이 화면 공유만 하면 50명까지 들어올 수 있어요.\n음성만 쓰면 인원 제한이 없어요.",
        { normalizer: (text) => text },
      ),
    ).toBeInTheDocument();
    // 디스코드 화면 그림으로 링크 만드는 세 단계를 펼쳐 볼 수 있다 (톱니바퀴 → 초대·만들기 → 잔여 유효 기간)
    // 처음부터 펼쳐 두고, 제목 줄 오른쪽의 "접기"로 접고 "펼치기"로 다시 연다
    expect(screen.getByText("링크 만드는 방법")).toBeInTheDocument();
    expect(screen.getAllByAltText(/빨간 네모 표시/)).toHaveLength(3);
    expect(
      screen.getByText("링크 만드는 방법").closest("details"),
    ).toHaveAttribute("open");
    await user.click(screen.getByText("접기"));
    expect(
      screen.getByText("링크 만드는 방법").closest("details"),
    ).not.toHaveAttribute("open");
    expect(screen.getByText("펼치기")).toBeInTheDocument();
    // 누구나 들어오는 방이라 고른 서비스의 공간에서 내보낼 권한을 확인하라고 띠에 알린다 (PRD 4.15 v0.48)
    expect(
      screen.getByText(/방해하는 사람은 디스코드 채널에서 막아야 해요/),
    ).toHaveTextContent(
      "그곳에서 사람을 내보낼 수 있는 주최자 권한이 있는지 확인해 두세요.",
    );
    expect(screen.queryByText(/음소거/)).not.toBeInTheDocument();
    // 디스코드는 추방이 아니라 차단을 쓰라는 말은 디스코드 링크 안내에만 있다
    expect(
      screen.getByText(
        "디스코드는 '추방'하면 링크로 다시 들어올 수 있어 '차단'을 써야 해요.",
      ),
    ).toBeInTheDocument();
    await next(user);
    // 비대면은 날짜·정원 없는 상시 공부방이라 일시·정원 단계 없이 바로 확인으로 간다 (PRD 4.15)
    expect(
      screen.queryByRole("combobox", { name: "날짜" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("이대로 만들까요?")).toBeInTheDocument();
    expect(screen.getByText("비대면 · 디스코드")).toBeInTheDocument();
    expect(
      screen.getByText("날짜 없이 언제든 (상시 공부방)"),
    ).toBeInTheDocument();
    expect(screen.getByText("정원 없음")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "만들기" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/studies/42"));
    expect(sentBody).toMatchObject({
      kind: "ONLINE",
      meetingUrl: "https://discord.gg/abc",
      alwaysOpen: true,
      minAttendanceRate: null,
    });
    expect(sentBody).not.toHaveProperty("place");
    expect(sentBody).not.toHaveProperty("startAt");
    expect(sentBody).not.toHaveProperty("durationMin");
    expect(sentBody).not.toHaveProperty("capacity");
  });

  it("서버의 VALIDATION_FAILED 필드 오류를 해당 단계의 입력 아래에 보여 준다", async () => {
    const user = userEvent.setup();
    createResponse = () =>
      json(400, {
        status: 400,
        code: "VALIDATION_FAILED",
        errors: [{ field: "title", message: "이미 쓰인 표현은 쓸 수 없어요" }],
      });
    renderFlow();

    await fillUntilReview(user);
    await user.click(screen.getByRole("button", { name: "만들기" }));

    const title = await screen.findByLabelText("제목");
    expect(title).toHaveAttribute("aria-invalid", "true");
    expect(
      screen.getByText("이미 쓰인 표현은 쓸 수 없어요"),
    ).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("개설 가능 범위(오늘부터 14일 뒤까지) 밖의 날짜는 고를 수 없다", async () => {
    const user = userEvent.setup();
    renderFlow();

    // 소개는 선택이라 비워 두고 넘어간다
    await user.type(await screen.findByLabelText("제목"), "면접 스터디");
    await next(user);
    await user.click(screen.getByRole("radio", { name: "취업준비" }));
    await next(user);
    await pickOfflinePlace(user);

    const select = screen.getByRole("combobox", { name: "날짜" });
    const labels = within(select)
      .getAllByRole("option")
      .map((option) => option.textContent);
    expect(labels).toHaveLength(15);
    // 기본은 오늘이다 (T-111)
    expect(select).toHaveValue("2026-11-18");
    expect(labels[0]).toBe("11월 18일 (수) · 오늘");
    expect(labels).toContain("12월 2일 (수)");
    expect(labels).not.toContain("12월 3일 (목)");
    expect(labels).not.toContain("11월 17일 (화)");
  });

  it("오늘 이미 지난 시각이면 다음으로 넘어가지 않는다", async () => {
    const user = userEvent.setup();
    renderFlow();

    await user.type(await screen.findByLabelText("제목"), "면접 스터디");
    await user.type(
      screen.getByLabelText("소개 (선택)"),
      "모의 면접을 서로 해요",
    );
    await next(user);
    await user.click(screen.getByRole("radio", { name: "취업준비" }));
    await next(user);
    await pickOfflinePlace(user);
    await user.selectOptions(
      screen.getByRole("combobox", { name: "날짜" }),
      "2026-11-18",
    );
    await pickWheel(user, "시작 시각", { "오전/오후": "오전", 시: "9시" });
    await next(user);

    expect(
      screen.getAllByText("지금보다 뒤의 시각을 골라 주세요.").length,
    ).toBeGreaterThan(0);
    expect(
      screen.getByRole("heading", { name: "언제 만날까요?" }),
    ).toBeInTheDocument();
  });

  it("주소에서 지역을 찾지 못한 장소는 고를 수 없다고 안내한다", async () => {
    const user = userEvent.setup();
    renderFlow();

    await user.type(await screen.findByLabelText("제목"), "면접 스터디");
    await user.type(
      screen.getByLabelText("소개 (선택)"),
      "모의 면접을 서로 해요",
    );
    await next(user);
    await user.click(screen.getByRole("radio", { name: "취업준비" }));
    await next(user);
    await user.type(screen.getByLabelText("장소 검색"), "기흥");
    await user.click(screen.getByRole("button", { name: "찾기" }));
    await user.click(await screen.findByRole("button", { name: /기흥 카페/ }));
    await next(user);

    expect(
      screen.getAllByText(
        "주소에서 지역을 찾지 못했어요. 다른 장소를 골라 주세요.",
      ).length,
    ).toBeGreaterThan(0);
  });

  it("온보딩 전 회원은 온보딩으로 보낸다", async () => {
    fetchMock.mockImplementation(async (url) =>
      String(url).endsWith("/me")
        ? json(200, { ...ME, onboarded: false })
        : json(200, META),
    );
    renderFlow();

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/onboarding"));
  });

  it("대면에서 날짜를 고른 뒤 비대면으로 바꾸면 일시·정원 단계가 빠져 단계가 4개가 된다 (PRD 4.15)", async () => {
    const user = userEvent.setup();
    renderFlow();

    await user.type(await screen.findByLabelText("제목"), "화상 면접 스터디");
    await next(user);
    await user.click(screen.getByRole("radio", { name: "취업준비" }));
    await next(user);
    await pickOfflinePlace(user);
    await user.selectOptions(
      screen.getByRole("combobox", { name: "날짜" }),
      "2026-12-02",
    );
    await user.click(screen.getByRole("button", { name: "이전" }));

    await user.click(screen.getByRole("radio", { name: "비대면" }));
    await user.click(screen.getByRole("radio", { name: "디스코드" }));
    await user.type(
      screen.getByLabelText("회의 링크"),
      "https://discord.gg/abc",
    );
    await next(user);
    expect(screen.getByText("이대로 만들까요?")).toBeInTheDocument();
    expect(screen.getByText("4/4")).toBeInTheDocument();
    // 이전으로 돌아가면 일시가 아니라 진행 방식 단계다
    await user.click(screen.getByRole("button", { name: "이전" }));
    expect(screen.getByText("어떻게 만날까요?")).toBeInTheDocument();

    // 시간을 정해 열면 그 자리에 일시가 펼쳐지고 정원 단계가 돌아오며, 일주일 밖의 날짜는 오늘로 돌아간다
    await user.click(screen.getByRole("radio", { name: "정한 시간에만 열기" }));
    expect(screen.getByText("3/5")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "날짜" })).toHaveValue(
      "2026-11-18",
    );
  });

  it("비대면에서 정한 시간에만 열기를 고르면 그 자리에서 일시를 고르고 다음 화면에서 정원을 정한다. 날짜는 일주일 안, 정원은 10명까지, 입장 기준은 없다 (PRD 4.15 v0.42)", async () => {
    const user = userEvent.setup();
    renderFlow();

    await user.type(await screen.findByLabelText("제목"), "화상 면접 스터디");
    await next(user);
    await user.click(screen.getByRole("radio", { name: "취업준비" }));
    await next(user);
    await user.click(screen.getByRole("radio", { name: "비대면" }));
    // 계속 열어 두기(기본)에는 일시가 없다
    expect(
      screen.queryByRole("combobox", { name: "날짜" }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "정한 시간에만 열기" }));
    expect(
      screen.getByText(
        "아래에서 날짜와 시간을 정하고, 다음 화면에서 정원을 정해요. 그 시간에만 열리고, 끝나는 시각에 자동으로 닫혀요.",
      ),
    ).toBeInTheDocument();
    // 칩을 고른 자리에 날짜·시작 시각·진행 시간이 바로 펼쳐진다 (2026-12-30 사용자 요청)
    const select = screen.getByRole("combobox", { name: "날짜" });
    expect(within(select).getAllByRole("option")).toHaveLength(7);
    // 시작 시각을 고르지 않으면 넘어가지 못한다
    await next(user);
    expect(
      screen.getAllByText("시작 시각을 골라 주세요.").length,
    ).toBeGreaterThan(0);
    await user.selectOptions(select, "2026-11-20");
    await pickWheel(user, "시작 시각", { "오전/오후": "오후", 시: "8시" });
    // 닫히는 건 이 서비스의 공부방이고, 직접 만든 디스코드 채널·ZEP 스페이스는 직접 지워야 한다고 알린다.
    // 서비스를 고르기 전에는 둘 다 쓴다 (PRD 4.15 v0.48)
    expect(
      screen.getByText(/닫히는 건 모두의 스터디의 공부방이에요/),
    ).toHaveTextContent(
      "직접 만든 디스코드 채널이나 ZEP 스페이스는 그대로 남으니",
    );
    expect(
      screen.getByText(/닫히는 건 모두의 스터디의 공부방이에요/),
    ).toHaveTextContent("필요 없으면 직접 지워 주세요.");
    await user.click(screen.getByRole("radio", { name: "디스코드" }));
    await user.type(
      screen.getByLabelText("회의 링크"),
      "https://discord.gg/abc",
    );
    // 참여자가 생기면 링크를 바꿀 수 없다고 알린다 (상시 공부방은 언제든 바꾼다)
    expect(
      screen.getByText(/참여자가 생기면 바꿀 수 없어요/),
    ).toBeInTheDocument();
    await next(user);
    expect(screen.getByText("4/5")).toBeInTheDocument();

    const more = screen.getByRole("button", {
      name: "정원 (나를 포함) 늘리기",
    });
    for (let i = 0; i < 6; i += 1) await user.click(more);
    expect(more).toBeDisabled();
    expect(
      screen.queryByRole("radio", { name: "70% 이상" }),
    ).not.toBeInTheDocument();
    await next(user);

    expect(screen.getByText("5/5")).toBeInTheDocument();
    expect(
      screen.getByText("11월 20일 (금) 오후 8:00 · 2시간"),
    ).toBeInTheDocument();
    expect(screen.getByText("10명")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "만들기" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/studies/42"));
    expect(sentBody).toEqual({
      kind: "ONLINE",
      title: "화상 면접 스터디",
      description: "",
      topicCode: "JOB_PREP",
      targetJobCodes: [],
      meetingUrl: "https://discord.gg/abc",
      alwaysOpen: false,
      startAt: "2026-11-20T11:00:00Z",
      durationMin: 120,
      capacity: 10,
      minAttendanceRate: null,
    });
  });
});
