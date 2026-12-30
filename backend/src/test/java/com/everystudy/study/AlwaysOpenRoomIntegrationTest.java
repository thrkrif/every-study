package com.everystudy.study;

import static com.everystudy.auth.FakeSocialProvider.kakaoUser;
import static org.assertj.core.api.Assertions.assertThat;

import com.everystudy.auth.FakeSocialProvider;
import com.everystudy.chat.service.ChatPurgeService;
import com.everystudy.common.time.TimeProvider;
import com.everystudy.support.IntegrationTestSupport;
import jakarta.servlet.http.Cookie;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;

/**
 * 비대면 상시 공부방 (PRD 4.15 v0.40, PLAN T-136, API 4장). 날짜·정원 없이 닫힐 때까지 열려 있고, 인원 대신 최근 입장 인원을
 * 보이며, 링크는 언제든 바꾸고, 주최자가 닫을 수 있다(주최자가 나가거나 탈퇴해도 닫힌다, v0.41). 열린 채팅방의 오래된 메시지는
 * 지운다. 공부방은 API 로 만든다.
 */
@Import(FakeSocialProvider.class)
class AlwaysOpenRoomIntegrationTest extends IntegrationTestSupport {

    private static final String STUDIES = "/api/v1/studies";

    @Autowired
    MockMvcTester mvc;

    @Autowired
    JdbcTemplate jdbc;

    @Autowired
    ChatPurgeService purge;

    private final Instant now = Instant.now().truncatedTo(ChronoUnit.SECONDS);

    private long hostId;
    private long memberId;
    private Cookie host;
    private Cookie member;
    private Cookie other;
    private Cookie csrf;

    @BeforeEach
    void setUp() {
        cleanDatabase(jdbc);
        host = login(3001L);
        member = login(3002L);
        other = login(3003L);
        hostId = userIdOf(3001L);
        memberId = userIdOf(3002L);
        onboard(hostId, "주최자");
        onboard(memberId, "참여자");
        onboard(userIdOf(3003L), "다른사람");
        csrf = mvc.get()
                .uri("/api/v1/me")
                .cookie(member)
                .exchange()
                .getResponse()
                .getCookie("XSRF-TOKEN");
    }

    @Nested
    @DisplayName("만들기와 조회")
    class CreateAndRead {

        @Test
        @DisplayName("비대면은 일정·정원을 보내도 쓰지 않고, 연 시각을 시작 시각으로 둔 상시 공부방이 된다")
        void createsAlwaysOpenRoom() {
            long id =
                    createRoom("모각코", "{\"startAt\": \"2030-01-01T10:00:00Z\", \"durationMin\": 60, \"capacity\": 4,");

            Map<String, Object> row = jdbc.queryForMap(
                    "SELECT duration_min, capacity, start_at, session_date FROM study WHERE id = ?", id);
            assertThat(row).containsEntry("duration_min", null).containsEntry("capacity", null);
            LocalDateTime startAt = (LocalDateTime) row.get("start_at");
            assertThat(startAt.toInstant(ZoneOffset.UTC)).isBetween(now.minusSeconds(5), Instant.now());
            assertThat(chatRoomStatus(id)).isEqualTo("OPEN");
            // 일정 알림이 없다 (PRD 4.5·4.15)
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM notification WHERE study_id = ?", Integer.class, id))
                    .isZero();

            assertThat(detail(id, host)).hasStatusOk().bodyJson().satisfies(json -> {
                assertThat(json).extractingPath("$.alwaysOpen").isEqualTo(true);
                assertThat(json).extractingPath("$.durationMin").isNull();
                assertThat(json).extractingPath("$.capacity").isNull();
                assertThat(json).extractingPath("$.joinClosesAt").isNull();
                assertThat(json).extractingPath("$.recruiting").isEqualTo(true);
                assertThat(json).extractingPath("$.recentEntrantCount").isEqualTo(0);
                assertThat(json).extractingPath("$.scheduleEditable").isEqualTo(false);
                assertThat(json).extractingPath("$.myState").isEqualTo("HOST");
            });
        }

