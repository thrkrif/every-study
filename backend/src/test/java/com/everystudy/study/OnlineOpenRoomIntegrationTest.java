package com.everystudy.study;

import static com.everystudy.auth.FakeSocialProvider.kakaoUser;
import static org.assertj.core.api.Assertions.assertThat;

import com.everystudy.auth.FakeSocialProvider;
import com.everystudy.common.time.TimeProvider;
import com.everystudy.support.FixedRandomSource;
import com.everystudy.support.IntegrationTestSupport;
import com.everystudy.trust.service.TrustSummaryService;
import jakarta.servlet.http.Cookie;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;

/**
 * 비대면 열린 공부방 (PRD 4.4 항목 6·4.6·4.11·4.13 v0.35, PLAN T-125, API 4·5·7장). 출석 체크가 없고, 열린 시간(끝나는 시각
 * 전) 동안 참여·나가기·다시 참여가 되며, 주최자가 참여자를 내보낼 수 있다. 스터디는 SQL 로 직접 넣는다.
 */
@Import({FakeSocialProvider.class, OnlineOpenRoomIntegrationTest.FixedRandomConfig.class})
class OnlineOpenRoomIntegrationTest extends IntegrationTestSupport {

    @TestConfiguration
    static class FixedRandomConfig {

        @Bean
        @Primary
        FixedRandomSource fixedRandomSource() {
            return new FixedRandomSource();
        }
    }

    @Autowired
    MockMvcTester mvc;

    @Autowired
    FixedRandomSource random;

    @Autowired
    JdbcTemplate jdbc;

    @Autowired
    TrustSummaryService summaries;

    private final Instant now = Instant.now().truncatedTo(ChronoUnit.SECONDS);

    private long hostId;
    private long memberId;
    private long otherId;
    private Cookie host;
    private Cookie member;
    private Cookie other;
    private Cookie csrf;

    @BeforeEach
    void setUp() {
        cleanDatabase(jdbc);
        random.pick(0);
        host = login(2001L);
        member = login(2002L);
        other = login(2003L);
        hostId = userIdOf(2001L);
        memberId = userIdOf(2002L);
        otherId = userIdOf(2003L);
        onboard(hostId, "주최자");
        onboard(memberId, "참여자");
        onboard(otherId, "다른사람");
        csrf = mvc.get()
                .uri("/api/v1/me")
                .cookie(member)
                .exchange()
                .getResponse()
                .getCookie("XSRF-TOKEN");
    }

    @Nested
    @DisplayName("열린 시간 동안 참여·나가기")
    class OpenRoom {

        @Test
        @DisplayName("시작 뒤에도 끝나기 전이면 참여할 수 있고, 상세는 신청 마감을 끝나는 시각으로, 체크인 시각은 비운다")
        void joinsAfterStart() {
            long id = onlineStudy(now.minus(Duration.ofMinutes(30)), 120, 4);

            assertThat(join(id, member)).hasStatus(201);

            assertThat(detail(id, member)).hasStatusOk().bodyJson().satisfies(json -> {
                assertThat(json).extractingPath("$.myState").isEqualTo("MEMBER");
                assertThat(json).extractingPath("$.recruiting").isEqualTo(true);
                assertThat(json)
                        .extractingPath("$.joinClosesAt")
                        .isEqualTo(now.plus(Duration.ofMinutes(90)).toString());
                assertThat(json).extractingPath("$.checkinOpensAt").isNull();
                assertThat(json).extractingPath("$.meetingUrl").isEqualTo("https://discord.gg/room");
            });
        }

        @Test
        @DisplayName("끝나는 시각이 지나면 STUDY_NOT_RECRUITING")
        void closedAfterEnd() {
            long id = onlineStudy(now.minus(Duration.ofMinutes(130)), 120, 4);

            assertCode(join(id, member), 409, "STUDY_NOT_RECRUITING");
        }

