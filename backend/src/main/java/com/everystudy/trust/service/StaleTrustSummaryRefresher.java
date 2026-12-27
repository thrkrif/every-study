package com.everystudy.trust.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

/**
 * 애플리케이션이 시작할 때 이벤트보다 오래된 출석 집계를 다시 맞춘다 (ARCHITECTURE 4.5, PLAN T-125). 마이그레이션은 SQL 이라
 * 집계 계산을 할 수 없어, 정정 이벤트를 더한 뒤(V29: 지난 비대면 판정 {@code EXCLUDED}) 여기서 맞춘다. 맞는 사용자는 건드리지
 * 않아 평소 시작에는 할 일이 거의 없다.
 */
@Component
class StaleTrustSummaryRefresher implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(StaleTrustSummaryRefresher.class);

    private final TrustSummaryService summaries;

    StaleTrustSummaryRefresher(TrustSummaryService summaries) {
        this.summaries = summaries;
    }

    @Override
    public void run(ApplicationArguments args) {
        int refreshed = summaries.refreshStale();
        if (refreshed > 0) {
            log.info("출석 집계를 다시 계산했습니다: {}명", refreshed);
        }
    }
}
