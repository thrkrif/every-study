// 스터디 만들기 입력 규칙. 원본은 API 4장(개설 검증)·PRD 4.2 이고, 수치는 /meta/options 의 study 값을 받는다.
import type { District } from "@/lib/api/meta";

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;

export const TITLE_MIN = 2;
export const TITLE_MAX = 40;
export const DESCRIPTION_MAX = 2000;
export const PLACE_NAME_MAX = 100;
export const PLACE_ADDRESS_MAX = 200;

export type StudyRules = {
  capacityMin: number;
  capacityMax: number;
  openableDays: number;
  startMinuteUnit: number;
  durationMinuteUnit: number;
  durationMinMinutes: number;
  minAttendanceRates: number[];
};

export type DateOption = {
  /** KST 날짜 YYYY-MM-DD */
  date: string;
  day: number;
  weekday: (typeof WEEKDAYS)[number];
  isToday: boolean;
};

/** 오늘(KST)부터 개설 가능 일수 뒤까지. 이 밖의 날짜는 화면에 만들지 않는다. */
export function dateOptions(now: Date, openableDays: number): DateOption[] {
  const todayKst =
    Math.floor((now.getTime() + KST_OFFSET_MS) / DAY_MS) * DAY_MS;
  return Array.from({ length: openableDays + 1 }, (_, index) => {
    const kst = new Date(todayKst + index * DAY_MS);
    return {
      date: kst.toISOString().slice(0, 10),
      day: kst.getUTCDate(),
      weekday: WEEKDAYS[kst.getUTCDay()],
      isToday: index === 0,
    };
  });
}

/** KST 날짜와 시각을 ISO-8601 UTC 로 바꾼다. */
export function toStartAt(date: string, minuteOfDay: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const utc = Date.UTC(year, month - 1, day, 0, minuteOfDay) - KST_OFFSET_MS;
  return new Date(utc).toISOString().replace(".000Z", "Z");
}

/** 하루 안의 시작 시각 후보(분). 단위에 맞는 값만 만든다. */
export function startMinutes(unit: number): number[] {
  return Array.from({ length: (24 * 60) / unit }, (_, index) => index * unit);
}

export function isPastStart(
  date: string,
  minuteOfDay: number,
  now: Date,
): boolean {
  return new Date(toStartAt(date, minuteOfDay)).getTime() <= now.getTime();
}

/** 시작한 날 안에 끝나야 하므로(자정까지 허용) 고를 수 있는 최대 진행 시간. */
export function maxDuration(minuteOfDay: number): number {
  return 24 * 60 - minuteOfDay;
}

export function formatClock(minuteOfDay: number): string {
  const hour = Math.floor(minuteOfDay / 60);
  const minute = minuteOfDay % 60;
  const period = hour < 12 ? "오전" : "오후";
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${period} ${hour12}:${String(minute).padStart(2, "0")}`;
}

export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest}분`;
  return rest === 0 ? `${hours}시간` : `${hours}시간 ${rest}분`;
}

/** 주소가 정식 이름("충청남도")으로 올 때의 줄임 이름 */
const FULL_PROVINCE_NAMES: Record<string, string> = {
  충청남도: "충남",
  충청북도: "충북",
  경상남도: "경남",
  경상북도: "경북",
  전라남도: "전남",
  전라북도: "전북",
};

/**
 * 장소 주소로 권역을 찾는다 (서버 `RegionCode.fromAddress`와 같은 규칙, PRD 4.3). 화면에 미리 보여 주고 막는 용도이고,
 * 저장하는 값은 서버가 정한다. 첫 낱말이 시·도이고, 묶음("경기")이면 둘째 낱말(끝의 "시"·"군"을 뗀 시·군)로 권역을 고른다.
 * "서울특별시", "세종특별자치시"처럼 긴 이름도 앞부분으로 맞춘다. "대전/세종"은 둘 다 맞는다. 찾지 못하면 undefined.
 */
export function districtOfAddress(
  address: string,
  districts: readonly District[],
): string | undefined {
  const words = address.trim().split(/\s+/);
  const first = words[0] ?? "";
  const word = FULL_PROVINCE_NAMES[first] ?? first;
  if (!word) return undefined;
  const grouped = districts.filter(
    (district) => district.group && word.startsWith(district.group),
  );
  if (grouped.length > 0) {
    const city = cityName(words[1] ?? "");
    return grouped.find((district) => district.cities.includes(city))?.code;
  }
  return districts.find(
    (district) =>
      !district.group &&
      district.label.split("/").some((name) => word.startsWith(name)),
  )?.code;
}

function cityName(word: string): string {
  return word.length > 1 && (word.endsWith("시") || word.endsWith("군"))
    ? word.slice(0, -1)
    : word;
}

export function titleProblem(raw: string): string | undefined {
  const length = raw.trim().length;
  if (length === 0) return "제목을 입력해 주세요.";
  if (length < TITLE_MIN) return `${TITLE_MIN}자 이상 입력해 주세요.`;
  if (length > TITLE_MAX) return `${TITLE_MAX}자까지 쓸 수 있어요.`;
  return undefined;
}

/** 소개는 선택이라 비워도 된다 (PRD 4.2). */
export function descriptionProblem(raw: string): string | undefined {
  if (raw.trim().length > DESCRIPTION_MAX)
    return `${DESCRIPTION_MAX}자까지 쓸 수 있어요.`;
  return undefined;
}

export type CreateStep =
  "about" | "topic" | "schedule" | "place" | "people" | "review";
export const CREATE_STEPS: readonly CreateStep[] = [
  "about",
  "topic",
  "schedule",
  "place",
  "people",
  "review",
];

/** 서버 필드 오류(`errors[].field`)를 보여 줄 단계와 칸 */
export function fieldTarget(
  field: string,
): { step: CreateStep; key: string } | undefined {
  const root = field.split(/[.[]/)[0];
  switch (root) {
    case "title":
    case "description":
      return { step: "about", key: root };
    case "topicCode":
    case "targetJobCodes":
      return { step: "topic", key: root };
    case "startAt":
    case "durationMin":
      return { step: "schedule", key: root };
    case "place":
    case "kind":
      return { step: "place", key: "place" };
    case "meetingUrl":
      return { step: "place", key: "meetingUrl" };
    case "capacity":
    case "minAttendanceRate":
      return { step: "people", key: root };
    default:
      return undefined;
  }
}
