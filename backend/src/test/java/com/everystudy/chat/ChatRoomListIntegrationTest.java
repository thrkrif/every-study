package com.everystudy.chat;

import static com.everystudy.auth.FakeSocialProvider.kakaoUser;
import static org.assertj.core.api.Assertions.assertThat;

import com.everystudy.auth.FakeSocialProvider;
import com.everystudy.common.time.TimeProvider;
import com.everystudy.support.IntegrationTestSupport;
import jakarta.servlet.http.Cookie;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;

/** 채팅 목록 (PLAN T-106, API 6장 {@code GET /me/chat-rooms}). 스터디·방·메시지는 SQL 로 직접 넣는다. */
@Import(FakeSocialProvider.class)
class ChatRoomListIntegrationTest extends IntegrationTestSupport {

    private static final String LIST = "/api/v1/me/chat-rooms";

    @Autowired
    MockMvcTester mvc;

    @Autowired
    JdbcTemplate jdbc;

    private final Instant now = Instant.now().truncatedTo(ChronoUnit.SECONDS);

    private long meId;
    private long friendId;
    private long blockedId;
    private Cookie me;

    @BeforeEach
    void setUp() {
        cleanDatabase(jdbc);
        me = login(5001L);
        login(5002L);
        login(5003L);
        meId = userIdOf(5001L);
        friendId = userIdOf(5002L);
        blockedId = userIdOf(5003L);
        onboard(meId, "나");
        onboard(friendId, "친구");
        onboard(blockedId, "차단한사람");
    }

    @Test
    @DisplayName("열린 방만 최근 메시지 순으로, 메시지가 없는 방은 뒤에 시작이 빠른 순으로 준다 (닫힌 방·나간 방·남의 방 제외)")
    void orderAndFilter() {
        long older = study(friendId, 3);
        long newer = study(friendId, 5);
        long emptyLater = study(friendId, 4);
        long emptySooner = study(friendId, 2);
        long closed = study(friendId, 1);
        long left = study(friendId, 1);
        long others = study(friendId, 1);
        for (long id : new long[] {older, newer, emptyLater, emptySooner, closed}) {
            member(id, meId, "ACTIVE");
        }
        member(left, meId, "LEFT");
        // others 는 친구만 참여한 방이다 (study() 가 주최자를 참여자로 넣는다)
        message(roomOf(older), friendId, "TEXT", "먼저 온 말");
        message(roomOf(newer), friendId, "TEXT", "나중에 온 말");
        message(roomOf(closed), friendId, "TEXT", "닫힌 방");
        message(roomOf(left), friendId, "TEXT", "나간 방");
        jdbc.update("UPDATE chat_room SET status = 'CLOSED', closed_at = ? WHERE study_id = ?", utc(now), closed);

        assertThat(get(LIST, me))
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.items[*].studyId")
                .asArray()
                .containsExactly((int) newer, (int) older, (int) emptySooner, (int) emptyLater);
        assertThat(get(LIST, me)).bodyJson().satisfies(json -> {
            assertThat(json).extractingPath("$.items[0].title").isEqualTo("모각코 5");
            assertThat(json).extractingPath("$.items[0].kind").isEqualTo("OFFLINE");
            assertThat(json).extractingPath("$.items[0].lastMessage.content").isEqualTo("나중에 온 말");
            assertThat(json)
                    .extractingPath("$.items[0].lastMessage.senderNickname")
                    .isEqualTo("친구");
            assertThat(json).extractingPath("$.items[0].lastMessage.mine").isEqualTo(false);
            assertThat(json).extractingPath("$.items[2].lastMessage").isNull();
        });
    }

    @Test
    @DisplayName("방마다 읽지 않은 수(읽음 위치 뒤, 내 것·차단·삭제 제외, 시스템 포함)와 합계를 준다")
    void unreadCounts() {
        long a = study(friendId, 1);
        long b = study(friendId, 2);
        member(a, meId, "ACTIVE");
        member(b, meId, "ACTIVE");
        long roomA = roomOf(a);
        long roomB = roomOf(b);
        long read = message(roomA, friendId, "TEXT", "읽은 말");
        message(roomA, friendId, "TEXT", "안 읽은 말");
        message(roomA, null, "SYSTEM", "친구님이 입장했어요");
        message(roomA, meId, "TEXT", "내 말");
        message(roomA, blockedId, "TEXT", "차단한 사람 말");
        long deleted = message(roomA, friendId, "TEXT", "지워진 말");
        jdbc.update("UPDATE chat_message SET deleted_at = ? WHERE id = ?", utc(now), deleted);
        jdbc.update(
                "INSERT INTO chat_read_state (room_id, user_id, last_read_message_id) VALUES (?, ?, ?)",
                roomA,
                meId,
                read);
        jdbc.update(
                "INSERT INTO block (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)", meId, blockedId, utc(now));
        message(roomB, friendId, "TEXT", "다른 방");

        assertThat(get(LIST, me)).bodyJson().satisfies(json -> {
            // roomA 의 마지막은 지워진 메시지이고, roomB 가 더 최근이다
            assertThat(json).extractingPath("$.items[0].studyId").isEqualTo((int) b);
            assertThat(json).extractingPath("$.items[0].unreadCount").isEqualTo(1);
            assertThat(json).extractingPath("$.items[1].unreadCount").isEqualTo(2);
            assertThat(json).extractingPath("$.items[1].lastMessage.deleted").isEqualTo(true);
            assertThat(json).extractingPath("$.items[1].lastMessage.content").isNull();
            assertThat(json).extractingPath("$.totalUnread").isEqualTo(3);
        });
    }

