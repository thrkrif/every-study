package com.everystudy.feedback.service;

/** 새 의견을 운영자에게 알리는 바깥 경계 (ARCHITECTURE 8.3). 운영은 디스코드 웹훅이고, 테스트는 가짜 구현을 쓴다. */
public interface FeedbackNotifier {

    void send(FeedbackSubmitted feedback);
}
