package com.everystudy.study.service;

import com.everystudy.study.domain.Study;
import com.everystudy.study.domain.StudyKind;
import com.everystudy.study.domain.StudyStatus;
import java.time.Instant;

/**
 * 스터디의 시각에서 나오는 파생 값 (PRD 4.6·4.14, ARCHITECTURE 4.2). 저장하지 않고 매번 계산한다. DB·Spring 에 의존하지 않는다.
 */
final class StudyTimeline {

    private StudyTimeline() {}

    /** 체크인 오픈. 신청과 대기도 이때 닫힌다. */
    static Instant checkinOpensAt(Instant startAt, StudyProperties properties) {
        return startAt.minusSeconds(properties.checkinOpensBeforeMinutes() * 60L);
    }

    static Instant checkinClosesAt(Instant startAt, StudyProperties properties) {
        return startAt.plusSeconds(properties.checkinClosesAfterMinutes() * 60L);
    }

    /** 끝나는 시각 = 시작 + 진행 시간. */
    static Instant endsAt(Instant startAt, int durationMin) {
        return startAt.plusSeconds(durationMin * 60L);
    }

    /**
     * 신청·대기가 닫히는 시각 (PRD 4.4·4.14). 대면은 체크인 오픈, 비대면은 끝나는 시각이다(열린 시간, v0.35).
     */
    static Instant joinClosesAt(StudyKind kind, Instant startAt, int durationMin, StudyProperties properties) {
        return kind == StudyKind.ONLINE ? endsAt(startAt, durationMin) : checkinOpensAt(startAt, properties);
    }

    static Instant joinClosesAt(Study study, StudyProperties properties) {
        return joinClosesAt(study.getKind(), study.getStartAt(), study.getDurationMin(), properties);
    }

    /**
     * 나갈 수 있는 마지막 시각(이 시각 전까지). 대면 참여자는 시작 전까지(시작 뒤 이탈은 출석으로 판정, PLAN X-21), 비대면은
     * 출석이 없어 끝나는 시각까지다 (PRD 4.4 항목 6, v0.35). 주최자 승계의 기준 시각도 같다 (PRD 4.13).
     */
    static Instant leavableUntil(Study study) {
        return study.getKind() == StudyKind.ONLINE
                ? endsAt(study.getStartAt(), study.getDurationMin())
                : study.getStartAt();
    }

    /** 모집 중 = 진행 중이고, 신청 마감({@link #joinClosesAt}) 전이고, 정원에 여유가 있다. 마감 순간부터는 마감이다. */
    static boolean isRecruiting(StudyStatus status, Instant joinClosesAt, int memberCount, int capacity, Instant now) {
        return status == StudyStatus.ACTIVE && now.isBefore(joinClosesAt) && memberCount < capacity;
    }

    /**
     * 일정·장소를 고칠 수 있나 (PRD 4.2). 진행 중이고 시작 전이며 주최자 말고 참여자가 없을 때만이다.
     *
     * @param otherMemberCount 주최자를 뺀 {@code ACTIVE} 참여자 수
     */
    static boolean isScheduleEditable(StudyStatus status, Instant startAt, int otherMemberCount, Instant now) {
        return status == StudyStatus.ACTIVE && now.isBefore(startAt) && otherMemberCount == 0;
    }
}
