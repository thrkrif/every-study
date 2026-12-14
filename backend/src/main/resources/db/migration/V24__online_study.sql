-- 비대면 스터디 (PRD 4.2 v0.27, DATA-MODEL 4장, PLAN T-084).
-- 비대면은 권역·장소가 없고 회의 링크와 그 서비스 코드가 있다. 대면은 그 반대다.

ALTER TABLE study
    MODIFY COLUMN district_code VARCHAR(20)   NULL,
    MODIFY COLUMN place_name    VARCHAR(100)  NULL,
    MODIFY COLUMN place_address VARCHAR(200)  NULL,
    MODIFY COLUMN latitude      DECIMAL(9, 6) NULL,
    MODIFY COLUMN longitude     DECIMAL(9, 6) NULL,
    ADD COLUMN meeting_url      VARCHAR(500)  NULL AFTER longitude,
    ADD COLUMN meeting_service  VARCHAR(20)   NULL AFTER meeting_url,
    DROP CHECK ck_study_kind;

ALTER TABLE study
    ADD CONSTRAINT ck_study_kind CHECK (kind IN ('OFFLINE', 'ONLINE')),
    ADD CONSTRAINT ck_study_venue CHECK (
        (kind = 'OFFLINE'
            AND district_code IS NOT NULL AND place_name IS NOT NULL AND place_address IS NOT NULL
            AND latitude IS NOT NULL AND longitude IS NOT NULL
            AND meeting_url IS NULL AND meeting_service IS NULL)
        OR (kind = 'ONLINE'
            AND district_code IS NULL AND place_name IS NULL AND place_address IS NULL
            AND latitude IS NULL AND longitude IS NULL
            AND meeting_url IS NOT NULL AND meeting_service IS NOT NULL));
