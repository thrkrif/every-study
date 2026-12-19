package com.everystudy.chat.service;

import com.everystudy.common.scheduling.JobRunner;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * 끝나는 시각이 지난 스터디의 채팅방 닫기를 주기적으로 부른다 (ARCHITECTURE 4.7, PLAN T-108). 주기 기본 1분이라 끝나는
 * 시각보다 최대 1분 늦게 닫힌다.
 */
@Component
class ChatRoomCloseJob {

    private final ChatRoomCloseService service;
    private final JobRunner runner;

    ChatRoomCloseJob(ChatRoomCloseService service, JobRunner runner) {
        this.service = service;
        this.runner = runner;
    }

    @Scheduled(fixedDelayString = "${everystudy.scheduler.chat-close-delay:PT1M}")
    void run() {
        runner.run("chat-close", service::closeFinished);
    }
}
