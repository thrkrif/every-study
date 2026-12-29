package com.everystudy.study.service;

import com.everystudy.common.error.BusinessException;
import com.everystudy.common.error.CommonErrorCode;
import com.everystudy.common.time.TimeProvider;
import com.everystudy.notification.service.NotificationRecorder;
import com.everystudy.notification.service.NotificationRequest;
import com.everystudy.notification.service.NotificationType;
import com.everystudy.study.domain.MemberStatus;
import com.everystudy.study.domain.Study;
import com.everystudy.study.domain.StudyKind;
import com.everystudy.study.domain.StudyMember;
import com.everystudy.study.domain.StudyStatus;
import com.everystudy.study.event.StudyEnded;
import com.everystudy.study.repository.StudyMemberRepository;
import com.everystudy.study.repository.StudyRepository;
import com.everystudy.study.repository.StudyWaitingRepository;
import java.time.Duration;
import java.time.Instant;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 비대면 공부방의 회의방 입장 기록과 주최자의 공부방 닫기 (PRD 4.15, API 4장, PLAN T-136).
 *
 * <p>입장 기록은 내 참여 행의 시각 하나만 고쳐 다른 사람과 겹칠 일이 없어 {@code study} 행을 잠그지 않는다. 닫기는 승계·나가기와
 * 겹치면 안 되므로 {@code study} 행을 잠근 안에서 한다 (ADR-0004 결정 1).
 */
@Service
public class OnlineRoomService {

    /** 닫힘 알림의 유효 기간. 상시 공부방은 끝나는 시각이 없어 하루로 둔다. */
    private static final Duration CLOSED_NOTICE_VALID = Duration.ofDays(1);

    private final StudyRepository studies;
    private final StudyMemberRepository members;
    private final StudyWaitingRepository waiting;
    private final NotificationRecorder notifications;
    private final StudyLockProperties lock;
    private final TimeProvider time;
    private final ApplicationEventPublisher events;

    OnlineRoomService(
            StudyRepository studies,
            StudyMemberRepository members,
            StudyWaitingRepository waiting,
            NotificationRecorder notifications,
            StudyLockProperties lock,
            TimeProvider time,
            ApplicationEventPublisher events) {
        this.studies = studies;
        this.members = members;
        this.waiting = waiting;
        this.notifications = notifications;
        this.lock = lock;
        this.time = time;
        this.events = events;
    }

    /**
     * 회의방 들어가기를 눌렀다고 남긴다. 상시 공부방의 최근 입장 인원은 이 시각으로 센다 (PRD 4.15). 들어갈 때마다 쌓지 않고
     * 마지막 시각만 둔다.
     *
     * @throws BusinessException 없으면 {@code NOT_FOUND}, 비대면이 아니거나 {@code ACTIVE} 참여자가 아니면 {@code FORBIDDEN},
     *                           종료·파투면 {@code STUDY_CLOSED}
     */
    @Transactional
    public void enterMeeting(long studyId, long userId) {
        Study study = studies.findById(studyId).orElseThrow(() -> new BusinessException(CommonErrorCode.NOT_FOUND));
        StudyMember member = members.findByStudyIdAndUserId(studyId, userId)
                .filter(StudyMember::isActive)
                .orElse(null);
        if (study.getKind() != StudyKind.ONLINE || member == null) {
            throw new BusinessException(CommonErrorCode.FORBIDDEN);
        }
        if (study.getStatus() != StudyStatus.ACTIVE) {
            throw new BusinessException(StudyErrorCode.STUDY_CLOSED);
        }
        member.enterMeeting(time.now());
    }

    /**
     * 주최자가 상시 공부방을 닫는다 (PRD 4.15). 참여자가 있어도 언제든 닫을 수 있고 감점이 없다. 주최자의 나가기도 같은 결과다. 상태는 종료이고, 남은 참여자에게
     * 알린다. 채팅방 폐쇄는 {@link StudyEnded} 를 받은 쪽이 같은 트랜잭션에서 한다. 상시 공부방은 정원이 없어 대기 행이 없지만
     * 종료 처리와 같게 지운다 (PLAN X-16).
     *
     * @throws BusinessException 없으면 {@code NOT_FOUND}, 지금의 주최자가 아니거나 상시 공부방이 아니면 {@code FORBIDDEN},
     *                           종료·파투면 {@code STUDY_CLOSED}
     * @throws org.springframework.dao.PessimisticLockingFailureException 락 대기 시간 초과 ({@code LOCK_TIMEOUT})
     */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void close(long studyId, long userId) {
        Study study = studies.findByIdForUpdate(studyId, lock.timeout())
                .orElseThrow(() -> new BusinessException(CommonErrorCode.NOT_FOUND));
        boolean activeHost = study.getHostId().equals(userId)
                && members.findByStudyIdAndUserId(studyId, userId)
                        .filter(StudyMember::isActive)
                        .isPresent();
        if (!activeHost || !study.isAlwaysOpen()) {
            throw new BusinessException(CommonErrorCode.FORBIDDEN);
        }
        if (study.getStatus() != StudyStatus.ACTIVE) {
            throw new BusinessException(StudyErrorCode.STUDY_CLOSED);
        }
        closeLocked(study, userId, time.now());
    }

    /**
     * 잠근 상시 공부방을 닫는다. 주최자가 나가기를 눌렀을 때도 승계 없이 이 처리를 쓴다 (PRD 4.15 v0.41,
     * {@link StudyLeaveService#leave}). 호출하는 쪽이 {@code study} 행을 잠그고, 진행 중인 상시 공부방인지와 주최자인지를 이미
     * 확인했어야 한다.
     */
    void closeLocked(Study study, long hostId, Instant now) {
        study.end(now);
        waiting.deleteByStudyId(study.getId());
        notifyClosed(study, hostId, now);
        events.publishEvent(new StudyEnded(study.getId()));
    }

    private void notifyClosed(Study study, long hostId, Instant now) {
        String body = "'" + WaitingNotifier.abbreviate(study.getTitle()) + "' 공부방을 주최자가 닫았어요. 다른 공부방을 찾아보세요.";
        for (StudyMember member :
                members.findByStudyIdAndStatusOrderByJoinedAtAscIdAsc(study.getId(), MemberStatus.ACTIVE)) {
            long memberId = member.getUserId();
            if (memberId == hostId) {
                continue;
            }
            notifications.record(NotificationRequest.allChannels(
                    memberId,
                    NotificationType.STUDY_CANCELLED,
                    study.getId(),
                    "공부방이 닫혔어요",
                    body,
                    "STUDY_CLOSED:" + study.getId() + ":" + memberId,
                    now,
                    now.plus(CLOSED_NOTICE_VALID)));
        }
    }
}
