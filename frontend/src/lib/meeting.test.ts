import { describe, expect, it } from "vitest";
import type { MeetingService } from "./api/meta";
import {
  acceptingServices,
  meetingGuide,
  meetingServiceName,
  meetingServiceNames,
  meetingServiceOf,
  onlineLabel,
  venueTags,
} from "./meeting";

const SERVICES: MeetingService[] = [
  {
    code: "DISCORD",
    name: "디스코드",
    hosts: ["discord.gg", "discord.com"],
    retired: false,
  },
  { code: "ZOOM", name: "줌", hosts: ["zoom.us"], retired: false },
];

describe("meetingServiceOf", () => {
  it("https 이고 호스트가 목록에 있거나 그 하위 도메인이면 서비스 코드를 준다", () => {
    expect(meetingServiceOf("https://discord.gg/abc", SERVICES)).toBe(
      "DISCORD",
    );
    expect(
      meetingServiceOf(" https://us02web.zoom.us/j/1?pwd=x ", SERVICES),
    ).toBe("ZOOM");
  });

  it("http, 다른 호스트, 비슷하게 꾸민 호스트, 계정 정보, 주소가 아닌 값은 받지 않는다", () => {
    for (const url of [
      "http://discord.gg/abc",
      "https://evil-discord.gg/abc",
      "https://discord.gg.evil.com/abc",
      "https://user@zoom.us/j/1",
      "discord.gg/abc",
      "",
    ]) {
      expect(meetingServiceOf(url, SERVICES)).toBeUndefined();
    }
  });
});

describe("onlineLabel", () => {
  it("서비스 이름을 붙이고, 모르면 비대면만 쓴다", () => {
    expect(onlineLabel("DISCORD", SERVICES)).toBe("비대면 · 디스코드");
    expect(onlineLabel(null, SERVICES)).toBe("비대면");
  });
});

describe("venueTags", () => {
  it("대면은 대면 칩 하나, 비대면은 비대면 칩과 회의 서비스 칩(같은 색)을 준다", () => {
    expect(venueTags("OFFLINE", null, SERVICES)).toEqual([
      { text: "대면", tone: "offline" },
    ]);
    expect(venueTags("ONLINE", "ZOOM", SERVICES)).toEqual([
      { text: "비대면", tone: "online" },
      { text: "줌", tone: "online" },
    ]);
    expect(venueTags("ONLINE", null, SERVICES)).toEqual([
      { text: "비대면", tone: "online" },
    ]);
  });
});

describe("더 받지 않는 서비스 (PRD 4.2 v0.37)", () => {
  const WITH_RETIRED: MeetingService[] = [
    ...SERVICES,
    {
      code: "GOOGLE_MEET",
      name: "구글 미트",
      hosts: ["meet.google.com"],
      retired: true,
    },
  ];

  it("새 링크로는 받지 않고 선택지·안내에서 빠지지만, 지난 스터디의 이름은 보인다", () => {
    expect(
      meetingServiceOf("https://meet.google.com/abc-defg-hij", WITH_RETIRED),
    ).toBeUndefined();
    expect(acceptingServices(WITH_RETIRED).map((s) => s.code)).toEqual([
      "DISCORD",
      "ZOOM",
    ]);
    expect(meetingServiceNames(WITH_RETIRED)).toBe("디스코드·줌");
    expect(meetingServiceName("GOOGLE_MEET", WITH_RETIRED)).toBe("구글 미트");
  });
});

describe("meetingGuide", () => {
  it("서비스마다 예시 링크와 받는 방법이 있고, 모르는 서비스는 호스트로 예시를 만든다", () => {
    expect(meetingGuide(SERVICES[0]).placeholder).toBe(
      "https://discord.gg/초대코드",
    );
    expect(
      meetingGuide({
        code: "NEW",
        name: "새 서비스",
        hosts: ["new.example"],
        retired: false,
      }).placeholder,
    ).toBe("https://new.example/...");
  });
});
