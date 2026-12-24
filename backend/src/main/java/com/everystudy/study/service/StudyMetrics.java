package com.everystudy.study.service;

import com.everystudy.common.metrics.MetricValue;
import com.everystudy.common.scheduling.JobRunner;
import com.everystudy.common.time.TimeProvider;
import com.everystudy.study.repository.StudyMetricsRepository;
import io.micrometer.core.instrument.MeterRegistry;
import java.time.Instant;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/**
 * 스터디 지표 (PLAN T-123): {@code everystudy_studies_created_today}(오늘 개설), {@code everystudy_study_joins_today}(오늘
 * 참여 확정, 주최자 제외). 날짜는 한국 날짜다.
 */
@Service
public class StudyMetrics {

    private final StudyMetricsRepository repository;
    private final TimeProvider time;
    private final JobRunner runner;
    private final MetricValue createdToday;
    private final MetricValue joinsToday;

    StudyMetrics(StudyMetricsRepository repository, TimeProvider time, JobRunner runner, MeterRegistry registry) {
        this.repository = repository;
        this.time = time;
        this.runner = runner;
        createdToday = MetricValue.register(registry, "everystudy.studies.created.today", "오늘(한국 날짜) 개설된 스터디 수");
        joinsToday = MetricValue.register(registry, "everystudy.study.joins.today", "오늘(한국 날짜) 참여가 확정된 수, 주최자 제외");
    }

    public void refresh() {
        Instant startOfToday =
                time.todayInKorea().atStartOfDay(TimeProvider.KOREA).toInstant();
        createdToday.set(repository.countCreatedSince(startOfToday));
        joinsToday.set(repository.countJoinsSince(startOfToday));
    }

    @Scheduled(fixedDelayString = "${everystudy.scheduler.business-metrics-delay:PT5M}")
    void run() {
        runner.run("study-metrics", () -> {
            refresh();
            return 0;
        });
    }
}
