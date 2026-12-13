import Image from "next/image";
import type { ReactNode } from "react";
import styles from "./StudyCover.module.css";

/** 주제 코드 → 사진 (DESIGN 5장 스터디 사진). 모르는 주제는 기타 사진을 쓴다 */
const TOPIC_PHOTOS: Record<string, string> = {
  JOB_PREP: "/images/topics/job-prep.jpg",
  CERTIFICATE: "/images/topics/certificate.jpg",
  LANGUAGE: "/images/topics/language.jpg",
  CIVIL_SERVICE: "/images/topics/civil-service.jpg",
  DEVELOPMENT: "/images/topics/development.jpg",
};
const FALLBACK_PHOTO = "/images/topics/etc.jpg";

export function topicPhoto(topicCode: string): string {
  return TOPIC_PHOTOS[topicCode] ?? FALLBACK_PHOTO;
}

/**
 * 스터디 대표 사진 (DESIGN 2장 원칙 1, 5장 스터디 사진, 6장 목록·상세).
 * 주제마다 사진 한 장을 쓴다. 스터디마다 다른 정보가 아니므로 화면 낭독기가 읽지 않게 alt 를 비운다.
 * 목록에서는 왼쪽 작은 사진(thumb), 상세에서는 낮은 띠(detail)로 둔다.
 * 사진 출처와 라이선스: frontend/public/images/README.md
 */
export function StudyCover({
  topicCode,
  variant,
  priority = false,
  children,
}: {
  topicCode: string;
  variant: "thumb" | "detail";
  priority?: boolean;
  /** 사진 위에 겹쳐 둘 것(예: 목록의 상태 칩) */
  children?: ReactNode;
}) {
  return (
    <div className={`${styles.cover} ${styles[variant]}`}>
      <Image
        src={topicPhoto(topicCode)}
        alt=""
        fill
        sizes={
          variant === "thumb" ? "136px" : "(min-width: 1024px) 720px, 100vw"
        }
        priority={priority}
        className={styles.image}
      />
      {children && <div className={styles.overlay}>{children}</div>}
    </div>
  );
}
