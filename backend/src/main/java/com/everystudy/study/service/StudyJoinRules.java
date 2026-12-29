package com.everystudy.study.service;

import com.everystudy.common.error.BusinessException;
import com.everystudy.study.domain.Study;
import com.everystudy.study.domain.StudyStatus;
import com.everystudy.trust.service.AttendanceStanding;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.Map;
import java.util.Set;

/**
 * 참여 신청 검사 (PRD 4.4). DB·Spring 에 의존하지 않는다. 검사 순서가 곧 오류의 우선순위다:
 * (내보내짐) → 스터디 상태 → 정원 → 이용 제한 → 입장 기준 → 희망 직군 → 중복 신청. 처음 어긋난 것 하나만 알린다.
 * 내보내진 사람은 그 스터디에 다시 들어올 수 없으므로 다른 사정보다 먼저 알린다 (PRD 4.4, API 4장, v0.35).
 */
final class StudyJoinRules {

    private StudyJoinRules() {}

    /**
     * 검사에 쓰는 사실. 모두 {@code study} 행 락을 잡은 뒤에 읽은 값이다 (ADR-0004 결정 2).
     *
     * @param memberCount     주최자를 포함한 {@code ACTIVE} 참여자 수
     * @param restrictedUntil 참여 신청을 막는 제재가 풀리는 시각. 막혀 있지 않으면 {@code null}
     * @param myJobCategory   신청자 직군의 대분류 코드
     * @param alreadyMember   신청자가 이미 {@code ACTIVE} 참여자다
     * @param joinClosesAt    신청 마감 ({@link StudyTimeline#joinClosesAt}). 상시 공부방은 {@code null}(마감 없음)
     * @param capacity        정원. 상시 공부방은 {@code null}(정원 없음, PRD 4.15)
     * @param kicked          이 스터디의 주최자가 신청자를 내보냈다 (PRD 4.13 v0.35)
     */
    record JoinFacts(
            boolean kicked,
            StudyStatus status,
            Instant joinClosesAt,
            Integer capacity,
            int memberCount,
            Instant restrictedUntil,
            AttendanceStanding standing,
            Study.EntryCriteria entryCriteria,
            Set<String> targetJobCodes,
            String myJobCategory,
            boolean alreadyMember) {}

    /** @throws BusinessException 처음 어긋난 조건의 오류. {@code USER_RESTRICTED} 는 {@code until} 을 함께 담는다 */
    static void check(JoinFacts facts, Instant now) {
        requireNotKicked(facts.kicked());
        if (facts.status() != StudyStatus.ACTIVE || !StudyTimeline.before(now, facts.joinClosesAt())) {
            throw new BusinessException(StudyErrorCode.STUDY_NOT_RECRUITING);
        }
        if (facts.capacity() != null && facts.memberCount() >= facts.capacity()) {
            throw new BusinessException(StudyErrorCode.STUDY_FULL);
        }
        checkApplicant(
                facts.restrictedUntil(),
                facts.standing(),
                facts.entryCriteria(),
                facts.targetJobCodes(),
                facts.myJobCategory());
        if (facts.alreadyMember()) {
            throw new BusinessException(StudyErrorCode.ALREADY_JOINED);
        }
    }

    /**
     * 신청자 자격 검사: 이용 제한 → 입장 기준 → 희망 직군. 참여 신청과 대기 등록이 같은 규칙을 쓴다 (PLAN X-20).
     *
     * @throws BusinessException 처음 어긋난 조건의 오류. {@code USER_RESTRICTED} 는 {@code until} 을 함께 담는다
     */
    static void checkApplicant(
            Instant restrictedUntil,
            AttendanceStanding standing,
            Study.EntryCriteria criteria,
            Set<String> targetJobCodes,
            String myJobCategory) {
        if (restrictedUntil != null) {
            throw new BusinessException(StudyErrorCode.USER_RESTRICTED, null, Map.of("until", restrictedUntil));
        }
        if (!meetsEntryCriteria(standing, criteria)) {
            throw new BusinessException(StudyErrorCode.ENTRY_CRITERIA_NOT_MET);
        }
        if (!targetJobCodes.isEmpty() && !targetJobCodes.contains(myJobCategory)) {
            throw new BusinessException(StudyErrorCode.JOB_NOT_ALLOWED);
        }
    }

    /** @throws BusinessException 내보내졌으면 {@code KICKED_FROM_STUDY} */
    static void requireNotKicked(boolean kicked) {
        if (kicked) {
            throw new BusinessException(StudyErrorCode.KICKED_FROM_STUDY);
        }
    }

    /** 신규는 늘 통과하고, 신규가 아니면 최소 출석률(있을 때만)로 판단한다 (PRD 4.7). */
    private static boolean meetsEntryCriteria(AttendanceStanding standing, Study.EntryCriteria criteria) {
        if (standing.newcomer()) {
            return true;
        }
        Integer minimum = criteria.minAttendanceRate();
        return minimum == null || standing.rate().compareTo(BigDecimal.valueOf(minimum)) >= 0;
    }
}
