"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { logout } from "@/lib/api/me";
import { useSession } from "@/lib/session";
import styles from "./HeaderMenu.module.css";

/**
 * 헤더 오른쪽 메뉴 (DESIGN 5장 상단 헤더). 비회원은 로그인, 회원은 스터디 만들기와 로그아웃.
 * 마이페이지(T-036)·내 스터디(T-026)·알림(T-025)은 그 화면으로 가는 링크다.
 * 휴대폰(767px 이하)은 폭이 모자라 "스터디 만들기"만 두고 나머지는 "메뉴" 버튼으로 펼친다 (DESIGN 5장 상단 헤더).
 */
export function HeaderMenu() {
  const session = useSession();
  const queryClient = useQueryClient();
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  const [open, setOpen] = useState(false);
  const menuId = useId();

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
        <Link href="/notifications" className={styles.item} onClick={close}>
          알림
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
