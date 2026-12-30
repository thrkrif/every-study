import { describe, expect, it } from "vitest";
import type { MeetingService } from "./api/meta";
import {
  acceptingServices,
  leaveSeatText,
  kickHintText,
  meetingCapacityNote,
  meetingEnterLabel,
  meetingRoomName,
  meetingGuide,
  meetingServiceName,
  meetingServiceNames,
  meetingServiceOf,
  onlineLabel,
  roomLimitText,
  venueTags,
  withJosa,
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

describe("meetingCapacityNote", () => {
  it("디스코드·ZEP은 한 회의방에 함께 들어올 수 있는 인원을 알리고, 뺀 줌과 대면은 안내가 없다 (PRD 4.15 v0.43)", () => {
    expect(meetingCapacityNote("ZEP")).toBe(
      "ZEP 무료 스페이스는 동시에 10명까지 들어올 수 있어요.",
    );
    expect(meetingCapacityNote("DISCORD")).toBe(
      "디스코드 음성 채널은 한 명이라도 카메라를 켜면 25명, 카메라 없이 화면 공유만 하면 50명까지 들어올 수 있어요.\n음성만 쓰면 인원 제한이 없어요.",
    );
    expect(meetingCapacityNote("ZOOM")).toBeUndefined();
    expect(meetingCapacityNote(null)).toBeUndefined();
  });
});

describe("meetingGuide caution", () => {
  it("서비스마다 내보내는 방법을 알리고, ZEP은 무료 스페이스의 로그인·비밀번호·강퇴 한계도 알린다 (PRD 4.13 v0.44)", () => {
    const zep = { code: "ZEP", name: "ZEP", hosts: ["zep.us"], retired: false };
    expect(meetingGuide(zep).caution).toMatch(/^ZEP은 '강퇴'로 내보내요\.\n/);
    expect(meetingGuide(zep).caution).toMatch(/비밀번호를 걸 수 없어요/);
    expect(meetingGuide(zep).caution).toMatch(/강퇴해도/);
    expect(meetingGuide(SERVICES[0]).caution).toBe(
      "디스코드는 '추방'하면 링크로 다시 들어올 수 있어 '차단'을 써야 해요.",
    );
  });
});

describe("비대면 참여자 안내", () => {
  it("바깥 회의 공간은 그 앱이 부르는 이름으로 쓰고, 모르면 디스코드 채널이나 ZEP 스페이스라고 쓴다 (PRD 4.15 v0.48)", () => {
    expect(meetingRoomName("DISCORD")).toBe("디스코드 채널");
    expect(meetingRoomName("ZEP")).toBe("ZEP 스페이스");
    expect(meetingRoomName("ZOOM")).toBe("줌 회의");
    expect(meetingRoomName(null)).toBe("디스코드 채널이나 ZEP 스페이스");
    expect(meetingEnterLabel("DISCORD")).toBe("디스코드 들어가기");
    expect(meetingEnterLabel("ZEP")).toBe("ZEP 들어가기");
    expect(meetingEnterLabel(null)).toBe("회의 들어가기");
  });

  it("받침에 맞는 조사를 붙인다", () => {
    expect(withJosa("디스코드 채널", "이/가")).toBe("디스코드 채널이");
    expect(withJosa("ZEP 스페이스", "이/가")).toBe("ZEP 스페이스가");
    expect(withJosa("디스코드 채널", "은/는")).toBe("디스코드 채널은");
    expect(withJosa("ZEP 스페이스", "은/는")).toBe("ZEP 스페이스는");
  });

  it("상시 공부방 안내는 서비스의 공간 이름과 인원 한계를 끼워 문장마다 줄을 바꾸고, 자리 비우기 안내는 그 공간에서 나갈 때 나가기를 눌러 달라고 한다", () => {
    expect(roomLimitText("ZEP")).toBe(
      "ZEP 스페이스에 지금 몇 명이 있는지는 모두의 스터디에서 알 수 없어요.\n그래서 ZEP 스페이스가 이미 꽉 찼을 수도 있어요.\nZEP 무료 스페이스는 동시에 10명까지 들어올 수 있어요.\n들어가지 못하면 직접 비대면 스터디를 열 수 있어요.",
    );
    expect(roomLimitText("GOOGLE_MEET").split("\n")).toHaveLength(3);
    expect(leaveSeatText("DISCORD")).toBe(
      "공부를 마쳤다면, 디스코드 채널에서 나갈 때 모두의 스터디에서도 '나가기'를 눌러 주세요.\n그래야 기다리는 사람이 해당 스터디에 참여할 수 있어요.",
    );
  });
});

describe("kickHintText", () => {
  it("모두의 스터디에서 내보내도 이미 받은 링크로 돌아올 수 있어, 그 서비스에서 막는 방법을 마지막 줄에 쓴다 (2026-12-30)", () => {
    expect(kickHintText("ZEP").split("\n")).toEqual([
      "ZEP 스페이스에서 방해하는 사람은 거기서 내보내 주세요.",
      "모두의 스터디에서 내보내면 채팅방에서도 내보내지고, 해당 스터디에 다시 들어올 수 없어요.",
      "하지만 이미 받은 링크로 ZEP 스페이스에는 다시 들어갈 수 있어요.",
      "막으려면 ZEP에서 '강퇴'해 주세요.",
    ]);
    expect(kickHintText("DISCORD")).toMatch(
      /막으려면 디스코드에서 '차단'해 주세요\.$/,
    );
    expect(kickHintText("ZOOM")).toMatch(
      /막으려면 그곳에서도 내보내 주세요\.$/,
    );
  });
});
