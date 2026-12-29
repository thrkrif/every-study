import { apiFetch } from "./client";

/** 진행 방식 (PRD 4.2) */
export type StudyKind = "OFFLINE" | "ONLINE";

/**
 * `POST /studies` 요청 (API 4장 개설 요청). 지역(권역)은 보내지 않는다. 서버가 장소 주소로 정한다.
 * 대면은 `place`·일정·정원, 비대면은 `meetingUrl` 만 보낸다. 비대면은 날짜·정원 없는 상시 공부방이다 (PRD 4.15).
 */
export type CreateStudyInput = {
  kind: StudyKind;
  title: string;
  description: string;
  topicCode: string;
  /** 직군 대분류. 비우면 직군 무관 */
  targetJobCodes: string[];
  place?: {
    name: string;
    address: string;
    latitude: number;
    longitude: number;
  };
  meetingUrl?: string;
  /**
   * 비대면만. `true` 면 날짜·정원 없는 상시 공부방, `false` 면 시간을 정해 여는 비대면이다.
   * 생략하면 상시 공부방 (PRD 4.15 v0.42)
   */
  alwaysOpen?: boolean;
  /** ISO-8601 UTC. 대면과 시간을 정한 비대면만 */
  startAt?: string;
  /** 대면과 시간을 정한 비대면만 */
  durationMin?: number;
  /** 대면과 시간을 정한 비대면만 */
  capacity?: number;
  minAttendanceRate: number | null;
};

export function createStudy(input: CreateStudyInput): Promise<{ id: number }> {
  return apiFetch<{ id: number }>("/studies", { method: "POST", body: input });
}

/** 출석 지표 (API 3장). 신규면 `attendanceRate` 가 null 이다 */
export type Trust = {
  attendanceRate: number | null;
  windowCount: number;
  noShow: number;
  late: number;
  lateCancel: number;
  isNewcomer: boolean;
};

/** 주최 지표 (API 3장, PRD 4.13D). 5회 미만이면 건수만 보인다 */
export type HostStats = {
  hostedCount: number;
  leftWithinWindowCount: number;
  showCountOnly: boolean;
};

export type StudyHost = {
  userId: number;
  /** 탈퇴한 회원이면 null */
  nickname: string | null;
  stats: HostStats;
};

export type EntryCriteria = {
  minAttendanceRate: number | null;
};

/** 목록의 한 항목 (`GET /studies`) */
export type StudySummary = {
  id: number;
  kind: StudyKind;
  title: string;
  topicCode: string;
  /** 권역. 비대면이면 null */
  districtCode: string | null;
  /** 비대면의 회의 서비스 코드(예: DISCORD). 대면이면 null */
  meetingService: string | null;
  /** 시작 시각. 상시 공부방은 연 시각이다 */
  startAt: string;
  /** 상시 공부방이면 null */
  durationMin: number | null;
  /** 정원. 상시 공부방이면 null(정원 없음) */
  capacity: number | null;
  memberCount: number;
  /** 비대면 상시 공부방인가 (PRD 4.15). 날짜·정원 대신 "상시"와 최근 입장 인원을 보인다 */
  alwaysOpen: boolean;
  /** 상시 공부방의 최근 입장 인원. 그 밖에는 null */
  recentEntrantCount: number | null;
  recruiting: boolean;
  /** 신청·대기 마감. 대면은 체크인 오픈, 비대면은 끝나는 시각 (API 4장, PRD 4.4 v0.35). 상시 공부방은 null */
  joinClosesAt: string | null;
  targetJobCodes: string[];
  entryCriteria: EntryCriteria;
  host: StudyHost;
};

export type StudyPage = { items: StudySummary[]; nextCursor: string | null };

export type StudySort = "latest" | "deadline";

