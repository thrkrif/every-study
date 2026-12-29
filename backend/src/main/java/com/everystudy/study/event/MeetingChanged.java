package com.everystudy.study.event;

/**
 * 주최자가 비대면 회의 링크를 바꿨다 (PRD 4.15). 변경과 같은 트랜잭션에서 발행된다. 채팅이 "회의 링크가 바뀌었어요"를
 * 남긴다. 새 링크는 싣지 않는다(채팅에 남기지 않고 참여자가 스터디 화면에서 본다).
 */
public record MeetingChanged(long studyId) {}
