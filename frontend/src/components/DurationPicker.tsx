import { useState } from "react";
import { Wheel, WheelField, WheelSheet } from "./WheelPicker";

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
 * 진행 시간 고르기 (DESIGN 5장 "휠 선택"). 시간·분 두 칸을 굴려 고른다. −/+ 로 10분씩만 움직이면 2시간에서 4시간으로
 * 바꾸는 데 12번 눌러야 해서 바꿨다(2026-12-27 사용자 요청). 고른 값은 범위(최소 ~ 최대 길이, PRD 4.2)로 맞춘다. 자정을 넘겨도 된다 (v0.36).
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
  const [open, setOpen] = useState(false);
  return (
    <WheelField
      label={label}
      display={format(value)}
      open={open}
      onOpen={() => setOpen(true)}
    >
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
    </WheelField>
  );
}

/** 범위와 단위에 맞춘다. 단위에 맞지 않는 값은 아래로 내린다 */
export function clampDuration(
  minutes: number,
  min: number,
  max: number,
  step: number,
): number {
  const upper = Math.max(min, Math.floor(max / step) * step);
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
  const [picked, setPicked] = useState(value);
  const hours = Array.from(
    { length: Math.floor(max / 60) + 1 },
    (_, index) => ({ value: index, label: `${index}시간` }),
  );
  const minutes = Array.from(
    { length: Math.max(1, Math.floor(60 / step)) },
    (_, index) => ({ value: index * step, label: `${index * step}분` }),
  );
  const hour = Math.floor(picked / 60);
  const minute = picked % 60;
  const pick = (nextHour: number, nextMinute: number) =>
    setPicked(clampDuration(nextHour * 60 + nextMinute, min, max, step));

  return (
    <WheelSheet
      title={label}
      preview={format(picked)}
      help={`${format(min)}부터 ${format(max)}까지 고를 수 있어요.\n자정을 넘겨도 돼요.`}
      onClose={onClose}
      onConfirm={() => onConfirm(picked)}
    >
      <Wheel
        label="시간"
        options={hours}
        selected={hour}
        onSelect={(next) => pick(next, minute)}
      />
      <Wheel
        label="분"
        options={minutes}
        selected={minute}
        onSelect={(next) => pick(hour, next)}
      />
    </WheelSheet>
  );
}
