package com.everystudy.user.repository;

import java.time.LocalDate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** 하루 활동 기록 (DATA-MODEL 3장 {@code user_activity_day}). 한 문장으로 끝나는 쓰기라 엔티티를 두지 않는다. */
@Repository
public class UserActivityRepository {

    private final JdbcClient jdbc;

    UserActivityRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** 그날 활동했다고 남긴다. 이미 있으면 아무 일도 없다 (멱등). */
    public void record(long userId, LocalDate date) {
        jdbc.sql("INSERT IGNORE INTO user_activity_day (activity_date, user_id) VALUES (:date, :userId)")
                .param("date", date)
                .param("userId", userId)
                .update();
    }

    /** @return {@code date} 보다 앞선 날짜에서 지운 행 수 */
    public int deleteBefore(LocalDate date) {
        return jdbc.sql("DELETE FROM user_activity_day WHERE activity_date < :date")
                .param("date", date)
                .update();
    }
}
