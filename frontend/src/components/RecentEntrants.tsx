import styles from "./RecentEntrants.module.css";

type RecentEntrantsProps = {
  /** 최근 입장 인원 (API 4장 `recentEntrantCount`) */
  count: number;
  /** 세는 일수 (`/meta/options` 의 `online.recentEntryDays`, 지금 1). 모르면 "최근"만 쓴다 */
  days?: number;
  /** 목록 행처럼 좁은 곳: 한 줄로 줄인다 */
  compact?: boolean;
  /** 바깥 회의 공간 이름 (예: 디스코드 채널, `meetingRoomName`). 줄인 글에는 쓰지 않는다 */
  roomName?: string;
};

/**
 * 상시 공부방의 인원 표시 (PRD 4.15, DESIGN 3장). 실제 회의방 인원은 알 수 없어 정원 막대 대신
 * "최근 N일 동안 회의방에 들어간 사람 수"를 글로 쓴다. 막대를 그리지 않는 것은 채울 정원이 없어서다.
 */
export function RecentEntrants({
  count,
  days,
  compact = false,
  roomName = "회의 공간",
}: RecentEntrantsProps) {
  // 하루는 날짜가 아니라 지금부터 24시간이라 "최근 24시간"으로 쓴다 (PRD 4.15 v0.47)
  const period = days === 1 ? "24시간" : `${days}일`;
  const span = days ? `최근 ${period} 동안` : "최근에";
  const text = compact
    ? `${days ? `최근 ${period}` : "최근"} ${count}명 입장`
    : count === 0
      ? `${span} ${roomName}에 들어온 사람이 없어요`
      : `${span} ${count}명이 ${roomName}에 들어왔어요`;
  return (
    <p
      className={`${styles.row} num`}
      data-compact={compact || undefined}
      data-empty={count === 0 || undefined}
    >
      {text}
    </p>
  );
}
