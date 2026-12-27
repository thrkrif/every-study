import { useEffect, useId, useRef, type ReactNode } from "react";
import { Button } from "./Button";
import styles from "./WheelPicker.module.css";

/**
 * 휠 선택의 공통 부품 (DESIGN 5장 "휠 선택"). 입력칸 모양의 값을 누르면 아래에서 시트가 올라오고, 휴대폰 알람처럼
 * 칸 여러 개를 위아래로 굴려 고른다. 진행 시간(`DurationPicker`)과 시작 시각(`TimeSelect`)이 쓴다.
 */

/** 시트를 여는 입력칸 모양 버튼. 이름은 라벨, 설명은 지금 값이다 */
export function WheelField({
  label,
  display,
  placeholder = false,
  open,
  onOpen,
  children,
}: {
  label: string;
  display: string;
  /** 아직 고르지 않아 안내 글자를 보이는 중이면 흐린 색으로 (입력칸의 placeholder 처럼) */
  placeholder?: boolean;
  open: boolean;
  onOpen: () => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className={styles.field}>
      <span id={`${id}-label`} className={styles.label}>
        {label}
      </span>
      <button
        type="button"
        className={`${styles.trigger} num`}
        aria-labelledby={`${id}-label`}
        aria-describedby={`${id}-value`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={onOpen}
      >
        <span
          id={`${id}-value`}
          className={placeholder ? styles.placeholder : undefined}
        >
          {display}
        </span>
        <span aria-hidden="true" className={styles.caret}>
          ▾
        </span>
      </button>
      {open && children}
    </div>
  );
}

/** 아래에서 올라오는 시트. 바깥 누르기·닫기·Esc 는 바꾸지 않고 닫고, "확인"으로 반영한다 */
export function WheelSheet({
  title,
  preview,
  help,
  onClose,
  onConfirm,
  children,
}: {
  title: string;
  preview: string;
  help?: string;
  onClose: () => void;
  onConfirm: () => void;
  children: ReactNode;
}) {
  const titleId = useId();
  const sheet = useRef<HTMLDivElement>(null);
  useEffect(() => {
    sheet.current?.focus();
  }, []);
  const columns = Array.isArray(children) ? children.length : 1;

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
            {title}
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
          {preview}
        </p>
        <div
          className={styles.wheels}
          style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }}
        >
          <div className={styles.band} aria-hidden="true" />
          {children}
        </div>
        {help && <p className={styles.help}>{help}</p>}
        <Button variant="primary" onClick={onConfirm}>
          확인
        </Button>
      </div>
    </div>
  );
}

/** 칸 하나의 높이(px). CSS 의 --wheel-item 과 같다 */
const ITEM = 44;

export type WheelOption<T> = { value: T; label: string };

/**
 * 위아래로 굴려 고르는 칸. 굴리기가 멈추면 가운데 줄의 값을 고른다(scroll-snap). 항목을 누르거나 위·아래 화살표로도
 * 고를 수 있다. 고른 값이 범위에 맞춰 바뀌면 그 자리로 다시 굴러간다.
 */
export function Wheel<T extends string | number>({
  label,
  options,
  selected,
  onSelect,
}: {
  label: string;
  options: readonly WheelOption<T>[];
  selected: T;
  onSelect: (value: T) => void;
}) {
  const idPrefix = useId();
  const list = useRef<HTMLUListElement>(null);
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);
  const index = Math.max(
    0,
    options.findIndex((option) => option.value === selected),
  );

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
      aria-activedescendant={`${idPrefix}-${index}`}
      tabIndex={0}
      onScroll={(event) => {
        const element = event.currentTarget;
        clearTimeout(settle.current);
        settle.current = setTimeout(() => {
          const at = Math.min(
            options.length - 1,
            Math.max(0, Math.round(element.scrollTop / ITEM)),
          );
          if (options[at].value !== selected) onSelect(options[at].value);
        }, 120);
      }}
      onKeyDown={(event) => {
        if (event.key === "ArrowDown" && index < options.length - 1) {
          event.preventDefault();
          onSelect(options[index + 1].value);
        } else if (event.key === "ArrowUp" && index > 0) {
          event.preventDefault();
          onSelect(options[index - 1].value);
        }
      }}
    >
      {options.map((option, at) => (
        <li
          key={String(option.value)}
          id={`${idPrefix}-${at}`}
          role="option"
          aria-selected={option.value === selected}
          className={styles.item}
          onClick={() => onSelect(option.value)}
        >
          {option.label}
        </li>
      ))}
    </ul>
  );
}
