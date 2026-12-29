package com.everystudy.feedback.service;

import java.time.Instant;

/** 의견이 저장됐다. 커밋 뒤에 운영자에게 알린다 ({@link FeedbackRelay}). */
public record FeedbackSubmitted(long feedbackId, long userId, String content, Instant createdAt) {}
