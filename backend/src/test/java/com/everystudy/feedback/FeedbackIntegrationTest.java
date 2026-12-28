package com.everystudy.feedback;

import static com.everystudy.auth.FakeSocialProvider.kakaoUser;
import static org.assertj.core.api.Assertions.assertThat;

import com.everystudy.auth.FakeSocialProvider;
import com.everystudy.feedback.service.FeedbackNotifier;
import com.everystudy.feedback.service.FeedbackSubmitted;
import com.everystudy.support.IntegrationTestSupport;
import jakarta.servlet.http.Cookie;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;

/** 의견 보내기 (PLAN T-134, API 7장). */
@Import({FakeSocialProvider.class, FeedbackIntegrationTest.RecordingNotifier.class})
class FeedbackIntegrationTest extends IntegrationTestSupport {

    @TestConfiguration(proxyBeanMethods = false)
    static class RecordingNotifier {

        static final List<FeedbackSubmitted> SENT = new CopyOnWriteArrayList<>();

        @Bean
        @Primary
        FeedbackNotifier recordingFeedbackNotifier() {
            return SENT::add;
        }
    }

    @Autowired
    MockMvcTester mvc;

    @Autowired
    JdbcTemplate jdbc;

    private Cookie member;
    private Cookie csrf;
    private long memberId;

    @BeforeEach
    void setUp() {
        cleanDatabase(jdbc);
        RecordingNotifier.SENT.clear();
        member = FakeSocialProvider.login(mvc, "kakao", kakaoUser(8101L, null)).getCookie("access_token");
        csrf = mvc.get()
                .uri("/api/v1/me")
                .cookie(member)
                .exchange()
                .getResponse()
                .getCookie("XSRF-TOKEN");
        memberId =
                jdbc.queryForObject("SELECT user_id FROM social_account WHERE provider_user_id = '8101'", Long.class);
    }

    @Test
    @DisplayName("의견을 보내면 201 이고 앞뒤 공백을 지워 저장하며, 커밋 뒤에 회원 번호와 함께 알린다")
    void submit() {
        assertThat(send(member, "  화면이 좀 느려요  ")).hasStatus(201);

        assertThat(jdbc.queryForObject("SELECT content FROM feedback WHERE user_id = ?", String.class, memberId))
                .isEqualTo("화면이 좀 느려요");
        assertThat(RecordingNotifier.SENT).singleElement().satisfies(sent -> {
            assertThat(sent.userId()).isEqualTo(memberId);
            assertThat(sent.content()).isEqualTo("화면이 좀 느려요");
        });
    }

    @Test
    @DisplayName("빈 내용·1000자 초과는 400 VALIDATION_FAILED 이고 저장하지도 알리지도 않는다")
    void validation() {
        assertCode(send(member, "   "), 400, "VALIDATION_FAILED");
        assertCode(send(member, "가".repeat(1001)), 400, "VALIDATION_FAILED");
        assertThat(send(member, "가".repeat(1000))).hasStatus(201);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM feedback", Integer.class))
                .isEqualTo(1);
        assertThat(RecordingNotifier.SENT).hasSize(1);
    }

    @Test
    @DisplayName("최근 24시간에 5번 보냈으면 6번째는 429 RATE_LIMITED 이고, 24시간이 지난 것은 세지 않는다")
    void dailyLimit() {
        jdbc.update(
                "INSERT INTO feedback (user_id, content, created_at) VALUES (?, '어제', DATE_SUB(NOW(6), INTERVAL 25 HOUR))",
                memberId);
        for (int i = 0; i < 5; i++) {
            assertThat(send(member, "의견 " + i)).hasStatus(201);
        }
        assertCode(send(member, "여섯 번째"), 429, "RATE_LIMITED");
        assertThat(RecordingNotifier.SENT).hasSize(5);
    }

    @Test
    @DisplayName("로그인하지 않으면 401 이다")
    void needsLogin() {
        assertThat(mvc.post()
                        .uri("/api/v1/feedback")
                        .cookie(csrf)
                        .header("X-XSRF-TOKEN", csrf.getValue())
                        .contentType("application/json")
                        .content("{\"content\":\"익명\"}")
                        .exchange())
                .hasStatus(401);
    }

    private MvcTestResult send(Cookie user, String content) {
        return mvc.post()
                .uri("/api/v1/feedback")
                .cookie(user, csrf)
                .header("X-XSRF-TOKEN", csrf.getValue())
                .contentType("application/json")
                .content("{\"content\":\"" + content + "\"}")
                .exchange();
    }

    private static void assertCode(MvcTestResult result, int status, String code) {
        assertThat(result).hasStatus(status).bodyJson().extractingPath("$.code").isEqualTo(code);
    }
}
