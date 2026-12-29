import type { Metadata } from "next";
import { formatLongWhen } from "../studyFormat";
import type { StudyDetail } from "./studies";

/**
 * 메신저 링크 미리보기(제목·일시·진행 방식)를 만드는 서버 쪽 조회 (PRD 4.3 v0.35, PLAN T-127).
 *
 * 카카오톡 등의 수집기는 자바스크립트를 실행하지 않아, 상세 페이지의 `generateMetadata`가 서버에서
 * 공개 상세 API(비회원도 열람, API 4장)를 부른다. 브라우저용 `apiFetch`(쿠키·CSRF)는 쓰지 않는다.
 * 회의 링크는 비회원 응답에 없고, 미리보기에도 싣지 않는다.
 * 같은 스터디는 60초 동안 결과를 재사용해 비회원 조회 호출 제한(API 9장)을 덜 쓴다.
 */

const REVALIDATE_SECONDS = 60;
const SITE_NAME = "모두의 스터디";
const FALLBACK: Metadata = { title: `스터디 | ${SITE_NAME}` };

type PreviewSource = Pick<
  StudyDetail,
  "title" | "kind" | "startAt" | "status"
> &
  Partial<Pick<StudyDetail, "alwaysOpen">>;

export function previewMetadata(study: PreviewSource): Metadata {
  const venue = study.kind === "ONLINE" ? "비대면" : "대면";
  const state =
    study.status === "CANCELLED"
      ? " · 취소됨"
      : study.status === "ENDED"
        ? " · 끝남"
        : "";
  // 상시 공부방은 날짜가 없어 "언제든 열려 있음"을 쓴다 (PRD 4.15)
  const when = study.alwaysOpen
    ? "언제든 열려 있음"
    : formatLongWhen(study.startAt);
  const description = `${when} · ${venue}${state}`;
  return {
    title: `${study.title} | ${SITE_NAME}`,
    description,
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      title: study.title,
      description,
    },
  };
}

type Fetcher = (
  url: string,
  init: RequestInit & { next?: { revalidate: number } },
) => Promise<Response>;

export async function studyPreviewMetadata(
  id: string,
  fetcher: Fetcher = fetch,
): Promise<Metadata> {
  const base = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/+$/, "");
  if (!base || !/^\d+$/.test(id)) return FALLBACK;
  try {
    const response = await fetcher(`${base}/api/v1/studies/${id}`, {
      headers: { Accept: "application/json" },
      next: { revalidate: REVALIDATE_SECONDS },
    });
    if (!response.ok) return FALLBACK;
    return previewMetadata((await response.json()) as PreviewSource);
  } catch {
    return FALLBACK; // 미리보기가 없어도 페이지는 열린다
  }
}
