package com.everystudy.study.domain;

import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.LinkedHashSet;
import java.util.Set;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/**
 * 스터디 = 하루 한 번의 모임 (DATA-MODEL 4장, PRD 4.2). 일정과 장소를 이 행에 둔다.
 * 비대면 상시 공부방(PRD 4.15 v0.40)은 날짜 없이 닫힐 때까지 열려 있다. 시작 시각에는 연 시각을 두고, 진행 시간과 정원은
 * 비운다({@link #isAlwaysOpen}).
 * 입력 검증(범위·단위·시각)은 만들기 전에 끝낸다. 이 클래스는 받은 값을 그대로 담는다.
 */
@Entity
@Table(name = "study")
public class Study {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "host_id", nullable = false)
    private Long hostId;

    @Enumerated(EnumType.STRING)
    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(nullable = false, length = 10)
    private StudyKind kind;

    @Column(nullable = false, length = 60)
    private String title;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String description;

    @Column(name = "topic_code", nullable = false, length = 30)
    private String topicCode;

    /** 권역. 비대면이면 {@code null} (DATA-MODEL 4장). */
    @Column(name = "district_code", length = 20)
    private String districtCode;

    // 장소 열은 대면만 채운다. 비대면이면 모두 null 이다 (DB CHECK 가 같이 막는다).
    @Column(name = "place_name", length = 100)
    private String placeName;

    @Column(name = "place_address", length = 200)
    private String placeAddress;

    @Column(precision = 9, scale = 6)
    private BigDecimal latitude;

    @Column(precision = 9, scale = 6)
    private BigDecimal longitude;

    /** 비대면 회의 링크. 참여자에게만 내준다. 대면이면 {@code null} (PRD 4.2). */
    @Column(name = "meeting_url", length = 500)
    private String meetingUrl;

    /** 회의 서비스 코드(예: DISCORD). 링크 호스트로 정해 저장하고 누구나 본다. 대면이면 {@code null}. */
    @Column(name = "meeting_service", length = 20)
    private String meetingService;

    /** 시작 시각. 상시 공부방은 연 시각이다. */
    @Column(name = "start_at", nullable = false)
    private Instant startAt;

    /** 진행 시간(분). 상시 공부방이면 {@code null} 이다. */
    @JdbcTypeCode(SqlTypes.SMALLINT)
    @Column(name = "duration_min")
    private Integer durationMin;

    @Column(name = "session_date", nullable = false)
    private LocalDate sessionDate;

    /** 정원(주최자 포함). 상시 공부방이면 {@code null} 이고 정원이 없다. */
    @JdbcTypeCode(SqlTypes.TINYINT)
    @Column
    private Integer capacity;

    @JdbcTypeCode(SqlTypes.TINYINT)
    @Column(name = "min_attendance_rate")
    private Integer minAttendanceRate;

    @Enumerated(EnumType.STRING)
    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(nullable = false, length = 10)
    private StudyStatus status;

    @Enumerated(EnumType.STRING)
    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(name = "cancel_reason", length = 20)
    private CancelReason cancelReason;

    /** 출석 판정을 끝낸 시각. 판정 작업의 멱등 표시다 (DATA-MODEL 4장). */
    @Column(name = "judged_at")
    private Instant judgedAt;

    /** 주최자 미도착으로 세션을 무효 처리한 시각 (PRD 4.6). */
    @Column(name = "voided_at")
    private Instant voidedAt;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    /** 희망 직군(대분류). 참여 조건이다. 비어 있으면 직군 무관이다 (PRD 4.2·4.4). */
    @ElementCollection
    @CollectionTable(name = "study_target_job", joinColumns = @JoinColumn(name = "study_id"))
    @Column(name = "job_code", nullable = false, length = 30)
    private Set<String> targetJobCodes = new LinkedHashSet<>();

    protected Study() {}

    /** 장소 (카카오맵에서 고른 값). 좌표는 체크인 거리 계산의 기준이다. */
    public record Place(String name, String address, BigDecimal latitude, BigDecimal longitude) {}

    /** 비대면 회의 (PRD 4.2). {@code service} 는 링크 호스트로 정한 서비스 코드다. */
    public record Meeting(String url, String service) {}

    /**
     * 진행 방식에 따른 위치. 대면이면 권역과 장소, 비대면이면 회의만 있다.
     *
     * @param districtCode 장소 주소로 정한 권역 (대면)
     */
    public record Venue(StudyKind kind, String districtCode, Place place, Meeting meeting) {

        public static Venue offline(String districtCode, Place place) {
            return new Venue(StudyKind.OFFLINE, districtCode, place, null);
        }

        public static Venue online(Meeting meeting) {
            return new Venue(StudyKind.ONLINE, null, null, meeting);
        }
    }

    /**
     * 입장 기준 (PRD 4.7). 최소 출석률이 {@code null} 이면 기준이 없다.
     * 신규는 기준과 관계없이 참여할 수 있어 신규 허용 여부는 없다. DB 의 allow_newcomer 열은 쓰지 않고 기본값으로 남는다.
     */
    public record EntryCriteria(Integer minAttendanceRate) {}

    /**
     * 새 스터디를 연다. 상태는 {@code ACTIVE} 이고, 주최자를 참여자로 넣는 것은 호출한 쪽이 한다.
     *
     * @param sessionDate {@code startAt} 의 KST 날짜
     */
    public static Study open(
            long hostId,
            String title,
            String description,
            String topicCode,
            Venue venue,
            Set<String> targetJobCodes,
            Instant startAt,
            int durationMin,
            LocalDate sessionDate,
            int capacity,
            EntryCriteria entryCriteria,
            Instant now) {
        Study study = new Study();
        study.hostId = hostId;
        study.kind = venue.kind();
        study.title = title;
        study.description = description;
        study.topicCode = topicCode;
        study.targetJobCodes = new LinkedHashSet<>(targetJobCodes);
        if (venue.kind() == StudyKind.OFFLINE) {
            study.districtCode = venue.districtCode();
            study.placeAt(venue.place());
        } else {
            study.meetingUrl = venue.meeting().url();
            study.meetingService = venue.meeting().service();
        }
        study.startAt = startAt;
        study.durationMin = durationMin;
        study.sessionDate = sessionDate;
        study.capacity = capacity;
        study.minAttendanceRate = entryCriteria.minAttendanceRate();
        study.status = StudyStatus.ACTIVE;
        study.createdAt = now;
        study.updatedAt = now;
        return study;
    }

    /**
     * 비대면 상시 공부방을 연다 (PRD 4.15). 시작 시각은 지금, 세션 날짜는 그 KST 날짜이고, 진행 시간·정원·입장 기준은 없다.
     * 주최자를 참여자로 넣는 것은 호출한 쪽이 한다.
     *
     * @param sessionDate {@code now} 의 KST 날짜
     */
    public static Study openAlwaysOpen(
            long hostId,
            String title,
            String description,
            String topicCode,
            Meeting meeting,
            Set<String> targetJobCodes,
            LocalDate sessionDate,
            Instant now) {
        Study study = new Study();
        study.hostId = hostId;
        study.kind = StudyKind.ONLINE;
        study.title = title;
        study.description = description;
        study.topicCode = topicCode;
        study.targetJobCodes = new LinkedHashSet<>(targetJobCodes);
        study.meetingUrl = meeting.url();
        study.meetingService = meeting.service();
        study.startAt = now;
        study.sessionDate = sessionDate;
        study.status = StudyStatus.ACTIVE;
        study.createdAt = now;
        study.updatedAt = now;
        return study;
    }

    /** 비대면 상시 공부방인가 (PRD 4.15). 날짜를 정해 만든 v0.40 전 비대면은 아니다. */
    public boolean isAlwaysOpen() {
        return kind == StudyKind.ONLINE && durationMin == null;
    }

    /** 끝나는 시각(시작 + 진행 시간). 상시 공부방은 끝이 없어 {@code null} 이다. */
    public Instant getEndsAt() {
        return durationMin == null ? null : startAt.plusSeconds(durationMin * 60L);
    }

    /** {@code activeCount} 명(주최자 포함)이 참여 중일 때 정원이 찼는가. 정원이 없는 상시 공부방은 차지 않는다. */
    public boolean isFull(long activeCount) {
        return capacity != null && activeCount >= capacity;
    }

    /**
     * 주최자를 바꾼다 (승계). 일정·장소·입장 기준 등 설정은 그대로 둔다 (PRD 4.13A). 참여자 행과 이력은 호출한 쪽이
     * 정리한다.
     */
    public void transferHostTo(long newHostId, Instant now) {
        hostId = newHostId;
        updatedAt = now;
    }

    /** 제목·소개를 고친다. 값의 형식 검사는 호출한 쪽이 끝냈다. */
    public void editText(String title, String description, Instant now) {
        this.title = title;
        this.description = description;
        this.updatedAt = now;
    }

    /**
     * 일정(과 대면이면 장소)을 고친다 (PRD 4.2: 주최자 혼자일 때만). {@code sessionDate} 는 {@code startAt} 의 KST 날짜이고,
     * {@code districtCode} 는 장소 주소로 정한 권역이다. 비대면이면 {@code place}·{@code districtCode} 는 무시한다.
     */
    public void reschedule(
            Instant startAt, int durationMin, LocalDate sessionDate, Place place, String districtCode, Instant now) {
        this.startAt = startAt;
        this.durationMin = durationMin;
        this.sessionDate = sessionDate;
        if (kind == StudyKind.OFFLINE) {
            this.districtCode = districtCode;
            placeAt(place);
        }
        this.updatedAt = now;
    }

    /** 비대면 회의 링크를 바꾼다 (PRD 4.2·4.15). 언제 바꿀 수 있는지와 대면인지 검사는 호출한 쪽이 끝냈다. */
    public void changeMeeting(Meeting meeting, Instant now) {
        this.meetingUrl = meeting.url();
        this.meetingService = meeting.service();
        this.updatedAt = now;
    }

    private void placeAt(Place place) {
        this.placeName = place.name();
        this.placeAddress = place.address();
        this.latitude = place.latitude();
        this.longitude = place.longitude();
    }

    /** 정원을 바꾼다. 범위와 현재 참여자 수 검사는 호출한 쪽이 끝냈다. */
    public void changeCapacity(int capacity, Instant now) {
        this.capacity = capacity;
        this.updatedAt = now;
    }

    /** 파투한다 (PRD 4.13A). 진행 중인 스터디만 파투할 수 있다. */
    public void cancel(CancelReason reason, Instant now) {
        if (status != StudyStatus.ACTIVE) {
            throw new IllegalStateException("진행 중인 스터디만 파투할 수 있습니다");
        }
        status = StudyStatus.CANCELLED;
        cancelReason = reason;
        updatedAt = now;
    }

    /** 종료한다 (PRD 4.14 세션 날짜 다음날 00:00 KST, 상시 공부방은 주최자가 닫을 때 4.15). 진행 중인 스터디만 종료할 수 있다. */
    public void end(Instant now) {
        if (status != StudyStatus.ACTIVE) {
            throw new IllegalStateException("진행 중인 스터디만 종료할 수 있습니다");
        }
        status = StudyStatus.ENDED;
        updatedAt = now;
    }

    /** 출석 판정을 끝냈다고 표시한다. {@code voided} 면 주최자 미도착 무효로도 표시한다. 한 번만 할 수 있다. */
    public void markJudged(boolean voided, Instant now) {
        if (judgedAt != null) {
            throw new IllegalStateException("이미 판정한 스터디입니다");
        }
        judgedAt = now;
        if (voided) {
            voidedAt = now;
        }
        updatedAt = now;
    }

    public Long getId() {
        return id;
    }

    public Long getHostId() {
        return hostId;
    }

    public String getTitle() {
        return title;
    }

    public String getDescription() {
        return description;
    }

    public String getTopicCode() {
        return topicCode;
    }

    public String getDistrictCode() {
        return districtCode;
    }

    public StudyKind getKind() {
        return kind;
    }

    /** 비대면이면 {@code null}. */
    public Meeting getMeeting() {
        return kind == StudyKind.ONLINE ? new Meeting(meetingUrl, meetingService) : null;
    }

    /** 장소. 비대면이면 {@code null}. */
    public Place getPlace() {
        if (kind == StudyKind.ONLINE) {
            return null;
        }
        return new Place(placeName, placeAddress, latitude, longitude);
    }

    public Instant getStartAt() {
        return startAt;
    }

    /** 상시 공부방이면 {@code null}. */
    public Integer getDurationMin() {
        return durationMin;
    }

    public LocalDate getSessionDate() {
        return sessionDate;
    }

    /** 상시 공부방이면 {@code null}. */
    public Integer getCapacity() {
        return capacity;
    }

    public EntryCriteria getEntryCriteria() {
        return new EntryCriteria(minAttendanceRate);
    }

    public Instant getJudgedAt() {
        return judgedAt;
    }

    public Instant getVoidedAt() {
        return voidedAt;
    }

    public CancelReason getCancelReason() {
        return cancelReason;
    }

    public StudyStatus getStatus() {
        return status;
    }

    public Set<String> getTargetJobCodes() {
        return Set.copyOf(targetJobCodes);
    }
}
