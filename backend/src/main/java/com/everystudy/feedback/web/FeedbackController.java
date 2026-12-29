package com.everystudy.feedback.web;

import com.everystudy.common.security.LoginUser;
import com.everystudy.feedback.service.FeedbackService;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 의견 보내기 (API 7장, PRD 4.10 FR-1003). */
@RestController
class FeedbackController {

    private final FeedbackService feedbacks;

    FeedbackController(FeedbackService feedbacks) {
        this.feedbacks = feedbacks;
    }

    @PostMapping("/api/v1/feedback")
    @ResponseStatus(HttpStatus.CREATED)
    Map<String, Long> submit(@AuthenticationPrincipal LoginUser user, @RequestBody FeedbackRequest request) {
        return Map.of("id", feedbacks.submit(user.userId(), request.content()));
    }
}