    @Test
    @DisplayName("마지막 메시지가 차단한 사람의 것이면 hidden, 내 것이면 mine, 시스템 메시지는 보낸 사람이 없다")
    void lastMessageFlags() {
        long blockedRoomStudy = study(friendId, 1);
        long mineStudy = study(friendId, 2);
        long systemStudy = study(friendId, 3);
        for (long id : new long[] {blockedRoomStudy, mineStudy, systemStudy}) {
            member(id, meId, "ACTIVE");
        }
        jdbc.update(
                "INSERT INTO block (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)", meId, blockedId, utc(now));
        message(roomOf(systemStudy), null, "SYSTEM", "친구님이 입장했어요");
        message(roomOf(mineStudy), meId, "TEXT", "내가 보낸 말");
        message(roomOf(blockedRoomStudy), blockedId, "TEXT", "차단한 사람 말");

        assertThat(get(LIST, me)).bodyJson().satisfies(json -> {
            assertThat(json).extractingPath("$.items[0].lastMessage.hidden").isEqualTo(true);
            assertThat(json).extractingPath("$.items[0].lastMessage.content").isNull();
            assertThat(json).extractingPath("$.items[1].lastMessage.mine").isEqualTo(true);
            assertThat(json).extractingPath("$.items[1].lastMessage.content").isEqualTo("내가 보낸 말");
            assertThat(json).extractingPath("$.items[2].lastMessage.kind").isEqualTo("SYSTEM");
            assertThat(json)
                    .extractingPath("$.items[2].lastMessage.senderNickname")
                    .isNull();
        });
    }

    @Test
    @DisplayName("방이 없으면 빈 목록과 합계 0, 로그인하지 않으면 401")
    void emptyAndUnauthenticated() {
        assertThat(get(LIST, me)).hasStatusOk().bodyJson().satisfies(json -> {
            assertThat(json).extractingPath("$.totalUnread").isEqualTo(0);
            assertThat(json).extractingPath("$.items").asArray().isEmpty();
        });
        assertThat(mvc.get().uri(LIST).exchange()).hasStatus(401);
    }

    private MvcTestResult get(String uri, Cookie user) {
        return mvc.get().uri(uri).cookie(user).exchange();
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

    /** {@code days} 일 뒤에 시작하는 스터디와 열린 방. 제목은 "모각코 {days}". 주최자는 참여자로 넣는다. */
    private long study(long hostId, int days) {
        Instant startAt = now.plus(Duration.ofDays(days));
        jdbc.update(
                """
                INSERT INTO study (host_id, kind, title, description, topic_code, district_code, place_name,
                    place_address, latitude, longitude, start_at, duration_min, session_date, capacity,
                    min_attendance_rate, status, created_at, updated_at)
                VALUES (?, 'OFFLINE', ?, '', 'DEVELOPMENT', 'SEOUL', '스터디 카페',
                    '경기 수원시 장안구', 37.300000, 127.010000, ?, 120, ?, 6, NULL, 'ACTIVE', ?, ?)
                """,
                hostId,
                "모각코 " + days,
                utc(startAt),
                startAt.atZone(TimeProvider.KOREA).toLocalDate(),
                utc(now),
                utc(now));
        long id = jdbc.queryForObject("SELECT MAX(id) FROM study", Long.class);
        jdbc.update("INSERT INTO chat_room (study_id, status, created_at) VALUES (?, 'OPEN', ?)", id, utc(now));
        member(id, hostId, "ACTIVE");
        return id;
    }

    private long roomOf(long studyId) {
        return jdbc.queryForObject("SELECT id FROM chat_room WHERE study_id = ?", Long.class, studyId);
    }

    private void member(long studyId, long userId, String status) {
        jdbc.update(
                "INSERT INTO study_member (study_id, user_id, status, joined_at) VALUES (?, ?, ?, ?)",
                studyId,
                userId,
                status,
                utc(now));
    }

    private long message(long roomId, Long senderId, String kind, String content) {
        jdbc.update(
                "INSERT INTO chat_message (room_id, sender_id, kind, content, created_at) VALUES (?, ?, ?, ?, ?)",
                roomId,
                senderId,
                kind,
                content,
                utc(now));
        return jdbc.queryForObject("SELECT MAX(id) FROM chat_message", Long.class);
    }
}
