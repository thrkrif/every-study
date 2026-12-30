package com.everystudy.meta.service;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.List;

/**
 * 클라이언트가 화면을 그리는 데 필요한 코드 목록과 설정값 (API 4장 {@code GET /meta/options}).
 *
 * @param topics  스터디 주제
 * @param jobs    직군. 대분류마다 세부 직무를 {@code children} 으로 둔다
 * @param regions 지역(권역). 경기 권역은 고를 수 없는 묶음 "경기"의 {@code children} 에 둔다 (PRD 4.3)
 */
public record MetaOptions(
        List<Option> topics, List<Option> jobs, List<Region> regions, Study study, Checkin checkin, Online online) {

    /** 코드 하나. 아래 단계가 없으면 {@code children} 은 빈 목록이다. */
    public record Option(String code, String name, List<Option> children) {}

    /**
     * 지역 하나. 권역이면 {@code selectable} 이 참이고, 화면 묶음("경기")이면 거짓이며 권역을 {@code children} 으로 갖는다.
     *
     * @param description 권역에 드는 시·군 이름(예: "수원·용인·화성"). 없으면 {@code null}
     */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Region(String code, String name, boolean selectable, String description, List<Region> children) {}

    /**
     * 개설 화면이 쓰는 값.
     *
     * @param minAttendanceRates 입장 기준 "최소 출석률"로 고를 수 있는 값(%). 기준 없음은 따로 고른다
     */
    public record Study(
            int capacityMin,
            int capacityMax,
            int openableDays,
            int startMinuteUnit,
            int durationMinuteUnit,
            int durationMinMinutes,
            int durationMaxMinutes,
            List<Integer> minAttendanceRates) {}

    public record Checkin(int radiusMeters) {}

    /**
     * @param capacityMax     시간을 정한 비대면의 정원 상한, 주최자 포함 (PRD 4.14 v0.35, 4.15 v0.42). 상시 공부방은 정원이
     *                        없다 (PRD 4.15)
     * @param meetingServices 비대면 회의 링크로 받는 서비스. 화면은 코드를 이 이름으로 보여 준다 (PRD 4.2)
     * @param openableDays    시간을 정한 비대면의 개설·일정 수정 범위. 오늘부터 며칠 뒤까지 (PRD 4.2 v0.38). 상시 공부방은
     *                        일정이 없다
     * @param recentEntryDays 상시 공부방의 최근 입장 인원을 세는 일수. 화면 문구("최근 7일")에 쓴다 (PRD 4.15)
     */
    public record Online(
            int capacityMax, List<MeetingService> meetingServices, int openableDays, int recentEntryDays) {}

    /** @param retired 더 받지 않는 서비스. 지난 스터디의 이름 표시에만 쓰고 개설 화면의 선택지에서 뺀다 (PRD 4.2 v0.37·v0.43) */
    public record MeetingService(String code, String name, List<String> hosts, boolean retired) {}
}
