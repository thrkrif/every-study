"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { SocialLoginButtons } from "@/components/SocialLoginButtons";
import { privacyPolicyReady } from "@/lib/privacyPolicy";
import { rememberReturnTo, takeReturnTo } from "@/lib/returnTo";
import { useSession } from "@/lib/session";
import styles from "./LoginView.module.css";

export const LOGIN_ERROR_MESSAGES: Record<string, string> = {
  social_login_failed:
    "로그인을 마치지 못했어요.\n동의 화면에서 취소했다면 다시 시도해 주세요.",
};

/**
 * 로그인 화면 (PRD 5장 화면 1, DESIGN 6장 로그인). 첫 화면(`/`)은 스터디 목록이다.
 * 이미 로그인했으면 온보딩 여부에 따라 온보딩 또는 돌아갈 화면(없으면 목록)으로 보낸다.
 */
export function LoginView({ error, next }: { error?: string; next?: string }) {
  const session = useSession();
  const router = useRouter();

  // 로그인 뒤 돌아갈 곳을 이 탭에 적어 둔다. 소셜 로그인은 서버가 목록으로 돌려보내고,
  // 목록(ReturnAfterLogin)이 꺼내 이동한다 (PLAN T-127). next 가 없으면 지난 값을 지운다
  useEffect(() => {
    rememberReturnTo(next);
  }, [next]);

  useEffect(() => {
    if (session.status !== "member") return;
    if (!session.me.onboarded) {
      router.replace("/onboarding");
      return;
    }
    router.replace(takeReturnTo() ?? "/");
  }, [session, router]);

  const errorMessage = error ? LOGIN_ERROR_MESSAGES[error] : undefined;

  return (
    <main className={styles.page}>
      <div className={styles.card}>
        <div className={styles.intro}>
          <h1 className={styles.title}>혼자 하던 공부, 이제 같이 해요</h1>
          <p className={styles.lead}>함께 공부하며, 성장해요.</p>
        </div>

        {errorMessage && (
          <p className={styles.error} role="alert">
            {errorMessage}
          </p>
        )}

        {/* 로그인 버튼 주소는 브라우저에서만 만든다(빌드 시 API 주소가 없을 수 있다) */}
        <div className={styles.actions}>
          {/* 확인 중(또는 회원이라 이동하기 직전)에도 버튼 자리를 비워 두지 않는다 */}
          {(session.status === "loading" || session.status === "member") && (
            <div className={styles.placeholder} role="status">
              <span className="visually-hidden">
                로그인 상태를 확인하고 있어요
              </span>
              <span className={styles.slot} aria-hidden="true" />
              <span className={styles.slot} aria-hidden="true" />
            </div>
          )}
          {session.status === "anonymous" && <SocialLoginButtons />}
          {session.status === "error" && (
            <p className={styles.error} role="alert">
              서버에 연결하지 못했어요.{"\n"}잠시 뒤 새로고침해 주세요.
            </p>
          )}
        </div>
        {/* 처리방침은 빈칸을 채워 공개한 뒤에만 잇는다 (PLAN T-066) */}
        {privacyPolicyReady() && (
          <p className={styles.policy}>
            <Link href="/privacy">개인정보 처리방침</Link>
          </p>
        )}
      </div>
    </main>
  );
}
