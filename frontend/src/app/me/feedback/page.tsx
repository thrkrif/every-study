import type { Metadata } from "next";
import { FeedbackView } from "./FeedbackView";

export const metadata: Metadata = {
  title: "의견 보내기 | 모두의 스터디",
};

export default function FeedbackPage() {
  return <FeedbackView />;
}
