import styles from "./SeatRow.module.css";

type SeatRowProps = {
  capacity: number;
  memberCount: number;
  /** 목록 행처럼 좁은 곳: 숫자·막대·남은 자리를 한 줄에 둔다 */
  compact?: boolean;
};

/**
 * 인원 막대 (DESIGN 3장). 위에 "3/6명"과 남은 자리를 글로 쓰고,
 * 아래 막대를 참여 비율만큼 채운다. 정원이 차면 마감이지만 오류가 아니므로 중립색으로 채운다.
 */
export function SeatRow({
  capacity,
  memberCount,
  compact = false,
}: SeatRowProps) {
  const filled = Math.min(memberCount, capacity);
  const full = filled >= capacity;
  const ratio = capacity > 0 ? filled / capacity : 0;
  return (
    <div
      className={styles.row}
      role="img"
      aria-label={`정원 ${capacity}명 중 ${filled}명 참여`}
      data-full={full || undefined}
      data-compact={compact || undefined}
    >
      <span className={styles.labels} aria-hidden="true">
        <span className={`${styles.count} num`}>
          {filled}/{capacity}명
        </span>
        <span className={`${styles.left} num`}>
          {full ? "마감" : `${capacity - filled}자리 남음`}
        </span>
      </span>
      <span className={styles.track} aria-hidden="true">
        <span
          className={styles.fill}
          data-fill
          style={{ transform: `scaleX(${ratio})` }}
        />
      </span>
    </div>
  );
}
