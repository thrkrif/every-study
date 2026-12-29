package com.everystudy.study.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;

class OnlineMeetingPropertiesTest {

    private static final OnlineMeetingProperties PROPERTIES = new OnlineMeetingProperties(
            List.of(
                    new OnlineMeetingProperties.MeetingService(
                            "DISCORD", "디스코드", List.of("discord.gg", "discord.com"), false),
                    new OnlineMeetingProperties.MeetingService("ZOOM", "줌", List.of("zoom.us"), false),
                    new OnlineMeetingProperties.MeetingService("ZEP", "ZEP", List.of("zep.us"), false),
                    new OnlineMeetingProperties.MeetingService(
                            "GOOGLE_MEET", "구글 미트", List.of("meet.google.com"), true)),
            10,
            6,
            7,
            20);

    @ParameterizedTest(name = "{0} → {1}")
    @CsvSource({
        "https://discord.gg/abc, DISCORD",
        "https://discord.com/invite/abc, DISCORD",
        "https://zoom.us/j/123, ZOOM",
        "https://us02web.zoom.us/j/123?pwd=x, ZOOM",
        "HTTPS://ZEP.US/play/abc, ZEP"
    })
    @DisplayName("https 이고 호스트가 목록에 있거나 그 하위 도메인이면 그 서비스다")
    void allowed(String url, String service) {
        assertThat(PROPERTIES.serviceOf(url)).contains(service);
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "http://discord.gg/abc",
                "https://evil-discord.gg/abc",
                "https://discord.gg.evil.com/abc",
                "https://google.com/meet",
                "https://user@zoom.us/j/1",
                "discord.gg/abc",
                "javascript:alert(1)",
                "https://zoom.us bad"
            })
    @DisplayName("http, 다른 호스트, 비슷하게 꾸민 호스트, 계정 정보가 든 링크, 주소가 아닌 값은 받지 않는다")
    void rejected(String url) {
        assertThat(PROPERTIES.serviceOf(url)).isEmpty();
    }

    @org.junit.jupiter.api.Test
    @DisplayName("더 받지 않는 서비스(구글 미트)의 링크는 받지 않고, 받는 서비스 목록에서도 빠진다")
    void retiredServiceIsNotAccepted() {
        assertThat(PROPERTIES.serviceOf("https://meet.google.com/abc-defg-hij")).isEmpty();
        assertThat(PROPERTIES.accepting())
                .extracting(OnlineMeetingProperties.MeetingService::code)
                .containsExactly("DISCORD", "ZOOM", "ZEP");
    }

    @ParameterizedTest
    @NullAndEmptySource
    @DisplayName("비어 있으면 받지 않는다")
    void empty(String url) {
        assertThat(PROPERTIES.serviceOf(url)).isEmpty();
    }
}
