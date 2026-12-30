import type { Metadata } from "next";
import { CreateStudyFlow } from "./CreateStudyFlow";

export const metadata: Metadata = {
  title: "스터디 만들기 | 모두의 스터디",
};

// 상시 공부방 상세의 "비대면 스터디 만들기"는 ?kind=online 으로 와서 진행 방식을 비대면으로 골라 둔다 (PRD 4.15 v0.43)
export default async function NewStudyPage({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string | string[] }>;
}) {
  const { kind } = await searchParams;
  return (
    <CreateStudyFlow initialKind={kind === "online" ? "ONLINE" : undefined} />
  );
}
