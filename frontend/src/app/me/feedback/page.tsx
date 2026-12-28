import type { Metadata } from "next";
import { FeedbackView } from "./FeedbackView";

export const metadata: Metadata = {
  title: "건의하기 | 모두의 스터디",
};

export default function FeedbackPage() {
  return <FeedbackView />;
}
