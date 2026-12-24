package com.everystudy.trust.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.everystudy.trust.domain.AttendanceEventType;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class AttendanceRateMetricsTest {

    @Test
    @DisplayName("출석률은 지각을 0.5로 세고, 분모는 출석·지각·노쇼·직전 취소만 넣는다")
    void countsLikeMemberRate() {
        AttendanceRateMetrics.Snapshot s = AttendanceRateMetrics.Snapshot.of(Map.of(
                AttendanceEventType.ATTENDED, 5L,
                AttendanceEventType.LATE, 2L,
                AttendanceEventType.NO_SHOW, 2L,
                AttendanceEventType.LATE_CANCEL, 1L,
                AttendanceEventType.EARLY_CANCEL, 7L,
                AttendanceEventType.VOIDED, 3L,
                AttendanceEventType.NO_SHOW_CANDIDATE, 4L));

        assertThat(s.sessions()).isEqualTo(10);
        assertThat(s.attendedRatio()).isEqualTo(0.6);
        assertThat(s.noShowRatio()).isEqualTo(0.2);
    }

    @Test
    @DisplayName("판정이 없으면 비율을 비운다(NaN)")
    void emptyIsNaN() {
        AttendanceRateMetrics.Snapshot s = AttendanceRateMetrics.Snapshot.of(Map.of());

        assertThat(s.sessions()).isZero();
        assertThat(s.attendedRatio()).isNaN();
        assertThat(s.noShowRatio()).isNaN();
    }
}