        @Test
        @DisplayName("시작 뒤에 나가도 기록·감점이 없고, 다시 참여할 수 있다")
        void leavesAndRejoins() {
            long id = onlineStudy(now.minus(Duration.ofMinutes(30)), 120, 4);
            addMember(id, memberId);

            assertThat(leave(id, member)).hasStatusOk().bodyJson().isEqualTo("{}");
            assertThat(memberStatus(id, memberId)).isEqualTo("LEFT");
            assertThat(events(id, memberId)).isEmpty();

            assertThat(join(id, member)).hasStatus(201);
            assertThat(memberStatus(id, memberId)).isEqualTo("ACTIVE");
        }

        @Test
        @DisplayName("나가기 사전 조회는 감점이 없다고 알린다")
        void previewHasNoPenalty() {
            long id = onlineStudy(now.plus(Duration.ofMinutes(30)), 120, 4);
            addMember(id, memberId);

            assertThat(mvc.get()
                            .uri("/api/v1/studies/{id}/leave-preview", id)
                            .cookie(member)
                            .exchange())
                    .hasStatusOk()
                    .bodyJson()
                    .isEqualTo("{\"penaltyApplies\": false}");
        }

        @Test
        @DisplayName("주최자가 시작 뒤에 나가도 끝나기 전이면 참여자가 있어도 승계하지 않고 파투다. 감점이 없다 (PRD 4.13 v0.42)")
        void hostLeaveCancelsAfterStart() {
            long id = onlineStudy(now.minus(Duration.ofMinutes(30)), 120, 4);
            addMember(id, memberId);

            assertThat(leave(id, host)).hasStatusOk().bodyJson().isEqualTo("{\"outcome\": \"CANCELLED\"}");
            assertThat(jdbc.queryForMap("SELECT host_id, status, cancel_reason FROM study WHERE id = ?", id))
                    .containsEntry("host_id", hostId)
                    .containsEntry("status", "CANCELLED")
                    .containsEntry("cancel_reason", "HOST_LEFT");
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM host_transfer WHERE study_id = ?", Integer.class, id))
                    .isZero();
            assertThat(jdbc.queryForObject(
                            "SELECT COUNT(*) FROM host_penalty_event WHERE study_id = ?", Integer.class, id))
                    .isZero();
            assertThat(jdbc.queryForList(
                            "SELECT user_id FROM notification WHERE study_id = ? AND type = 'STUDY_CANCELLED'",
                            Long.class,
                            id))
                    .containsExactly(memberId);
        }

        @Test
        @DisplayName("시간을 정해 만든 비대면은 주최자가 시작 전에 나가도 파투다. 남은 참여자의 일정 알림을 지우고 채팅방을 닫는다 (PRD 4.13 v0.42)")
        void hostLeaveCancelsTimedRoom() {
            long id = createTimed(now.plus(Duration.ofDays(2)).truncatedTo(ChronoUnit.HOURS));
            assertThat(join(id, member)).hasStatus(201);
            assertThat(scheduledReminders(id, memberId)).isPositive();

            assertThat(mvc.get()
                            .uri("/api/v1/studies/{id}/leave-preview", id)
                            .cookie(host)
                            .exchange())
                    .hasStatusOk()
                    .bodyJson()
                    .isEqualTo("{\"hostOutcome\": \"CANCELLED\", \"penaltyApplies\": false}");
            assertThat(leave(id, host)).hasStatusOk().bodyJson().isEqualTo("{\"outcome\": \"CANCELLED\"}");

            assertThat(detail(id, member)).bodyJson().extractingPath("$.status").isEqualTo("CANCELLED");
            assertThat(scheduledReminders(id, memberId)).isZero();
            assertThat(jdbc.queryForObject("SELECT status FROM chat_room WHERE study_id = ?", String.class, id))
                    .isEqualTo("CLOSED");
            assertThat(jdbc.queryForObject(
                            "SELECT COUNT(*) FROM notification WHERE study_id = ? AND type = 'HOST_ASSIGNED'",
                            Integer.class,
                            id))
                    .isZero();
        }

