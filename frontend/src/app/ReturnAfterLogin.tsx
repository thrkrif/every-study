"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { takeReturnTo } from "@/lib/returnTo";
import { useSession } from "@/lib/session";

/**
 * 소셜 로그인·온보딩을 마치고 목록(`/`)에 도착했을 때, 로그인 전에 보던 화면으로 돌려보낸다
 * (PRD 4.3 링크 공유, PLAN T-127). 서버는 늘 `/` 또는 `/onboarding` 으로 보내므로(API 2장)
 * 돌아갈 곳은 로그인 화면이 이 탭에 적어 둔 값이다. 온보딩 전이면 꺼내지 않고 기다린다.
 */
export function ReturnAfterLogin() {
  const session = useSession();
  const router = useRouter();

  useEffect(() => {
    if (session.status !== "member" || !session.me.onboarded) return;
    const path = takeReturnTo();
    if (path) router.replace(path);
  }, [session, router]);

  return null;
}
