package com.everystudy.trust.repository;

import com.everystudy.trust.domain.AttendanceEventType;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.EnumMap;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** 서비스 전체 출석 지표용 집계 (PLAN T-123). 숫자만 돌려준다. */
@Repository
public class AttendanceStatsRepository {

    private final JdbcClient jdbc;

    AttendanceStatsRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * @return 현재 판정이 {@code from} 이후에 난 (스터디, 참여자) 수를 판정 종류별로. 현재 판정은 가장 최근 이벤트다(발생 시각이 같으면
     *     나중에 쌓인 것, {@link AttendanceEventRepository#findCurrentVerdicts} 와 같은 규칙)
     */
    public Map<AttendanceEventType, Long> countCurrentVerdictsSince(Instant from) {
        Map<AttendanceEventType, Long> counts = new EnumMap<>(AttendanceEventType.class);
        jdbc.sql("""
                        SELECT e.type, COUNT(*) AS cnt FROM attendance_event e
                        WHERE e.occurred_at >= :from
                          AND NOT EXISTS (SELECT 1 FROM attendance_event n
                                          WHERE n.study_id = e.study_id AND n.user_id = e.user_id
                                            AND (n.occurred_at > e.occurred_at
                                                 OR (n.occurred_at = e.occurred_at AND n.id > e.id)))
                        GROUP BY e.type
                        """).param("from", Timestamp.from(from)).query(rs -> {
            counts.put(AttendanceEventType.valueOf(rs.getString("type")), rs.getLong("cnt"));
        });
        return counts;
    }
}
