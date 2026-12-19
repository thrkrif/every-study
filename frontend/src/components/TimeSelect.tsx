import { useId } from "react";
import styles from "./TimeSelect.module.css";

export type Period = "AM" | "PM";

type Props = {
  /** 칸 위에 늘 보이는 이름 (DESIGN 5장 입력) */
  label: string;
  period: Period;
  /** 1~12. 아직 고르지 않았으면 undefined (스터디 만들기의 처음) */
  hour12: number | undefined;
  minute: number;
  /** 분 단위. 이 단위의 값만 목록에 있어 맞지 않는 시각을 만들 수 없다 (`startMinuteUnit`) */
  minuteUnit: number;
  onPeriodChange: (period: Period) => void;
  onHourChange: (hour12: number) => void;
  onMinuteChange: (minute: number) => void;
};

/**
 * 시각 고르기 (DESIGN 5장, T-110). 오전/오후 · 시 · 분 선택 상자 세 개를 한 줄에 둔다. 휴대폰에서는 누르면 OS 기본 선택기가
 * 뜬다. 칩 20개를 깔던 방식이 너무 복잡해 보여 바꿨다(2026-12-20 사용자 요청).
 */
export function TimeSelect({
  label,
  period,
  hour12,
  minute,
  minuteUnit,
  onPeriodChange,
  onHourChange,
  onMinuteChange,
}: Props) {
  const id = useId();
  const minutes = Array.from(
    { length: Math.max(1, Math.floor(60 / minuteUnit)) },
    (_, index) => index * minuteUnit,
  );
  return (
    <fieldset className={styles.group}>
      <legend className={styles.label}>{label}</legend>
      <div className={styles.row}>
        <select
          id={`${id}-period`}
          aria-label="오전/오후"
          className={styles.select}
          value={period}
          onChange={(event) => onPeriodChange(event.target.value as Period)}
        >
          <option value="AM">오전</option>
          <option value="PM">오후</option>
        </select>
        <select
          id={`${id}-hour`}
          aria-label="시"
          className={styles.select}
          value={hour12 === undefined ? "" : String(hour12)}
          onChange={(event) => onHourChange(Number(event.target.value))}
        >
          {hour12 === undefined && (
            <option value="" disabled>
              시
            </option>
          )}
          {Array.from({ length: 12 }, (_, i) => (i === 0 ? 12 : i)).map(
            (hour) => (
              <option key={hour} value={hour}>
                {hour}시
              </option>
            ),
          )}
        </select>
        <select
          id={`${id}-minute`}
          aria-label="분"
          className={styles.select}
          value={String(minute)}
          onChange={(event) => onMinuteChange(Number(event.target.value))}
        >
          {minutes.map((value) => (
            <option key={value} value={value}>
              {String(value).padStart(2, "0")}분
            </option>
          ))}
        </select>
      </div>
    </fieldset>
  );
}
