import type { Metadata } from "next";
import { ChatListView } from "./ChatListView";

export const metadata: Metadata = {
  title: "채팅 | 모두의 스터디",
};

export default function ChatsPage() {
  return <ChatListView />;
}
