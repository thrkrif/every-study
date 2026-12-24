package com.everystudy.study.repository;

import java.sql.Timestamp;
import java.time.Instant;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** 스터디 지표용 집계 (PLAN T-123). 숫자만 돌려준다. */
@Repository
public class StudyMetricsRepository {

    private final JdbcClient jdbc;

    StudyMetricsRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** @return {@code from} 이후 개설된 스터디 수 (파투 포함) */
    public long countCreatedSince(Instant from) {
        return jdbc.sql("SELECT COUNT(*) FROM study WHERE created_at >= :from")
                .param("from", Timestamp.from(from))
                .query(Long.class)
                .single();
    }

    /**
     * @return {@code from} 이후 참여가 확정된 수. 개설할 때 함께 들어가는 주최자 행은 뺀다(지금 주최자 기준이라 승계받은 사람은
     *     빠진다). 지금 참여 중인 행만 센다(나가면 사라진다)
     */
    public long countJoinsSince(Instant from) {
        return jdbc.sql("""
                        SELECT COUNT(*) FROM study_member m JOIN study s ON s.id = m.study_id
                        WHERE m.joined_at >= :from AND m.status = 'ACTIVE' AND m.user_id <> s.host_id
                        """)
                .param("from", Timestamp.from(from))
                .query(Long.class)
                .single();
    }
}
