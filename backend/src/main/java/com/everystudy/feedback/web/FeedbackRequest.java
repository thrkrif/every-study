package com.everystudy.feedback.web;

/** 의견 본문 (API 7장). 빈 내용·길이는 서비스가 검사한다({@code VALIDATION_FAILED}). */
record FeedbackRequest(String content) {}
