package com.everystudy.user.service;

import com.everystudy.common.time.TimeProvider;
import com.everystudy.user.repository.UserActivityRepository;
import java.time.LocalDate;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * 로그인한 회원의 하루 활동을 남긴다 (ARCHITECTURE 9.1, PLAN T-120). 요청마다 DB 에 쓰지 않도록 오늘 이미 남긴 회원을
 * 메모리에 기억한다. 기억은 쓰기를 줄이는 용도일 뿐이고 원본은 DB 라, 재시작하면 한 번 더 쓰고 무시된다.
 */
@Service
public class UserActivityRecorder {

    private static final Logger log = LoggerFactory.getLogger(UserActivityRecorder.class);

    private record Day(LocalDate date, Set<Long> recorded) {}

    private final UserActivityRepository activities;
    private final TimeProvider time;

    private volatile Day current = new Day(LocalDate.MIN, Set.of());

    UserActivityRecorder(UserActivityRepository activities, TimeProvider time) {
        this.activities = activities;
        this.time = time;
    }

    /** 오늘(한국 날짜) 활동했다고 남긴다. 통계 때문에 원래 요청이 실패하면 안 되므로 예외를 던지지 않는다. */
    public void record(long userId) {
        Day day = today();
        if (!day.recorded().add(userId)) {
            return;
        }
        try {
            activities.record(userId, day.date());
        } catch (RuntimeException e) {
            day.recorded().remove(userId);
            log.warn("하루 활동 기록 실패. 다음 요청에서 다시 시도한다", e);
        }
    }

    private Day today() {
        LocalDate date = time.todayInKorea();
        Day day = current;
        if (day.date().equals(date)) {
            return day;
        }
        synchronized (this) {
            if (!current.date().equals(date)) {
                current = new Day(date, ConcurrentHashMap.newKeySet());
            }
            return current;
        }
    }
}
