import { apiFetch } from "./client";

/** 채팅방 상태 (`GET /studies/{id}/chat`, API 6장) */
export type ChatRoom = {
  status: "OPEN" | "CLOSED";
  notice: ChatNotice | null;
  unreadCount: number;
};

export type ChatNotice = { content: string; updatedAt: string };

/**
 * 메시지 한 건 (이전 대화·실시간 전달 공통). 내가 차단한 사람의 메시지는 `hidden`, 운영자가 지운 메시지는 `deleted`
 * 이고 둘 다 `content` 가 null 이다. 시스템 메시지는 `senderId` 가 null 이다.
 */
export type ChatMessage = {
  id: number;
  kind: "TEXT" | "SYSTEM";
  senderId: number | null;
  senderNickname: string | null;
  content: string | null;
  hidden: boolean;
  deleted: boolean;
  createdAt: string;
};

/** 이전 대화 한 페이지. 최근 것부터이고 `nextCursor` 는 다음 요청의 `before` 다 */
export type ChatMessagePage = {
  items: ChatMessage[];
  nextCursor: string | null;
};

export const CHAT_PAGE_SIZE = 30;
export const CHAT_MESSAGE_MAX = 1000;
export const CHAT_NOTICE_MAX = 500;

export function fetchChatRoom(
  studyId: number,
  signal?: AbortSignal,
): Promise<ChatRoom> {
  return apiFetch<ChatRoom>(`/studies/${studyId}/chat`, { signal });
}

export function fetchChatMessages(
  studyId: number,
  before: string | undefined,
  signal?: AbortSignal,
): Promise<ChatMessagePage> {
  const params = new URLSearchParams({ size: String(CHAT_PAGE_SIZE) });
  if (before) params.set("before", before);
  return apiFetch<ChatMessagePage>(
    `/studies/${studyId}/chat/messages?${params}`,
    { signal },
  );
}

export function saveChatNotice(
  studyId: number,
  content: string,
): Promise<ChatNotice> {
  return apiFetch<ChatNotice>(`/studies/${studyId}/chat/notice`, {
    method: "PUT",
    body: { content },
  });
}

export function markChatRead(
  studyId: number,
  lastReadMessageId: number,
): Promise<void> {
  return apiFetch<void>(`/studies/${studyId}/chat/read`, {
    method: "PUT",
    body: { lastReadMessageId },
  });
}

/** 채팅 목록의 마지막 메시지 (`GET /me/chat-rooms`, API 6장). `mine` 은 내가 보낸 것인가 */
export type ChatRoomLastMessage = {
  id: number;
  kind: "TEXT" | "SYSTEM";
  /** 시스템 메시지이거나 탈퇴한 보낸 사람이면 null */
  senderNickname: string | null;
  mine: boolean;
  /** 숨김·삭제면 null */
  content: string | null;
  hidden: boolean;
  deleted: boolean;
  createdAt: string;
};

/** 채팅 목록 한 방 (PRD 4.12 v0.33) */
export type MyChatRoom = {
  studyId: number;
  title: string;
  kind: "OFFLINE" | "ONLINE";
  topicCode: string;
  /** 비대면이면 null */
  districtCode: string | null;
  /** 상시 공부방은 연 시각 */
  startAt: string;
  /** 비대면 상시 공부방인가. 화면은 일시 대신 "상시"를 보인다 (PRD 4.15) */
  alwaysOpen: boolean;
  unreadCount: number;
  /** 메시지가 없으면 null */
  lastMessage: ChatRoomLastMessage | null;
};

export type MyChatRooms = { totalUnread: number; items: MyChatRoom[] };

/** 헤더 배지와 채팅 목록이 함께 쓰는 캐시 키. 채팅방에서 읽음 처리 뒤 무효화한다 */
export const CHAT_ROOMS_QUERY_KEY = ["chat-rooms"] as const;

/** 참여 중인 열린 채팅방, 최근 메시지 순 */
export function fetchMyChatRooms(signal?: AbortSignal): Promise<MyChatRooms> {
  return apiFetch<MyChatRooms>("/me/chat-rooms", { signal });
}
