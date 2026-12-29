import { apiFetch } from "./client";

/** 코드 목록의 한 항목. 순서가 화면에 보일 순서다 (API 4장 메타 옵션). */
export type CodeOption = {
  code: string;
  name: string;
  children: CodeOption[];
};

/**
 * 지역 한 항목 (API 4장). 권역이면 `selectable` 이 참이고, 화면 묶음("경기")이면 거짓이며 권역을 `children` 으로 갖는다.
 * `description` 은 권역에 드는 시·군 이름("수원·용인·화성")이다.
 */
export type RegionOption = {
  code: string;
  name: string;
  selectable: boolean;
  description?: string;
  children: RegionOption[];
};

export type MetaOptions = {
  topics: CodeOption[];
  jobs: CodeOption[];
  regions: RegionOption[];
  study: {
    capacityMin: number;
    capacityMax: number;
    openableDays: number;
    startMinuteUnit: number;
    durationMinuteUnit: number;
    durationMinMinutes: number;
    /** 진행 시간 최대값(분). 자정을 넘겨도 된다 (PRD 4.2 v0.36) */
    durationMaxMinutes: number;
    minAttendanceRates: number[];
  };
  checkin: { radiusMeters: number };
  /** 비대면 회의 링크로 받는 서비스 (PRD 4.2)와 상시 공부방 설정값 */
  online: {
    /** 날짜를 정해 만든 예전 비대면의 정원 상한(주최자 포함, PRD 4.14 v0.35). 상시 공부방은 정원이 없다 */
    capacityMax: number;
    meetingServices: MeetingService[];
    /** 날짜를 정해 만든 예전 비대면의 일정 수정 범위 (PRD 4.2 v0.38). 새 비대면은 일정이 없다 */
    openableDays: number;
    /** 상시 공부방의 최근 입장 인원을 세는 일수. "최근 7일" 문구에 쓴다 (PRD 4.15) */
    recentEntryDays: number;
  };
};

/**
 * 회의 서비스 하나. 링크 호스트가 `hosts` 중 하나이거나 그 하위 도메인이면 이 서비스다.
 * `retired` 면 더 받지 않는 서비스로, 지난 스터디의 이름 표시에만 쓴다 (PRD 4.2 v0.37: 구글 미트)
 */
export type MeetingService = {
  code: string;
  name: string;
  hosts: string[];
  retired: boolean;
};

export function fetchMetaOptions(signal?: AbortSignal): Promise<MetaOptions> {
  return apiFetch<MetaOptions>("/meta/options", { signal });
}

/** 고를 수 있는 지역(권역) 하나 */
export type District = {
  code: string;
  /** 표시 이름. 예: "서울", "대전/세종", "경기 남부" */
  label: string;
  /** 화면 묶음 이름("경기"). 묶음 없는 권역이면 없다 */
  group?: string;
  /** 권역에 드는 시·군 이름. 묶음 없는 권역이면 빈 배열 */
  cities: string[];
};

/** 지역 트리에서 고를 수 있는 권역만 화면 순서대로 꺼낸다. 묶음("경기")의 권역은 묶음 이름을 함께 단다 */
export function districtsOf(regions: readonly RegionOption[]): District[] {
  return regions.flatMap((top) =>
    top.children.length === 0
      ? [district(top)]
      : top.children.map((child) => district(child, top.name)),
  );
}

function district(option: RegionOption, group?: string): District {
  return {
    code: option.code,
    label: option.name,
    ...(group ? { group } : {}),
    cities: option.description ? option.description.split("·") : [],
  };
}

/** 내 지역 코드들을 화면 이름으로. 모르는 코드는 코드 그대로 */
export function regionLabels(
  codes: readonly string[],
  districts: readonly District[],
): string[] {
  return codes.map(
    (code) => districts.find((item) => item.code === code)?.label ?? code,
  );
}
