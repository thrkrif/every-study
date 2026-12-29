package com.everystudy.study.repository;

import com.everystudy.study.domain.StudyKind;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

/**
 * 공개 목록 조회 (API 4장 {@code GET /studies}, {@code GET /studies/always-open}). 조건이 많고 참여자 수를 함께 세야 해서
 * SQL 로 직접 쓴다. 날짜 목록은 인덱스 {@code (status, district_code, start_at)} 를 타도록 상태·시작 시각 조건을 항상 넣는다
 * (DATA-MODEL 4장). 비대면 상시 공부방은 날짜가 없어 날짜 목록에서 빼고 따로 읽는다 (PRD 4.15).
 */
@Repository
public class StudySearchRepository {

    private static final String ACTIVE_MEMBERS =
            "(SELECT COUNT(*) FROM study_member m WHERE m.study_id = s.id AND m.status = 'ACTIVE')";

    /** 최근 입장 인원: 지금 참여 중이고 {@code :enteredSince} 이후에 회의방 들어가기를 누른 사람 (PRD 4.15). */
    private static final String RECENT_ENTRANTS = "(SELECT COUNT(*) FROM study_member e WHERE e.study_id = s.id"
            + " AND e.status = 'ACTIVE' AND e.last_entered_at >= :enteredSince)";

    private final NamedParameterJdbcTemplate jdbc;

