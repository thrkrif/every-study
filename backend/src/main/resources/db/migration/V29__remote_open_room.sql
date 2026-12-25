-- 비대면 열린 공부방 (PRD v0.35, PLAN T-125, DATA-MODEL 4·5·7장).
-- 비대면은 출석 체크가 없고, 주최자가 참여자를 내보낼 수 있으며, 입장 기준이 없다.

-- 1. 내보내진 참여자 (PRD 4.13). 행을 남겨 그 스터디의 재참여를 막는다.
ALTER TABLE study_member DROP CHECK ck_study_member_status;
ALTER TABLE study_member ADD CONSTRAINT ck_study_member_status CHECK (status IN ('ACTIVE', 'LEFT', 'KICKED'));

-- 2. 비대면은 입장 기준(최소 출석률)이 없다 (PRD 4.2). 이전에 정해 둔 값은 지운다.
UPDATE study SET min_attendance_rate = NULL WHERE kind = 'ONLINE' AND min_attendance_rate IS NOT NULL;
ALTER TABLE study ADD CONSTRAINT ck_study_online_no_entry_criteria
    CHECK (kind <> 'ONLINE' OR min_attendance_rate IS NULL);

-- 3. 알림 종류: 비대면 시작(STUDY_OPENED), 내보내짐(KICKED) (PRD 4.5·4.13).
ALTER TABLE notification DROP CHECK ck_notification_type;
ALTER TABLE notification ADD CONSTRAINT ck_notification_type CHECK (type IN
    ('STUDY_CANCELLED', 'HOST_ASSIGNED', 'WAITING_OPENED', 'CHECKIN_OPEN', 'NO_SHOW_NOTICE',
     'SANCTION_WARNING', 'SANCTION_APPLIED', 'HOST_WARNING', 'CHECKIN_REMINDER_DAY', 'CHECKIN_REMINDER_HOUR',
     'CHAT_MESSAGE', 'APPEAL_RESULT', 'STUDY_OPENED', 'KICKED'));

-- 4. 출석률은 대면만 센다 (PRD 4.7). 지난 비대면 판정은 지우지 않고(추가만) EXCLUDED 정정 이벤트로 덮는다.
--    EXCLUDED 는 스터디·사용자당 한 번이라 판정 종류처럼 유일 키(verdict_key)에 넣는다 (ARCHITECTURE 4.5).
ALTER TABLE attendance_event DROP CHECK ck_attendance_event_type;
ALTER TABLE attendance_event ADD CONSTRAINT ck_attendance_event_type CHECK (type IN
    ('ATTENDED', 'LATE', 'NO_SHOW_CANDIDATE', 'NO_SHOW', 'NO_SHOW_CLEARED', 'EARLY_CANCEL', 'LATE_CANCEL',
     'VOIDED', 'EXCLUDED'));
ALTER TABLE attendance_event MODIFY COLUMN verdict_key VARCHAR(20) GENERATED ALWAYS AS (
    CASE WHEN type IN ('ATTENDED', 'LATE', 'NO_SHOW_CANDIDATE', 'NO_SHOW', 'VOIDED', 'EXCLUDED') THEN type ELSE NULL END
) STORED;

-- 발생 시각을 지금(UTC)으로 두어 그 (스터디, 사용자)의 현재 판정이 된다. 집계 캐시는 애플리케이션이 시작할 때
-- 이벤트보다 오래된 사용자만 다시 계산한다 (trust.service.StaleTrustSummaryRefresher).
INSERT INTO attendance_event (study_id, user_id, type, occurred_at, note)
SELECT DISTINCT e.study_id, e.user_id, 'EXCLUDED', UTC_TIMESTAMP(6), '비대면은 출석률에서 뺀다 (PRD v0.35)'
FROM attendance_event e
JOIN study s ON s.id = e.study_id
WHERE s.kind = 'ONLINE'
  AND e.type <> 'EXCLUDED';