/** 목록 조건 (API 4장 목록 조회). 비운 값은 보내지 않는다 */
export type StudyFilters = {
  /** 이 권역들의 대면 스터디. 비대면은 이 조건과 관계없이 나온다 (PRD 4.3) */
  regionCodes?: string[];
  kind?: StudyKind;
  topicCode?: string;
  jobCode?: string;
  myJob?: boolean;
  includeClosed?: boolean;
  /** 이 날짜(KST, YYYY-MM-DD)에 시작하는 스터디만 */
  date?: string;
  sort: StudySort;
};

export const STUDY_PAGE_SIZE = 20;

export function fetchStudies(
  filters: StudyFilters,
  cursor: string | undefined,
  signal?: AbortSignal,
): Promise<StudyPage> {
  const params = new URLSearchParams();
  if (filters.regionCodes && filters.regionCodes.length > 0)
    params.set("regionCodes", filters.regionCodes.join(","));
  if (filters.kind) params.set("kind", filters.kind);
  if (filters.topicCode) params.set("topicCode", filters.topicCode);
  if (filters.jobCode) params.set("jobCode", filters.jobCode);
  if (filters.myJob) params.set("myJob", "true");
  if (filters.includeClosed) params.set("includeClosed", "true");
  if (filters.date) params.set("date", filters.date);
  params.set("sort", filters.sort);
  params.set("size", String(STUDY_PAGE_SIZE));
  if (cursor) params.set("cursor", cursor);
  return apiFetch<StudyPage>(`/studies?${params}`, { signal });
}

/** 상시 공부방 목록 조건 (`GET /studies/always-open`). 날짜·지역·마감 조건은 없다 (PRD 4.15) */
export type AlwaysOpenFilters = {
  topicCode?: string;
  jobCode?: string;
  myJob?: boolean;
};

/** 목록 위 묶음에 보일 상시 공부방. 최근 입장 인원이 많은 순이고 페이지가 없다 */
export function fetchAlwaysOpenStudies(
  filters: AlwaysOpenFilters,
  signal?: AbortSignal,
): Promise<StudySummary[]> {
  const params = new URLSearchParams();
  if (filters.topicCode) params.set("topicCode", filters.topicCode);
  if (filters.jobCode) params.set("jobCode", filters.jobCode);
  if (filters.myJob) params.set("myJob", "true");
  const query = params.toString();
  return apiFetch<StudySummary[]>(
    `/studies/always-open${query ? `?${query}` : ""}`,
    { signal },
  );
}

export type StudyMember = {
  userId: number;
  nickname: string | null;
  trust: Trust;
};

/** `KICKED`: 비대면 주최자가 나를 내보내 다시 참여할 수 없다 (PRD 4.13 v0.35) */
export type MyState = "NONE" | "MEMBER" | "WAITING" | "HOST" | "KICKED";

/** 상세 (`GET /studies/{id}`). 비회원도 열람한다 */
export type StudyDetail = StudySummary & {
  description: string;
  /** 대면의 장소. 비대면이면 null */
  place: {
    name: string;
    address: string;
    latitude: number;
    longitude: number;
  } | null;
  /** 비대면 회의 링크. 참여자·주최자에게만 있다 (PRD 4.2) */
  meetingUrl: string | null;
  sessionDate: string;
  status: "ACTIVE" | "ENDED" | "CANCELLED";
  members: StudyMember[];
  myState: MyState;
  scheduleEditable: boolean;
  /** 체크인 시간창. 비대면은 출석 체크가 없어 null (PRD 4.6 v0.35) */
  checkinOpensAt: string | null;
  checkinClosesAt: string | null;
  /** 주최자에게만 있다 */
  waitingCount?: number;
};

export function fetchStudy(
  id: number,
  signal?: AbortSignal,
): Promise<StudyDetail> {
  return apiFetch<StudyDetail>(`/studies/${id}`, { signal });
}

/** 참여 신청 (`POST /studies/{id}/members`). 승인 없이 바로 확정된다 */
export function joinStudy(id: number): Promise<void> {
  return apiFetch<void>(`/studies/${id}/members`, { method: "POST" });
}