        @Test
        @DisplayName("날짜 목록에는 없고 상시 공부방 목록에 최근 입장 인원이 많은 순, 같으면 새로 연 순으로 나온다")
        void listedSeparately() {
            long quiet = createRoom("조용한 방", "{");
            long busy = createRoom("붐비는 방", "{");
            long newer = createRoom("새 방", "{");
            assertThat(join(busy, member)).hasStatus(201);
            entered(busy, hostId, now.minus(Duration.ofHours(23)));
            entered(busy, memberId, now.minus(Duration.ofHours(1)));
            // 하루(24시간)보다 오래된 입장은 세지 않는다 (PRD 4.15 v0.47)
            entered(quiet, hostId, now.minus(Duration.ofHours(25)));

            assertThat(mvc.get().uri(STUDIES).exchange())
                    .hasStatusOk()
                    .bodyJson()
                    .extractingPath("$.items")
                    .asArray()
                    .isEmpty();
            MvcTestResult list = mvc.get().uri(STUDIES + "/always-open").exchange();
            assertThat(list).hasStatusOk().bodyJson().satisfies(json -> {
                assertThat(json).extractingPath("$[*].id").asArray().containsExactly(ints(busy, newer, quiet));
                assertThat(json).extractingPath("$[0].recentEntrantCount").isEqualTo(2);
                assertThat(json).extractingPath("$[0].memberCount").isEqualTo(2);
                assertThat(json).extractingPath("$[0].alwaysOpen").isEqualTo(true);
                assertThat(json).extractingPath("$[0].capacity").isNull();
                assertThat(json).extractingPath("$[2].recentEntrantCount").isEqualTo(0);
            });
        }

        @Test
        @DisplayName("상시 공부방 목록은 주제 필터를 따르고, 닫힌 방은 빠진다")
        void listFilters() {
            long dev = createRoom("개발 방", "{");
            long closed = createRoom("닫힌 방", "{");
            jdbc.update("UPDATE study SET status = 'ENDED' WHERE id = ?", closed);

            assertThat(mvc.get()
                            .uri(STUDIES + "/always-open")
                            .param("topicCode", "DEVELOPMENT")
                            .exchange())
                    .bodyJson()
                    .extractingPath("$[*].id")
                    .asArray()
                    .containsExactly(ints(dev));
            assertThat(mvc.get()
                            .uri(STUDIES + "/always-open")
                            .param("topicCode", "LANGUAGE")
                            .exchange())
                    .bodyJson()
                    .extractingPath("$")
                    .asArray()
                    .isEmpty();
        }

        @Test
        @DisplayName("내 스터디에서는 닫힐 때까지 다가오는 목록에 있다")
        void upcomingInMyStudies() {
            long id = createRoom("모각코", "{");

            assertThat(mvc.get().uri("/api/v1/me/studies").cookie(host).exchange())
                    .hasStatusOk()
                    .bodyJson()
                    .satisfies(json -> {
                        assertThat(json)
                                .extractingPath("$.items[*].id")
                                .asArray()
                                .containsExactly(ints(id));
                        assertThat(json).extractingPath("$.items[0].alwaysOpen").isEqualTo(true);
                    });
        }
    }

    @Nested
    @DisplayName("참여와 회의방 입장")
    class JoinAndEnter {

        @Test
        @DisplayName("정원이 없어 몇 명이든 참여할 수 있고 대기는 없다")
        void noCapacity() {
            long id = createRoom("모각코", "{");
            for (int i = 0; i < 12; i++) {
                login(3100L + i);
                long userId = userIdOf(3100L + i);
                onboard(userId, "사람" + i);
                jdbc.update(
                        "INSERT INTO study_member (study_id, user_id, status, joined_at) VALUES (?, ?, 'ACTIVE', ?)",
                        id,
                        userId,
                        utc(now));
            }

            assertThat(join(id, member)).hasStatus(201);
            assertCode(
                    mvc.post()
                            .uri(STUDIES + "/{id}/waiting", id)
                            .cookie(other, csrf)
                            .header("X-XSRF-TOKEN", csrf.getValue())
                            .exchange(),
                    409,
                    "STUDY_NOT_FULL");
        }

