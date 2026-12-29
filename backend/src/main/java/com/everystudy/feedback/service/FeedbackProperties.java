package com.everystudy.feedback.service;

import jakarta.validation.constraints.Min;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;
import org.springframework.validation.annotation.Validated;

/**
 * 의견 보내기 설정값 (PRD 4.10 FR-1003, PLAN T-134).
 *
 * @param contentMaxLength 의견 한 건의 최대 글자 수
 * @param dailyLimit 회원 한 명이 최근 24시간에 보낼 수 있는 횟수
 * @param discordWebhookUrl 새 의견을 알릴 디스코드 웹훅 주소. 비밀값이라 환경변수({@code FEEDBACK_DISCORD_WEBHOOK_URL})로만 넣고, 비우면 저장만 한다
 */
@Validated
@ConfigurationProperties("everystudy.feedback")
public record FeedbackProperties(
        @Min(1) @DefaultValue("1000") int contentMaxLength,
        @Min(1) @DefaultValue("5") int dailyLimit,
        @DefaultValue("") String discordWebhookUrl) {

    /** 디스코드로 알릴 수 있는가. */
    public boolean notifiesDiscord() {
        return discordWebhookUrl != null && !discordWebhookUrl.isBlank();
    }
}
