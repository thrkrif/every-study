import { describe, expect, it } from "vitest";
import type { ChatRoomLastMessage } from "./api/chat";
import { badgeText, chatPreview } from "./chatList";
import { formatChatTime } from "./studyFormat";

const base: ChatRoomLastMessage = {
  id: 1,
  kind: "TEXT",
  senderNickname: "하윙",
  mine: false,
  content: "다음 주에도 같은 시간 괜찮아요?",
  hidden: false,
  deleted: false,
  createdAt: "2026-12-18T06:12:00Z",
};

describe("chatPreview", () => {
  it("다른 사람 메시지는 '닉네임: 내용', 내 메시지는 '나: 내용'", () => {
    expect(chatPreview(base)).toBe("하윙: 다음 주에도 같은 시간 괜찮아요?");
    expect(chatPreview({ ...base, mine: true, content: "좋아요" })).toBe(
      "나: 좋아요",
    );
  });

  it("시스템 메시지는 내용만, 탈퇴한 보낸 사람은 '탈퇴한 사용자'", () => {
    expect(
      chatPreview({
        ...base,
        kind: "SYSTEM",
        senderNickname: null,
        content: "하윙님이 입장했어요",
      }),
    ).toBe("하윙님이 입장했어요");
    expect(chatPreview({ ...base, senderNickname: null })).toBe(
      "탈퇴한 사용자: 다음 주에도 같은 시간 괜찮아요?",
    );
  });

  it("삭제·숨김·없음은 정해진 문구를 쓴다", () => {
    expect(chatPreview({ ...base, deleted: true, content: null })).toBe(
      "삭제된 메시지예요",
    );
    expect(chatPreview({ ...base, hidden: true, content: null })).toBe(
      "숨긴 메시지예요",
    );
    expect(chatPreview(null)).toBe("아직 대화가 없어요");
  });
});

describe("formatChatTime", () => {
  // KST 2026-12-18(금) 17:00
  const now = new Date("2026-12-18T08:00:00Z");

  it("오늘은 시각, 어제는 '어제', 그 전은 날짜", () => {
    expect(formatChatTime("2026-12-18T06:12:00Z", now)).toBe("오후 3:12");
    // KST 12-18 00:30 은 오늘
    expect(formatChatTime("2026-12-17T15:30:00Z", now)).toBe("오전 12:30");
    // KST 12-17 23:59 는 어제
    expect(formatChatTime("2026-12-17T14:59:00Z", now)).toBe("어제");
    expect(formatChatTime("2026-12-15T03:00:00Z", now)).toBe("12월 15일");
  });
});

describe("badgeText", () => {
  it("99 를 넘으면 99+", () => {
    expect(badgeText(3)).toBe("3");
    expect(badgeText(99)).toBe("99");
    expect(badgeText(100)).toBe("99+");
  });
});