        @Test
        @DisplayName("회의방 들어가기를 누르면 마지막 입장 시각을 남기고 최근 입장 인원에 든다. 참여자가 아니면 403")
        void recordsEntry() {
            long id = createRoom("모각코", "{");
            assertThat(join(id, member)).hasStatus(201);

            assertThat(post(STUDIES + "/{id}/meeting-entries", id, member)).hasStatus(204);
            assertThat(jdbc.queryForObject(
                            "SELECT last_entered_at FROM study_member WHERE study_id = ? AND user_id = ?",
                            LocalDateTime.class,
                            id,
                            memberId))
                    .isNotNull();
            assertThat(detail(id, member))
                    .bodyJson()
                    .extractingPath("$.recentEntrantCount")
                    .isEqualTo(1);

            assertCode(post(STUDIES + "/{id}/meeting-entries", id, other), 403, "FORBIDDEN");
        }

        @Test
        @DisplayName("나간 사람은 최근 입장 인원에서 빠진다")
        void leftMemberNotCounted() {
            long id = createRoom("모각코", "{");
            assertThat(join(id, member)).hasStatus(201);
            entered(id, memberId, now.minus(Duration.ofHours(1)));

            assertThat(mvc.delete()
                            .uri(STUDIES + "/{id}/members/me", id)
                            .cookie(member, csrf)
                            .header("X-XSRF-TOKEN", csrf.getValue())
                            .exchange())
                    .hasStatusOk();

            assertThat(detail(id, host))
                    .bodyJson()
                    .extractingPath("$.recentEntrantCount")
                    .isEqualTo(0);
        }
    }

    @Nested
    @DisplayName("주최자의 관리")
    class HostManagement {

        @Test
        @DisplayName("참여자가 있어도 링크를 바꿀 수 있고, 채팅방에 링크가 바뀌었다고 남긴다(링크는 남기지 않는다)")
        void changesLinkAnytime() {
            long id = createRoom("모각코", "{");
            assertThat(join(id, member)).hasStatus(201);

            assertThat(patch(id, "{\"meetingUrl\": \"https://zep.us/play/room2\"}"))
                    .hasStatusOk()
                    .bodyJson()
                    .satisfies(json -> {
                        assertThat(json).extractingPath("$.meetingUrl").isEqualTo("https://zep.us/play/room2");
                        assertThat(json).extractingPath("$.meetingService").isEqualTo("ZEP");
                    });
            List<String> system = jdbc.queryForList(
                    "SELECT m.content FROM chat_message m JOIN chat_room r ON r.id = m.room_id"
                            + " WHERE r.study_id = ? AND m.kind = 'SYSTEM' ORDER BY m.id",
                    String.class,
                    id);
            assertThat(system.getLast()).startsWith("회의 링크가 바뀌었어요").doesNotContain("zep.us");
        }

        @Test
        @DisplayName("일정과 정원은 고칠 수 없다")
        void noScheduleOrCapacity() {
            long id = createRoom("모각코", "{");

            assertThat(patch(id, "{\"durationMin\": 60}"))
                    .hasStatus(400)
                    .bodyJson()
                    .extractingPath("$.errors[*].field")
                    .asArray()
                    .containsExactly("startAt");
            assertThat(mvc.put()
                            .uri(STUDIES + "/{id}/capacity", id)
                            .cookie(host, csrf)
                            .header("X-XSRF-TOKEN", csrf.getValue())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"capacity\": 8}")
                            .exchange())
                    .hasStatus(400)
                    .bodyJson()
                    .extractingPath("$.errors[*].field")
                    .asArray()
                    .containsExactly("capacity");
        }

        @Test
        @DisplayName("주최자는 참여자가 있어도 닫을 수 있다. 종료가 되고, 참여자에게 알리고, 채팅방이 닫힌다")
        void hostCloses() {
            long id = createRoom("모각코", "{");
            assertThat(join(id, member)).hasStatus(201);

            assertCode(post(STUDIES + "/{id}/close", id, member), 403, "FORBIDDEN");
            assertThat(post(STUDIES + "/{id}/close", id, host))
                    .hasStatusOk()
                    .bodyJson()
                    .extractingPath("$.status")
                    .isEqualTo("ENDED");

            assertThat(chatRoomStatus(id)).isEqualTo("CLOSED");
            assertThat(jdbc.queryForList(
                            "SELECT user_id FROM notification WHERE study_id = ? AND type = 'STUDY_CANCELLED'",
                            Long.class,
                            id))
                    .containsExactly(memberId);
            assertCode(post(STUDIES + "/{id}/close", id, host), 409, "STUDY_CLOSED");
            assertCode(join(id, other), 409, "STUDY_NOT_RECRUITING");
        }

