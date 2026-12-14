package com.everystudy.meta.service;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.List;

/**
 * 클라이언트가 화면을 그리는 데 필요한 코드 목록과 설정값 (API 4장 {@code GET /meta/options}).
 *
 * @param topics  스터디 주제
 * @param jobs    직군. 대분류마다 세부 직무를 {@code children} 으로 둔다
 * @param regions 지역(권역). 경기 권역은 고를 수 없는 묶음 "경기"의 {@code children} 에 둔다 (PRD 4.3)
 * @param profile 회원 프로필 입력에 쓰는 값
 */
public record MetaOptions(
        List<Option> topics,
        List<Option> jobs,
        List<Region> regions,
        Profile profile,
        Study study,
        Checkin checkin,
        Online online) {

    /** 코드 하나. 아래 단계가 없으면 {@code children} 은 빈 목록이다. */
    public record Option(String code, String name, List<Option> children) {}

    /**
     * 지역 하나. 권역이면 {@code selectable} 이 참이고, 화면 묶음("경기")이면 거짓이며 권역을 {@code children} 으로 갖는다.
     *
     * @param description 권역에 드는 시·군 이름(예: "수원·용인·화성"). 없으면 {@code null}
     */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Region(String code, String name, boolean selectable, String description, List<Region> children) {}

    /** @param maxRegions 내 지역으로 고를 수 있는 최대 개수 (PRD 4.1) */
    public record Profile(int maxRegions) {}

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
            List<Integer> minAttendanceRates) {}

    public record Checkin(int radiusMeters) {}

    /** @param meetingServices 비대면 회의 링크로 받는 서비스. 화면은 코드를 이 이름으로 보여 준다 (PRD 4.2) */
    public record Online(List<MeetingService> meetingServices) {}

    public record MeetingService(String code, String name, List<String> hosts) {}
}
