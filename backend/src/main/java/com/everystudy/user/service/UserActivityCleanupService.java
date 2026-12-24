package com.everystudy.user.service;

import com.everystudy.common.time.TimeProvider;
import com.everystudy.user.repository.UserActivityRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 보관 기간이 지난 하루 활동 기록을 지운다 (DATA-MODEL 10장, PLAN T-120). 다시 돌려도 결과가 같다. */
@Service
public class UserActivityCleanupService {

    private final UserActivityRepository activities;
    private final UserActivityProperties properties;
    private final TimeProvider time;

    UserActivityCleanupService(
            UserActivityRepository activities, UserActivityProperties properties, TimeProvider time) {
        this.activities = activities;
        this.properties = properties;
        this.time = time;
    }

    /** @return 지운 행 수. 매시간 돌아 한 번에 많아야 하루치라 건수 상한을 두지 않는다 */
    @Transactional
    public int deleteExpired() {
        return activities.deleteBefore(time.todayInKorea().minusDays(properties.retentionDays()));
    }
}
