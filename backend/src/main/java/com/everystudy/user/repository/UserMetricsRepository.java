package com.everystudy.user.repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** 회원 지표용 집계 (PLAN T-123, DATA-MODEL 3장). 회원 한 명 한 명이 아니라 숫자만 돌려준다. */
@Repository
public class UserMetricsRepository {

    /**
     * @param cohort   묶음에 든 가입자 수
     * @param retained 그중 가입한 날(한국 날짜)로부터 정해진 날수 뒤에 활동한 사람 수
     */
    public record Retention(long cohort, long retained) {}

    private final JdbcClient jdbc;

    UserMetricsRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** @return {@code from} 부터 오늘까지(한국 날짜) 한 번이라도 활동한 회원 수 */
    public long countActiveSince(LocalDate from) {
        return jdbc.sql("SELECT COUNT(DISTINCT user_id) FROM user_activity_day WHERE activity_date >= :from")
                .param("from", from)
                .query(Long.class)
                .single();
    }

    /** @return {@code from} 이후 가입한 회원 수 (탈퇴한 회원 포함) */
    public long countSignupsSince(Instant from) {
        return jdbc.sql("SELECT COUNT(*) FROM user WHERE created_at >= :from")
                .param("from", Timestamp.from(from))
                .query(Long.class)
                .single();
    }

    /**
     * [{@code from}, {@code to}) 에 가입한 회원 중 가입한 한국 날짜로부터 {@code days} 일 뒤에 활동한 비율의 재료. 탈퇴한 회원도
     * 묶음에 넣는다(떠난 것도 리텐션에 드러나야 한다).
     */
    public Retention retention(int days, Instant from, Instant to) {
        return jdbc.sql("""
                        SELECT COUNT(*) AS cohort, COUNT(a.user_id) AS retained
                        FROM user u
                        LEFT JOIN user_activity_day a
                          ON a.user_id = u.id
                         AND a.activity_date = DATE(CONVERT_TZ(u.created_at, '+00:00', '+09:00')) + INTERVAL :days DAY
                        WHERE u.created_at >= :from AND u.created_at < :to
                        """)
                .param("days", days)
                .param("from", Timestamp.from(from))
                .param("to", Timestamp.from(to))
                .query((rs, n) -> new Retention(rs.getLong("cohort"), rs.getLong("retained")))
                .single();
    }
}
