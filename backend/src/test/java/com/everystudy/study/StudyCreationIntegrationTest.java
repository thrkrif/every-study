package com.everystudy.study;

import static com.everystudy.auth.FakeSocialProvider.kakaoUser;
import static org.assertj.core.api.Assertions.assertThat;

import com.everystudy.auth.FakeSocialProvider;
import com.everystudy.common.time.TimeProvider;
import com.everystudy.study.event.StudyCreated;
import com.everystudy.support.IntegrationTestSupport;
import jakarta.servlet.http.Cookie;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.event.EventListener;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;

/** 스터디 개설 (PLAN T-008, API 4장). 개설·주최자 참여·채팅방 생성이 한 트랜잭션인지 실제 DB 로 본다. */
@Import({FakeSocialProvider.class, StudyCreationIntegrationTest.FailAfterCreationConfig.class})
class StudyCreationIntegrationTest extends IntegrationTestSupport {

    private static final String STUDIES = "/api/v1/studies";

    /** 켜면 개설 이벤트를 받은 뒤(채팅방이 만들어진 뒤) 예외를 던져 트랜잭션을 실패시킨다. */
    static final AtomicBoolean FAIL_AFTER_CREATION = new AtomicBoolean();
    /** 실패시키기 직전에 본 채팅방 수. 채팅방이 실제로 만들어진 뒤 롤백됐는지 확인한다. */
    static final AtomicInteger CHAT_ROOMS_SEEN_BEFORE_FAILURE = new AtomicInteger(-1);

    @TestConfiguration(proxyBeanMethods = false)
    static class FailAfterCreationConfig {

        @Bean
        FailingListener failingListener(JdbcTemplate jdbc) {
            return new FailingListener(jdbc);
        }
    }

    static class FailingListener {

        private final JdbcTemplate jdbc;

        FailingListener(JdbcTemplate jdbc) {
            this.jdbc = jdbc;
        }

        @EventListener
        @Order(Ordered.LOWEST_PRECEDENCE)
        void failAfterChatRoomCreated(StudyCreated event) {
            if (FAIL_AFTER_CREATION.get()) {
                CHAT_ROOMS_SEEN_BEFORE_FAILURE.set(
                        jdbc.queryForObject("SELECT COUNT(*) FROM chat_room", Integer.class));
                throw new IllegalStateException("테스트: 개설 직후 실패");
            }
        }
    }

    @Autowired
    MockMvcTester mvc;

    @Autowired
    JdbcTemplate jdbc;

    private Cookie access;
    private Cookie csrf;

    @BeforeEach
    void loginAsOnboardedUser() {
        cleanDatabase(jdbc);
        FAIL_AFTER_CREATION.set(false);
        CHAT_ROOMS_SEEN_BEFORE_FAILURE.set(-1);
        access = FakeSocialProvider.login(mvc, "kakao", kakaoUser(1001L, null)).getCookie("access_token");
        csrf = mvc.get()
                .uri("/api/v1/me")
                .cookie(access)
                .exchange()
                .getResponse()
                .getCookie("XSRF-TOKEN");
        jdbc.update("UPDATE user SET nickname = '주최자', job_code = 'IT', region_codes = 'SEOUL'");
    }

    @AfterEach
    void resetFailure() {
        FAIL_AFTER_CREATION.set(false);
    }