        @Test
        @DisplayName("시작해 열려 있는 비대면은 목록에 나오고, 시작한 대면은 나오지 않는다")
        void listShowsOpenOnline() {
            long online = onlineStudy(now.minus(Duration.ofMinutes(30)), 120, 4);
            offlineStudy(now.minus(Duration.ofMinutes(30)));
            onlineStudy(now.minus(Duration.ofMinutes(130)), 120, 4);

            assertThat(mvc.get().uri("/api/v1/studies").exchange())
                    .hasStatusOk()
                    .bodyJson()
                    .extractingPath("$.items[*].id")
                    .asArray()
                    .containsExactly(Math.toIntExact(online));
        }
    }

    @Nested
    @DisplayName("체크인 없음")
    class NoCheckin {

        @Test
        @DisplayName("비대면의 체크인·코드 발급·체크인 현황은 422 CHECKIN_METHOD_NOT_ALLOWED")
        void rejectsCheckin() {
            long id = onlineStudy(now.plus(Duration.ofMinutes(5)), 120, 4);
            addMember(id, memberId);

            assertCode(
                    mvc.post()
                            .uri("/api/v1/studies/{id}/checkins/code", id)
                            .cookie(member, csrf)
                            .header("X-XSRF-TOKEN", csrf.getValue())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"code\": \"123456\"}")
                            .exchange(),
                    422,
                    "CHECKIN_METHOD_NOT_ALLOWED");
            assertCode(
                    mvc.put()
                            .uri("/api/v1/studies/{id}/checkin-code", id)
                            .cookie(host, csrf)
                            .header("X-XSRF-TOKEN", csrf.getValue())
                            .exchange(),
                    422,
                    "CHECKIN_METHOD_NOT_ALLOWED");
            assertCode(
                    mvc.get()
                            .uri("/api/v1/studies/{id}/attendance", id)
                            .cookie(member)
                            .exchange(),
                    422,
                    "CHECKIN_METHOD_NOT_ALLOWED");
        }
    }

    @Nested
    @DisplayName("주최자의 내보내기")
    class Kick {

        @Test
        @DisplayName("내보낸 사람은 KICKED 가 되고 알림을 받으며, 다시 참여·대기하면 403 KICKED_FROM_STUDY")
        void kicksMember() {
            long id = onlineStudy(now.minus(Duration.ofMinutes(30)), 120, 4);
            addMember(id, memberId);

            assertThat(kick(id, memberId, host)).hasStatus(204);

            assertThat(memberStatus(id, memberId)).isEqualTo("KICKED");
            assertThat(jdbc.queryForObject(
                            "SELECT COUNT(*) FROM notification WHERE user_id = ? AND type = 'KICKED'",
                            Integer.class,
                            memberId))
                    .isEqualTo(1);
            assertCode(join(id, member), 403, "KICKED_FROM_STUDY");
            assertThat(detail(id, member)).hasStatusOk().bodyJson().satisfies(json -> {
                assertThat(json).extractingPath("$.myState").isEqualTo("KICKED");
                assertThat(json).extractingPath("$.meetingUrl").isNull();
                assertThat(json).extractingPath("$.memberCount").isEqualTo(1);
            });
        }

        @Test
        @DisplayName("대면은 422 KICK_NOT_ALLOWED, 주최자가 아니면 403, 자기 자신은 400, 참여자가 아니면 404")
        void rejects() {
            long offline = offlineStudy(now.plus(Duration.ofHours(5)));
            addMember(offline, memberId);
            long online = onlineStudy(now.minus(Duration.ofMinutes(30)), 120, 4);
            addMember(online, memberId);

            assertCode(kick(offline, memberId, host), 422, "KICK_NOT_ALLOWED");
            assertCode(kick(online, hostId, member), 403, "FORBIDDEN");
            assertThat(kick(online, hostId, host)).hasStatus(400);
            assertCode(kick(online, otherId, host), 404, "NOT_FOUND");
            assertThat(memberStatus(offline, memberId)).isEqualTo("ACTIVE");
        }

        @Test
        @DisplayName("끝난 뒤에는 내보낼 수 없다 (STUDY_CLOSED)")
        void closedAfterEnd() {
            long id = onlineStudy(now.minus(Duration.ofMinutes(130)), 120, 4);
            addMember(id, memberId);

            assertCode(kick(id, memberId, host), 409, "STUDY_CLOSED");
        }

        @Test
        @DisplayName("내보내진 사람도 함께 참여했던 사람으로 보아 신고할 수 있다")
        void kickedCanBeReported() {
            long id = onlineStudy(now.minus(Duration.ofMinutes(30)), 120, 4);
            addMember(id, memberId);
            assertThat(kick(id, memberId, host)).hasStatus(204);

            assertThat(mvc.post()
                            .uri("/api/v1/reports")
                            .cookie(host, csrf)
                            .header("X-XSRF-TOKEN", csrf.getValue())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"targetType\": \"USER\", \"targetId\": %d, \"reason\": \"ABUSE\"}"
                                    .formatted(memberId))
                            .exchange())
                    .hasStatus(201);
        }
    }

    @Test
    @DisplayName("지난 비대면 판정은 EXCLUDED 로 덮이면 출석률에서 빠지고, 오래된 집계만 다시 계산한다")
    void excludedVerdictLeavesRate() {
        long online = onlineStudy(now.minus(Duration.ofDays(1)), 120, 4);
        jdbc.update(
                "INSERT INTO attendance_event (study_id, user_id, type, occurred_at) VALUES (?, ?, 'ATTENDED', ?)",
                online,
                memberId,
                utc(now.minus(Duration.ofDays(1))));
        summaries.refreshStale();
        assertThat(counted(memberId)).isEqualTo(1);

        jdbc.update(
                "INSERT INTO attendance_event (study_id, user_id, type, occurred_at) VALUES (?, ?, 'EXCLUDED', ?)",
                online,
                memberId,
                utc(Instant.now()));

        assertThat(summaries.refreshStale()).isEqualTo(1);
        assertThat(counted(memberId)).isZero();
        assertThat(summaries.refreshStale()).isZero();
        assertThat(mvc.get().uri("/api/v1/me/attendance").cookie(member).exchange())
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.items")
                .asArray()
                .isEmpty();
    }

    private int counted(long userId) {
        return jdbc.queryForObject("SELECT counted FROM user_trust_summary WHERE user_id = ?", Integer.class, userId);
    }

    private MvcTestResult join(long studyId, Cookie user) {
        return mvc.post()
                .uri("/api/v1/studies/{id}/members", studyId)
                .cookie(user, csrf)
                .header("X-XSRF-TOKEN", csrf.getValue())
                .exchange();
    }

    private MvcTestResult leave(long studyId, Cookie user) {
        return mvc.delete()
                .uri("/api/v1/studies/{id}/members/me", studyId)
                .cookie(user, csrf)
                .header("X-XSRF-TOKEN", csrf.getValue())
                .exchange();
    }

    private MvcTestResult kick(long studyId, long targetId, Cookie user) {
        return mvc.delete()
                .uri("/api/v1/studies/{id}/members/{userId}", studyId, targetId)
                .cookie(user, csrf)
                .header("X-XSRF-TOKEN", csrf.getValue())
                .exchange();
    }

    private MvcTestResult detail(long studyId, Cookie user) {
        return mvc.get().uri("/api/v1/studies/{id}", studyId).cookie(user).exchange();
    }

    private List<String> events(long studyId, long userId) {
        return jdbc.queryForList(
                "SELECT type FROM attendance_event WHERE study_id = ? AND user_id = ? ORDER BY id",
                String.class,
                studyId,
                userId);
    }

    private static void assertCode(MvcTestResult result, int status, String code) {
        assertThat(result).hasStatus(status).bodyJson().extractingPath("$.code").isEqualTo(code);
    }

    private static LocalDateTime utc(Instant instant) {
        return LocalDateTime.ofInstant(instant, ZoneOffset.UTC);
    }

    private Cookie login(long kakaoId) {
        return FakeSocialProvider.login(mvc, "kakao", kakaoUser(kakaoId, null)).getCookie("access_token");
    }

    private long userIdOf(long kakaoId) {
        return jdbc.queryForObject(
                "SELECT user_id FROM social_account WHERE provider_user_id = ?", Long.class, Long.toString(kakaoId));
    }

    private void onboard(long userId, String nickname) {
        jdbc.update(
                "UPDATE user SET nickname = ?, job_code = 'IT_BACKEND', region_codes = 'SEOUL' WHERE id = ?",
                nickname,
                userId);
    }

    private String memberStatus(long studyId, long userId) {
        return jdbc.queryForObject(
                "SELECT status FROM study_member WHERE study_id = ? AND user_id = ?", String.class, studyId, userId);
    }

    private long onlineStudy(Instant startAt, int durationMin, int capacity) {
        jdbc.update(
                """
                INSERT INTO study (host_id, kind, title, description, topic_code, meeting_url, meeting_service,
                    start_at, duration_min, session_date, capacity, min_attendance_rate, status, created_at, updated_at)
                VALUES (?, 'ONLINE', '온라인 모각코', '', 'DEVELOPMENT', 'https://discord.gg/room', 'DISCORD',
                    ?, ?, ?, ?, NULL, 'ACTIVE', ?, ?)
                """,
                hostId,
                utc(startAt),
                durationMin,
                startAt.atZone(TimeProvider.KOREA).toLocalDate(),
                capacity,
                utc(now),
                utc(now));
        long id = jdbc.queryForObject("SELECT MAX(id) FROM study", Long.class);
        addMember(id, hostId);
        return id;
    }

    private long offlineStudy(Instant startAt) {
        jdbc.update(
                """
                INSERT INTO study (host_id, kind, title, description, topic_code, district_code, place_name,
                    place_address, latitude, longitude, start_at, duration_min, session_date, capacity,
                    min_attendance_rate, status, created_at, updated_at)
                VALUES (?, 'OFFLINE', '모각코', '', 'DEVELOPMENT', 'SEOUL', '스터디 카페',
                    '경기 수원시 장안구', 37.300000, 127.010000, ?, 120, ?, 4, NULL, 'ACTIVE', ?, ?)
                """, hostId, utc(startAt), startAt.atZone(TimeProvider.KOREA).toLocalDate(), utc(now), utc(now));
        long id = jdbc.queryForObject("SELECT MAX(id) FROM study", Long.class);
        addMember(id, hostId);
        return id;
    }

    /** 시간을 정한 비대면을 개설 API 로 만든다 (PRD 4.15 v0.42). 채팅방과 주최자 몫의 일정 알림이 함께 생긴다. */
    private long createTimed(Instant startAt) {
        String body = """
                {"kind": "ONLINE", "alwaysOpen": false, "title": "온라인 모각코", "topicCode": "DEVELOPMENT",
                 "meetingUrl": "https://discord.gg/room", "startAt": "%s", "durationMin": 120, "capacity": 4}
                """.formatted(startAt);
        assertThat(mvc.post()
                        .uri("/api/v1/studies")
                        .cookie(host, csrf)
                        .header("X-XSRF-TOKEN", csrf.getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body)
                        .exchange())
                .hasStatus(201);
        return jdbc.queryForObject("SELECT MAX(id) FROM study", Long.class);
    }

    /** 아직 남아 있는 일정 알림(전날·1시간 전·시작 "지금 열렸어요") 수 */
    private int scheduledReminders(long studyId, long userId) {
        return jdbc.queryForObject("""
                SELECT COUNT(*) FROM notification WHERE study_id = ? AND user_id = ?
                    AND type IN ('CHECKIN_REMINDER_DAY', 'CHECKIN_REMINDER_HOUR', 'CHECKIN_OPEN', 'STUDY_OPENED')
                """, Integer.class, studyId, userId);
    }

    private void addMember(long studyId, long userId) {
        jdbc.update(
                "INSERT INTO study_member (study_id, user_id, status, joined_at) VALUES (?, ?, 'ACTIVE', ?)",
                studyId,
                userId,
                utc(now));
    }
}
