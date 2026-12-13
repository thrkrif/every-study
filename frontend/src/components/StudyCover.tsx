import Image from "next/image";
import styles from "./StudyCover.module.css";

/**
 * 스터디 대표 사진 (DESIGN 2장 원칙 1, 6장 목록 카드·상세).
 * 지금은 모든 스터디가 같은 사진을 쓴다. 스터디마다 다른 정보를 주지 않으므로
 * 화면 낭독기가 읽지 않게 alt 를 비운다.
 * 사진 출처: Faustina Okeke, Unsplash (Unsplash License) — frontend/public/images/README.md
 */
export function StudyCover({
  variant,
  priority = false,
}: {
  variant: "card" | "detail";
  priority?: boolean;
}) {
  return (
    <div className={`${styles.cover} ${styles[variant]}`}>
      <Image
        src="/images/study-cover.jpg"
        alt=""
        fill
        sizes={
          variant === "card"
            ? "(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw"
            : "(min-width: 1024px) 720px, 100vw"
        }
        priority={priority}
        className={styles.image}
      />
    </div>
  );
}