/** 대기 등록. 정원이 찼을 때만 된다 */
export function registerWaiting(id: number): Promise<void> {
  return apiFetch<void>(`/studies/${id}/waiting`, { method: "POST" });
}

/** 대기 취소. 대기 중이 아니어도 성공한다 */
export function cancelWaiting(id: number): Promise<void> {
  return apiFetch<void>(`/studies/${id}/waiting/me`, { method: "DELETE" });
}

/** 주최자의 나가기 결과 (API 4장 `outcome`). `CLOSED` 는 상시 공부방이라 승계 없이 닫힌 경우 */
export type HostOutcome =
  "TRANSFERRED" | "CANCELLED" | "LEFT_AFTER_START" | "CLOSED";

/** 사전 취소(시작 3시간 전까지)·직전 취소 (PRD 4.6) */
export type CancelType = "EARLY" | "LATE";

/** 나가기 결과. 참여자는 `cancelType`, 주최자는 `outcome` 만 있다. 비대면 참여자는 둘 다 없다 */
export type LeaveResult = { cancelType?: CancelType; outcome?: HostOutcome };

/** 나가기 사전 조회 결과. 참여자는 `cancelType`, 주최자는 `hostOutcome` 만 있다 */
export type LeavePreview = {
  cancelType?: CancelType;
  hostOutcome?: HostOutcome;
  /** 참여자는 지표(출석률)에 반영되는가, 주최자는 주최 감점이 붙는가 */
  penaltyApplies: boolean;
};

export function leaveStudy(id: number): Promise<LeaveResult> {
  return apiFetch<LeaveResult>(`/studies/${id}/members/me`, {
    method: "DELETE",
  });
}

/** 비대면 주최자가 참여자를 내보낸다 (PRD 4.13 v0.35, API 4장) */
export function kickMember(id: number, userId: number): Promise<void> {
  return apiFetch<void>(`/studies/${id}/members/${userId}`, {
    method: "DELETE",
  });
}

/** 회의방 들어가기를 눌렀다고 남긴다 (PRD 4.15). 링크를 여는 것과 함께 보내고 결과를 기다리지 않는다 */
export function recordMeetingEntry(id: number): Promise<void> {
  return apiFetch<void>(`/studies/${id}/meeting-entries`, { method: "POST" });
}

/** 주최자가 상시 공부방을 닫는다 (PRD 4.15). 참여자가 있어도 된다. 닫은 뒤의 상세를 받는다 */
export function closeStudy(id: number): Promise<StudyDetail> {
  return apiFetch<StudyDetail>(`/studies/${id}/close`, { method: "POST" });
}

export function fetchLeavePreview(id: number): Promise<LeavePreview> {
  return apiFetch<LeavePreview>(`/studies/${id}/leave-preview`);
}

/** 수정할 값 (`PATCH /studies/{id}`). 보내지 않은 항목은 바뀌지 않는다 */
export type UpdateStudyInput = {
  title?: string;
  description?: string;
  /** 비대면 회의 링크. 상시 공부방은 언제든, 날짜를 정한 예전 비대면은 주최자 혼자이고 시작 전일 때만 */
  meetingUrl?: string;
  /** 일정·장소는 주최자 혼자이고 시작 전일 때만 보낼 수 있다 */
  startAt?: string;
  durationMin?: number;
  place?: {
    name: string;
    address: string;
    latitude: number;
    longitude: number;
  };
};

/** 수정하고 고친 상세를 받는다 */
export function updateStudy(
  id: number,
  input: UpdateStudyInput,
): Promise<StudyDetail> {
  return apiFetch<StudyDetail>(`/studies/${id}`, {
    method: "PATCH",
    body: input,
  });
}

/** 정원을 바꾸고 고친 상세를 받는다 */
export function changeStudyCapacity(
  id: number,
  capacity: number,
): Promise<StudyDetail> {
  return apiFetch<StudyDetail>(`/studies/${id}/capacity`, {
    method: "PUT",
    body: { capacity },
  });
}
