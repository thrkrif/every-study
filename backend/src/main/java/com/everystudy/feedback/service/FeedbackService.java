package com.everystudy.feedback.service;

import com.everystudy.common.error.BusinessException;
import com.everystudy.common.error.CommonErrorCode;
import com.everystudy.common.error.FieldViolation;
import com.everystudy.common.error.InvalidInputException;
import com.everystudy.common.time.TimeProvider;
import com.everystudy.feedback.domain.Feedback;
import com.everystudy.feedback.repository.FeedbackRepository;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 의견 보내기 (PRD 4.10 FR-1003, API 7장, PLAN T-134). 로그인한 회원만 보내고, 최근 24시간에 {@code dailyLimit} 번까지다. 저장이
 * 커밋되면 운영자에게 알린다({@link FeedbackRelay}).
 */
@Service
public class FeedbackService {

    private static final Duration LIMIT_WINDOW = Duration.ofHours(24);

    private final FeedbackRepository feedbacks;
    private final FeedbackProperties properties;
    private final ApplicationEventPublisher events;
    private final TimeProvider time;

    FeedbackService(
            FeedbackRepository feedbacks,
            FeedbackProperties properties,
            ApplicationEventPublisher events,
            TimeProvider time) {
        this.feedbacks = feedbacks;
        this.properties = properties;
        this.events = events;
        this.time = time;
    }

    /**
     * @return 저장한 의견의 ID
     * @throws InvalidInputException 내용이 비었거나 너무 김
     * @throws BusinessException {@code RATE_LIMITED}: 최근 24시간에 보낼 수 있는 횟수를 다 씀
     */
    @Transactional
    public long submit(long userId, String rawContent) {
        String content =
                rawContent == null ? "" : rawContent.replace("\r\n", "\n").strip();
        if (content.isEmpty()) {
            throw new InvalidInputException(List.of(new FieldViolation("content", "의견 내용이 필요합니다")));
        }
        if (content.length() > properties.contentMaxLength()) {
            throw new InvalidInputException(
                    List.of(new FieldViolation("content", "의견은 " + properties.contentMaxLength() + "자 이하여야 합니다")));
        }
        Instant now = time.now();
        if (feedbacks.countByUserIdAndCreatedAtAfter(userId, now.minus(LIMIT_WINDOW)) >= properties.dailyLimit()) {
            throw new BusinessException(CommonErrorCode.RATE_LIMITED);
        }
        Feedback saved = feedbacks.save(Feedback.of(userId, content, now));
        events.publishEvent(new FeedbackSubmitted(saved.getId(), userId, content, now));
        return saved.getId();
    }
}
