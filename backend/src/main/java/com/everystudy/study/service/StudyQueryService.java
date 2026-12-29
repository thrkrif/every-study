package com.everystudy.study.service;

import com.everystudy.common.code.JobCode;
import com.everystudy.common.error.BusinessException;
import com.everystudy.common.error.CommonErrorCode;
import com.everystudy.common.time.TimeProvider;
import com.everystudy.study.domain.MemberStatus;
import com.everystudy.study.domain.Study;
import com.everystudy.study.domain.StudyKind;
import com.everystudy.study.domain.StudyMember;
import com.everystudy.study.domain.StudyStatus;
import com.everystudy.study.repository.StudyMemberRepository;
import com.everystudy.study.repository.StudyRepository;
import com.everystudy.study.repository.StudySearchCondition;
import com.everystudy.study.repository.StudySearchCondition.Sort;
import com.everystudy.study.repository.StudySearchRepository;
import com.everystudy.study.repository.StudySummaryRow;
import com.everystudy.study.repository.StudyWaitingRepository;
import com.everystudy.user.service.PublicUser;
import com.everystudy.user.service.UserDirectory;
import com.everystudy.user.service.UserErrorCode;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 스터디 목록·상세·참여자 목록 (PRD 4.3, API 4장). */
@Service
public class StudyQueryService {

    private final StudyRepository studies;
    private final StudyMemberRepository members;
    private final StudyWaitingRepository waiting;
    private final StudySearchRepository search;
    private final UserDirectory users;
    private final PersonMetrics metrics;
    private final StudyProperties properties;
    private final OnlineMeetingProperties online;
    private final TimeProvider time;

    StudyQueryService(
            StudyRepository studies,
            StudyMemberRepository members,
            StudyWaitingRepository waiting,
            StudySearchRepository search,
            UserDirectory users,
            PersonMetrics metrics,
            StudyProperties properties,
            OnlineMeetingProperties online,
            TimeProvider time) {
        this.studies = studies;
        this.members = members;
        this.waiting = waiting;
        this.search = search;
        this.users = users;
        this.metrics = metrics;
        this.properties = properties;
        this.online = online;
        this.time = time;
    }

    /**
     * 목록 조건. 형식(코드, 범위)은 웹 계층이 검사했다.
     *
     * @param regionCodes   권역 코드. 그 권역의 대면 스터디만. 비어 있으면 전체. 비대면은 이 조건과 관계없이 나온다 (PRD 4.3)
     * @param kind          진행 방식 {@code OFFLINE}/{@code ONLINE}. {@code null} 이면 둘 다
     * @param jobCode       희망 직군에 이 대분류가 명시된 스터디만
     * @param myJob         내 직군이 신청할 수 있는 스터디만 (로그인 필요)
     * @param includeClosed 시작 전인 마감 스터디도 보여 준다
     * @param date          이 날짜(한국 시간)에 시작하는 스터디만. {@code null} 이면 전체
     * @param sort          {@code latest}(최신순) 또는 {@code deadline}(마감임박순 = 시작이 빠른 순)
     */
    public record SearchQuery(
            Set<String> regionCodes,
            String kind,
            String topicCode,
            String jobCode,
            boolean myJob,
            boolean includeClosed,
            LocalDate date,
            String sort,
            String cursor,
            int size) {

        Sort sortOrder() {
            return "deadline".equals(sort) ? Sort.DEADLINE : Sort.LATEST;
        }
    }

    /**
     * 공개 목록. 이미 시작했거나 끝난 스터디는 보여 주지 않는다 (PLAN D-22).
     *
     * @param viewerId 로그인 회원. 비회원이면 {@code null}
     * @throws BusinessException {@code myJob} 인데 비로그인이면 {@code UNAUTHENTICATED}, 직군이 없으면 {@code ONBOARDING_REQUIRED}
     */
    @Transactional(readOnly = true)
    public StudyViews.Page search(SearchQuery query, Long viewerId) {
        Instant now = time.now();
        StudySearchCondition condition = new StudySearchCondition(
                query.regionCodes(),
                query.kind() == null ? null : StudyKind.valueOf(query.kind()),
                query.topicCode(),
                query.jobCode(),
                query.myJob() ? myJobCategory(viewerId) : null,
                query.includeClosed(),
                now,
                now.plusSeconds(properties.checkinOpensBeforeMinutes() * 60L),
                startRangeOf(query.date()),
                query.sortOrder(),
                StudyCursor.decode(query.cursor(), query.sortOrder()),
                query.size());

        List<StudySummaryRow> rows = search.search(condition);
        boolean hasNext = rows.size() > query.size();
        List<StudySummaryRow> page = hasNext ? rows.subList(0, query.size()) : rows;

        List<Long> hostIds = page.stream().map(StudySummaryRow::hostId).toList();
        Map<Long, PublicUser> hosts = users.findPublic(hostIds);
        Map<Long, StudyViews.HostStats> hostStats = metrics.hostStatsOf(hostIds);
        List<StudyViews.Summary> items =
                page.stream().map(row -> summary(row, hosts, hostStats, now)).toList();
        String nextCursor = null;
        if (hasNext) {
            StudySummaryRow last = page.getLast();
            nextCursor = StudyCursor.encode(query.sortOrder(), last.id(), last.startAt());
        }
        return new StudyViews.Page(items, nextCursor);
    }