        @Test
        @DisplayName("주최자가 나가면 승계하지 않고 닫기와 똑같이 공부방이 닫힌다. 사전 조회도 CLOSED 다")
        void hostLeaveCloses() {
            long id = createRoom("모각코", "{");
            assertThat(join(id, member)).hasStatus(201);

            assertThat(mvc.get()
                            .uri(STUDIES + "/{id}/leave-preview", id)
                            .cookie(host)
                            .exchange())
                    .hasStatusOk()
                    .bodyJson()
                    .isEqualTo("{\"hostOutcome\": \"CLOSED\", \"penaltyApplies\": false}");
            assertThat(leaveAs(id, host)).hasStatusOk().bodyJson().isEqualTo("{\"outcome\": \"CLOSED\"}");

            assertThat(detail(id, member)).bodyJson().extractingPath("$.status").isEqualTo("ENDED");
            assertThat(jdbc.queryForObject("SELECT host_id FROM study WHERE id = ?", Long.class, id))
                    .isEqualTo(hostId);
            assertThat(chatRoomStatus(id)).isEqualTo("CLOSED");
            assertThat(jdbc.queryForList(
                            "SELECT user_id FROM notification WHERE study_id = ? AND type = 'STUDY_CANCELLED'",
                            Long.class,
                            id))
                    .containsExactly(memberId);
            assertThat(jdbc.queryForObject(
                            "SELECT COUNT(*) FROM notification WHERE study_id = ? AND type = 'HOST_ASSIGNED'",
                            Integer.class,
                            id))
                    .isZero();
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM host_transfer WHERE study_id = ?", Integer.class, id))
                    .isZero();
        }

        @Test
        @DisplayName("주최자가 탈퇴해도 승계하지 않고 공부방이 닫힌다")
        void hostWithdrawalCloses() {
            long id = createRoom("모각코", "{");
            assertThat(join(id, member)).hasStatus(201);

            assertThat(mvc.delete()
                            .uri("/api/v1/me")
                            .cookie(host, csrf)
                            .header("X-XSRF-TOKEN", csrf.getValue())
                            .exchange())
                    .hasStatus(204);

            assertThat(jdbc.queryForObject("SELECT status FROM study WHERE id = ?", String.class, id))
                    .isEqualTo("ENDED");
            assertThat(jdbc.queryForObject("SELECT host_id FROM study WHERE id = ?", Long.class, id))
                    .isEqualTo(hostId);
            assertThat(chatRoomStatus(id)).isEqualTo("CLOSED");
        }

        @Test
        @DisplayName("주최자는 끝나는 시각 없이 언제든 참여자를 내보낼 수 있다")
        void kicksAnytime() {
            long id = createRoom("모각코", "{");
            assertThat(join(id, member)).hasStatus(201);
            jdbc.update(
                    "UPDATE study SET start_at = ?, session_date = ? WHERE id = ?",
                    utc(now.minus(Duration.ofDays(30))),
                    now.minus(Duration.ofDays(30)).atZone(TimeProvider.KOREA).toLocalDate(),
                    id);

            assertThat(mvc.delete()
                            .uri(STUDIES + "/{id}/members/{userId}", id, memberId)
                            .cookie(host, csrf)
                            .header("X-XSRF-TOKEN", csrf.getValue())
                            .exchange())
                    .hasStatus(204);
        }