    StudySearchRepository(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** 조건에 맞는 스터디를 {@code size + 1} 개까지 읽는다 (다음 페이지가 있는지 알기 위해). */
    public List<StudySummaryRow> search(StudySearchCondition condition) {
        StringBuilder sql = new StringBuilder("""
                SELECT s.id, s.host_id, s.title, s.topic_code, s.kind, s.district_code, s.meeting_service, s.start_at, s.duration_min,
                       s.capacity, s.min_attendance_rate,
                """).append(ACTIVE_MEMBERS).append("""
                 AS member_count
                FROM study s
                WHERE s.status = 'ACTIVE' AND s.duration_min IS NOT NULL AND s.start_at > :openSince
                  AND (s.start_at > :now
                       OR (s.kind = 'ONLINE' AND DATE_ADD(s.start_at, INTERVAL s.duration_min MINUTE) > :now))
                """);
        // 상시 공부방(진행 시간 없음)은 날짜 목록에 나오지 않는다 (PRD 4.15). 날짜를 정한 비대면은 끝나는 시각 전까지 열려 있어
        // 시작 뒤에도 나온다 (PRD 4.14 v0.35). 진행 시간은 시작한 날 안에 끝나므로
        // 하루 전 이후에 시작한 것만 보면 되고, 이 하한이 있어 시작 시각 인덱스 범위를 그대로 쓴다.
        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("now", utc(condition.now()))
                .addValue("openSince", utc(condition.now().minus(Duration.ofDays(1))))
                .addValue("limit", condition.size() + 1);

        // 비대면은 지역이 없어 지역 조건과 관계없이 들어간다. 진행 방식을 대면으로 고르면 빠진다 (PRD 4.3)
        boolean regions = !condition.districtCodes().isEmpty();
        if (condition.kind() == StudyKind.ONLINE) {
            sql.append(" AND s.kind = 'ONLINE'");
        } else if (condition.kind() == StudyKind.OFFLINE) {
            sql.append(" AND s.kind = 'OFFLINE'");
            if (regions) {
                sql.append(" AND s.district_code IN (:districts)");
            }
        } else if (regions) {
            sql.append(" AND (s.kind = 'ONLINE' OR s.district_code IN (:districts))");
        }
        if (regions) {
            params.addValue("districts", condition.districtCodes());
        }
        appendTopicAndJobs(
                sql, params, condition.topicCode(), condition.targetJobCategory(), condition.eligibleJobCategory());
        if (condition.startRange() != null) {
            sql.append(" AND s.start_at >= :startFrom AND s.start_at < :startBefore");
            params.addValue("startFrom", utc(condition.startRange().from()))
                    .addValue("startBefore", utc(condition.startRange().before()));
        }
        if (!condition.includeClosed()) {
            // 비대면의 신청 마감은 끝나는 시각이라 위 조건으로 이미 걸렀다
            sql.append(" AND (s.kind = 'ONLINE' OR s.start_at > :recruitingDeadline) AND ")
                    .append(ACTIVE_MEMBERS)
                    .append(" < s.capacity");
            params.addValue("recruitingDeadline", utc(condition.recruitingDeadline()));
        }

        StudySearchCondition.Cursor cursor = condition.cursor();
        if (condition.sort() == StudySearchCondition.Sort.LATEST) {
            if (cursor != null) {
                sql.append(" AND s.id < :cursorId");
                params.addValue("cursorId", cursor.id());
            }
            sql.append(" ORDER BY s.id DESC");
        } else {
            if (cursor != null) {
                sql.append(" AND (s.start_at > :cursorStart OR (s.start_at = :cursorStart AND s.id > :cursorId))");
                params.addValue("cursorStart", utc(cursor.startAt())).addValue("cursorId", cursor.id());
            }
            sql.append(" ORDER BY s.start_at ASC, s.id ASC");
        }
        sql.append(" LIMIT :limit");

        List<StudySummaryRow> rows = jdbc.query(sql.toString(), params, StudySearchRepository::row);
        return withTargetJobs(rows);
    }

    /**
     * 진행 중인 비대면 상시 공부방 (PRD 4.15). 최근 입장 인원이 많은 순, 같으면 새로 연 순으로 {@code limit} 개까지. 날짜·지역·
     * 마감 조건은 없다(언제든 열려 있고 지역이 없다).
     *
     * @param enteredSince 이 시각 이후에 회의방 들어가기를 누른 {@code ACTIVE} 참여자를 최근 입장 인원으로 센다
     */
    public List<StudySummaryRow> searchAlwaysOpen(
            String topicCode, String targetJobCategory, String eligibleJobCategory, Instant enteredSince, int limit) {
        StringBuilder sql = new StringBuilder("""
                SELECT s.id, s.host_id, s.title, s.topic_code, s.kind, s.district_code, s.meeting_service, s.start_at, s.duration_min,
                       s.capacity, s.min_attendance_rate,
                """)
                .append(ACTIVE_MEMBERS)
                .append(" AS member_count, ")
                .append(RECENT_ENTRANTS)
                .append("""
                 AS recent_entrant_count
                FROM study s
                WHERE s.status = 'ACTIVE' AND s.kind = 'ONLINE' AND s.duration_min IS NULL
                """);
        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("enteredSince", utc(enteredSince))
                .addValue("limit", limit);
        appendTopicAndJobs(sql, params, topicCode, targetJobCategory, eligibleJobCategory);
        sql.append(" ORDER BY recent_entrant_count DESC, s.id DESC LIMIT :limit");
        return withTargetJobs(jdbc.query(sql.toString(), params, StudySearchRepository::row));
    }

    private static void appendTopicAndJobs(
            StringBuilder sql,
            MapSqlParameterSource params,
            String topicCode,
            String targetJobCategory,
            String eligibleJobCategory) {
        if (topicCode != null) {
            sql.append(" AND s.topic_code = :topic");
            params.addValue("topic", topicCode);
        }
        if (targetJobCategory != null) {
            sql.append(
                    " AND EXISTS (SELECT 1 FROM study_target_job t WHERE t.study_id = s.id AND t.job_code = :targetJob)");
            params.addValue("targetJob", targetJobCategory);
        }
        if (eligibleJobCategory != null) {
            sql.append(" AND (NOT EXISTS (SELECT 1 FROM study_target_job t WHERE t.study_id = s.id)")
                    .append(
                            " OR EXISTS (SELECT 1 FROM study_target_job t WHERE t.study_id = s.id AND t.job_code = :myJob))");
            params.addValue("myJob", eligibleJobCategory);
        }
    }

    private List<StudySummaryRow> withTargetJobs(List<StudySummaryRow> rows) {
        if (rows.isEmpty()) {
            return rows;
        }
        Map<Long, List<String>> jobs = new HashMap<>();
        jdbc.query(
                "SELECT study_id, job_code FROM study_target_job WHERE study_id IN (:ids) ORDER BY job_code",
                new MapSqlParameterSource(
                        "ids", rows.stream().map(StudySummaryRow::id).toList()),
                rs -> {
                    jobs.computeIfAbsent(rs.getLong("study_id"), id -> new ArrayList<>())
                            .add(rs.getString("job_code"));
                });
        return rows.stream()
                .map(r -> r.withTargetJobs(jobs.getOrDefault(r.id(), List.of())))
                .toList();
    }

    private static StudySummaryRow row(ResultSet rs, int rowNum) throws SQLException {
        boolean hasRecent = hasColumn(rs, "recent_entrant_count");
        return new StudySummaryRow(
                rs.getLong("id"),
                rs.getLong("host_id"),
                rs.getString("title"),
                rs.getString("topic_code"),
                rs.getString("kind"),
                rs.getString("district_code"),
                rs.getString("meeting_service"),
                rs.getObject("start_at", LocalDateTime.class).toInstant(ZoneOffset.UTC),
                nullableInt(rs, "duration_min"),
                nullableInt(rs, "capacity"),
                rs.getInt("member_count"),
                hasRecent ? rs.getInt("recent_entrant_count") : null,
                nullableInt(rs, "min_attendance_rate"),
                List.of());
    }

    private static Integer nullableInt(ResultSet rs, String column) throws SQLException {
        int value = rs.getInt(column);
        return rs.wasNull() ? null : value;
    }

    private static boolean hasColumn(ResultSet rs, String column) throws SQLException {
        ResultSetMetaData meta = rs.getMetaData();
        for (int i = 1; i <= meta.getColumnCount(); i++) {
            if (column.equalsIgnoreCase(meta.getColumnLabel(i))) {
                return true;
            }
        }
        return false;
    }

    /** DATETIME 에는 UTC 시각을 저장한다 (ARCHITECTURE 5장). JVM 시간대와 상관없이 값 그대로 넘긴다. */
    private static LocalDateTime utc(Instant instant) {
        return LocalDateTime.ofInstant(instant, ZoneOffset.UTC);
    }
}
