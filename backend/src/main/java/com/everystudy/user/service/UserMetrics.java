package com.everystudy.user.service;

import com.everystudy.common.metrics.MetricValue;
import com.everystudy.common.scheduling.JobRunner;
import com.everystudy.common.time.TimeProvider;
import com.everystudy.user.repository.UserMetricsRepository;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Tags;
import java.time.Instant;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/**
 * 회원 지표 (PLAN T-123, ARCHITECTURE 9.1): 활동 회원 수(DAU·WAU·MAU), 오늘 가입 수, 리텐션. 날짜는 모두 한국 날짜다.
 *
 * <ul>
 *   <li>{@code everystudy_users_active{period="day|week|month"}}: 오늘을 포함한 최근 1·7·30일에 활동한 회원 수
 *   <li>{@code everystudy_users_signups_today}: 오늘 가입한 회원 수
 *   <li>{@code everystudy_users_retention{day="1|7|30"}}: N일 리텐션. 하루 가입자가 적어 흔들리지 않게 7일치를 한 묶음으로
 *       본다. 묶음은 "가입일 + N" 이 어제 이전인 최근 7일의 가입자다(오늘은 아직 끝나지 않았다)
 * </ul>
 */
@Service
public class UserMetrics {

    static final int[] RETENTION_DAYS = {1, 7, 30};
    private static final int COHORT_DAYS = 7;

    private final UserMetricsRepository repository;
    private final TimeProvider time;
    private final JobRunner runner;
    private final MetricValue daily;
    private final MetricValue weekly;
    private final MetricValue monthly;
    private final MetricValue signupsToday;
    private final Map<Integer, MetricValue> retention = new LinkedHashMap<>();

    UserMetrics(UserMetricsRepository repository, TimeProvider time, JobRunner runner, MeterRegistry registry) {
        this.repository = repository;
        this.time = time;
        this.runner = runner;
        String active = "everystudy.users.active";
        String activeHelp = "최근 기간(한국 날짜, 오늘 포함)에 활동한 회원 수";
        daily = MetricValue.register(registry, active, activeHelp, Tags.of("period", "day"));
        weekly = MetricValue.register(registry, active, activeHelp, Tags.of("period", "week"));
        monthly = MetricValue.register(registry, active, activeHelp, Tags.of("period", "month"));
        signupsToday = MetricValue.register(registry, "everystudy.users.signups.today", "오늘(한국 날짜) 가입한 회원 수");
        for (int days : RETENTION_DAYS) {
            retention.put(
                    days,
                    MetricValue.register(
                            registry,
                            "everystudy.users.retention",
                            "N일 리텐션(0~1). 최근 7일 가입자 묶음 중 가입 N일 뒤에 활동한 비율",
                            Tags.of("day", String.valueOf(days))));
        }
    }

    /** DB 에서 다시 센다. 처리 건수가 없어 스케줄 로그를 남기지 않는다. */
    public void refresh() {
        LocalDate today = time.todayInKorea();
        daily.set(repository.countActiveSince(today));
        weekly.set(repository.countActiveSince(today.minusDays(6)));
        monthly.set(repository.countActiveSince(today.minusDays(29)));
        signupsToday.set(repository.countSignupsSince(startOf(today)));
        retention.forEach((days, value) -> {
            // 가입일 + days 가 [오늘 - 7, 오늘 - 1] 인 가입자
            LocalDate lastSignupDay = today.minusDays(days + 1L);
            LocalDate firstSignupDay = lastSignupDay.minusDays(COHORT_DAYS - 1L);
            UserMetricsRepository.Retention r =
                    repository.retention(days, startOf(firstSignupDay), startOf(lastSignupDay.plusDays(1)));
            value.set(MetricValue.ratio(r.retained(), r.cohort()));
        });
    }

    @Scheduled(fixedDelayString = "${everystudy.scheduler.business-metrics-delay:PT5M}")
    void run() {
        runner.run("user-metrics", () -> {
            refresh();
            return 0;
        });
    }

    private static Instant startOf(LocalDate koreanDate) {
        return koreanDate.atStartOfDay(TimeProvider.KOREA).toInstant();
    }
}