    /**
     * 비대면 상시 공부방 목록 (PRD 4.15). 날짜 목록과 따로 목록 위 묶음에 보인다. 최근 입장 인원이 많은 순, 같으면 새로 연
     * 순이고 설정값 개수까지다. 페이지가 없다.
     *
     * @param viewerId 로그인 회원. 비회원이면 {@code null}
     * @throws BusinessException {@code myJob} 인데 비로그인이면 {@code UNAUTHENTICATED}, 직군이 없으면 {@code ONBOARDING_REQUIRED}
     */
    @Transactional(readOnly = true)
    public List<StudyViews.Summary> alwaysOpen(String topicCode, String jobCode, boolean myJob, Long viewerId) {
        Instant now = time.now();
        List<StudySummaryRow> rows = search.searchAlwaysOpen(
                topicCode,
                jobCode,
                myJob ? myJobCategory(viewerId) : null,
                recentEntrySince(now),
                online.alwaysOpenListLimit());
        List<Long> hostIds = rows.stream().map(StudySummaryRow::hostId).toList();
        Map<Long, PublicUser> hosts = users.findPublic(hostIds);
        Map<Long, StudyViews.HostStats> hostStats = metrics.hostStatsOf(hostIds);
        return rows.stream().map(row -> summary(row, hosts, hostStats, now)).toList();
    }

    /** 최근 입장 인원을 세는 시작 시각 (PRD 4.15, 설정값 일수 전). */
    private Instant recentEntrySince(Instant now) {
        return now.minus(Duration.ofDays(online.recentEntryDays()));
    }

    /** 한국 시간 그날 0시부터 다음 날 0시 전까지 */
    private static StudySearchCondition.StartRange startRangeOf(LocalDate date) {
        if (date == null) {
            return null;
        }
        return new StudySearchCondition.StartRange(
                date.atStartOfDay(TimeProvider.KOREA).toInstant(),
                date.plusDays(1).atStartOfDay(TimeProvider.KOREA).toInstant());
    }

    /**
     * 상세. 비회원도 볼 수 있고, 종료·파투된 스터디도 주소로 열면 보인다.
     *
     * @throws BusinessException 없으면 {@code NOT_FOUND}
     */
    @Transactional(readOnly = true)
    public StudyViews.Detail detail(long studyId, Long viewerId) {
        Study study = studies.findById(studyId).orElseThrow(() -> new BusinessException(CommonErrorCode.NOT_FOUND));
        List<StudyMember> active = members.findByStudyIdAndStatusOrderByJoinedAtAscIdAsc(studyId, MemberStatus.ACTIVE);
        Map<Long, PublicUser> people = peopleOf(study, active);
        Map<Long, StudyViews.Trust> trusts = metrics.trustOf(people.keySet());
        Map<Long, StudyViews.HostStats> hostStats = metrics.hostStatsOf(List.of(study.getHostId()));
        Instant now = time.now();

        // 신청이 닫힌 뒤에 남은 대기 행은 무효다. 삭제는 종료 처리에서 한다 (PLAN X-16).
        Instant joinClosesAt = StudyTimeline.joinClosesAt(study, properties);
        boolean online = study.getKind() == StudyKind.ONLINE;
        boolean waitingValid = study.getStatus() == StudyStatus.ACTIVE && StudyTimeline.before(now, joinClosesAt);
        StudyViews.MyState myState = myState(study, active, viewerId, waitingValid);
        boolean isHost = myState == StudyViews.MyState.HOST;
        int others = (int) active.stream()
                .filter(member -> !member.getUserId().equals(study.getHostId()))
                .count();

        Study.Meeting meeting = study.getMeeting();
        boolean member = myState == StudyViews.MyState.HOST || myState == StudyViews.MyState.MEMBER;
        Integer recentEntrants = study.isAlwaysOpen()
                ? (int) active.stream()
                        .filter(m -> m.getLastEnteredAt() != null
                                && !m.getLastEnteredAt().isBefore(recentEntrySince(now)))
                        .count()
                : null;
        return new StudyViews.Detail(
                study.getId(),
                study.getKind().name(),
                study.getTitle(),
                study.getDescription(),
                study.getTopicCode(),
                study.getDistrictCode(),
                meeting == null ? null : meeting.service(),
                // 링크는 참여가 확정된 사람(주최자 포함)에게만 준다 (PRD 4.2)
                meeting != null && member ? meeting.url() : null,
                study.getPlace(),
                study.getStartAt(),
                study.getDurationMin(),
                study.getSessionDate(),
                study.getStatus().name(),
                StudyTimeline.isRecruiting(study.getStatus(), joinClosesAt, active.size(), study.getCapacity(), now),
                joinClosesAt,
                study.getCapacity(),
                active.size(),
                study.isAlwaysOpen(),
                recentEntrants,
                study.getTargetJobCodes().stream().sorted().toList(),
                study.getEntryCriteria(),
                host(study.getHostId(), people, hostStats),
                memberViews(active, people, trusts),
                myState,
                StudyTimeline.isScheduleEditable(study, others, now),
                online ? null : StudyTimeline.checkinOpensAt(study.getStartAt(), properties),
                online ? null : StudyTimeline.checkinClosesAt(study.getStartAt(), properties),
                isHost ? (waitingValid ? (int) waiting.countByStudyId(studyId) : 0) : null);
    }

