package com.everystudy.trust.repository;

import com.everystudy.trust.domain.AttendanceEvent;
import com.everystudy.trust.domain.AttendanceEventType;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AttendanceEventRepository extends JpaRepository<AttendanceEvent, Long> {

    boolean existsByStudyIdAndUserIdAndType(Long studyId, Long userId, AttendanceEventType type);

    /** 한 사용자의 모든 이벤트, 최근 것부터. 발생 시각이 같으면 나중에 쌓인 것이 앞이다. */
    List<AttendanceEvent> findByUserIdOrderByOccurredAtDescIdDesc(Long userId);

    /** (스터디, 사용자)의 현재 판정: 가장 최근 이벤트. 발생 시각이 같으면 나중에 쌓인 것이다. */
    Optional<AttendanceEvent> findFirstByStudyIdAndUserIdOrderByOccurredAtDescIdDesc(Long studyId, Long userId);

    /**
     * 사용자의 스터디별 현재 판정, id 가 {@code beforeId} 보다 작은 것을 큰 것부터. 현재 판정이 {@code EXCLUDED}(출석을 세지 않는
     * 지난 비대면, v0.35)인 스터디는 출석 기록이 아니므로 빠진다.
     */
    @Query("""
            select e from AttendanceEvent e
            where e.userId = :userId and e.id < :beforeId
              and e.type <> com.everystudy.trust.domain.AttendanceEventType.EXCLUDED
              and not exists (select 1 from AttendanceEvent n
                              where n.studyId = e.studyId and n.userId = e.userId
                                and (n.occurredAt > e.occurredAt or (n.occurredAt = e.occurredAt and n.id > e.id)))
            order by e.id desc
            """)
    List<AttendanceEvent> findCurrentVerdicts(
            @Param("userId") Long userId, @Param("beforeId") Long beforeId, Pageable pageable);

    @Query("select distinct e.userId from AttendanceEvent e order by e.userId")
    List<Long> findAllUserIds();

    /**
     * 집계 캐시가 이벤트보다 오래된 사용자: 캐시가 없거나, 캐시를 만든 시각보다 늦게 난 이벤트가 있다. 마이그레이션이 이벤트를
     * 더한 뒤(V29) 시작할 때 다시 계산할 대상이다.
     */
    @Query("""
            select distinct e.userId from AttendanceEvent e
            where not exists (select 1 from UserTrustSummary u
                              where u.userId = e.userId and u.recalculatedAt >= e.occurredAt)
            order by e.userId
            """)
    List<Long> findUserIdsWithStaleSummary();

    /**
     * 확정할 수 있는 노쇼 후보: 기준 시각보다 앞서 난 후보이고, 아직 (스터디, 사용자)의 현재 판정인 것. id 가
     * {@code afterId} 보다 큰 것을 작은 것부터 본다.
     */
    @Query("""
            select e from AttendanceEvent e
            where e.type = com.everystudy.trust.domain.AttendanceEventType.NO_SHOW_CANDIDATE
              and e.occurredAt < :cutoff and e.id > :afterId
              and not exists (select 1 from AttendanceEvent n
                              where n.studyId = e.studyId and n.userId = e.userId
                                and (n.occurredAt > e.occurredAt or (n.occurredAt = e.occurredAt and n.id > e.id)))
            order by e.id
            """)
    List<AttendanceEvent> findConfirmableCandidates(
            @Param("cutoff") Instant cutoff, @Param("afterId") Long afterId, Pageable pageable);
}
