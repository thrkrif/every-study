-- 비대면 주최자 체크인 (PRD 4.6 "비대면 체크인", DATA-MODEL 5장, PLAN T-088).
-- 비대면 주최자는 코드를 발급하며 체크인하므로 방식 ONLINE_HOST 를 더한다. 이름이 10자를 넘어 열을 늘린다.
ALTER TABLE checkin
    MODIFY COLUMN method VARCHAR(12) NOT NULL,
    DROP CHECK ck_checkin_method;

ALTER TABLE checkin
    ADD CONSTRAINT ck_checkin_method CHECK (method IN ('LOCATION', 'CODE', 'ONLINE_HOST'));
