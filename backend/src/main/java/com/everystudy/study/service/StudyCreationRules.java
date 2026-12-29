package com.everystudy.study.service;

import com.everystudy.common.code.RegionCode;
import com.everystudy.common.error.FieldViolation;
import com.everystudy.common.time.TimeProvider;
import com.everystudy.study.domain.Study;
import com.everystudy.study.domain.StudyKind;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

/**
 * 현재 시각과 설정값에 따라 달라지는 개설 규칙 (PRD 4.2·4.14, PLAN D-21). DB·Spring 에 의존하지 않는다.
 *
 * <ul>
 *   <li>시작은 현재 이후이고, 시작 날짜(KST)는 오늘부터 개설 가능 일수 뒤까지다 (오늘이 11일이고 14일이면 25일까지).</li>
 *   <li>시작 시각은 분 단위(기본 10분)에 맞고 초가 없다.</li>
 *   <li>진행 시간은 최소값 이상 최대값(12시간) 이하이고 분 단위에 맞는다. 자정을 넘겨도 된다 (PRD 4.2 v0.36).</li>
 *   <li>정원은 하한~상한, 최소 출석률은 고를 수 있는 값 중 하나 또는 없음.</li>
 * </ul>
 *
 * <p>비대면은 주최자가 상시 공부방과 시간을 정해 여는 방 중에 고른다 (PRD 4.15 v0.42). 상시 공부방은 날짜·정원이 없어 회의
 * 링크와 입장 기준(없어야 함)만 본다. 일정·정원은 보내도 쓰지 않는다. 시간을 정한 비대면은 대면처럼 일정·정원을 보되, 개설
 * 범위({@code online.openableDays})와 정원 상한({@code online.capacityMax})이 비대면 값이다.
 */
final class StudyCreationRules {

    private StudyCreationRules() {}

    static List<FieldViolation> check(
            CreateStudyCommand command, Instant now, StudyProperties properties, OnlineMeetingProperties online) {
        List<FieldViolation> violations = new ArrayList<>();
        if (!command.alwaysOpen()) {
            requireSchedule(command, violations);
            if (violations.isEmpty()) {
                int openableDays =
                        command.kind() == StudyKind.ONLINE ? online.openableDays() : properties.openableDays();
                violations.addAll(
                        checkSchedule(command.startAt(), command.durationMin(), now, properties, openableDays));
                capacityViolation(command.kind(), command.capacity(), properties, online)
                        .ifPresent(violations::add);
            }
        } else if (command.kind() == StudyKind.OFFLINE) {
            violations.add(new FieldViolation("alwaysOpen", "대면 스터디는 날짜를 정해야 합니다"));
        }
        checkVenue(command, online, violations);

        Integer rate = command.entryCriteria().minAttendanceRate();
        if (rate != null && command.kind() == StudyKind.ONLINE) {
            // 비대면은 출석과 무관한 열린 방이라 입장 기준이 없다 (PRD 4.2 v0.35)
            violations.add(new FieldViolation("minAttendanceRate", "비대면 스터디는 입장 기준을 정할 수 없습니다"));
        } else if (rate != null && !properties.minAttendanceRateOptions().contains(rate)) {
            violations.add(new FieldViolation(
                    "minAttendanceRate", "최소 출석률은 " + properties.minAttendanceRateOptions() + " 중 하나여야 합니다"));
        }
        return violations;
    }

    /**
     * 일정(시작 시각·진행 시간) 규칙만 검사한다. 개설과 일정 수정이 같은 규칙을 쓴다.
     *
     * @param openableDays 진행 방식의 개설 가능 범위(대면 {@code study.openableDays}, 비대면 {@code online.openableDays})
     */
    static List<FieldViolation> checkSchedule(
            Instant startAt, int durationMin, Instant now, StudyProperties properties, int openableDays) {
        List<FieldViolation> violations = new ArrayList<>();
        checkStart(startAt, now, properties, openableDays, violations);
        checkDuration(startAt, durationMin, properties, violations);
        return violations;
    }

    /** 대면과 시간을 정한 비대면은 시작 시각·진행 시간·정원이 모두 있어야 한다 (PRD 4.2·4.15). */
    private static void requireSchedule(CreateStudyCommand command, List<FieldViolation> violations) {
        if (command.startAt() == null) {
            violations.add(new FieldViolation("startAt", "필수 값입니다"));
        }
        if (command.durationMin() == null) {
            violations.add(new FieldViolation("durationMin", "필수 값입니다"));
        }
        if (command.capacity() == null) {
            violations.add(new FieldViolation("capacity", "필수 값입니다"));
        }
    }

