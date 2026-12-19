import { useId } from "react";
import type { DateOption } from "@/app/studies/new/rules";
import styles from "./TimeSelect.module.css";

/** "12월 20일 (일) · 오늘" */
export function dateOptionLabel(option: DateOption): string {
  const [, month, day] = option.date.split("-").map(Number);
  return `${month}월 ${day}일 (${option.weekday})${option.isToday ? " · 오늘" : ""}`;
}

type Props = {
  label: string;
  /** 고를 수 있는 날짜(오늘부터 개설 가능 일수까지). 이 밖의 날짜는 목록에 없다 */
  options: readonly DateOption[];
  /** KST 날짜 YYYY-MM-DD */
  value: string | undefined;
  onChange: (date: string) => void;
};

/**
 * 날짜 고르기 (DESIGN 5장, T-111). 선택 상자 하나. 시작 시각(`TimeSelect`)과 같은 모양이고, 휴대폰에서는 누르면 OS 기본
 * 선택기가 뜬다. 날짜 칩 15개가 너무 많아 바꿨다(2026-12-20 사용자 요청).
 */
export function DateSelect({ label, options, value, onChange }: Props) {
  const id = useId();
  // 저장된 날짜가 목록 밖이면(예: 범위가 지난 뒤 수정 화면) 그 값도 보이게 둔다
  const outside =
    value !== undefined && !options.some((option) => option.date === value);
  return (
    <div className={styles.group}>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      <select
        id={id}
        className={styles.select}
        value={value ?? ""}
        onChange={(event) => onChange(event.target.value)}
      >
        {value === undefined && (
          <option value="" disabled>
            날짜
          </option>
        )}
        {outside && (
          <option value={value} disabled>
            {value}
          </option>
        )}
        {options.map((option) => (
          <option key={option.date} value={option.date}>
            {dateOptionLabel(option)}
          </option>
        ))}
      </select>
    </div>
  );
}
