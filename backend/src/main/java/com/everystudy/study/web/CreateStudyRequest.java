package com.everystudy.study.web;

import com.everystudy.common.code.JobCategoryCode;
import com.everystudy.common.code.KnownTopicCode;
import com.everystudy.study.domain.Study;
import com.everystudy.study.domain.StudyKind;
import com.everystudy.study.service.CreateStudyCommand;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.LinkedHashSet;
import java.util.List;

/**
 * 스터디 개설 요청 (API 4장). 여기서는 형식만 본다. 시각·정원·입장 기준 값의 범위는 서비스가 설정값으로 검사한다.
 *
 * @param description    소개. 선택이고, 생략하거나 공백만 쓰면 빈 문자열로 저장한다 (PRD 4.2)
 * @param kind           진행 방식. 생략하면 대면 (PRD 4.2)
 * @param place          대면만. 비대면이면 보내지 않는다
 * @param meetingUrl     비대면만. 대면이면 보내지 않는다
 * @param alwaysOpen     비대면만. 생략하거나 {@code true} 면 날짜·정원 없는 상시 공부방, {@code false} 면 시간을 정해 여는
 *                       비대면이다 (PRD 4.15 v0.42). 대면은 생략하거나 {@code false}
 * @param startAt        대면과 시간을 정한 비대면만 필수. 상시 공부방은 보내도 쓰지 않는다 (PRD 4.15)
 * @param durationMin    대면과 시간을 정한 비대면만 필수. 상시 공부방은 쓰지 않는다
 * @param capacity       대면과 시간을 정한 비대면만 필수. 상시 공부방은 정원이 없어 쓰지 않는다
 * @param targetJobCodes 희망 직군 대분류. 생략하거나 비우면 직군 무관. 세부 직무 코드는 받지 않는다 (PRD 4.2)
 */
record CreateStudyRequest(
        @Pattern(regexp = "OFFLINE|ONLINE", message = "OFFLINE 또는 ONLINE 이어야 합니다")
        String kind,

        @NotBlank(message = "필수 값입니다") @Size(min = 2, max = 40, message = "2~40자여야 합니다")
        String title,

        @Size(max = 2000, message = "2000자 이하여야 합니다") String description,
        @NotBlank(message = "필수 값입니다") @KnownTopicCode String topicCode,
        List<@NotBlank(message = "필수 값입니다") @JobCategoryCode String> targetJobCodes,
        @Valid PlaceRequest place,
        @Size(max = 500, message = "500자 이하여야 합니다") String meetingUrl,
        Boolean alwaysOpen,
        Instant startAt,
        Integer durationMin,
        Integer capacity,
        Integer minAttendanceRate) {

    CreateStudyRequest {
        title = strip(title);
        description = description == null ? "" : description.strip();
        targetJobCodes = targetJobCodes == null ? List.of() : targetJobCodes;
        meetingUrl = strip(meetingUrl);
    }

    record PlaceRequest(
            @NotBlank(message = "필수 값입니다") @Size(max = 100, message = "100자 이하여야 합니다")
            String name,

            @NotBlank(message = "필수 값입니다") @Size(max = 200, message = "200자 이하여야 합니다")
            String address,

            @NotNull(message = "필수 값입니다") @DecimalMin("-90") @DecimalMax("90")
            BigDecimal latitude,

            @NotNull(message = "필수 값입니다") @DecimalMin("-180") @DecimalMax("180")
            BigDecimal longitude) {

        Study.Place toPlace() {
            return new Study.Place(
                    name.strip(),
                    address.strip(),
                    // DB 는 소수점 6자리(약 10cm)까지 저장한다 (DATA-MODEL 1장).
                    latitude.setScale(6, RoundingMode.HALF_UP),
                    longitude.setScale(6, RoundingMode.HALF_UP));
        }
    }

    CreateStudyCommand toCommand() {
        StudyKind studyKind = kind == null ? StudyKind.OFFLINE : StudyKind.valueOf(kind);
        return new CreateStudyCommand(
                studyKind,
                title,
                description,
                topicCode,
                new LinkedHashSet<>(targetJobCodes),
                place == null ? null : place.toPlace(),
                meetingUrl,
                // 생략하면 비대면은 상시 공부방(v0.40부터의 기본), 대면은 날짜를 정한다
                alwaysOpen == null ? studyKind == StudyKind.ONLINE : alwaysOpen,
                startAt,
                durationMin,
                capacity,
                new Study.EntryCriteria(minAttendanceRate));
    }

    private static String strip(String value) {
        return value == null ? null : value.strip();
    }
}
