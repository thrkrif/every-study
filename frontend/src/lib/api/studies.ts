import { apiFetch } from "./client";

/** 진행 방식 (PRD 4.2) */
export type StudyKind = "OFFLINE" | "ONLINE";

/**
 * `POST /studies` 요청 (API 4장 개설 요청). 지역(권역)은 보내지 않는다. 서버가 장소 주소로 정한다.
 * 대면은 `place`, 비대면은 `meetingUrl` 만 보낸다.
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
  /** ISO-8601 UTC */
  startAt: string;
  durationMin: number;
  capacity: number;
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
  startAt: string;
  durationMin: number;
  capacity: number;
  memberCount: number;
  recruiting: boolean;
  /** 신청·대기 마감. 대면은 체크인 오픈, 비대면은 끝나는 시각 (API 4장, PRD 4.4 v0.35) */
  joinClosesAt: string;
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

/** 주최자의 나가기 결과 (API 4장 `outcome`) */
export type HostOutcome = "TRANSFERRED" | "CANCELLED" | "LEFT_AFTER_START";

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

export function fetchLeavePreview(id: number): Promise<LeavePreview> {
  return apiFetch<LeavePreview>(`/studies/${id}/leave-preview`);
}

/** 수정할 값 (`PATCH /studies/{id}`). 보내지 않은 항목은 바뀌지 않는다 */
export type UpdateStudyInput = {
  title?: string;
  description?: string;
  /** 비대면 회의 링크. 언제든 바꿀 수 있다 */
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
