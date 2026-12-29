import Link from "next/link";
import type { MeetingService } from "@/lib/api/meta";
import type { StudySummary } from "@/lib/api/studies";
import { venueTags } from "@/lib/meeting";
import { entryCriteriaTexts, formatWhen, phaseOf } from "@/lib/studyFormat";
import { formatDuration } from "@/app/studies/new/rules";
import { RecentEntrants } from "./RecentEntrants";
import { SeatRow } from "./SeatRow";
import { StatusChip } from "./StatusChip";
import { StudyCover } from "./StudyCover";
import styles from "./StudyCard.module.css";
import venueStyles from "./VenueTag.module.css";

type StudyCardProps = {
  study: StudySummary;
  now: Date;
  /** 코드 → 화면 이름 (지역·주제·직군) */
  names: ReadonlyMap<string, string>;
  /** 지역 코드 → "서울" 같은 표시 이름 */
  districtLabel: (code: string) => string;
  /** 회의 서비스 코드 → 이름 (비대면 칩) */
  meetingServices?: readonly MeetingService[];
  /** 상시 공부방의 최근 입장 인원을 세는 일수 (`online.recentEntryDays`) */
  recentEntryDays?: number;
};

/**
 * 목록 행 (DESIGN 6장, PRD 4.3 카드 표시). 행 전체가 상세로 가는 링크다.
 * 한 줄에 하나씩: 왼쪽 주제 사진(상태 칩을 겹침), 가운데 시각·제목·정보·조건, 오른쪽(휴대폰은 아래) 인원 막대.
 * 시각을 가장 크게 쓴다. 상시 공부방(PRD 4.15)은 시각 자리에 "언제든 열려 있어요", 인원 막대 자리에 최근 입장 인원을 쓴다.
 */
export function StudyCard({
  study,
  now,
  names,
  districtLabel,
  meetingServices = [],
  recentEntryDays,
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
        <p className={`${styles.when} num`}>
          {study.alwaysOpen
            ? "언제든 열려 있어요"
            : formatWhen(study.startAt, now)}
        </p>
        <h2 className={styles.title}>{study.title}</h2>
        <p className={styles.meta}>
          {[
            study.kind === "OFFLINE"
              ? districtLabel(study.districtCode ?? "")
              : null,
            names.get(study.topicCode) ?? study.topicCode,
            study.durationMin === null
              ? null
              : formatDuration(study.durationMin),
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <ul className={styles.tags} aria-label="참여 조건">
          {venueTags(study.kind, study.meetingService, meetingServices).map(
            (tag) => (
              <li
                key={tag.text}
                className={`${styles.tag} ${venueStyles[tag.tone]}`}
                data-tone={tag.tone}
              >
                {tag.text}
              </li>
            ),
          )}
          {conditions.map((text) => (
            <li key={text} className={styles.tag}>
              {text}
            </li>
          ))}
        </ul>
      </div>
      <div className={styles.seats}>
        {study.capacity === null ? (
          <RecentEntrants
            count={study.recentEntrantCount ?? 0}
            days={recentEntryDays}
            compact
          />
        ) : (
          <SeatRow
            capacity={study.capacity}
            memberCount={study.memberCount}
            compact
          />
        )}
      </div>
    </Link>
  );
}
