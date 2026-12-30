import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { privacyPolicyReady } from "@/lib/privacyPolicy";
import { PrivacyPolicyView } from "./PrivacyPolicyView";

export const metadata: Metadata = {
  title: "개인정보 처리방침 | 모두의 스터디",
};

/**
 * 개인정보 처리방침 (PLAN T-066). 빈칸(운영자 이름·연락 이메일·시행일 등)이 채워지기 전에는 운영 빌드에서 없는 화면이다.
 * 로컬 개발 서버에서는 빈칸을 표시한 초안을 보여 검토할 수 있다.
 */
export default function PrivacyPage() {
  const ready = privacyPolicyReady();
  if (!ready && process.env.NODE_ENV === "production") notFound();
  return <PrivacyPolicyView draft={!ready} />;
}
