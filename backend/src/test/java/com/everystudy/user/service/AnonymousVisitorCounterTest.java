package com.everystudy.user.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.everystudy.common.time.TimeProvider;
import com.everystudy.support.FixedRandomSource;
import com.everystudy.support.MutableClock;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class AnonymousVisitorCounterTest {

    private static final String CHROME =
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
    private static final String SAFARI =
            "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

    // 2026-12-20 12:00 KST
    private final MutableClock clock = new MutableClock("2026-12-20T03:00:00Z");
    private final SimpleMeterRegistry registry = new SimpleMeterRegistry();
    private final AnonymousVisitorCounter counter =
            new AnonymousVisitorCounter(new TimeProvider(clock), new FixedRandomSource(), registry);

    @Test
    @DisplayName("같은 IP·브라우저는 하루에 한 번만 세고, IP 나 브라우저가 다르면 다른 방문자다")
    void countsEachDeviceOncePerDay() {
        counter.seenAnonymous("203.0.113.1", CHROME);
        counter.seenAnonymous("203.0.113.1", CHROME);
        counter.seenAnonymous("203.0.113.1", SAFARI);
        counter.seenAnonymous("203.0.113.2", CHROME);

        assertThat(counter.countToday()).isEqualTo(3);
        assertThat(registry.get("everystudy.visitors.anonymous").gauge().value())
                .isEqualTo(3);
    }

    @Test
    @DisplayName("같은 날 로그인한 기기는 비로그인 방문자에서 뺀다. 토큰이 만료돼 잠깐 비로그인으로 보인 회원을 세지 않는다")
    void excludesDevicesThatLoggedIn() {
        counter.seenAnonymous("203.0.113.1", CHROME);
        counter.seenAnonymous("203.0.113.2", CHROME);
        counter.seenMember("203.0.113.1", CHROME);

        assertThat(counter.countToday()).isEqualTo(1);
    }

    @Test
    @DisplayName("브라우저가 아닌 요청(서버끼리의 요청, 검색 로봇, 링크 미리보기)과 IP 가 없는 요청은 세지 않는다")
    void ignoresNonBrowsers() {
        counter.seenAnonymous("203.0.113.1", "node");
        counter.seenAnonymous("203.0.113.1", "curl/8.7.1");
        counter.seenAnonymous(
                "203.0.113.1", "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)");
        counter.seenAnonymous("203.0.113.1", "Mozilla/5.0 (compatible; kakaotalk-scrap/1.0)");
        counter.seenAnonymous("203.0.113.1", null);
        counter.seenAnonymous(null, CHROME);

        assertThat(counter.countToday()).isZero();
    }

    @Test
    @DisplayName("한국 날짜가 바뀌면 처음부터 다시 센다")
    void resetsOnNewKoreanDay() {
        counter.seenAnonymous("203.0.113.1", CHROME);
        counter.seenAnonymous("203.0.113.2", CHROME);
        assertThat(counter.countToday()).isEqualTo(2);

        // 2026-12-21 00:00 KST
        clock.set("2026-12-20T15:00:00Z");
        assertThat(counter.countToday()).isZero();

        counter.seenAnonymous("203.0.113.1", CHROME);
        assertThat(counter.countToday()).isEqualTo(1);
    }
}
