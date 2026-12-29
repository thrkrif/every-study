package com.everystudy.study.service;

import com.everystudy.study.domain.Study;
import com.everystudy.study.domain.StudyKind;
import java.time.Instant;
import java.util.Set;

/**
 * 스터디 개설 입력. 형식(길이, 코드 목록, 좌표 범위)은 웹 계층이 이미 검사했다. 지역(권역)은 받지 않고 장소 주소로 정한다.
 * 진행 방식에 맞는 항목(대면은 장소, 비대면은 회의 링크)이 있는지는 {@code StudyCreationRules} 가 본다.
 *
 * @param kind           진행 방식 (PRD 4.2)
 * @param targetJobCodes 희망 직군. 비어 있으면 직군 무관
 * @param place          대면의 장소. 비대면이면 {@code null} 이어야 한다
 * @param meetingUrl     비대면의 회의 링크. 대면이면 {@code null} 이어야 한다
 * @param alwaysOpen     날짜·정원 없는 상시 공부방으로 여는가. 비대면만 {@code true} 일 수 있다 (PRD 4.15 v0.42)
 * @param startAt        대면과 시간을 정한 비대면의 시작 시각. 상시 공부방은 쓰지 않는다
 * @param durationMin    대면과 시간을 정한 비대면의 진행 시간. 상시 공부방은 쓰지 않는다
 * @param capacity       대면과 시간을 정한 비대면의 정원. 상시 공부방은 쓰지 않는다
 */
public record CreateStudyCommand(
        StudyKind kind,
        String title,
        String description,
        String topicCode,
        Set<String> targetJobCodes,
        Study.Place place,
        String meetingUrl,
        boolean alwaysOpen,
        Instant startAt,
        Integer durationMin,
        Integer capacity,
        Study.EntryCriteria entryCriteria) {

    public CreateStudyCommand {
        targetJobCodes = Set.copyOf(targetJobCodes);
    }
}
