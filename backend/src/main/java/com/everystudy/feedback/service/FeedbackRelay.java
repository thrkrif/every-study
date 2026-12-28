package com.everystudy.feedback.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * 저장이 커밋된 뒤에 운영자에게 알린다 (ARCHITECTURE 3장). 알림이 빠져도 의견은 DB 에 남아 있으므로 유실돼도 되는 반응이라
 * {@code AFTER_COMMIT} 에 둔다. 실패해도 회원의 요청은 성공으로 끝난다.
 *
 * <p>로그에는 예외 종류만 남긴다. HTTP 클라이언트의 예외 메시지에는 웹훅 주소(비밀값)가 들어가고, 의견 내용에는 개인정보가 있을 수
 * 있다 (AGENTS.md 6장).
 */
@Component
class FeedbackRelay {

    private static final Logger log = LoggerFactory.getLogger(FeedbackRelay.class);

    private final FeedbackNotifier notifier;

    FeedbackRelay(FeedbackNotifier notifier) {
        this.notifier = notifier;
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    void onSubmitted(FeedbackSubmitted event) {
        try {
            notifier.send(event);
        } catch (RuntimeException e) {
            log.warn(
                    "의견 알림을 보내지 못했다 feedbackId={} error={}",
                    event.feedbackId(),
                    e.getClass().getSimpleName());
        }
    }
}
