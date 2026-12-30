package com.everystudy.user;

import static com.everystudy.auth.FakeSocialProvider.kakaoUser;
import static org.assertj.core.api.Assertions.assertThat;

import com.everystudy.auth.FakeSocialProvider;
import com.everystudy.common.time.TimeProvider;
import com.everystudy.support.IntegrationTestSupport;
import com.everystudy.user.service.AnonymousVisitorCounter;
import com.everystudy.user.service.UserActivityCleanupService;
import com.everystudy.user.service.UserActivityProperties;
import jakarta.servlet.http.Cookie;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.assertj.MockMvcTester;

/** 하루 활동 기록 (PLAN T-120, DATA-MODEL 3장). */
@Import(FakeSocialProvider.class)
class UserActivityIntegrationTest extends IntegrationTestSupport {

    /** 기록기는 오늘 기록한 회원을 메모리에 기억한다. 다른 테스트가 쓴 회원 ID 와 겹치지 않게 큰 번호에서 시작한다. */
    private static long nextUserId = 900_000;

    @Autowired
    MockMvcTester mvc;

    @Autowired
    JdbcTemplate jdbc;

    @Autowired
    UserActivityCleanupService cleanup;

    @Autowired
    UserActivityProperties properties;

    @Autowired
    TimeProvider time;

    @Autowired
    AnonymousVisitorCounter visitors;

    @BeforeEach
    void setUp() {
        cleanDatabase(jdbc);
        nextUserId += 100;
        jdbc.execute("ALTER TABLE user AUTO_INCREMENT = " + nextUserId);
    }

    @Test
    @DisplayName("로그인한 회원이 API 를 여러 번 불러도 오늘(한국 날짜) 한 행만 남는다")
    void recordsOneRowPerDay() {
        LocalDate before = time.todayInKorea();
        Cookie access = FakeSocialProvider.login(mvc, "kakao", kakaoUser(9601L, "me@example.com"))
                .getCookie("access_token");

        assertThat(mvc.get().uri("/api/v1/me").cookie(access)).hasStatusOk();
        assertThat(mvc.get().uri("/api/v1/studies").cookie(access)).hasStatusOk();

        List<LocalDate> dates = jdbc.queryForList("SELECT activity_date FROM user_activity_day", LocalDate.class);
        assertThat(dates).hasSize(1);
        assertThat(dates.getFirst()).isBetween(before, time.todayInKorea());
    }

    @Test
    @DisplayName("비회원의 요청은 기록하지 않는다")
    void ignoresAnonymous() {
        assertThat(mvc.get().uri("/api/v1/studies")).hasStatusOk();

        assertThat(count()).isZero();
    }

    @Test
    @DisplayName("비회원 브라우저 요청은 DB 에 남기지 않고 오늘 비로그인 방문자로만 센다. 같은 기기가 로그인하면 빠진다 (PLAN T-150)")
    void countsAnonymousVisitorsInMemoryOnly() {
        String browser =
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36 " + nextUserId;
        long before = visitors.countToday();

        assertThat(mvc.get().uri("/api/v1/studies").header("User-Agent", browser))
                .hasStatusOk();
        assertThat(mvc.get().uri("/api/v1/meta/options").header("User-Agent", browser))
                .hasStatusOk();

        assertThat(visitors.countToday()).isEqualTo(before + 1);
        assertThat(count()).isZero();

        Cookie access = FakeSocialProvider.login(mvc, "kakao", kakaoUser(9602L, "visitor@example.com"))
                .getCookie("access_token");
        assertThat(mvc.get().uri("/api/v1/me").cookie(access).header("User-Agent", browser))
                .hasStatusOk();

        assertThat(visitors.countToday()).isEqualTo(before);
    }

    @Test
    @DisplayName("보관 기간을 넘긴 날짜만 지우고 경계 날짜는 남긴다")
    void deletesOnlyExpired() {
        jdbc.update("INSERT INTO user (nickname, role, status, created_at) VALUES ('회원', 'USER', 'ACTIVE', NOW(6))");
        long user = jdbc.queryForObject("SELECT MAX(id) FROM user", Long.class);
        LocalDate boundary = time.todayInKorea().minusDays(properties.retentionDays());
        insert(boundary, user);
        insert(boundary.minusDays(2), user);

        assertThat(cleanup.deleteExpired()).isEqualTo(1);

        assertThat(jdbc.queryForList("SELECT activity_date FROM user_activity_day", LocalDate.class))
                .containsExactly(boundary);
    }

    private void insert(LocalDate date, long userId) {
        jdbc.update("INSERT INTO user_activity_day (activity_date, user_id) VALUES (?, ?)", date, userId);
    }

    private int count() {
        return jdbc.queryForObject("SELECT COUNT(*) FROM user_activity_day", Integer.class);
    }
}
