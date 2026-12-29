package com.everystudy.study.service;

import com.everystudy.common.error.BusinessException;
import com.everystudy.common.error.FieldViolation;
import com.everystudy.common.error.InvalidInputException;
import com.everystudy.common.time.TimeProvider;
import com.everystudy.study.domain.Study;
import com.everystudy.study.domain.StudyKind;
import com.everystudy.study.domain.StudyMember;
import com.everystudy.study.event.StudyCreated;
import com.everystudy.study.repository.StudyMemberRepository;
import com.everystudy.study.repository.StudyRepository;
import com.everystudy.trust.service.SanctionService;
import com.everystudy.user.service.UserAccountService;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 스터디 개설 (PRD 4.2, API 4장). */
@Service
public class StudyCreationService {

    private final StudyRepository studies;
    private final StudyMemberRepository members;
    private final UserAccountService users;
    private final SanctionService sanctions;
    private final StudyProperties properties;
    private final OnlineMeetingProperties online;
    private final TimeProvider time;
    private final ApplicationEventPublisher events;

    StudyCreationService(
            StudyRepository studies,
            StudyMemberRepository members,
            UserAccountService users,
            SanctionService sanctions,
            StudyProperties properties,
            OnlineMeetingProperties online,
            TimeProvider time,
            ApplicationEventPublisher events) {
        this.studies = studies;
        this.members = members;
        this.users = users;
        this.sanctions = sanctions;
        this.properties = properties;
        this.online = online;
        this.time = time;
        this.events = events;
    }

    /**
     * 스터디를 만들고 주최자를 참여자로 넣는다. 채팅방은 {@link StudyCreated} 를 받은 {@code chat} 모듈이
     * 같은 트랜잭션에서 만든다. 어느 하나가 실패하면 전부 롤백된다.
     *
     * @return 새 스터디 ID
     * @throws com.everystudy.common.error.BusinessException 온보딩 전이면 {@code ONBOARDING_REQUIRED}, 개설 제한·이용 정지 중이면
     *         {@code USER_RESTRICTED}(응답에 {@code until})
     * @throws InvalidInputException 시각·정원·입장 기준이 규칙에 맞지 않음
     */
    @Transactional
    public long create(long hostId, CreateStudyCommand command) {
        users.requireOnboarded(hostId);
        Instant now = time.now();
        sanctions.hostRestrictedUntil(hostId, now).ifPresent(until -> {
            throw new BusinessException(StudyErrorCode.USER_RESTRICTED, null, Map.of("until", until));
        });
        List<FieldViolation> violations = StudyCreationRules.check(command, now, properties, online);
        if (!violations.isEmpty()) {
            throw new InvalidInputException(violations);
        }

        Study study = studies.save(
                command.alwaysOpen()
                        ? alwaysOpen(hostId, command, now)
                        : Study.open(
                                hostId,
                                command.title(),
                                command.description(),
                                command.topicCode(),
                                venueOf(command),
                                command.targetJobCodes(),
                                command.startAt(),
                                command.durationMin(),
                                StudyCreationRules.sessionDate(command.startAt()),
                                command.capacity(),
                                command.entryCriteria(),
                                now));
        members.save(StudyMember.join(study.getId(), hostId, now));
        events.publishEvent(new StudyCreated(study.getId(), hostId));
        return study.getId();
    }

    /**
     * 상시 공부방은 날짜·정원 없이 지금 연다 (PRD 4.15). 시작 시각은 지금, 세션 날짜는 오늘(KST)이다. 시간을 정한 비대면은
     * 대면처럼 {@link Study#open} 으로 만든다 (v0.42).
     */
    private Study alwaysOpen(long hostId, CreateStudyCommand command, Instant now) {
        String url = command.meetingUrl();
        return Study.openAlwaysOpen(
                hostId,
                command.title(),
                command.description(),
                command.topicCode(),
                new Study.Meeting(url, online.serviceOf(url).orElseThrow()),
                command.targetJobCodes(),
                StudyCreationRules.sessionDate(now),
                now);
    }

    private Study.Venue venueOf(CreateStudyCommand command) {
        if (command.kind() == StudyKind.OFFLINE) {
            return Study.Venue.offline(
                    StudyCreationRules.regionOf(command.place()).orElseThrow(), command.place());
        }
        String url = command.meetingUrl();
        return Study.Venue.online(new Study.Meeting(url, online.serviceOf(url).orElseThrow()));
    }
}