    @Test
    @DisplayName("개설하면 201 과 주소를 주고, 스터디·희망 직군·주최자 참여·채팅방이 함께 만들어진다")
    void createsStudyWithHostMemberAndChatRoom() {
        ZonedDateTime start = kstAt(2, LocalTime.of(19, 30));

        MvcTestResult result = create(body(start, 120, "[\"IT\", \"PUBLIC\"]"));

        assertThat(result).hasStatus(201);
        long id = jdbc.queryForObject("SELECT id FROM study", Long.class);
        assertThat(result.getResponse().getHeader("Location")).isEqualTo("/api/v1/studies/" + id);
        assertThat(result).bodyJson().extractingPath("$.id").isEqualTo((int) id);

        Map<String, Object> study = jdbc.queryForMap(
                "SELECT host_id, kind, title, district_code, status, capacity, duration_min, session_date, "
                        + "min_attendance_rate, latitude FROM study");
        assertThat(study)
                .containsEntry("host_id", userId())
                .containsEntry("kind", "OFFLINE")
                // 권역은 요청의 districtCode(예전 필드, 무시)가 아니라 장소 주소(경기 수원시)로 정한다
                .containsEntry("district_code", "GYEONGGI_SOUTH")
                .containsEntry("title", "모각코")
                .containsEntry("status", "ACTIVE")
                .containsEntry("min_attendance_rate", 70);
        assertThat(((Number) study.get("capacity")).intValue()).isEqualTo(4);
        assertThat(((Number) study.get("duration_min")).intValue()).isEqualTo(120);
        assertThat(study.get("session_date").toString())
                .isEqualTo(start.toLocalDate().toString());
        assertThat(study.get("latitude").toString()).isEqualTo("37.300000");
        assertThat(jdbc.queryForList("SELECT job_code FROM study_target_job ORDER BY job_code", String.class))
                .containsExactly("IT", "PUBLIC");
        assertThat(jdbc.queryForMap("SELECT study_id, user_id, status FROM study_member"))
                .containsEntry("study_id", id)
                .containsEntry("user_id", userId())
                .containsEntry("status", "ACTIVE");
        assertThat(jdbc.queryForMap("SELECT study_id, status FROM chat_room"))
                .containsEntry("study_id", id)
                .containsEntry("status", "OPEN");
    }

    @Test
    @DisplayName("비대면은 장소 없이 회의 링크로 만들고, 링크 호스트로 회의 서비스를 정해 저장한다. 권역은 없다")
    void createsOnlineStudy() {
        String online = body(kstAt(2, LocalTime.of(20, 0)), 60, "[]")
                .replace(
                        "\"place\": {\"name\": \"스터디 카페\", \"address\": \"경기 수원시 장안구\", \"latitude\": 37.3, \"longitude\": 127.0100004},",
                        "\"kind\": \"ONLINE\", \"meetingUrl\": \" https://zep.us/play/abc123 \",")
                .replace("\"minAttendanceRate\": 70", "\"minAttendanceRate\": null");

        assertThat(create(online)).hasStatus(201);

        assertThat(jdbc.queryForMap(
                        "SELECT kind, district_code, place_name, latitude, meeting_url, meeting_service FROM study"))
                .containsEntry("kind", "ONLINE")
                .containsEntry("district_code", null)
                .containsEntry("place_name", null)
                .containsEntry("latitude", null)
                .containsEntry("meeting_url", "https://zep.us/play/abc123")
                .containsEntry("meeting_service", "ZEP");
    }

    @Test
    @DisplayName("더 받지 않는 줌·구글 미트 링크로는 비대면을 만들 수 없다 (PRD 4.2 v0.37·v0.43)")
    void retiredMeetingServicesAreRejected() {
        String base = body(kstAt(2, LocalTime.of(20, 0)), 60, "[]")
                .replace("\"minAttendanceRate\": 70", "\"minAttendanceRate\": null");
        for (String link : List.of("https://us02web.zoom.us/j/123", "https://meet.google.com/abc-defg-hij")) {
            String online = base.replace(
                    "\"place\": {\"name\": \"스터디 카페\", \"address\": \"경기 수원시 장안구\", \"latitude\": 37.3, \"longitude\": 127.0100004},",
                    "\"kind\": \"ONLINE\", \"meetingUrl\": \"" + link + "\",");

            assertThat(create(online))
                    .hasStatus(400)
                    .bodyJson()
                    .extractingPath("$.errors[*].field")
                    .asArray()
                    .containsExactly("meetingUrl");
        }
        assertThat(count("study")).isZero();
    }

    @Test
    @DisplayName("비대면에 받지 않는 링크·장소를 넣거나, 대면에 회의 링크를 넣으면 400 이고 아무것도 만들지 않는다")
    void rejectsMismatchedVenue() {
        String base = body(kstAt(2, LocalTime.of(20, 0)), 60, "[]");
        String onlineBase = base.replace("\"minAttendanceRate\": 70", "\"minAttendanceRate\": null");
        String onlineWithPlace = onlineBase.replace(
                "\"title\":", "\"kind\": \"ONLINE\", \"meetingUrl\": \"https://discord.gg/x\", \"title\":");
        String onlineBadLink = onlineBase
                .replace(
                        "\"place\": {\"name\": \"스터디 카페\", \"address\": \"경기 수원시 장안구\", \"latitude\": 37.3, \"longitude\": 127.0100004},",
                        "")
                .replace("\"title\":", "\"kind\": \"ONLINE\", \"meetingUrl\": \"http://discord.gg/x\", \"title\":");
        String offlineWithLink = base.replace("\"title\":", "\"meetingUrl\": \"https://discord.gg/x\", \"title\":");

        assertThat(create(onlineWithPlace))
                .hasStatus(400)
                .bodyJson()
                .extractingPath("$.errors[*].field")
                .asArray()
                .containsExactly("place");
        assertThat(create(onlineBadLink))
                .hasStatus(400)
                .bodyJson()
                .extractingPath("$.errors[*].field")
                .asArray()
                .containsExactly("meetingUrl");
        assertThat(create(offlineWithLink))
                .hasStatus(400)
                .bodyJson()
                .extractingPath("$.errors[*].field")
                .asArray()
                .containsExactly("meetingUrl");
        assertThat(count("study")).isZero();
    }

