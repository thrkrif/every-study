import { useEffect, useId, useRef, useState } from "react";
import { Button } from "./Button";
import styles from "./DurationPicker.module.css";

type Props = {
  label: string;
  /** 분 */
  value: number;
  min: number;
  max: number;
  /** 분 칸의 단위 (`durationMinuteUnit`) */
  step: number;
  format: (minutes: number) => string;
  onChange: (minutes: number) => void;
};

/**
 * 진행 시간 고르기 (DESIGN 5장 "휠 선택"). 값을 누르면 아래에서 시트가 올라오고, 휴대폰 알람처럼 시간·분 두 칸을
 * 위아래로 굴려 고른다. −/+ 로 10분씩만 움직이면 2시간에서 4시간으로 바꾸는 데 12번 눌러야 해서 바꿨다
 * (2026-12-27 사용자 요청). 고른 값은 범위(최소 길이 ~ 자정 전)로 맞춘 뒤 "확인"으로 반영한다.
 */
export function DurationPicker({
  label,
  value,
  min,
  max,
  step,
  format,
  onChange,
}: Props) {
  const labelId = useId();
  const [open, setOpen] = useState(false);
  return (
    <div className={styles.field}>
      <span id={labelId} className={styles.label}>
        {label}
      </span>
      <button
        type="button"
        className={`${styles.trigger} num`}
        aria-labelledby={labelId}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-describedby={`${labelId}-value`}
        onClick={() => setOpen(true)}
      >
        <span id={`${labelId}-value`}>{format(value)}</span>
        <span aria-hidden="true" className={styles.caret}>
          ▾
        </span>
      </button>
      {open && (
        <DurationSheet
          label={label}
          value={value}
          min={min}
          max={max}
          step={step}
          format={format}
          onClose={() => setOpen(false)}
          onConfirm={(minutes) => {
            onChange(minutes);
            setOpen(false);
          }}
        />
      )}
    </div>
  );
}

/** 범위와 단위에 맞춘다. 단위에 맞지 않는 값은 아래로 내린다 */
export function clampDuration(
  minutes: number,
  min: number,
  max: number,
  step: number,
): number {
  const floorMax = Math.floor(max / step) * step;
  const upper = Math.max(min, floorMax);
  return Math.min(upper, Math.max(min, Math.floor(minutes / step) * step));
}

function DurationSheet({
  label,
  value,
  min,
  max,
  step,
  format,
  onClose,
  onConfirm,
}: Omit<Props, "onChange"> & {
  onClose: () => void;
  onConfirm: (minutes: number) => void;
}) {
  const titleId = useId();
  const sheet = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState(value);

  useEffect(() => {
    sheet.current?.focus();
  }, []);

  const hours = Array.from(
    { length: Math.floor(max / 60) + 1 },
    (_, index) => index,
  );
  const minutes = Array.from(
    { length: Math.max(1, Math.floor(60 / step)) },
    (_, index) => index * step,
  );
  const hour = Math.floor(picked / 60);
  const minute = picked % 60;
  const pick = (nextHour: number, nextMinute: number) =>
    setPicked(clampDuration(nextHour * 60 + nextMinute, min, max, step));

  return (
    <div className={styles.backdrop} onClick={onClose}>
      <div
        ref={sheet}
        className={styles.sheet}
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
            {label}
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
        <p className={`${styles.preview} num`} aria-live="polite">
          {format(picked)}
        </p>
        <div className={styles.wheels}>
          <div className={styles.band} aria-hidden="true" />
          <Wheel
            label="시간"
            items={hours}
            selected={hour}
            unit="시간"
            onSelect={(next) => pick(next, minute)}
          />
          <Wheel
            label="분"
            items={minutes}
            selected={minute}
            unit="분"
            onSelect={(next) => pick(hour, next)}
          />
        </div>
        <p className={styles.help}>
          {format(min)} 이상, 자정 전에 끝나는 길이까지 고를 수 있어요.
        </p>
        <Button variant="primary" onClick={() => onConfirm(picked)}>
          확인
        </Button>
      </div>
    </div>
  );
}

/** 칸 하나의 높이(px). CSS 의 --wheel-item 과 같다 */
const ITEM = 44;

/**
 * 위아래로 굴려 고르는 칸. 굴리기가 멈추면 가운데 줄의 값을 고른다(scroll-snap). 항목을 누르거나 위·아래 화살표로도
 * 고를 수 있다. 고른 값이 범위에 맞춰 바뀌면 그 자리로 다시 굴러간다.
 */
function Wheel({
  label,
  items,
  selected,
  unit,
  onSelect,
}: {
  label: string;
  items: number[];
  selected: number;
  unit: string;
  onSelect: (value: number) => void;
}) {
  const idPrefix = useId();
  const list = useRef<HTMLUListElement>(null);
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);
  const index = Math.max(0, items.indexOf(selected));

  // 고른 값 자리로 굴린다 (처음 열 때, 범위에 맞춰 값이 바뀔 때)
  useEffect(() => {
    const element = list.current;
    if (!element) return;
    if (Math.round(element.scrollTop / ITEM) !== index) {
      element.scrollTo?.({ top: index * ITEM, behavior: "smooth" });
    }
  }, [index]);

  useEffect(() => () => clearTimeout(settle.current), []);

  return (
    <ul
      ref={list}
      className={styles.wheel}
      role="listbox"
      aria-label={label}
      aria-activedescendant={`${idPrefix}-${selected}`}
      tabIndex={0}
      onScroll={(event) => {
        const element = event.currentTarget;
        clearTimeout(settle.current);
        settle.current = setTimeout(() => {
          const at = Math.min(
            items.length - 1,
            Math.max(0, Math.round(element.scrollTop / ITEM)),
          );
          if (items[at] !== selected) onSelect(items[at]);
        }, 120);
      }}
      onKeyDown={(event) => {
        if (event.key === "ArrowDown" && index < items.length - 1) {
          event.preventDefault();
          onSelect(items[index + 1]);
        } else if (event.key === "ArrowUp" && index > 0) {
          event.preventDefault();
          onSelect(items[index - 1]);
        }
      }}
    >
      {items.map((item) => (
        <li
          key={item}
          id={`${idPrefix}-${item}`}
          role="option"
          aria-selected={item === selected}
          className={styles.item}
          onClick={() => onSelect(item)}
        >
          {item}
          {unit}
        </li>
      ))}
    </ul>
  );
}
