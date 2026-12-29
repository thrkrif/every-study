package com.everystudy.feedback.service;

import java.time.Duration;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

/**
 * 새 의견을 디스코드 채널 웹훅으로 보낸다 (PLAN T-134, D-37). 주소가 비어 있으면(로컬·테스트) 아무것도 하지 않는다. 회원의 요청이
 * 커밋 뒤에 기다리므로 연결·응답 시간을 짧게 묶는다.
 */
@Component
class DiscordFeedbackNotifier implements FeedbackNotifier {

    private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(2);
    private static final Duration READ_TIMEOUT = Duration.ofSeconds(3);

    private final FeedbackProperties properties;
    private final RestClient client;

    @Autowired
    DiscordFeedbackNotifier(FeedbackProperties properties) {
        this(properties, RestClient.builder().requestFactory(requestFactory()));
    }

    DiscordFeedbackNotifier(FeedbackProperties properties, RestClient.Builder builder) {
        this.properties = properties;
        this.client = builder.build();
    }

    private static SimpleClientHttpRequestFactory requestFactory() {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(CONNECT_TIMEOUT);
        factory.setReadTimeout(READ_TIMEOUT);
        return factory;
    }

    @Override
    public void send(FeedbackSubmitted feedback) {
        if (!properties.notifiesDiscord()) {
            return;
        }
        client.post()
                .uri(properties.discordWebhookUrl())
                .contentType(MediaType.APPLICATION_JSON)
                .body(DiscordMessage.body(feedback))
                .retrieve()
                .toBodilessEntity();
    }
}