    /**
     * 참여자 목록. 그 스터디의 {@code ACTIVE} 참여자(주최자 포함)만 볼 수 있다.
     *
     * @throws BusinessException 없으면 {@code NOT_FOUND}, 참여자가 아니면 {@code FORBIDDEN}
     */
    @Transactional(readOnly = true)
    public List<StudyViews.Member> members(long studyId, long viewerId) {
        Study study = studies.findById(studyId).orElseThrow(() -> new BusinessException(CommonErrorCode.NOT_FOUND));
        List<StudyMember> active = members.findByStudyIdAndStatusOrderByJoinedAtAscIdAsc(studyId, MemberStatus.ACTIVE);
        if (active.stream().noneMatch(member -> member.getUserId() == viewerId)) {
            throw new BusinessException(CommonErrorCode.FORBIDDEN);
        }
        Map<Long, PublicUser> people = peopleOf(study, active);
        return memberViews(active, people, metrics.trustOf(people.keySet()));
    }

    private String myJobCategory(Long viewerId) {
        if (viewerId == null) {
            throw new BusinessException(CommonErrorCode.UNAUTHENTICATED);
        }
        PublicUser me = users.findPublic(List.of(viewerId)).get(viewerId);
        if (me == null) {
            throw new BusinessException(CommonErrorCode.UNAUTHENTICATED);
        }
        return JobCode.find(me.jobCode())
                .map(job -> job.category().name())
                .orElseThrow(() -> new BusinessException(UserErrorCode.ONBOARDING_REQUIRED));
    }

    private StudyViews.Summary summary(
            StudySummaryRow row, Map<Long, PublicUser> hosts, Map<Long, StudyViews.HostStats> hostStats, Instant now) {
        Instant joinClosesAt =
                StudyTimeline.joinClosesAt(StudyKind.valueOf(row.kind()), row.startAt(), row.durationMin(), properties);
        return new StudyViews.Summary(
                row.id(),
                row.kind(),
                row.title(),
                row.topicCode(),
                row.districtCode(),
                row.meetingService(),
                row.startAt(),
                row.durationMin(),
                row.capacity(),
                row.memberCount(),
                row.durationMin() == null,
                row.recentEntrantCount(),
                StudyTimeline.isRecruiting(StudyStatus.ACTIVE, joinClosesAt, row.memberCount(), row.capacity(), now),
                joinClosesAt,
                row.targetJobCodes(),
                new Study.EntryCriteria(row.minAttendanceRate()),
                host(row.hostId(), hosts, hostStats));
    }

    private Map<Long, PublicUser> peopleOf(Study study, List<StudyMember> active) {
        Set<Long> ids = new HashSet<>();
        ids.add(study.getHostId());
        active.forEach(member -> ids.add(member.getUserId()));
        return users.findPublic(ids);
    }

    private static StudyViews.Host host(
            long hostId, Map<Long, PublicUser> people, Map<Long, StudyViews.HostStats> hostStats) {
        PublicUser host = people.get(hostId);
        return new StudyViews.Host(hostId, host == null ? null : host.nickname(), hostStats.get(hostId));
    }

    private static List<StudyViews.Member> memberViews(
            List<StudyMember> active, Map<Long, PublicUser> people, Map<Long, StudyViews.Trust> trusts) {
        return active.stream()
                .map(member -> {
                    PublicUser user = people.get(member.getUserId());
                    return new StudyViews.Member(
                            member.getUserId(), user == null ? null : user.nickname(), trusts.get(member.getUserId()));
                })
                .toList();
    }

    private StudyViews.MyState myState(Study study, List<StudyMember> active, Long viewerId, boolean waitingValid) {
        if (viewerId == null) {
            return StudyViews.MyState.NONE;
        }
        if (viewerId.equals(study.getHostId())) {
            return StudyViews.MyState.HOST;
        }
        if (active.stream().anyMatch(member -> member.getUserId().equals(viewerId))) {
            return StudyViews.MyState.MEMBER;
        }
        if (members.findByStudyIdAndUserId(study.getId(), viewerId)
                .filter(StudyMember::isKicked)
                .isPresent()) {
            return StudyViews.MyState.KICKED;
        }
        return waitingValid && waiting.existsByStudyIdAndUserId(study.getId(), viewerId)
                ? StudyViews.MyState.WAITING
                : StudyViews.MyState.NONE;
    }
}
