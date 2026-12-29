package com.everystudy.study.service;

import com.everystudy.study.domain.Study;
import com.everystudy.trust.service.AttendanceMetrics;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/** 스터디 조회 응답 (API 4장). 엔티티를 그대로 내보내지 않는다 (ARCHITECTURE 3장). */
public final class StudyViews {

    private StudyViews() {}

    /** 내 상태. 클라이언트는 이것과 {@code recruiting} 으로 버튼을 정한다 (API 4장). */
    public enum MyState {
        NONE,
        MEMBER,
        WAITING,
        HOST,
        /** 비대면 주최자가 나를 내보냈다. 그 스터디에는 다시 참여할 수 없다 (PRD 4.13 v0.35). */
        KICKED
    }

    /**
     * 출석 지표 (API 3장 형식).
     *
     * @param attendanceRate 신규면 {@code null}
     */
    public record Trust(
            Integer attendanceRate, int windowCount, int noShow, int late, int lateCancel, boolean isNewcomer) {

        static Trust of(AttendanceMetrics metrics) {
            return new Trust(
                    metrics.attendanceRate(),
                    metrics.windowCount(),
                    metrics.noShow(),
                    metrics.late(),
                    metrics.lateCancel(),
                    metrics.isNewcomer());
        }
    }

    /**
     * 주최 지표 (API 3장 형식, PRD 4.13D).
     *
     * @param hostedCount           주최한 횟수. 끝난 스터디와, 시작 직전에 나가 다른 사람에게 승계한 스터디를 센다
     * @param leftWithinWindowCount 그중 시작 직전에 나간 횟수
     * @param showCountOnly         주최 횟수가 적어 비율 없이 건수만 보여 준다
     */
    public record HostStats(int hostedCount, int leftWithinWindowCount, boolean showCountOnly) {}

    /** @param nickname 탈퇴한 회원이면 {@code null} (화면은 "탈퇴한 사용자") */
    public record Host(long userId, String nickname, HostStats stats) {}

    public record Member(long userId, String nickname, Trust trust) {}

    /**
     * 목록 카드 (PRD 4.3).
     *
     * @param startAt            시작 시각. 상시 공부방은 연 시각이다
     * @param durationMin        상시 공부방이면 {@code null}
     * @param capacity           상시 공부방이면 {@code null}(정원 없음)
     * @param alwaysOpen         비대면 상시 공부방인가 (PRD 4.15). 화면은 날짜·정원 대신 "상시"와 최근 입장 인원을 보인다
     * @param recentEntrantCount 상시 공부방의 최근 입장 인원. 그 밖에는 {@code null}
     * @param joinClosesAt       신청 마감. 상시 공부방은 {@code null}(마감 없음)
     */
    public record Summary(
            long id,
            String kind,
            String title,
            String topicCode,
            String districtCode,
            String meetingService,
            Instant startAt,
            Integer durationMin,
            Integer capacity,
            int memberCount,
            boolean alwaysOpen,
            Integer recentEntrantCount,
            boolean recruiting,
            Instant joinClosesAt,
            List<String> targetJobCodes,
            Study.EntryCriteria entryCriteria,
            Host host) {}

    /** @param nextCursor 다음 페이지가 없으면 {@code null} */
    public record Page(List<Summary> items, String nextCursor) {}

    /**
     * 상세 (PRD 4.3, API 4장).
     *
     * @param meetingService 비대면의 회의 서비스 코드. 누구나 본다. 대면이면 {@code null}
     * @param meetingUrl     비대면 회의 링크. 내가 {@code ACTIVE} 참여자(주최자 포함)일 때만 값이 있다 (PRD 4.2)
     * @param place          대면의 장소. 비대면이면 {@code null}
     * @param waitingCount 주최자에게만 값이 있다. 신청 마감 이후의 대기 행은 세지 않는다 (PLAN X-16)
     * @param joinClosesAt   신청·대기 마감. 대면은 체크인 오픈, 비대면은 끝나는 시각 (PRD 4.4 v0.35). 상시 공부방은 {@code null}
     * @param alwaysOpen     비대면 상시 공부방인가 (PRD 4.15). {@code durationMin}·{@code capacity} 가 {@code null} 이다
     * @param recentEntrantCount 상시 공부방의 최근 입장 인원(PRD 4.15). 그 밖에는 {@code null}
     * @param scheduleEditable 일정·장소를 고칠 수 있나. 상시 공부방은 일정이 없어 늘 {@code false}
     * @param checkinOpensAt 체크인 시간창. 비대면은 출석 체크가 없어 {@code null} 이다 (PRD 4.6 v0.35)
     */
    public record Detail(
            long id,
            String kind,
            String title,
            String description,
            String topicCode,
            String districtCode,
            String meetingService,
            String meetingUrl,
            Study.Place place,
            Instant startAt,
            Integer durationMin,
            LocalDate sessionDate,
            String status,
            boolean recruiting,
            Instant joinClosesAt,
            Integer capacity,
            int memberCount,
            boolean alwaysOpen,
            Integer recentEntrantCount,
            List<String> targetJobCodes,
            Study.EntryCriteria entryCriteria,
            Host host,
            List<Member> members,
            MyState myState,
            boolean scheduleEditable,
            Instant checkinOpensAt,
            Instant checkinClosesAt,
            @JsonInclude(JsonInclude.Include.NON_NULL) Integer waitingCount) {}
}
