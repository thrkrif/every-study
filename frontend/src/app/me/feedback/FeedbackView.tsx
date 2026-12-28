"use client";

import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/Button";
import buttonStyles from "@/components/Button.module.css";
import { TextAreaField } from "@/components/TextAreaField";
import { isApiError } from "@/lib/api/errors";
import { FEEDBACK_MAX, sendFeedback } from "@/lib/api/feedback";
import { tidyText } from "@/lib/chatMessages";
import { useSession } from "@/lib/session";
import styles from "./FeedbackView.module.css";

/** 보내기 실패를 한 문장으로. 서버 문구가 아니라 코드로 정한다 (API 1장) */
export function feedbackErrorText(error: unknown): string {
  if (isApiError(error, "RATE_LIMITED"))
    return "오늘은 더 보낼 수 없어요.\n내일 다시 보내 주세요.";
  if (isApiError(error, "VALIDATION_FAILED"))
    return `의견을 ${FEEDBACK_MAX.toLocaleString("ko-KR")}자 안으로 적어 주세요.`;
  return "보내지 못했어요.\n잠시 뒤 다시 시도해 주세요.";
}

/**
 * 의견 보내기 (PRD 4.10 FR-1003, SCR-20). 불편한 점·바라는 점을 한 칸에 적어 보낸다. 운영자는 디스코드로 바로 받는다
 * (PLAN D-37). 보내면 같은 자리에 고맙다는 안내를 보인다.
 */
export function FeedbackView() {
  const session = useSession();
  const router = useRouter();

  useEffect(() => {
    if (session.status === "anonymous") router.replace("/login");
    if (session.status === "member" && !session.me.onboarded)
      router.replace("/onboarding");
  }, [session, router]);

  if (session.status === "error") {
    return (
      <main className={styles.page}>
        <p className={styles.failure} role="alert">
          내 정보를 불러오지 못했어요.
        </p>
      </main>
    );
  }
  if (session.status !== "member" || !session.me.onboarded) {
    return <main className={styles.page} aria-busy="true" />;
  }
  return <FeedbackForm />;
}

function FeedbackForm() {
  const [content, setContent] = useState("");
  const send = useMutation({
    mutationFn: () => sendFeedback(tidyText(content)),
  });

  if (send.isSuccess) {
    return (
      <main className={styles.page}>
        <div className={styles.form}>
          <div className={styles.heading}>
            <h1 className={styles.title}>보내 주셔서 고마워요</h1>
            <p className={styles.sub} role="status">
              남겨 주신 의견은 운영자가 모두 읽고{"\n"}서비스를 고치는 데
              쓸게요.
            </p>
          </div>
          <Link
            href="/me"
            className={buttonStyles.button}
            data-variant="primary"
          >
            마이페이지로
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className={styles.page}>
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          if (tidyText(content)) send.mutate();
        }}
        noValidate
      >
        <div className={styles.heading}>
          <h1 className={styles.title}>의견 보내기</h1>
          <p className={styles.sub}>
            불편했던 점이나 있었으면 하는 기능을 알려 주세요.{"\n"}운영자가 모두
            읽어요.
          </p>
        </div>

        <TextAreaField
          label="의견"
          value={content}
          onChange={(value) => {
            setContent(value);
            if (send.isError) send.reset();
          }}
          maxLength={FEEDBACK_MAX}
          rows={6}
          placeholder="예: 우리 동네 스터디를 찾기 어려웠어요"
        />

        {send.isError && (
          <p className={styles.failure} role="alert">
            {feedbackErrorText(send.error)}
          </p>
        )}

        <div className={styles.actions}>
          <Link
            href="/me"
            className={buttonStyles.button}
            data-variant="secondary"
          >
            취소
          </Link>
          <Button
            type="submit"
            variant="primary"
            disabled={!tidyText(content)}
            pending={send.isPending}
            pendingLabel="보내는 중"
          >
            보내기
          </Button>
        </div>
      </form>
    </main>
  );
}
