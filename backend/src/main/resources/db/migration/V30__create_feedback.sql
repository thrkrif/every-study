-- 의견 보내기 (DATA-MODEL 9장, PRD 4.10 FR-1003, PLAN T-134). 로그인한 회원이 서비스에 남긴 의견을 보관한다.
-- 하루 보낼 수 있는 횟수를 회원별 최근 24시간으로 세므로 (user_id, created_at) 인덱스를 둔다.
CREATE TABLE feedback (
    id         BIGINT        NOT NULL AUTO_INCREMENT,
    user_id    BIGINT        NOT NULL,
    content    VARCHAR(1000) NOT NULL,
    created_at DATETIME(6)   NOT NULL,
    PRIMARY KEY (id),
    KEY idx_feedback_user_created (user_id, created_at),
    CONSTRAINT fk_feedback_user FOREIGN KEY (user_id) REFERENCES user (id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;