    @Test
    @DisplayName("비대면은 입장 기준을 정할 수 없고, alwaysOpen 을 생략하면 날짜·정원 없는 상시 공부방으로 열린다. 대면 정원은 6명까지다 (PRD 4.2, 4.15)")
    void onlineCapacityAndNoEntryCriteria() {
        String online = body(kstAt(2, LocalTime.of(20, 0)), 60, "[]")
                .replace(
                        "\"place\": {\"name\": \"스터디 카페\", \"address\": \"경기 수원시 장안구\", \"latitude\": 37.3, \"longitude\": 127.0100004},",
                        "\"kind\": \"ONLINE\", \"meetingUrl\": \"https://discord.gg/x\",");
        String onlineTen = online.replace("\"capacity\": 4", "\"capacity\": 10")
                .replace("\"minAttendanceRate\": 70", "\"minAttendanceRate\": null");
        // 대면 정원 검사가 먼저 실패하지 않게 비대면 요청만 따로 만든다
        String onlineEleven = onlineTen.replace("\"capacity\": 10", "\"capacity\": 11");
        String offlineSeven =
                body(kstAt(2, LocalTime.of(20, 0)), 60, "[]").replace("\"capacity\": 4", "\"capacity\": 7");

        assertThat(create(online))
                .hasStatus(400)
                .bodyJson()
                .extractingPath("$.errors[*].field")
                .asArray()
                .containsExactly("minAttendanceRate");
        assertThat(create(offlineSeven))
                .hasStatus(400)
                .bodyJson()
                .extractingPath("$.errors[*].field")
                .asArray()
                .containsExactly("capacity");
        // 비대면은 보낸 일정·정원을 쓰지 않는다. 정원 11명을 보내도 정원 없는 상시 공부방이 된다
        assertThat(create(onlineEleven)).hasStatus(201);
        assertThat(jdbc.queryForMap("SELECT capacity, duration_min, min_attendance_rate FROM study"))
                .containsEntry("capacity", null)
                .containsEntry("duration_min", null)
                .containsEntry("min_attendance_rate", null);
    }

    @Test
    @DisplayName("비대면에 alwaysOpen 을 false 로 보내면 시간을 정한 비대면이 된다. 일정·정원을 저장하고, 정원은 10명까지, 날짜는 6일 뒤까지다 (PRD 4.15 v0.42)")
    void createsTimedOnlineStudy() {
        ZonedDateTime start = kstAt(2, LocalTime.of(20, 0));
        String timed = timedOnline(body(start, 90, "[]")).replace("\"capacity\": 4", "\"capacity\": 10");
        String eleven = timed.replace("\"capacity\": 10", "\"capacity\": 11");
        String tooFar = timedOnline(body(kstAt(7, LocalTime.of(20, 0)), 90, "[]"));
        String noSchedule = timed.replace("\"startAt\": \"" + start.toInstant() + "\",", "")
                .replace("\"durationMin\": 90,", "")
                .replace("\"capacity\": 10,", "");

        assertThat(create(eleven))
                .hasStatus(400)
                .bodyJson()
                .extractingPath("$.errors[*].field")
                .asArray()
                .containsExactly("capacity");
        assertThat(create(tooFar))
                .hasStatus(400)
                .bodyJson()
                .extractingPath("$.errors[*].field")
                .asArray()
                .containsExactly("startAt");
        assertThat(create(noSchedule))
                .hasStatus(400)
                .bodyJson()
                .extractingPath("$.errors[*].field")
                .asArray()
                .containsExactly("startAt", "durationMin", "capacity");
        assertThat(count("study")).isZero();

        assertThat(create(timed)).hasStatus(201);
        Map<String, Object> study =
                jdbc.queryForMap("SELECT kind, capacity, duration_min, session_date, meeting_service FROM study");
        assertThat(study).containsEntry("kind", "ONLINE").containsEntry("meeting_service", "DISCORD");
        assertThat(((Number) study.get("capacity")).intValue()).isEqualTo(10);
        assertThat(((Number) study.get("duration_min")).intValue()).isEqualTo(90);
        assertThat(study.get("session_date").toString())
                .isEqualTo(start.toLocalDate().toString());
    }

