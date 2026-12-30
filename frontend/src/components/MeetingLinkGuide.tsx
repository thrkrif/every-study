"use client";

import Image from "next/image";
import { useState } from "react";
import type { MeetingGuide } from "@/lib/meeting";
import styles from "./MeetingLinkGuide.module.css";

type MeetingLinkGuideProps = {
  guide: MeetingGuide;
};

/**
 * 회의 링크 받는 방법 (DESIGN 6장 개설, PRD 4.15). 한 줄 안내는 늘 보이고, 서비스에 그림 단계가 있으면
 * "링크 만드는 방법"을 처음부터 펼쳐 둔다. 글자만 있으면 지나치기 쉬워 제목 줄 오른쪽에 "접기"·"펼치기"를 둔다
 * (2026-12-29 사용자 요청). 그림을 누르면 원래 크기로 연다.
 */
export function MeetingLinkGuide({ guide }: MeetingLinkGuideProps) {
  const [open, setOpen] = useState(true);
  return (
    <div className={styles.guide}>
      <p className={styles.howTo}>{guide.howTo}</p>
      {/* 우리 서비스는 회의방 인원을 알 수 없어, 만들 때 그 서비스의 인원 한계를 알린다 (PRD 4.15 v0.43) */}
      {guide.capacity && <p className={styles.howTo}>{guide.capacity}</p>}
      {/* 막을 수 없는 일을 미리 알린다. ZEP 무료 스페이스의 로그인·비밀번호·강퇴 한계 (PRD 4.13 v0.44) */}
      {guide.caution && <p className={styles.howTo}>{guide.caution}</p>}
      {guide.steps && guide.steps.length > 0 && (
        <details
          className={styles.details}
          open={open}
          onToggle={(event) => setOpen(event.currentTarget.open)}
        >
          <summary className={styles.summary}>
            <span className={styles.summaryTitle}>링크 만드는 방법</span>
            <span className={styles.toggle}>
              {open ? "접기" : "펼치기"}
              <span className={styles.chevron} aria-hidden="true">
                {open ? "▲" : "▼"}
              </span>
            </span>
          </summary>
          <ol className={styles.steps}>
            {guide.steps.map((step, index) => (
              <li key={step.image.src} className={styles.step}>
                <p className={styles.stepText}>
                  <span className={styles.stepNo}>{index + 1}</span>
                  {step.text}
                </p>
                <a
                  href={step.image.src}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.imageLink}
                >
                  <Image
                    src={step.image.src}
                    width={step.image.width}
                    height={step.image.height}
                    alt={step.image.alt}
                    className={styles.image}
                    sizes="(min-width: 768px) 480px, 100vw"
                  />
                </a>
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}
