package com.everystudy.monitoring;

import static org.assertj.core.api.Assertions.assertThat;

import com.everystudy.common.time.TimeProvider;
import com.everystudy.study.service.StudyMetrics;
import com.everystudy.support.IntegrationTestSupport;
import com.everystudy.trust.service.AttendanceRateMetrics;
import com.everystudy.user.service.UserMetrics;
import io.micrometer.core.instrument.MeterRegistry;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

/** 서비스 지표 (PLAN T-123). 집계 SQL 과 한국 날짜 경계를 실제 DB 로 확인한다. */
class BusinessMetricsIntegrationTest extends IntegrationTestSupport {

    @Autowired
    JdbcTemplate jdbc;

    @Autowired
    TimeProvider time;

    @Autowired
    MeterRegistry registry;

    @Autowired
    UserMetrics userMetrics;

    @Autowired
    StudyMetrics studyMetrics;

    @Autowired
    AttendanceRateMetrics attendanceMetrics;

    LocalDate today;

    @BeforeEach
    void setUp() {
        cleanDatabase(jdbc);
        today = time.todayInKorea();
    }

    @Test
    @DisplayName("DAU·WAU·MAU 는 오늘을 포함한 1·7·30일에 활동한 서로 다른 회원 수다")
    void countsActiveUsers() {
        long a = user(today);
        long b = user(today);
        long c = user(today);
        active(a, today);
        active(a, today.minusDays(1));
        active(b, today.minusDays(6));
        active(c, today.minusDays(7));
        active(c, today.minusDays(29));
        active(user(today), today.minusDays(30));

        userMetrics.refresh();

        assertThat(gauge("everystudy.users.active", "period", "day")).isEqualTo(1);
        assertThat(gauge("everystudy.users.active", "period", "week")).isEqualTo(2);
        assertThat(gauge("everystudy.users.active", "period", "month")).isEqualTo(3);
    }

    @Test
    @DisplayName("오늘 가입 수는 한국 날짜 0시부터 센다")
    void countsSignupsFromKoreanMidnight() {
        Instant midnight = startOf(today);
        userAt(midnight);
        userAt(midnight.minusMillis(1));

        userMetrics.refresh();

        assertThat(gauge("everystudy.users.signups.today")).isEqualTo(1);
    }

    @Test
    @DisplayName("1일 리텐션은 어제까지 끝난 7일 묶음에서 가입 다음 날 활동한 비율이다")
    void computesRetention() {
        // 가입일 + 1 이 [오늘-7, 오늘-1] → 가입일은 [오늘-8, 오늘-2]. 한국 날짜 23시 가입도 그날로 센다
        long retained = userAt(startOf(today.minusDays(2)).plus(Duration.ofHours(23)));
        long gone = user(today.minusDays(8));
        long tooRecent = user(today.minusDays(1));
        long tooOld = user(today.minusDays(9));
        active(retained, today.minusDays(1));
        active(gone, today.minusDays(6)); // 다음 날이 아닌 활동
        active(tooRecent, today);
        active(tooOld, today.minusDays(8));

        userMetrics.refresh();

        assertThat(gauge("everystudy.users.retention", "day", "1")).isEqualTo(0.5);
        assertThat(gauge("everystudy.users.retention", "day", "30")).isNaN();
    }

    @Test
    @DisplayName("오늘 개설 수와 오늘 참여 수(주최자 제외, 지금 참여 중)를 센다")
    void countsStudiesAndJoins() {
        long host = user(today);
        long guest = user(today);
        long leaver = user(today);
        long todayStudy = study(host, startOf(today));
        long oldStudy = study(host, startOf(today).minusSeconds(1));
        member(todayStudy, host, "ACTIVE", startOf(today));
        member(todayStudy, guest, "ACTIVE", startOf(today).plusSeconds(60));
        member(todayStudy, leaver, "LEFT", startOf(today).plusSeconds(60));
        member(oldStudy, guest, "ACTIVE", startOf(today).minusSeconds(1));

        studyMetrics.refresh();

        assertThat(gauge("everystudy.studies.created.today")).isEqualTo(1);
        assertThat(gauge("everystudy.study.joins.today")).isEqualTo(1);
    }

    @Test
    @DisplayName("출석률은 최근 30일 현재 판정으로 센다. 정정되어 출석이 된 노쇼는 출석이다")
    void computesAttendanceFromCurrentVerdicts() {
        long host = user(today);
        long s = study(host, time.now().minus(Duration.ofDays(3)));
        Instant recent = time.now().minus(Duration.ofDays(1));
        event(s, user(today), "ATTENDED", recent);
        event(s, user(today), "LATE", recent);
        long corrected = user(today);
        event(s, corrected, "NO_SHOW", recent.minusSeconds(60));
        event(s, corrected, "NO_SHOW_CLEARED", recent);
        event(s, corrected, "ATTENDED", recent);
        event(s, user(today), "NO_SHOW", recent);
        event(s, user(today), "ATTENDED", time.now().minus(Duration.ofDays(31)));

        attendanceMetrics.refresh();

        assertThat(gauge("everystudy.attendance.sessions")).isEqualTo(4);
        assertThat(gauge("everystudy.attendance.ratio", "kind", "attended")).isEqualTo(2.5 / 4);
        assertThat(gauge("everystudy.attendance.ratio", "kind", "no_show")).isEqualTo(0.25);
    }

    private double gauge(String name, String... tags) {
        return registry.get(name).tags(tags).gauge().value();
    }

    private Instant startOf(LocalDate koreanDate) {
        return koreanDate.atTime(LocalTime.MIDNIGHT).atZone(TimeProvider.KOREA).toInstant();
    }

    private long user(LocalDate signupDay) {
        return userAt(startOf(signupDay).plus(Duration.ofHours(12)));
    }

    private long userAt(Instant createdAt) {
        jdbc.update(
                "INSERT INTO user (nickname, role, status, created_at) VALUES (NULL, 'USER', 'ACTIVE', ?)",
                Timestamp.from(createdAt));
        return jdbc.queryForObject("SELECT MAX(id) FROM user", Long.class);
    }

    private void active(long userId, LocalDate day) {
        jdbc.update("INSERT INTO user_activity_day (activity_date, user_id) VALUES (?, ?)", day, userId);
    }

    private long study(long hostId, Instant createdAt) {
        Timestamp at = Timestamp.from(createdAt);
        jdbc.update("""
                INSERT INTO study (host_id, kind, title, description, topic_code, meeting_url, meeting_service,
                    start_at, duration_min, session_date, capacity, status, created_at, updated_at)
                VALUES (?, 'ONLINE', '화상 모각코', '', 'DEVELOPMENT', 'https://discord.gg/x', 'DISCORD',
                    ?, 120, ?, 4, 'ACTIVE', ?, ?)
                """, hostId, at, today, at, at);
        return jdbc.queryForObject("SELECT MAX(id) FROM study", Long.class);
    }

    private void member(long studyId, long userId, String status, Instant joinedAt) {
        jdbc.update(
                "INSERT INTO study_member (study_id, user_id, status, joined_at) VALUES (?, ?, ?, ?)",
                studyId,
                userId,
                status,
                Timestamp.from(joinedAt));
    }

    private void event(long studyId, long userId, String type, Instant occurredAt) {
        jdbc.update(
                "INSERT INTO attendance_event (study_id, user_id, type, occurred_at) VALUES (?, ?, ?, ?)",
                studyId,
                userId,
                type,
                Timestamp.from(occurredAt));
    }
}
