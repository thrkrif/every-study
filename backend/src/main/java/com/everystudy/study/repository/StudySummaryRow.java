package com.everystudy.study.repository;

import java.time.Instant;
import java.util.List;

/**
 * 목록 한 줄. {@code memberCount} 는 주최자를 포함한 {@code ACTIVE} 참여자 수다. 비대면이면 {@code districtCode} 가 없고
 * {@code meetingService} 가 있다.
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
        int durationMin,
        int capacity,
        int memberCount,
        Integer minAttendanceRate,
        List<String> targetJobCodes) {}
