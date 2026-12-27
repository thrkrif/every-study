package com.everystudy.study.repository;

import com.everystudy.study.domain.Study;
import com.everystudy.study.domain.StudyStatus;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface StudyRepository extends JpaRepository<Study, Long>, StudyLockRepository {

    /**
     * 종료 처리 대상: 진행 중이고, 세션 날짜가 {@code date} 보다 앞서고, 끝나는 시각(시작 + 진행 시간)이 {@code now} 이전인
     * 스터디 id. 오래된 것부터. 자정을 넘겨 진행하는 스터디는 끝날 때까지 기다린다 (PRD 4.14 v0.36).
     */
    @Query(
            value = "SELECT s.id FROM study s WHERE s.status = 'ACTIVE' AND s.session_date < :date"
                    + " AND DATE_ADD(s.start_at, INTERVAL s.duration_min MINUTE) <= :now"
                    + " ORDER BY s.session_date, s.id",
            nativeQuery = true)
    List<Long> findIdsDueToEnd(@Param("date") LocalDate date, @Param("now") Instant now, Pageable pageable);

    /**
     * 판정 대상: 대면이고, 판정하지 않았고, 시작이 {@code startedBefore} 보다 앞선 스터디 id (상태는 가리지 않는다). 오래된
     * 것부터. 비대면은 출석 체크가 없어 판정하지 않는다 (PRD 4.6 v0.35).
     */
    @Query("select s.id from Study s where s.kind = com.everystudy.study.domain.StudyKind.OFFLINE"
            + " and s.judgedAt is null and s.startAt < :startedBefore order by s.startAt, s.id")
    List<Long> findUnjudgedIdsStartedBefore(@Param("startedBefore") Instant startedBefore, Pageable pageable);

    /** 지금 주최자가 {@code hostIds} 에 드는 스터디 중 {@code status} 인 것을 주최자별로 센다. 없는 주최자는 결과에 없다. */
    @Query("select new com.everystudy.study.repository.HostedCount(s.hostId, count(s)) "
            + "from Study s where s.hostId in :hostIds and s.status = :status group by s.hostId")
    List<HostedCount> countByHostIdsAndStatus(
            @Param("hostIds") Collection<Long> hostIds, @Param("status") StudyStatus status);
}
