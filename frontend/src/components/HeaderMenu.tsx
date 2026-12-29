"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { logout } from "@/lib/api/me";
import { CHAT_ROOMS_QUERY_KEY, fetchMyChatRooms } from "@/lib/api/chat";
import {
  UNREAD_COUNT_QUERY_KEY,
  fetchUnreadCount,
} from "@/lib/api/notifications";
import { badgeText } from "@/lib/chatList";
import { useSession } from "@/lib/session";
import styles from "./HeaderMenu.module.css";

/** 안 읽은 수를 다시 읽는 간격(ms). 에이전트 결정(T-102): 서버 부담과 새 알림을 알아채는 시간 사이의 기본값 */
const UNREAD_REFRESH_MS = 60_000;

/** 안 읽은 수 배지. 0이면 그리지 않고, 99를 넘으면 "99+" 로 줄인다. `what` 은 화면 낭독용 이름("알림", "채팅") */
function UnreadBadge({ count, what }: { count: number; what: string }) {
  if (count <= 0) return null;
  return (
    <>
      <span className={styles.badge} aria-hidden="true">
        {badgeText(count)}
      </span>
      <span className="visually-hidden">
        안 읽은 {what} {count}개
      </span>
    </>
  );
}

/**
 * 헤더 오른쪽 메뉴 (DESIGN 5장 상단 헤더). 비회원은 로그인, 회원은 스터디 만들기와 로그아웃.
 * 마이페이지(T-036)·내 스터디(T-026)·채팅(T-107)·알림(T-025)·건의하기(T-135)는 그 화면으로 가는 링크다.
 * 휴대폰(767px 이하)은 폭이 모자라 "스터디 만들기"만 두고 나머지는 "메뉴" 버튼으로 펼친다 (DESIGN 5장 상단 헤더).
 */
export function HeaderMenu() {
  const session = useSession();
  const queryClient = useQueryClient();
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  const [open, setOpen] = useState(false);
  const menuId = useId();
  // 안 읽은 알림 수 (PRD 4.5 v0.32). 휴대폰 알림이 없으니 화면에 돌아올 때와 1분마다 다시 읽는다
  const unread = useQuery({
    queryKey: UNREAD_COUNT_QUERY_KEY,
    queryFn: ({ signal }) => fetchUnreadCount(signal),
    enabled: session.status === "member",
    refetchInterval: UNREAD_REFRESH_MS,
    refetchOnWindowFocus: true,
  });
  const unreadCount = unread.data ?? 0;
  // 안 읽은 채팅 수 (PRD 4.12 v0.33, T-107). 채팅 목록 화면과 같은 캐시를 쓴다
  const chatRooms = useQuery({
    queryKey: CHAT_ROOMS_QUERY_KEY,
    queryFn: ({ signal }) => fetchMyChatRooms(signal),
    enabled: session.status === "member",
    refetchInterval: UNREAD_REFRESH_MS,
    refetchOnWindowFocus: true,
  });
  const chatUnread = chatRooms.data?.totalUnread ?? 0;

  if (session.status === "anonymous") {
    return (
      <Link href="/login" className={styles.item}>
        로그인
      </Link>
    );
  }
  if (session.status !== "member") return null;

  const signOut = async () => {
    setLeaving(true);
    try {
      await logout();
    } finally {
      // 쿠키가 지워졌으니 로그인 상태와 회원별 응답(내 상태 등)을 처음부터 다시 받는다
      await queryClient.resetQueries();
      setLeaving(false);
      router.push("/");
    }
  };

  const close = () => setOpen(false);

  return (
    <div className={styles.menu}>
      {session.me.onboarded && (
        <Link href="/studies/new" className={styles.item}>
          스터디 만들기
        </Link>
      )}
      <button
        type="button"
        className={`${styles.item} ${styles.toggle}`}
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((value) => !value)}
      >
        메뉴
        <UnreadBadge count={unreadCount + chatUnread} what="알림·채팅" />
      </button>
      <div
        id={menuId}
        className={styles.more}
        data-open={open}
        onKeyDown={(event) => {
          if (event.key === "Escape") close();
        }}
      >
        <Link href="/me" className={styles.item} onClick={close}>
          마이페이지
        </Link>
        <Link href="/me/studies" className={styles.item} onClick={close}>
          내 스터디
        </Link>
        <Link href="/chats" className={styles.item} onClick={close}>
          채팅
          <UnreadBadge count={chatUnread} what="채팅" />
        </Link>
        <Link href="/notifications" className={styles.item} onClick={close}>
          알림
          <UnreadBadge count={unreadCount} what="알림" />
        </Link>
        <Link href="/me/feedback" className={styles.item} onClick={close}>
          건의하기
        </Link>
        {session.me.role === "ADMIN" && (
          <Link href="/admin" className={styles.item} onClick={close}>
            운영
          </Link>
        )}
        <button
          type="button"
          className={`${styles.item} ${styles.sub}`}
          onClick={() => {
            close();
            void signOut();
          }}
          disabled={leaving}
          aria-busy={leaving || undefined}
        >
          {leaving ? "로그아웃 중" : "로그아웃"}
        </button>
      </div>
    </div>
  );
}
