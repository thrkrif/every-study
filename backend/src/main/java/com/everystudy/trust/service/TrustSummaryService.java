package com.everystudy.trust.service;

import com.everystudy.trust.domain.AttendanceEventType;
import com.everystudy.trust.repository.AttendanceEventRepository;
import com.everystudy.trust.repository.UserTrustSummaryRepository;
import java.time.Clock;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 출석 이벤트로 {@code user_trust_summary} 를 만든다 (PRD 4.7, ARCHITECTURE 4.5). 원본은 이벤트이고 집계는 언제든 다시
 * 만들 수 있는 캐시다. 이벤트가 쌓일 때의 갱신({@link #refresh})과 전체 재계산({@link #recalculateAll})은 같은 계산을
 * 쓰므로 결과가 같다.
 */
@Service
public class TrustSummaryService {

    private final AttendanceEventRepository events;
    private final UserTrustSummaryRepository summaries;
    private final TrustProperties properties;
    private final Clock clock;

    TrustSummaryService(
            AttendanceEventRepository events,
            UserTrustSummaryRepository summaries,
            TrustProperties properties,
            Clock clock) {
        this.events = events;
        this.summaries = summaries;
        this.properties = properties;
        this.clock = clock;
    }

    /**
     * 한 사용자의 집계를 이벤트로 다시 만든다. 이벤트를 남기는 트랜잭션 안에서 불러 이벤트와 집계가 함께 커밋되거나 함께
     * 롤백된다. 이의 인정 정정 같은 이벤트를 새로 남기는 쪽도 이 메서드를 부른다.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void refresh(long userId) {
        recalculate(userId);
    }

    /**
     * 모든 사용자의 집계를 이벤트로 다시 만든다. 정책(최근 N회, 신규 기준)이 바뀌었을 때 쓴다.
     *
     * @return 다시 계산한 사용자 수
     */
    @Transactional
    public int recalculateAll() {
        List<Long> userIds = events.findAllUserIds();
        userIds.forEach(this::recalculate);
        return userIds.size();
    }

    /**
     * 집계가 이벤트보다 오래된 사용자만 다시 계산한다. 마이그레이션이 정정 이벤트를 더했을 때(V29, PRD v0.35 비대면 제외) 시작하며
     * 맞춘다. 맞는 사용자는 건드리지 않으므로 몇 번을 실행해도 결과가 같다.
     *
     * @return 다시 계산한 사용자 수
     */
    @Transactional
    public int refreshStale() {
        List<Long> userIds = events.findUserIdsWithStaleSummary();
        userIds.forEach(this::recalculate);
        return userIds.size();
    }

    private void recalculate(long userId) {
        List<AttendanceEventType> verdicts =
                SessionVerdict.currentOf(events.findByUserIdOrderByOccurredAtDescIdDesc(userId)).stream()
                        .map(SessionVerdict::type)
                        .toList();
        AttendanceTally tally =
                AttendanceTally.of(verdicts, properties.recentSessions(), properties.newcomerBelowSessions());
        summaries.upsert(
                userId,
                tally.counted(),
                tally.attended(),
                tally.late(),
                tally.noShow(),
                tally.lateCancel(),
                tally.rate(),
                clock.instant());
    }
}
