import { apiFetch } from "./client";

/** `GET /me`, `PUT /me/profile` 응답 (API 3장). 온보딩 전에는 닉네임·직군이 null, 내 지역이 빈 배열이다. */
export type Me = {
  id: number;
  nickname: string | null;
  jobCode: string | null;
  /** 내 지역(권역) 코드 1~3개, 화면 순서 (PRD 4.1) */
  regionCodes: string[];
  role: "USER" | "ADMIN";
  onboarded: boolean;
  joinedAt: string;
};

export type ProfileInput = {
  nickname: string;
  jobCode: string;
  regionCodes: string[];
};

export function fetchMe(signal?: AbortSignal): Promise<Me> {
  return apiFetch<Me>("/me", { signal });
}

export function updateProfile(input: ProfileInput): Promise<Me> {
  return apiFetch<Me>("/me/profile", { method: "PUT", body: input });
}

/** 회원 탈퇴 (PRD 4.1, API 3장). 서버가 로그인 쿠키를 지운다. 되돌릴 수 없다 */
export function withdraw(): Promise<void> {
  return apiFetch<void>("/me", { method: "DELETE" });
}

export function logout(): Promise<void> {
  return apiFetch<void>("/auth/logout", { method: "POST" });
}
