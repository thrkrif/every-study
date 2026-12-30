"use client";

import { useEffect, useId, useRef } from "react";
import { Button } from "@/components/Button";
import buttonStyles from "@/components/Button.module.css";
import styles from "./JoinedMeetingCard.module.css";

type Props = {
  /** 참여자가 꼭 알아야 할 안내 (시간을 정한 비대면은 자리 비우기, 상시 공부방은 바깥 공간의 인원) */
  text: string;
  /** 링크를 여는 버튼 이름 (예: 디스코드 들어가기, `meetingEnterLabel`) */
  enterLabel: string;
  /** 참여한 뒤 상세를 다시 읽어 받는다. 받기 전이면 null */
  meetingUrl: string | null;
  /** 들어가기를 눌렀다. 링크는 새 창으로 열리고, 입장을 남긴 뒤 카드를 닫는다 */
  onEnter: () => void;
  onClose: () => void;
};

/**
 * 비대면에 참여한 직후 한 번 띄우는 카드 (DESIGN 6장 상세, 2026-12-30 사용자 요청).
 * 상세의 안내는 지나치기 쉬워, 참여한 순간에 꼭 알아야 할 것과 다음 할 일(회의방 들어가기)을 함께 보인다.
 * 회의 링크는 참여가 확정된 사람에게만 보여 참여 전이 아니라 참여 뒤에 띄운다.
 * 바깥 누르기·닫기·Esc·확인은 모두 카드만 닫는다.
 */
export function JoinedMeetingCard({
  text,
  enterLabel,
  meetingUrl,
  onEnter,
  onClose,
}: Props) {
  const titleId = useId();
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    card.current?.focus();
  }, []);

  return (
    <div className={styles.backdrop} onClick={onClose}>
      <div
        ref={card}
        className={styles.card}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === "Escape") onClose();
        }}
      >
        <div className={styles.head}>
          <h2 id={titleId} className={styles.title}>
            참여했어요
          </h2>
          <button
            type="button"
            className={styles.close}
            aria-label="닫기"
            onClick={onClose}
          >
            ✕
          </button>
        </div>
        <p className={styles.band} role="note">
          {text}
        </p>
        <div className={styles.actions}>
          {meetingUrl ? (
            <a
              href={meetingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonStyles.button}
              data-variant="primary"
              onClick={onEnter}
            >
              {enterLabel}
            </a>
          ) : (
            <p className={styles.wait} aria-live="polite">
              회의 링크를 불러오고 있어요.
            </p>
          )}
          <Button variant="secondary" onClick={onClose}>
            확인
          </Button>
        </div>
      </div>
    </div>
  );
}
