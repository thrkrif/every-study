package com.everystudy.study.repository;

import com.everystudy.study.domain.MyRole;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

/**
 * 내 스터디 목록 조회 (API 3장 {@code GET /me/studies}). 내가 {@code ACTIVE} 참여자인 스터디만 읽는다. 나간 스터디와
 * 대기 중인 스터디는 내 스터디가 아니다. 인덱스 {@code (user_id, status)} 에서 시작해 스터디로 조인한다.
 */
@Repository
public class MyStudyRepository {

    /** @param upcoming {@code true} 면 진행 중({@code ACTIVE}), {@code false} 면 끝난 것(종료·파투) */
    /**
     * @param now 진행 시간이 끝났는지 가르는 지금 시각. 다가오는 목록은 아직 끝나지 않은 진행 중(`ACTIVE`) 스터디, 지난 목록은
     *     종료·파투이거나 진행 시간(시작 + 진행 시간)이 지난 스터디다 (T-104)
     */
    public record Condition(long userId, MyRole role, boolean upcoming, Cursor cursor, int size, Instant now) {}

    /** 직전 페이지의 마지막 항목. */
    public record Cursor(Instant startAt, long id) {}

    /**
     * @param role       이 스터디에서 내 역할
     * @param durationMin 상시 공부방이면 {@code null}
     * @param capacity    상시 공부방이면 {@code null}
     */
    public record Row(
            long id,
            String title,
            String topicCode,
            String kind,
            String districtCode,
            Instant startAt,
            Integer durationMin,
            Integer capacity,
            int memberCount,
            String status,
            MyRole role) {}

    private final NamedParameterJdbcTemplate jdbc;

    MyStudyRepository(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * 조건에 맞는 스터디를 {@code size + 1} 개까지 읽는다 (다음 페이지가 있는지 알기 위해). 다가오는 목록은 시작이 빠른
     * 순, 지난 목록은 시작이 늦은 순(최근 것부터)이고 시작이 같으면 {@code id} 로 가른다.
     */
    public List<Row> find(Condition condition) {
        StringBuilder sql = new StringBuilder("""
                SELECT s.id, s.title, s.topic_code, s.kind, s.district_code, s.start_at, s.duration_min, s.capacity, s.status,
                       CASE WHEN s.host_id = :userId THEN 'HOST' ELSE 'MEMBER' END AS my_role,
                       (SELECT COUNT(*) FROM study_member a WHERE a.study_id = s.id AND a.status = 'ACTIVE')
                           AS member_count
                FROM study_member me
                JOIN study s ON s.id = me.study_id
                WHERE me.user_id = :userId AND me.status = 'ACTIVE'
                """);
        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("userId", condition.userId())
                .addValue("limit", condition.size() + 1);

        // 서버의 종료 처리는 KST 자정이라(PRD 4.14), 진행 시간이 끝난 스터디는 그 전에도 지난 모임으로 본다 (T-104).
        // 상시 공부방은 진행 시간이 없어 닫힐 때까지 다가오는 목록에 있다 (PRD 4.15).
        String finished =
                "(s.duration_min IS NOT NULL AND DATE_ADD(s.start_at, INTERVAL s.duration_min MINUTE) <= :now)";
        sql.append(
                condition.upcoming()
                        ? " AND s.status = 'ACTIVE' AND NOT (" + finished + ")"
                        : " AND (s.status IN ('ENDED', 'CANCELLED') OR " + finished + ")");
        params.addValue("now", utc(condition.now()));
        if (condition.role() == MyRole.HOST) {
            sql.append(" AND s.host_id = :userId");
        } else if (condition.role() == MyRole.MEMBER) {
            sql.append(" AND s.host_id <> :userId");
        }
        Cursor cursor = condition.cursor();
        String comparison = condition.upcoming() ? ">" : "<";
        if (cursor != null) {
            sql.append(" AND (s.start_at ")
                    .append(comparison)
                    .append(" :cursorStart OR (s.start_at = :cursorStart AND s.id ")
                    .append(comparison)
                    .append(" :cursorId))");
            params.addValue("cursorStart", utc(cursor.startAt())).addValue("cursorId", cursor.id());
        }
        sql.append(
                condition.upcoming() ? " ORDER BY s.start_at ASC, s.id ASC" : " ORDER BY s.start_at DESC, s.id DESC");
        sql.append(" LIMIT :limit");
        return jdbc.query(sql.toString(), params, MyStudyRepository::row);
    }

    private static Row row(ResultSet rs, int rowNum) throws SQLException {
        return new Row(
                rs.getLong("id"),
                rs.getString("title"),
                rs.getString("topic_code"),
                rs.getString("kind"),
                rs.getString("district_code"),
                rs.getObject("start_at", LocalDateTime.class).toInstant(ZoneOffset.UTC),
                nullableInt(rs, "duration_min"),
                nullableInt(rs, "capacity"),
                rs.getInt("member_count"),
                rs.getString("status"),
                MyRole.valueOf(rs.getString("my_role")));
    }

    private static Integer nullableInt(ResultSet rs, String column) throws SQLException {
        int value = rs.getInt(column);
        return rs.wasNull() ? null : value;
    }

    private static LocalDateTime utc(Instant instant) {
        return LocalDateTime.ofInstant(instant, ZoneOffset.UTC);
    }
}
