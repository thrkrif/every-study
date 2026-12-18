import path from "node:path";
import { loadEnvConfig } from "@next/env";
import type { NextConfig } from "next";

// 환경 파일은 저장소 루트에 하나만 둔다 (키 이름: 루트의 .env.example).
// Next.js 는 기본으로 frontend/ 만 보므로 루트에서 다시 읽는다. 파일이 없으면(운영, CI) 아무 일도 없다.
// 브라우저 코드에는 NEXT_PUBLIC_ 로 시작하는 값만 들어간다.
const repositoryRoot = path.join(__dirname, "..");
loadEnvConfig(
  repositoryRoot,
  process.env.NODE_ENV !== "production",
  undefined,
  true,
);

// 개발 서버는 localhost 가 아닌 주소에서 오는 개발용 자원(/_next/hmr 등) 요청을 기본으로 막는다.
// 휴대폰으로 내부망 IP(예: http://192.168.0.10:3000)에 접속해 볼 때를 위해 FRONTEND_URL 의 호스트를 허용한다.
// 개발 서버에만 쓰이는 설정이라 운영 빌드에는 영향이 없다.
function devOrigins(): string[] {
  try {
    const host = new URL(process.env.FRONTEND_URL ?? "").hostname;
    return host && host !== "localhost" ? [host] : [];
  } catch {
    return [];
  }
}

const nextConfig: NextConfig = {
  allowedDevOrigins: devOrigins(),
  // 운영 이미지(frontend/Dockerfile)는 .next/standalone 의 최소 서버만 옮긴다 (PLAN T-013)
  output: "standalone",
  // 에이전트 규칙은 저장소 루트 AGENTS.md 한 곳에 둔다. next dev 가 frontend/AGENTS.md 를 만들지 않게 한다.
  agentRules: false,
};

export default nextConfig;
