package com.everystudy.feedback.service;

import static org.assertj.core.api.Assertions.assertThatCode;

import java.time.Instant;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class FeedbackRelayTest {

    @Test
    @DisplayName("알림을 보내다 실패해도 예외를 밖으로 내지 않는다 (의견은 이미 저장됐다)")
    void swallowsFailure() {
        FeedbackRelay relay = new FeedbackRelay(feedback -> {
            throw new IllegalStateException("https://discord.example/api/webhooks/secret");
        });

        assertThatCode(() -> relay.onSubmitted(new FeedbackSubmitted(1L, 2L, "내용", Instant.EPOCH)))
                .doesNotThrowAnyException();
    }
}
