import type { DateOption } from "@/app/studies/new/rules";
import styles from "./DateStrip.module.css";

const WEEKDAY_NAMES: Record<string, string> = {
  일: "일요일",
  월: "월요일",
  화: "화요일",
  수: "수요일",
  목: "목요일",
  금: "금요일",
  토: "토요일",
};

/** "2026-11-20" → "11월 20일 금요일" (화면 낭독기용 이름) */
function spokenDate(option: DateOption): string {
  const month = Number(option.date.slice(5, 7));
  return `${month}월 ${option.day}일 ${WEEKDAY_NAMES[option.weekday]}`;
}

/**
 * 목록 위 날짜 띠 (DESIGN 6장 목록). 전체 + 오늘부터 개설 가능한 마지막 날까지, 가로로 넘겨 본다.
 * 하나만 고르는 라디오다. 빈 문자열이 전체다.
 */
export function DateStrip({
  options,
  value,
  onChange,
}: {
  options: readonly DateOption[];
  value: string;
  onChange: (date: string) => void;
}) {
  return (
    <div className={styles.strip} role="radiogroup" aria-label="날짜">
      <label className={styles.item}>
        <input
          type="radio"
          name="study-date"
          value=""
          checked={value === ""}
          onChange={() => onChange("")}
          className={styles.input}
        />
        <span className={styles.face}>
          <span className={styles.all}>전체</span>
        </span>
      </label>
      {options.map((option) => (
        <label key={option.date} className={styles.item}>
          <input
            type="radio"
            name="study-date"
            value={option.date}
            checked={value === option.date}
            onChange={() => onChange(option.date)}
            aria-label={spokenDate(option)}
            className={styles.input}
          />
          <span className={styles.face} aria-hidden="true">
            <span className={styles.weekday}>
              {option.isToday ? "오늘" : option.weekday}
            </span>
            <span className={`${styles.day} num`}>{option.day}</span>
          </span>
        </label>
      ))}
    </div>
  );
}
