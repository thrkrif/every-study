import type { Metadata } from "next";
import { CheckinView } from "./CheckinView";

export const metadata: Metadata = {
  title: "체크인 | 모두의 스터디",
};

export default async function CheckinPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <CheckinView id={id} />;
}
