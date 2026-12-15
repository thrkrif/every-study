package com.everystudy.study.repository;

import com.everystudy.study.domain.MemberStatus;
import com.everystudy.study.domain.StudyMember;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface StudyMemberRepository extends JpaRepository<StudyMember, Long> {

    /** 참여 순서대로. 주최자도 들어 있다. */
    List<StudyMember> findByStudyIdAndStatusOrderByJoinedAtAscIdAsc(Long studyId, MemberStatus status);

    long countByStudyIdAndStatus(Long studyId, MemberStatus status);

    /** 나간 행도 찾는다. 같은 사람은 한 스터디에 한 행이다. */
    Optional<StudyMember> findByStudyIdAndUserId(Long studyId, Long userId);

    /** 회원이 {@code ACTIVE} 인 스터디 번호, 작은 것부터. 탈퇴할 때 스터디마다 잠금을 같은 순서로 잡으려고 정렬한다. */
    @org.springframework.data.jpa.repository.Query(
            "select m.studyId from StudyMember m where m.userId = :userId and m.status = com.everystudy.study.domain.MemberStatus.ACTIVE order by m.studyId")
    List<Long> findActiveStudyIds(@org.springframework.data.repository.query.Param("userId") Long userId);

    /**
     * 두 회원이 이미 시작한 스터디에 함께 있었는가. 시작 시각에 참여 중이었다는 것은 지금 {@code ACTIVE} 이거나 시작 뒤에
     * 나갔다는 뜻이다(시작 전에 나간 사람은 만나지 않았다). 사용자 신고의 범위다 (PRD 4.11 v0.31).
     */
    @org.springframework.data.jpa.repository.Query("""
            select count(s) > 0 from Study s, StudyMember a, StudyMember b
            where a.studyId = s.id and b.studyId = s.id and a.userId = :first and b.userId = :second
              and s.startAt <= :now
              and (a.status = com.everystudy.study.domain.MemberStatus.ACTIVE or a.leftAt >= s.startAt)
              and (b.status = com.everystudy.study.domain.MemberStatus.ACTIVE or b.leftAt >= s.startAt)
            """)
    boolean metInStartedStudy(
            @org.springframework.data.repository.query.Param("first") Long first,
            @org.springframework.data.repository.query.Param("second") Long second,
            @org.springframework.data.repository.query.Param("now") java.time.Instant now);
}
