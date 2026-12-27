package com.everystudy.study.domain;

public enum MemberStatus {
    ACTIVE,
    LEFT,
    /** 비대면 주최자가 내보냈다. 그 스터디에는 다시 참여할 수 없다 (PRD 4.13 v0.35). */
    KICKED
}
