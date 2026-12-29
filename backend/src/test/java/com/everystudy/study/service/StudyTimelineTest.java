package com.everystudy.study.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.everystudy.study.domain.Study;
import com.everystudy.study.domain.StudyKind;
import com.everystudy.study.domain.StudyStatus;
import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class StudyTimelineTest {

    private static final StudyProperties PROPERTIES =
            new StudyProperties(2, 6, 14, 10, 10, 30, 720, List.of(50, 60, 70, 80, 90, 100), 10, 30, 180);
    private static final Instant START = Instant.parse("2026-11-20T10:00:00Z");

    @Test
    @DisplayName("신청 마감은 대면이 체크인 오픈, 비대면이 끝나는 시각이고 상시 공부방은 없다 (PRD 4.4 v0.35, 4.15)")
    void joinClosesAt() {
        assertThat(StudyTimeline.joinClosesAt(StudyKind.OFFLINE, START, 120, PROPERTIES))
                .isEqualTo(Instant.parse("2026-11-20T09:50:00Z"));
        assertThat(StudyTimeline.joinClosesAt(StudyKind.ONLINE, START, 120, PROPERTIES))
                .isEqualTo(Instant.parse("2026-11-20T12:00:00Z"));
        assertThat(StudyTimeline.joinClosesAt(StudyKind.ONLINE, START, null, PROPERTIES))
                .isNull();
    }

    @Test
    @DisplayName("체크인은 시작 10분 전에 열리고 30분 뒤에 닫힌다")
    void checkinWindow() {
        assertThat(StudyTimeline.checkinOpensAt(START, PROPERTIES)).isEqualTo(Instant.parse("2026-11-20T09:50:00Z"));
        assertThat(StudyTimeline.checkinClosesAt(START, PROPERTIES)).isEqualTo(Instant.parse("2026-11-20T10:30:00Z"));
    }

    @ParameterizedTest(name = "{0}, 참여 {1}/정원 4, {2} → 모집 중 {3}")
    @CsvSource({
        "ACTIVE, 3, 2026-11-20T09:49:59Z, true",
        "ACTIVE, 3, 2026-11-20T09:50:00Z, false",
        "ACTIVE, 4, 2026-11-20T09:00:00Z, false",
        "ENDED, 1, 2026-11-20T09:00:00Z, false",
        "CANCELLED, 1, 2026-11-20T09:00:00Z, false"
    })
    @DisplayName("모집 중은 진행 중 + 체크인 오픈 전 + 정원 여유. 체크인 오픈 순간부터 마감이다")
    void recruiting(StudyStatus status, int memberCount, String now, boolean expected) {
        assertThat(StudyTimeline.isRecruiting(
                        status, StudyTimeline.checkinOpensAt(START, PROPERTIES), memberCount, 4, Instant.parse(now)))
                .isEqualTo(expected);
    }

    @ParameterizedTest(name = "{0}, 다른 참여자 {1}, {2} → 수정 가능 {3}")
    @CsvSource({
        "ACTIVE, 0, 2026-11-20T09:59:59Z, true",
        "ACTIVE, 1, 2026-11-20T09:00:00Z, false",
        "ACTIVE, 0, 2026-11-20T10:00:00Z, false",
        "ENDED, 0, 2026-11-20T09:00:00Z, false"
    })
    @DisplayName("일정·장소는 진행 중이고 시작 전이며 주최자 혼자일 때만 고칠 수 있다")
    void scheduleEditable(StudyStatus status, int others, String now, boolean expected) {
        Study study = offline();
        if (status == StudyStatus.ENDED) {
            study.end(OPENED);
        }
        assertThat(StudyTimeline.isScheduleEditable(study, others, Instant.parse(now)))
                .isEqualTo(expected);
    }

    @Test
    @DisplayName("상시 공부방은 신청·나가기 마감이 없고, 정원이 없어 진행 중이면 늘 모집 중이며, 고칠 일정이 없다 (PRD 4.15)")
    void alwaysOpenHasNoDeadline() {
        Study room = alwaysOpen();
        Instant muchLater = OPENED.plus(Duration.ofDays(400));

        assertThat(room.isAlwaysOpen()).isTrue();
        assertThat(room.getEndsAt()).isNull();
        assertThat(StudyTimeline.joinClosesAt(room, PROPERTIES)).isNull();
        assertThat(StudyTimeline.leavableUntil(room)).isNull();
        assertThat(StudyTimeline.before(muchLater, null)).isTrue();
        assertThat(StudyTimeline.isRecruiting(StudyStatus.ACTIVE, null, 30, null, muchLater))
                .isTrue();
        assertThat(StudyTimeline.isRecruiting(StudyStatus.ENDED, null, 1, null, muchLater))
                .isFalse();
        assertThat(StudyTimeline.isScheduleEditable(room, 0, OPENED)).isFalse();
        assertThat(room.isFull(100)).isFalse();
    }

    @Test
    @DisplayName("날짜를 정해 만든 비대면은 상시 공부방이 아니라 끝나는 시각까지 열려 있다 (PRD 4.15 이미 만든 비대면)")
    void datedOnlineKeepsItsWindow() {
        Study dated = Study.open(
                1L,
                "모각코",
                "",
                "DEVELOPMENT",
                Study.Venue.online(new Study.Meeting("https://discord.gg/abc", "DISCORD")),
                Set.of(),
                START,
                120,
                LocalDate.of(2026, 11, 20),
                10,
                new Study.EntryCriteria(null),
                OPENED);

        assertThat(dated.isAlwaysOpen()).isFalse();
        assertThat(StudyTimeline.leavableUntil(dated)).isEqualTo(Instant.parse("2026-11-20T12:00:00Z"));
        assertThat(dated.isFull(10)).isTrue();
    }

    private static final Instant OPENED = Instant.parse("2026-11-19T10:00:00Z");

    private static Study offline() {
        return Study.open(
                1L,
                "토익 스터디",
                "",
                "LANGUAGE",
                Study.Venue.offline(
                        "SEOUL",
                        new Study.Place("카페", "서울 강남구", new BigDecimal("37.500000"), new BigDecimal("127.030000"))),
                Set.of(),
                START,
                120,
                LocalDate.of(2026, 11, 20),
                4,
                new Study.EntryCriteria(null),
                OPENED);
    }

    private static Study alwaysOpen() {
        return Study.openAlwaysOpen(
                1L,
                "모각코",
                "",
                "DEVELOPMENT",
                new Study.Meeting("https://discord.gg/abc", "DISCORD"),
                Set.of(),
                LocalDate.of(2026, 11, 19),
                OPENED);
    }
}
