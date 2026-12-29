-- 비대면 상시 공부방 (PRD 4.15 v0.40, PLAN T-136, DATA-MODEL 4·5장).
-- 새 비대면 스터디는 날짜 없이 주최자가 닫을 때까지 열려 있다. 시작 시각(start_at)·세션 날짜(session_date)에는 연 시각과
-- 그 KST 날짜를 넣고, 진행 시간(duration_min)과 정원(capacity)은 비운다. 둘 다 비어 있으면 상시 공부방이다.
-- 이미 날짜를 정해 만든 비대면은 값이 그대로라 원래 규칙대로 끝난다.

-- 1. 상시 공부방은 진행 시간과 정원이 없다. 비우는 것은 비대면뿐이고, 둘은 함께 비거나 함께 찬다.
ALTER TABLE study
    MODIFY COLUMN duration_min SMALLINT NULL,
    MODIFY COLUMN capacity     TINYINT  NULL;
ALTER TABLE study ADD CONSTRAINT ck_study_always_open
    CHECK ((duration_min IS NULL AND capacity IS NULL AND kind = 'ONLINE')
        OR (duration_min IS NOT NULL AND capacity IS NOT NULL));

-- 2. 최근 입장 인원 (PRD 4.15): 참여자마다 마지막으로 회의방 들어가기를 누른 시각 하나만 둔다.
ALTER TABLE study_member ADD COLUMN last_entered_at DATETIME(6) NULL AFTER left_at;
