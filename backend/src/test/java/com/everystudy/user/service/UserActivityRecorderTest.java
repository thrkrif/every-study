package com.everystudy.user.service;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoMoreInteractions;

import com.everystudy.common.time.TimeProvider;
import com.everystudy.support.MutableClock;
import com.everystudy.user.repository.UserActivityRepository;
import java.time.LocalDate;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;

class UserActivityRecorderTest {

    private static final LocalDate DAY = LocalDate.of(2026, 12, 20);

    private final MutableClock clock = new MutableClock("2026-12-20T03:00:00Z");
    private final UserActivityRepository activities = mock(UserActivityRepository.class);
    private final UserActivityRecorder recorder = new UserActivityRecorder(activities, new TimeProvider(clock));

    @Test
    @DisplayName("같은 날 여러 번 요청해도 회원마다 DB 에는 한 번만 쓴다")
    void writesOncePerUserAndDay() {
        recorder.record(1);
        recorder.record(1);
        recorder.record(2);

        verify(activities, times(1)).record(1, DAY);
        verify(activities, times(1)).record(2, DAY);
        verifyNoMoreInteractions(activities);
    }

    @Test
    @DisplayName("한국 시간 자정이 지나면 다음 날짜로 다시 쓴다")
    void writesAgainAfterMidnightInKorea() {
        clock.set("2026-12-20T14:59:59Z");
        recorder.record(1);
        clock.set("2026-12-20T15:00:00Z");
        recorder.record(1);

        verify(activities).record(1, DAY);
        verify(activities).record(1, DAY.plusDays(1));
    }

    @Test
    @DisplayName("기록에 실패해도 예외를 던지지 않고 다음 요청에서 다시 시도한다")
    void swallowsFailureAndRetries() {
        doThrow(new DataAccessResourceFailureException("연결 실패"))
                .doNothing()
                .when(activities)
                .record(anyLong(), any());

        assertThatCode(() -> recorder.record(1)).doesNotThrowAnyException();
        recorder.record(1);

        verify(activities, times(2)).record(1, DAY);
    }
}
