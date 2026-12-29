"use client";

import { useQuery } from "@tanstack/react-query";
import Image from "next/image";
import Link from "next/link";
import { useMemo } from "react";
import { Button } from "@/components/Button";
import buttonStyles from "@/components/Button.module.css";
import { topicPhoto } from "@/components/StudyCover";
import {
  CHAT_ROOMS_QUERY_KEY,
  fetchMyChatRooms,
  type MyChatRoom,
} from "@/lib/api/chat";
import { districtsOf } from "@/lib/api/meta";
import { badgeText, chatPreview } from "@/lib/chatList";
import { useMetaOptions, useSession } from "@/lib/session";
import { formatChatTime, formatWhen } from "@/lib/studyFormat";
import styles from "./ChatListView.module.css";

/** 목록을 다시 읽는 간격(ms). 헤더 배지와 같다 (DESIGN 6장 채팅 목록) */
const REFRESH_MS = 60_000;

/**
 * 채팅 목록 (PRD 4.12 v0.33·5장 SCR-19, DESIGN 6장 채팅 목록, PLAN T-107). 참여 중인 열린 채팅방을 최근 메시지 순으로
 * 보이고, 행을 누르면 그 채팅방으로 간다. 헤더 배지와 같은 캐시를 쓴다.
 */
export function ChatListView({ now = () => new Date() }: { now?: () => Date }) {
  const session = useSession();
  const meta = useMetaOptions();
  const rooms = useQuery({
    queryKey: CHAT_ROOMS_QUERY_KEY,
    queryFn: ({ signal }) => fetchMyChatRooms(signal),
    enabled: session.status === "member",
    refetchInterval: REFRESH_MS,
    refetchOnWindowFocus: true,
  });
  const districtLabels = useMemo(
    () =>
      new Map(
        (meta.data ? districtsOf(meta.data.regions) : []).map((district) => [
          district.code,
          district.label,
        ]),
      ),
    [meta.data],
  );

  if (session.status === "loading") {
    return (
      <main className={styles.page}>
        <p className={styles.note}>불러오는 중…</p>
      </main>
    );
  }
  if (session.status === "anonymous") {
    return (
      <main className={styles.page}>
        <div className={styles.empty}>
          <p>로그인하면 채팅을 볼 수 있어요.</p>
          <Link
            href="/login"
            className={buttonStyles.button}
            data-variant="primary"
          >
            로그인
          </Link>
        </div>
      </main>
    );
  }

  const current = now();
  return (
    <main className={styles.page}>
      <h1 className={styles.title}>채팅</h1>
      {rooms.isError ? (
        <div className={styles.empty} role="alert">
          <p>채팅 목록을 불러오지 못했어요.</p>
          <Button onClick={() => void rooms.refetch()}>다시 시도</Button>
        </div>
      ) : !rooms.data ? (
        <p className={styles.note}>불러오는 중…</p>
      ) : rooms.data.items.length === 0 ? (
        <div className={styles.empty}>
          <p>참여한 스터디의 채팅방이 여기에 모여요.</p>
          <Link href="/" className={buttonStyles.button} data-variant="primary">
            스터디 찾기
          </Link>
        </div>
      ) : (
        <ul className={styles.list}>
          {rooms.data.items.map((room) => (
            <li key={room.studyId}>
              <ChatRow
                room={room}
                now={current}
                venue={
                  room.kind === "ONLINE"
                    ? "비대면"
                    : room.districtCode
                      ? (districtLabels.get(room.districtCode) ??
                        room.districtCode)
                      : "대면"
                }
              />
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

function ChatRow({
  room,
  now,
  venue,
}: {
  room: MyChatRoom;
  now: Date;
  venue: string;
}) {
  const unread = room.unreadCount > 0;
  return (
    <Link
      href={`/studies/${room.studyId}/chat`}
      className={styles.row}
      data-unread={unread}
    >
      {/* 주제 사진은 스터디마다 다른 정보가 아니라 화면 낭독기가 읽지 않게 alt 를 비운다 (DESIGN 5장 스터디 사진) */}
      <Image
        src={topicPhoto(room.topicCode)}
        alt=""
        width={56}
        height={56}
        className={styles.photo}
      />
      <span className={styles.body}>
        <span className={styles.top}>
          <span className={styles.name}>{room.title}</span>
          {room.lastMessage && (
            <span className={`${styles.time} num`}>
              {formatChatTime(room.lastMessage.createdAt, now)}
            </span>
          )}
        </span>
        <span className={`${styles.meta} num`}>
          {room.alwaysOpen ? "상시" : formatWhen(room.startAt, now)} · {venue}
        </span>
        <span className={styles.bottom}>
          <span className={styles.preview}>
            {chatPreview(room.lastMessage)}
          </span>
          {unread && (
            <>
              <span className={styles.badge} aria-hidden="true">
                {badgeText(room.unreadCount)}
              </span>
              <span className="visually-hidden">
                안 읽은 메시지 {room.unreadCount}개
              </span>
            </>
          )}
        </span>
      </span>
    </Link>
  );
}