        @Test
        @DisplayName("대면 스터디는 닫기로 닫을 수 없다")
        void offlineCannotBeClosed() {
            long id = createOffline();

            assertCode(post(STUDIES + "/{id}/close", id, host), 403, "FORBIDDEN");
        }
    }

    @Test
    @DisplayName("열린 상시 공부방의 채팅은 보낸 지 7일 지난 메시지만 지우고, 대면 스터디의 열린 방은 그대로 둔다")
    void trimsOldMessages() {
        long room = createRoom("모각코", "{");
        long offline = createOffline();
        long oldMessage = message(room, now.minus(Duration.ofDays(8)));
        long recentMessage = message(room, now.minus(Duration.ofDays(6)));
        long offlineOld = message(offline, now.minus(Duration.ofDays(8)));

        assertThat(purge.trimAlwaysOpenRooms()).isEqualTo(1);

        List<Long> left = jdbc.queryForList("SELECT id FROM chat_message ORDER BY id", Long.class);
        assertThat(left).doesNotContain(oldMessage).contains(recentMessage, offlineOld);
        assertThat(purge.trimAlwaysOpenRooms()).isZero();
    }

    private long createRoom(String title, String prefix) {
        String body = prefix + """
                "kind": "ONLINE", "title": "%s", "topicCode": "DEVELOPMENT", "meetingUrl": "https://discord.gg/room"}
                """.formatted(title);
        MvcTestResult result = mvc.post()
                .uri(STUDIES)
                .cookie(host, csrf)
                .header("X-XSRF-TOKEN", csrf.getValue())
                .contentType(MediaType.APPLICATION_JSON)
                .content(body)
                .exchange();
        assertThat(result).hasStatus(201);
        return jdbc.queryForObject("SELECT MAX(id) FROM study", Long.class);
    }

    private long createOffline() {
        Instant start = now.plus(Duration.ofDays(2)).truncatedTo(ChronoUnit.HOURS);
        String body = """
                {"title": "토익 스터디", "topicCode": "LANGUAGE",
                 "place": {"name": "스터디 카페", "address": "경기 수원시 장안구", "latitude": 37.3, "longitude": 127.01},
                 "startAt": "%s", "durationMin": 60, "capacity": 4}
                """.formatted(start);
        assertThat(mvc.post()
                        .uri(STUDIES)
                        .cookie(host, csrf)
                        .header("X-XSRF-TOKEN", csrf.getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body)
                        .exchange())
                .hasStatus(201);
        return jdbc.queryForObject("SELECT MAX(id) FROM study", Long.class);
    }

    private long message(long studyId, Instant createdAt) {
        jdbc.update(
                "INSERT INTO chat_message (room_id, sender_id, kind, content, created_at)"
                        + " SELECT id, ?, 'TEXT', '안녕하세요', ? FROM chat_room WHERE study_id = ?",
                hostId,
                utc(createdAt),
                studyId);
        return jdbc.queryForObject("SELECT MAX(id) FROM chat_message", Long.class);
    }

    private void entered(long studyId, long userId, Instant at) {
        jdbc.update(
                "UPDATE study_member SET last_entered_at = ? WHERE study_id = ? AND user_id = ?",
                utc(at),
                studyId,
                userId);
    }

    private String chatRoomStatus(long studyId) {
        return jdbc.queryForObject("SELECT status FROM chat_room WHERE study_id = ?", String.class, studyId);
    }

    private MvcTestResult join(long studyId, Cookie user) {
        return post(STUDIES + "/{id}/members", studyId, user);
    }

    private MvcTestResult leaveAs(long studyId, Cookie user) {
        return mvc.delete()
                .uri(STUDIES + "/{id}/members/me", studyId)
                .cookie(user, csrf)
                .header("X-XSRF-TOKEN", csrf.getValue())
                .exchange();
    }

    private MvcTestResult post(String uri, long studyId, Cookie user) {
        return mvc.post()
                .uri(uri, studyId)
                .cookie(user, csrf)
                .header("X-XSRF-TOKEN", csrf.getValue())
                .exchange();
    }

    private MvcTestResult patch(long studyId, String body) {
        return mvc.patch()
                .uri(STUDIES + "/{id}", studyId)
                .cookie(host, csrf)
                .header("X-XSRF-TOKEN", csrf.getValue())
                .contentType(MediaType.APPLICATION_JSON)
                .content(body)
                .exchange();
    }

    private MvcTestResult detail(long studyId, Cookie user) {
        return mvc.get().uri(STUDIES + "/{id}", studyId).cookie(user).exchange();
    }

    /** JSON 숫자는 Integer 로 읽힌다. */
    private static Object[] ints(long... ids) {
        return java.util.Arrays.stream(ids).mapToObj(Math::toIntExact).toArray();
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
}
