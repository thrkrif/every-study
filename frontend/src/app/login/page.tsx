import { LoginView } from "./LoginView";

// 소셜 로그인 실패 시 서버가 /login?error=social_login_failed 로 보낸다 (API 2장).
// next 는 로그인 뒤 돌아갈 서비스 안의 경로다(예: 공유받은 스터디, PLAN T-127). 검사는 lib/returnTo 가 한다.
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string | string[];
    next?: string | string[];
  }>;
}) {
  const { error, next } = await searchParams;
  return (
    <LoginView
      error={typeof error === "string" ? error : undefined}
      next={typeof next === "string" ? next : undefined}
    />
  );
}
