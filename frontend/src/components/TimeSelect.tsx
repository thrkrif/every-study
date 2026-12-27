import { useState } from "react";
import { Wheel, WheelField, WheelSheet } from "./WheelPicker";

export type Period = "AM" | "PM";

type Props = {
  /** 칸 위에 늘 보이는 이름 (DESIGN 5장 입력) */
  label: string;
  period: Period;
  /** 1~12. 아직 고르지 않았으면 undefined (스터디 만들기의 처음) */
  hour12: number | undefined;
  minute: number;
  /** 분 단위. 이 단위의 값만 칸에 있어 맞지 않는 시각을 만들 수 없다 (`startMinuteUnit`) */
  minuteUnit: number;
  onPeriodChange: (period: Period) => void;
  onHourChange: (hour12: number) => void;
  onMinuteChange: (minute: number) => void;
};

const PERIODS = [
  { value: "AM", label: "오전" },
  { value: "PM", label: "오후" },
] as const;

const HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((hour) => ({
  value: hour,
  label: `${hour}시`,
}));

/** 시를 아직 고르지 않았을 때 시트가 처음 보이는 시 */
const FIRST_HOUR = 7;

export function formatTime(period: Period, hour12: number, minute: number) {
  return `${period === "AM" ? "오전" : "오후"} ${hour12}시 ${String(minute).padStart(2, "0")}분`;
}

/**
 * 시각 고르기 (DESIGN 5장 "휠 선택", T-110). 값을 누르면 시트가 올라오고 오전/오후 · 시 · 분 세 칸을 굴려 고른 뒤
 * "확인"으로 반영한다. 진행 시간의 휠이 편해 시작 시각도 같은 방식으로 바꿨다(2026-12-27 사용자 요청). 그 전에는
 * 선택 상자 세 개, 처음에는 칩 20개였다.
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
  const [open, setOpen] = useState(false);
  return (
    <WheelField
      label={label}
      display={
        hour12 === undefined
          ? "시각을 골라 주세요"
          : formatTime(period, hour12, minute)
      }
      placeholder={hour12 === undefined}
      open={open}
      onOpen={() => setOpen(true)}
    >
      <TimeSheet
        label={label}
        period={period}
        hour12={hour12 ?? FIRST_HOUR}
        minute={minute}
        minuteUnit={minuteUnit}
        onClose={() => setOpen(false)}
        onConfirm={(next) => {
          onPeriodChange(next.period);
          onHourChange(next.hour12);
          onMinuteChange(next.minute);
          setOpen(false);
        }}
      />
    </WheelField>
  );
}

type Picked = { period: Period; hour12: number; minute: number };

function TimeSheet({
  label,
  minuteUnit,
  onClose,
  onConfirm,
  ...initial
}: Picked & {
  label: string;
  minuteUnit: number;
  onClose: () => void;
  onConfirm: (picked: Picked) => void;
}) {
  const [picked, setPicked] = useState<Picked>({
    period: initial.period,
    hour12: initial.hour12,
    minute: initial.minute,
  });
  const minutes = Array.from(
    { length: Math.max(1, Math.floor(60 / minuteUnit)) },
    (_, index) => ({
      value: index * minuteUnit,
      label: `${String(index * minuteUnit).padStart(2, "0")}분`,
    }),
  );
  const set = (patch: Partial<Picked>) =>
    setPicked((current) => ({ ...current, ...patch }));

  return (
    <WheelSheet
      title={label}
      preview={formatTime(picked.period, picked.hour12, picked.minute)}
      onClose={onClose}
      onConfirm={() => onConfirm(picked)}
    >
      <Wheel
        label="오전/오후"
        options={PERIODS}
        selected={picked.period}
        onSelect={(period) => set({ period })}
      />
      <Wheel
        label="시"
        options={HOURS}
        selected={picked.hour12}
        onSelect={(hour12) => set({ hour12 })}
      />
      <Wheel
        label="분"
        options={minutes}
        selected={picked.minute}
        onSelect={(minute) => set({ minute })}
      />
    </WheelSheet>
  );
}
