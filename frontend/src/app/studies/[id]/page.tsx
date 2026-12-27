import type { Metadata } from "next";
import { studyPreviewMetadata } from "@/lib/api/studyPreview";
import { StudyDetailView } from "./StudyDetailView";

type Props = { params: Promise<{ id: string }> };

// 메신저에 링크를 붙이면 제목·일시·진행 방식이 미리보기로 보인다 (PRD 4.3 v0.35, PLAN T-127)
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return studyPreviewMetadata(id);
}

export default async function StudyDetailPage({ params }: Props) {
  const { id } = await params;
  return <StudyDetailView id={id} />;
}
