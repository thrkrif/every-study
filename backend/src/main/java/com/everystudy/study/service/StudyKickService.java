package com.everystudy.study.service;

import com.everystudy.common.error.BusinessException;
import com.everystudy.common.error.CommonErrorCode;
import com.everystudy.common.error.FieldViolation;
import com.everystudy.common.error.InvalidInputException;
import com.everystudy.common.time.TimeProvider;
import com.everystudy.notification.service.NotificationRecorder;
import com.everystudy.notification.service.NotificationRequest;
import com.everystudy.notification.service.NotificationType;
import com.everystudy.study.domain.MemberStatus;
import com.everystudy.study.domain.Study;
import com.everystudy.study.domain.StudyKind;
import com.everystudy.study.domain.StudyMember;
import com.everystudy.study.domain.StudyStatus;
import com.everystudy.study.event.MemberLeft;
import com.everystudy.study.repository.StudyMemberRepository;
import com.everystudy.study.repository.StudyRepository;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 비대면 주최자의 참여자 내보내기 (PRD 4.13 v0.35, FR-1304, API 4장). 누구나 링크로 들어오는 열린 공부방이라 방해하는 사람을
 * 그 스터디에서 내보낼 수 있게 한다. 대면에는 강퇴가 없다(출석 기록이 걸려 있어 악용될 수 있다, PRD 9장).
 *
 * <p>참여·나가기와 같은 {@code study} 행 락 안에서 처리한다 (ARCHITECTURE 4.2). 내보내진 사람은 {@code KICKED} 가 되어
 * 회의 링크·채팅방이 막히고 그 스터디에 다시 참여·대기할 수 없다. 감점·출석 이벤트·감사 로그는 남기지 않는다(운영자 조치가
 * 아니고, 서비스 전체에서 막는 것은 신고와 이용 정지뿐이다).
 */
@Service
public class StudyKickService {

    private final StudyRepository studies;
    private final StudyMemberRepository members;
    private final NotificationRecorder notifications;
    private final WaitingNotifier waitingNotifier;
    private final StudyLockProperties lock;
    private final TimeProvider time;
    private final ApplicationEventPublisher events;

    StudyKickService(
            StudyRepository studies,
            StudyMemberRepository members,
            NotificationRecorder notifications,
            WaitingNotifier waitingNotifier,
            StudyLockProperties lock,
            TimeProvider time,
            ApplicationEventPublisher events) {
        this.studies = studies;
        this.members = members;
        this.notifications = notifications;
        this.waitingNotifier = waitingNotifier;
        this.lock = lock;
        this.time = time;
        this.events = events;
    }

    /**
     * 검사 순서: 스터디 없음 {@code NOT_FOUND} → 주최자가 아님 {@code FORBIDDEN} → 대면 {@code KICK_NOT_ALLOWED} → 종료·파투·
     * 끝나는 시각 이후 {@code STUDY_CLOSED} → 자기 자신 {@code VALIDATION_FAILED} → 대상이 {@code ACTIVE} 참여자가 아님
     * {@code NOT_FOUND} (API 4장). 채팅 구독 종료와 예약 알림 취소는 나가기와 같은 {@link MemberLeft} 로 한다.
     *
     * @throws org.springframework.dao.PessimisticLockingFailureException 락 대기 시간 초과 ({@code LOCK_TIMEOUT})
     */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void kick(long studyId, long hostId, long targetUserId) {
        Study study = studies.findByIdForUpdate(studyId, lock.timeout())
                .orElseThrow(() -> new BusinessException(CommonErrorCode.NOT_FOUND));
        boolean activeHost = study.getHostId().equals(hostId)
                && members.findByStudyIdAndUserId(studyId, hostId)
                        .filter(StudyMember::isActive)
                        .isPresent();
        if (!activeHost) {
            throw new BusinessException(CommonErrorCode.FORBIDDEN);
        }
        if (study.getKind() != StudyKind.ONLINE) {
            throw new BusinessException(StudyErrorCode.KICK_NOT_ALLOWED);
        }
        Instant now = time.now();
        // 상시 공부방은 끝이 없어 진행 중이면 언제든 내보낼 수 있다 (PRD 4.15)
        Instant endsAt = study.getEndsAt();
        if (study.getStatus() != StudyStatus.ACTIVE || !StudyTimeline.before(now, endsAt)) {
            throw new BusinessException(StudyErrorCode.STUDY_CLOSED);
        }
        if (targetUserId == hostId) {
            throw new InvalidInputException(List.of(new FieldViolation("userId", "자기 자신은 내보낼 수 없습니다")));
        }
        StudyMember target = members.findByStudyIdAndUserId(studyId, targetUserId)
                .filter(StudyMember::isActive)
                .orElseThrow(() -> new BusinessException(CommonErrorCode.NOT_FOUND));

        long activeBefore = members.countByStudyIdAndStatus(studyId, MemberStatus.ACTIVE);
        target.kick(now);
        events.publishEvent(new MemberLeft(studyId, targetUserId));
        notifyKicked(study, targetUserId, now, endsAt != null ? endsAt : now.plus(Duration.ofDays(1)));
        if (study.isFull(activeBefore)) {
            waitingNotifier.notifySeatOpened(study, "KICK-" + targetUserId, now);
        }
    }

    private void notifyKicked(Study study, long userId, Instant now, Instant endsAt) {
        notifications.record(NotificationRequest.allChannels(
                userId,
                NotificationType.KICKED,
                study.getId(),
                "스터디에서 나가게 되었어요",
                "'" + WaitingNotifier.abbreviate(study.getTitle()) + "' 의 주최자가 회원님을 내보냈어요. 이 스터디에는 다시 참여할 수 없어요.",
                "KICKED:" + study.getId() + ":" + userId,
                now,
                endsAt));
    }
}
