import Image from "next/image";
import type { MeetingGuide } from "@/lib/meeting";
import styles from "./MeetingLinkGuide.module.css";

type MeetingLinkGuideProps = {
  guide: MeetingGuide;
};

/**
 * 회의 링크 받는 방법 (DESIGN 6장 개설, PRD 4.15). 한 줄 안내는 늘 보이고, 서비스에 그림 단계가 있으면
 * "링크 만드는 방법 보기"를 눌러 펼친다. 그림이 커서 처음에는 접어 둔다. 그림을 누르면 원래 크기로 연다.
 */
export function MeetingLinkGuide({ guide }: MeetingLinkGuideProps) {
  return (
    <div className={styles.guide}>
      <p className={styles.howTo}>{guide.howTo}</p>
      {guide.steps && guide.steps.length > 0 && (
        <details className={styles.details}>
          <summary className={styles.summary}>링크 만드는 방법 보기</summary>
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
