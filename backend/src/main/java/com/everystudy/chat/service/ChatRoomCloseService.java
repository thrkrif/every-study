package com.everystudy.chat.service;

import com.everystudy.chat.repository.ChatRoomRepository;
import com.everystudy.common.scheduling.SchedulerProperties;
import com.everystudy.common.time.TimeProvider;
import com.everystudy.study.service.StudySessions;
import java.time.Instant;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 진행 시간(시작 + 진행 시간)이 끝난 스터디의 채팅방을 닫는다 (PRD 4.14 v0.34, PLAN T-108, 결정 D-30). 닫는 방식은 종료·파투와
 * 같다({@link ChatRoomLifecycle#close}): 상태 {@code CLOSED}, 보관 기간 뒤 삭제 시각 기록, 커밋 뒤 구독자에게 폐쇄 알림.
 *
 * <p>한 번에 {@code batchLimit} 개 방까지, 방마다 별도 트랜잭션이다. 남은 방은 다음 실행이 이어서 닫고, 다시 실행해도 결과가
 * 같다(이미 닫힌 방은 그대로).
 */
@Service
public class ChatRoomCloseService {

    private static final Logger log = LoggerFactory.getLogger(ChatRoomCloseService.class);

    private final ChatRoomRepository rooms;
    private final StudySessions sessions;
    private final ChatRoomLifecycle lifecycle;
    private final SchedulerProperties scheduler;
    private final TimeProvider time;
    private final TransactionTemplate tx;

    ChatRoomCloseService(
            ChatRoomRepository rooms,
            StudySessions sessions,
            ChatRoomLifecycle lifecycle,
            SchedulerProperties scheduler,
            TimeProvider time,
            TransactionTemplate tx) {
        this.rooms = rooms;
        this.sessions = sessions;
        this.lifecycle = lifecycle;
        this.scheduler = scheduler;
        this.time = time;
        this.tx = tx;
    }

    /** @return 이번에 닫은 방 수 */
    public int closeFinished() {
        Instant now = time.now();
        List<Long> finished = sessions.finishedAmong(rooms.findOpenStudyIds(), now).stream()
                .limit(scheduler.batchLimit())
                .toList();
        int closed = 0;
        for (long studyId : finished) {
            try {
                Boolean done = tx.execute(status -> lifecycle.close(studyId));
                if (Boolean.TRUE.equals(done)) {
                    closed++;
                }
            } catch (RuntimeException e) {
                log.error("스터디 {} 채팅방 닫기 실패. 다음 방을 계속 처리한다", studyId, e);
            }
        }
        return closed;
    }
}
