package com.everystudy.feedback.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class DiscordMessageTest {

    private static final Instant AT = Instant.parse("2026-12-28T06:04:00Z"); // 한국 오후 3:04

    @Test
    @DisplayName("회원 번호와 한국 시각을 머리에 두고 의견 내용을 그대로 싣는다")
    void text() {
        assertThat(DiscordMessage.text(new FeedbackSubmitted(1L, 12L, "알림이 늦게 와요\n두 줄", AT)))
                .isEqualTo("**새 의견** · 회원 #12 · 12월 28일 오후 3:04\n알림이 늦게 와요\n두 줄");
    }

    @Test
    @DisplayName("디스코드 한도 2000자를 넘으면 끝을 줄임표로 자른다")
    void truncates() {
        String text = DiscordMessage.text(new FeedbackSubmitted(1L, 12L, "가".repeat(2500), AT));
        assertThat(text).hasSize(DiscordMessage.CONTENT_MAX).endsWith("…");
    }

    @Test
    @DisplayName("본문의 멘션이 채널 사람들을 부르지 않도록 allowed_mentions 를 비운다")
    void noMentions() {
        Map<String, Object> body = DiscordMessage.body(new FeedbackSubmitted(1L, 12L, "@everyone 봐 주세요", AT));
        assertThat(body).containsEntry("allowed_mentions", Map.of("parse", List.of()));
    }
}
