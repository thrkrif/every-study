package com.everystudy.trust.service;

import com.everystudy.common.metrics.MetricValue;
import com.everystudy.common.scheduling.JobRunner;
import com.everystudy.common.time.TimeProvider;
import com.everystudy.trust.domain.AttendanceEventType;
import com.everystudy.trust.repository.AttendanceStatsRepository;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Tags;
import java.time.Duration;
import java.util.Map;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/**
 * 서비스 전체 출석 지표 (PLAN T-123). 최근 30일에 판정이 난 세션으로 센다. 분모와 지각 가중치는 회원 출석률과 같다(PRD 4.7,
 * {@link AttendanceTally}): 분모는 출석·지각·노쇼 확정·직전 취소, 지각은 0.5.
 *
 * <ul>
 *   <li>{@code everystudy_attendance_ratio{kind="attended"}}: 출석률(0~1)
 *   <li>{@code everystudy_attendance_ratio{kind="no_show"}}: 노쇼율(0~1)
 *   <li>{@code everystudy_attendance_sessions}: 분모. 작으면 비율이 크게 흔들린다
 * </ul>
 */
@Service
public class AttendanceRateMetrics {

    static final Duration WINDOW = Duration.ofDays(30);

    /** @param sessions 분모에 드는 세션 수 */
    record Snapshot(double attendedRatio, double noShowRatio, long sessions) {

        static Snapshot of(Map<AttendanceEventType, Long> counts) {
            long attended = counts.getOrDefault(AttendanceEventType.ATTENDED, 0L);
            long late = counts.getOrDefault(AttendanceEventType.LATE, 0L);
            long noShow = counts.getOrDefault(AttendanceEventType.NO_SHOW, 0L);
            long lateCancel = counts.getOrDefault(AttendanceEventType.LATE_CANCEL, 0L);
            long sessions = attended + late + noShow + lateCancel;
            return new Snapshot(
                    MetricValue.ratio(attended + 0.5 * late, sessions), MetricValue.ratio(noShow, sessions), sessions);
        }
    }

    private final AttendanceStatsRepository repository;
    private final TimeProvider time;
    private final JobRunner runner;
    private final MetricValue attended;
    private final MetricValue noShow;
    private final MetricValue sessions;

    AttendanceRateMetrics(
            AttendanceStatsRepository repository, TimeProvider time, JobRunner runner, MeterRegistry registry) {
        this.repository = repository;
        this.time = time;
        this.runner = runner;
        String ratio = "everystudy.attendance.ratio";
        String help = "최근 30일 판정 기준 서비스 전체 비율(0~1)";
        attended = MetricValue.register(registry, ratio, help, Tags.of("kind", "attended"));
        noShow = MetricValue.register(registry, ratio, help, Tags.of("kind", "no_show"));
        sessions = MetricValue.register(registry, "everystudy.attendance.sessions", "최근 30일 출석률 분모에 든 세션 수");
    }

    public void refresh() {
        Snapshot s = Snapshot.of(repository.countCurrentVerdictsSince(time.now().minus(WINDOW)));
        attended.set(s.attendedRatio());
        noShow.set(s.noShowRatio());
        sessions.set(s.sessions());
    }

    @Scheduled(fixedDelayString = "${everystudy.scheduler.business-metrics-delay:PT5M}")
    void run() {
        runner.run("attendance-metrics", () -> {
            refresh();
            return 0;
        });
    }
}
