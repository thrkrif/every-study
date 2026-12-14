import Link from "next/link";
import type { StudySummary } from "@/lib/api/studies";
import { entryCriteriaTexts, formatWhen, phaseOf } from "@/lib/studyFormat";
import { formatDuration } from "@/app/studies/new/rules";
import { SeatRow } from "./SeatRow";
import { StatusChip } from "./StatusChip";
import { StudyCover } from "./StudyCover";
import styles from "./StudyCard.module.css";

type StudyCardProps = {
  study: StudySummary;
  now: Date;
  /** 코드 → 화면 이름 (지역·주제·직군) */
  names: ReadonlyMap<string, string>;
  /** 지역 코드 → "서울" 같은 표시 이름 */
  districtLabel: (code: string) => string;
  /** 비대면 카드의 지역 자리 글자. 회의 서비스 코드를 받는다 (예: "비대면 · 디스코드") */
  onlineLabel?: (meetingService: string | null) => string;
};

/**
 * 목록 행 (DESIGN 6장, PRD 4.3 카드 표시). 행 전체가 상세로 가는 링크다.
 * 한 줄에 하나씩: 왼쪽 주제 사진(상태 칩을 겹침), 가운데 시각·제목·정보·조건, 오른쪽(휴대폰은 아래) 인원 막대.
 * 시각을 가장 크게 쓴다.
 */
export function StudyCard({
  study,
  now,
  names,
  districtLabel,
  onlineLabel = () => "비대면",
}: StudyCardProps) {
  const jobs = study.targetJobCodes.map((code) => names.get(code) ?? code);
  const conditions = [
    ...entryCriteriaTexts(study.entryCriteria),
    ...(jobs.length === 0 ? ["직군 무관"] : jobs),
  ];
  return (
    <Link href={`/studies/${study.id}`} className={styles.card}>
      <StudyCover topicCode={study.topicCode} variant="thumb">
        <StatusChip phase={phaseOf(study, now)} />
      </StudyCover>
      <div className={styles.main}>
        <p className={`${styles.when} num`}>{formatWhen(study.startAt, now)}</p>
        <h2 className={styles.title}>{study.title}</h2>
        <p className={styles.meta}>
          {study.kind === "ONLINE"
            ? onlineLabel(study.meetingService)
            : districtLabel(study.districtCode ?? "")}{" "}
          · {names.get(study.topicCode) ?? study.topicCode} ·{" "}
          {formatDuration(study.durationMin)}
        </p>
        <ul className={styles.tags} aria-label="참여 조건">
          {conditions.map((text) => (
            <li key={text} className={styles.tag}>
              {text}
            </li>
          ))}
        </ul>
      </div>
      <div className={styles.seats}>
        <SeatRow
          capacity={study.capacity}
          memberCount={study.memberCount}
          compact
        />
      </div>
    </Link>
  );
}
