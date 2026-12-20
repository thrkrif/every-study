package com.everystudy.user.service;

import com.everystudy.common.scheduling.JobRunner;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** 보관 기간이 지난 하루 활동 기록 정리를 주기적으로 부른다 (ARCHITECTURE 4.7). */
@Component
class UserActivityCleanupJob {

    private final UserActivityCleanupService service;
    private final JobRunner runner;

    UserActivityCleanupJob(UserActivityCleanupService service, JobRunner runner) {
        this.service = service;
        this.runner = runner;
    }

    @Scheduled(fixedDelayString = "${everystudy.scheduler.activity-cleanup-delay:PT1H}")
    void run() {
        runner.run("user-activity-cleanup", service::deleteExpired);
    }
}
