package com.everystudy.feedback.service;

import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withNoContent;

import java.time.Instant;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class DiscordFeedbackNotifierTest {

    private static final String URL = "https://discord.example/api/webhooks/1/token";
    private static final FeedbackSubmitted FEEDBACK =
            new FeedbackSubmitted(3L, 12L, "좋아요", Instant.parse("2026-12-28T06:04:00Z"));

    @Test
    @DisplayName("웹훅 주소로 content 와 빈 allowed_mentions 를 JSON 으로 보낸다")
    void posts() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo(URL))
                .andExpect(method(HttpMethod.POST))
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(content().json("""
                        {"content":"**새 의견** · 회원 #12 · 12월 28일 오후 3:04\\n좋아요","allowed_mentions":{"parse":[]}}
                        """))
                .andRespond(withNoContent());

        new DiscordFeedbackNotifier(new FeedbackProperties(1000, 5, URL), builder).send(FEEDBACK);

        server.verify();
    }

    @Test
    @DisplayName("웹훅 주소가 비어 있으면 아무 요청도 보내지 않는다")
    void skipsWithoutUrl() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();

        new DiscordFeedbackNotifier(new FeedbackProperties(1000, 5, ""), builder).send(FEEDBACK);

        server.verify();
    }
}