    @Test
    @DisplayName("대면에 alwaysOpen 을 true 로 보내면 400 이다")
    void offlineCannotBeAlwaysOpen() {
        String offline =
                body(kstAt(2, LocalTime.of(20, 0)), 60, "[]").replace("\"title\":", "\"alwaysOpen\": true, \"title\":");

        assertThat(create(offline))
                .hasStatus(400)
                .bodyJson()
                .extractingPath("$.errors[*].field")
                .asArray()
                .containsExactly("alwaysOpen");
        assertThat(count("study")).isZero();
    }

    @Test
    @DisplayName("세션 날짜는 KST 날짜다 (00:30 KST 시작이면 UTC 로는 전날)")
    void sessionDateIsKst() {
        ZonedDateTime start = kstAt(3, LocalTime.of(0, 30));

        assertThat(create(body(start, 60, "[]"))).hasStatus(201);

        assertThat(jdbc.queryForObject("SELECT session_date FROM study", LocalDate.class))
                .isEqualTo(start.toLocalDate());
    }

    @Test
    @DisplayName("희망 직군을 비우면 행이 없고(직군 무관), 최소 출석률은 비울 수 있다")
    void emptyTargetJobsMeansAnyone() {
        String body = body(kstAt(2, LocalTime.of(10, 0)), 60, "[]")
                .replace("\"minAttendanceRate\": 70", "\"minAttendanceRate\": null");

        assertThat(create(body)).hasStatus(201);

        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM study_target_job", Integer.class))
                .isZero();
        assertThat(jdbc.queryForMap("SELECT min_attendance_rate FROM study"))
                .containsEntry("min_attendance_rate", null);
    }

    @Test
    @DisplayName("소개는 선택이다. 생략하거나 공백만 쓰면 빈 문자열로 저장하고, 2000자를 넘으면 400 이다")
    void descriptionIsOptional() {
        String base = body(kstAt(2, LocalTime.of(10, 0)), 60, "[]");
        String sample = "\"description\": \"같이 공부해요. 조용히 집중하는 모임입니다.\",";
        assertThat(base).contains(sample); // 바꿔치기가 조용히 빗나가지 않게 한다

        assertThat(create(base.replace(sample, ""))).hasStatus(201);
        assertThat(create(base.replace(sample, "\"description\": \"   \","))).hasStatus(201);
        MvcTestResult tooLong = create(base.replace(sample, "\"description\": \"" + "가".repeat(2001) + "\","));

        assertThat(jdbc.queryForList("SELECT description FROM study", String.class))
                .containsExactly("", "");
        assertThat(tooLong)
                .hasStatus(400)
                .bodyJson()
                .extractingPath("$.errors[*].field")
                .asArray()
                .containsExactly("description");
    }

    @Test
    @DisplayName("개설 중 실패하면 이미 만든 채팅방까지 모두 롤백된다")
    void failureRollsBackChatRoom() {
        FAIL_AFTER_CREATION.set(true);

        MvcTestResult result = create(body(kstAt(2, LocalTime.of(10, 0)), 60, "[]"));

        assertThat(result).hasStatus(500);
        assertThat(CHAT_ROOMS_SEEN_BEFORE_FAILURE.get()).isEqualTo(1);
        assertThat(count("chat_room")).isZero();
        assertThat(count("study")).isZero();
        assertThat(count("study_member")).isZero();
        assertThat(count("study_target_job")).isZero();
    }

    @Test
    @DisplayName("온보딩 전 회원은 403 ONBOARDING_REQUIRED 이고 아무것도 만들지 않는다")
    void requiresOnboarding() {
        jdbc.update("UPDATE user SET nickname = NULL");

        MvcTestResult result = create(body(kstAt(2, LocalTime.of(10, 0)), 60, "[]"));

        assertThat(result).hasStatus(403).bodyJson().extractingPath("$.code").isEqualTo("ONBOARDING_REQUIRED");
        assertThat(count("study")).isZero();
    }