    /** 진행 방식에 맞는 항목만 있어야 한다: 대면은 장소(권역을 정할 수 있는 주소), 비대면은 받는 회의 링크 (PRD 4.2). */
    private static void checkVenue(
            CreateStudyCommand command, OnlineMeetingProperties online, List<FieldViolation> violations) {
        if (command.kind() == StudyKind.OFFLINE) {
            if (command.place() == null) {
                violations.add(new FieldViolation("place", "필수 값입니다"));
            } else if (regionOf(command.place()).isEmpty()) {
                violations.add(addressViolation());
            }
            if (command.meetingUrl() != null) {
                violations.add(new FieldViolation("meetingUrl", "대면 스터디에는 회의 링크를 넣지 않습니다"));
            }
            return;
        }
        if (command.place() != null) {
            violations.add(new FieldViolation("place", "비대면 스터디에는 장소를 넣지 않습니다"));
        }
        meetingViolation(command.meetingUrl(), online).ifPresent(violations::add);
    }

    /** 회의 링크 검사. 개설과 링크 수정이 같은 규칙을 쓴다. */
    static Optional<FieldViolation> meetingViolation(String meetingUrl, OnlineMeetingProperties online) {
        if (meetingUrl == null || meetingUrl.isBlank()) {
            return Optional.of(new FieldViolation("meetingUrl", "필수 값입니다"));
        }
        if (online.serviceOf(meetingUrl).isEmpty()) {
            String names = String.join(
                    "·",
                    online.accepting().stream()
                            .map(OnlineMeetingProperties.MeetingService::name)
                            .toList());
            return Optional.of(new FieldViolation("meetingUrl", names + "의 https 링크만 넣을 수 있습니다"));
        }
        return Optional.empty();
    }

    /** 장소 주소로 정한 권역 (PRD 4.2·4.3). 개설과 장소 수정이 같은 규칙을 쓴다. */
    static Optional<String> regionOf(Study.Place place) {
        return RegionCode.fromAddress(place.address()).map(RegionCode::name);
    }

    static FieldViolation addressViolation() {
        return new FieldViolation("place.address", "주소로 지역을 정할 수 없습니다. 다른 장소를 골라 주세요");
    }

    /** 정원 범위 검사. 개설과 정원 변경이 같은 규칙을 쓴다. */
    /** 진행 방식의 정원 상한 (PRD 4.14 v0.35: 대면 6, 비대면 10, 설정값). */
    static int capacityMax(StudyKind kind, StudyProperties properties, OnlineMeetingProperties online) {
        return kind == StudyKind.ONLINE ? online.capacityMax() : properties.capacityMax();
    }

    /** 정원이 하한~진행 방식의 상한 밖이면 오류 한 건. */
    static Optional<FieldViolation> capacityViolation(
            StudyKind kind, int capacity, StudyProperties properties, OnlineMeetingProperties online) {
        int max = capacityMax(kind, properties, online);
        if (capacity >= properties.capacityMin() && capacity <= max) {
            return Optional.empty();
        }
        return Optional.of(new FieldViolation("capacity", "정원은 " + properties.capacityMin() + "~" + max + "명이어야 합니다"));
    }

    /** 시작 시각의 KST 날짜. 종료 처리와 목록 조회의 기준이다 (DATA-MODEL 4장 {@code session_date}). */
    static LocalDate sessionDate(Instant startAt) {
        return LocalDate.ofInstant(startAt, TimeProvider.KOREA);
    }

    private static void checkStart(
            Instant startAt,
            Instant now,
            StudyProperties properties,
            int openableDays,
            List<FieldViolation> violations) {
        ZonedDateTime start = startAt.atZone(TimeProvider.KOREA);
        if (start.getSecond() != 0 || start.getNano() != 0 || start.getMinute() % properties.startMinuteUnit() != 0) {
            violations.add(new FieldViolation("startAt", "시작 시각은 " + properties.startMinuteUnit() + "분 단위여야 합니다"));
        }
        if (!startAt.isAfter(now)) {
            violations.add(new FieldViolation("startAt", "시작 시각은 현재 이후여야 합니다"));
            return;
        }
        LocalDate lastOpenableDay = LocalDate.ofInstant(now, TimeProvider.KOREA).plusDays(openableDays);
        if (sessionDate(startAt).isAfter(lastOpenableDay)) {
            violations.add(new FieldViolation("startAt", "오늘부터 " + openableDays + "일 뒤까지만 만들 수 있습니다"));
        }
    }

    private static void checkDuration(
            Instant startAt, int durationMin, StudyProperties properties, List<FieldViolation> violations) {
        if (durationMin < properties.durationMinMinutes() || durationMin % properties.durationMinuteUnit() != 0) {
            violations.add(new FieldViolation(
                    "durationMin",
                    "진행 시간은 " + properties.durationMinMinutes() + "분 이상, " + properties.durationMinuteUnit()
                            + "분 단위여야 합니다"));
            return;
        }
        if (durationMin > properties.durationMaxMinutes()) {
            violations.add(
                    new FieldViolation("durationMin", "진행 시간은 " + properties.durationMaxMinutes() / 60 + "시간까지입니다"));
        }
    }
}
