package com.everystudy.study.repository;

import java.time.Instant;
import java.util.List;

/**
 * 목록 한 줄. {@code memberCount} 는 주최자를 포함한 {@code ACTIVE} 참여자 수다. 비대면이면 {@code districtCode} 가 없고
 * {@code meetingService} 가 있다. 비대면 상시 공부방은 {@code durationMin}·{@code capacity} 가 {@code null} 이고
 * {@code recentEntrantCount} 에 최근 입장 인원이 있다(그 밖에는 {@code null}, PRD 4.15).
 */
public record StudySummaryRow(
        long id,
        long hostId,
        String title,
        String topicCode,
        String kind,
        String districtCode,
        String meetingService,
        Instant startAt,
        Integer durationMin,
        Integer capacity,
        int memberCount,
        Integer recentEntrantCount,
        Integer minAttendanceRate,
        List<String> targetJobCodes) {

    StudySummaryRow withTargetJobs(List<String> jobs) {
        return new StudySummaryRow(
                id,
                hostId,
                title,
                topicCode,
                kind,
                districtCode,
                meetingService,
                startAt,
                durationMin,
                capacity,
                memberCount,
                recentEntrantCount,
                minAttendanceRate,
                jobs);
    }
}