    @Test
    @DisplayName("시각·정원 규칙과 형식 오류(세부 직무 희망 직군, 권역을 정할 수 없는 주소 포함)는 400 VALIDATION_FAILED 이고 필드를 알려 준다")
    void invalidInput() {
        MvcTestResult tooFar = create(body(kstAt(15, LocalTime.of(10, 0)), 60, "[]"));
        MvcTestResult tooLong = create(body(kstAt(2, LocalTime.of(23, 0)), 730, "[]"));
        MvcTestResult badFormat = create(body(kstAt(2, LocalTime.of(10, 0)), 60, "[\"IT_BACKEND\", \"ANY\"]")
                .replace("\"모각코\"", "\"가\""));

        MvcTestResult unknownAddress =
                create(body(kstAt(2, LocalTime.of(10, 0)), 60, "[]").replace("경기 수원시 장안구", "평양 중구"));

        assertThat(tooFar)
                .hasStatus(400)
                .bodyJson()
                .extractingPath("$.errors[*].field")
                .asArray()
                .containsExactly("startAt");
        assertThat(tooLong)
                .hasStatus(400)
                .bodyJson()
                .extractingPath("$.errors[*].field")
                .asArray()
                .containsExactly("durationMin");
        assertThat(badFormat)
                .hasStatus(400)
                .bodyJson()
                .extractingPath("$.errors[*].field")
                .asArray()
                .containsExactlyInAnyOrder("title", "targetJobCodes[0]", "targetJobCodes[1]");
        assertThat(unknownAddress)
                .hasStatus(400)
                .bodyJson()
                .extractingPath("$.errors[*].field")
                .asArray()
                .containsExactly("place.address");
        assertThat(count("study")).isZero();
    }

    @Test
    @DisplayName("로그인하지 않으면 401 이다")
    void requiresLogin() {
        assertThat(mvc.post()
                        .uri(STUDIES)
                        .cookie(csrf)
                        .header("X-XSRF-TOKEN", csrf.getValue())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(kstAt(2, LocalTime.of(10, 0)), 60, "[]")))
                .hasStatus(401);
    }

    private MvcTestResult create(String body) {
        return mvc.post()
                .uri(STUDIES)
                .cookie(access, csrf)
                .header("X-XSRF-TOKEN", csrf.getValue())
                .contentType(MediaType.APPLICATION_JSON)
                .content(body)
                .exchange();
    }

    /** 오늘(KST)부터 {@code days} 일 뒤의 KST 시각. */
    private static ZonedDateTime kstAt(int days, LocalTime time) {
        return LocalDate.now(TimeProvider.KOREA).plusDays(days).atTime(time).atZone(TimeProvider.KOREA);
    }

    private static String body(ZonedDateTime start, int durationMin, String targetJobCodes) {
        return """
                {"title": "모각코", "description": "같이 공부해요. 조용히 집중하는 모임입니다.",
                 "topicCode": "DEVELOPMENT", "districtCode": "BUSAN", "targetJobCodes": %s,
                 "place": {"name": "스터디 카페", "address": "경기 수원시 장안구", "latitude": 37.3, "longitude": 127.0100004},
                 "startAt": "%s", "durationMin": %d, "capacity": 4,
                 "minAttendanceRate": 70}
                """.formatted(targetJobCodes, start.toInstant(), durationMin);
    }

    /** 대면 요청 본문을 시간을 정한 비대면으로 바꾼다: 장소 대신 회의 링크, 입장 기준 없음. */
    private static String timedOnline(String offlineBody) {
        return offlineBody
                .replace(
                        "\"place\": {\"name\": \"스터디 카페\", \"address\": \"경기 수원시 장안구\", \"latitude\": 37.3, \"longitude\": 127.0100004},",
                        "\"kind\": \"ONLINE\", \"alwaysOpen\": false, \"meetingUrl\": \"https://discord.gg/x\",")
                .replace("\"minAttendanceRate\": 70", "\"minAttendanceRate\": null");
    }

    private long userId() {
        return jdbc.queryForObject("SELECT id FROM user", Long.class);
    }

    private int count(String table) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM " + table, Integer.class);
    }
}
