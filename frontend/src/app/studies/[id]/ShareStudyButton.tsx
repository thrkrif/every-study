"use client";

import { useState } from "react";
import { Button } from "@/components/Button";
import { shareLink, type ShareResult } from "@/lib/share";
import styles from "./StudyDetailView.module.css";

const MESSAGES: Partial<Record<ShareResult, string>> = {
  copied: "링크를 복사했어요",
  failed: "링크를 복사하지 못했어요.\n주소창의 주소를 복사해 주세요",
};

/**
 * 스터디 상세의 공유 버튼 (PRD 4.3 v0.35, PLAN T-127, DESIGN 6장 상세).
 * 이 페이지 주소만 공유한다. 회의 링크는 참여한 사람에게만 보이므로 싣지 않는다.
 */
export function ShareStudyButton({
  studyId,
  title,
}: {
  studyId: number;
  title: string;
}) {
  const [result, setResult] = useState<ShareResult>();
  const [pending, setPending] = useState(false);

  async function onShare() {
    setPending(true);
    setResult(undefined);
    const url = `${window.location.origin}/studies/${studyId}`;
    setResult(await shareLink({ title, url }));
    setPending(false);
  }

  const message = result ? MESSAGES[result] : undefined;
  return (
    <div className={styles.share}>
      <Button variant="text" onClick={onShare} pending={pending}>
        공유
      </Button>
      <p className={styles.shareMessage} role="status">
        {message}
      </p>
    </div>
  );
}
