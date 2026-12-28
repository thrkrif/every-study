package com.everystudy.feedback.repository;

import com.everystudy.feedback.domain.Feedback;
import java.time.Instant;
import org.springframework.data.jpa.repository.JpaRepository;

public interface FeedbackRepository extends JpaRepository<Feedback, Long> {

    /** 하루 보낼 수 있는 횟수를 센다. {@code since} 이후(포함하지 않음)에 그 회원이 남긴 의견 수. */
    long countByUserIdAndCreatedAtAfter(long userId, Instant since);
}
