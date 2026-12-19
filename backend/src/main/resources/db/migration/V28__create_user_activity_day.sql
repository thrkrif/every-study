-- 하루 활동 기록 (DATA-MODEL 3장, PLAN T-120). DAU·MAU 를 세려고 로그인한 회원마다 한국 날짜로 하루 한 행만 남긴다.
-- 기간으로 세는 조회가 대부분이라 날짜를 기본키 앞에 둔다.
CREATE TABLE user_activity_day (
    activity_date DATE   NOT NULL,
    user_id       BIGINT NOT NULL,
    PRIMARY KEY (activity_date, user_id),
    KEY idx_user_activity_day_user (user_id),
    CONSTRAINT fk_user_activity_day_user FOREIGN KEY (user_id) REFERENCES user (id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;
