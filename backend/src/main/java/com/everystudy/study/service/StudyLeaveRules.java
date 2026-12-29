package com.everystudy.study.service;

import com.everystudy.common.error.BusinessException;
import com.everystudy.study.domain.CancelType;
import com.everystudy.study.domain.StudyStatus;
import java.time.Instant;

/** 나가기 규칙 (PRD 4.4·4.6). DB·Spring 에 의존하지 않는다. */
final class StudyLeaveRules {

    private StudyLeaveRules() {}

    /**
     * 사전/직전 취소 판정. 시작 {@code lateCancelWithinMinutes} 분 전 시각까지는 사전, 그 뒤는 직전이다 (PRD 4.6). 경계 시각
     * 자체는 사전 취소다("3시간 전까지").
     */
    static CancelType cancelType(Instant startAt, Instant now, StudyProperties properties) {
        Instant lateFrom = startAt.minusSeconds(properties.lateCancelWithinMinutes() * 60L);
        return now.isAfter(lateFrom) ? CancelType.LATE : CancelType.EARLY;
    }

    /**
     * 진행 중이고 {@code until}({@link StudyTimeline#leavableUntil}) 전이어야 나갈 수 있다. 대면은 시작 전까지다. 시작
     * 이후의 이탈은 체크인 여부에 따라 출석·노쇼로 판정되므로(M3) 나가기로 기록을 피할 수 없게 한다 (PLAN X-21). 비대면은
     * 출석이 없어 끝나는 시각 전까지 나갈 수 있다 (PRD 4.4, v0.35). 상시 공부방은 {@code until} 이 {@code null} 이라 닫힐
     * 때까지 나갈 수 있다 (PRD 4.15). 종료·파투된 스터디는 나갈 수 없다.
     *
     * @throws BusinessException {@code SESSION_STARTED}
     */
    static void requireLeavable(StudyStatus status, Instant until, Instant now) {
        if (status != StudyStatus.ACTIVE || !StudyTimeline.before(now, until)) {
            throw new BusinessException(StudyErrorCode.SESSION_STARTED);
        }
    }
}
