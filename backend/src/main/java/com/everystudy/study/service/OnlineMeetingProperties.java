package com.everystudy.study.service;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import java.net.URI;
import java.net.URISyntaxException;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;
import org.springframework.validation.annotation.Validated;

/**
 * 비대면 회의 링크로 받는 서비스 (PRD 4.2, ARCHITECTURE 4.9). 링크의 호스트가 이 목록의 호스트이거나 그 하위 도메인이어야 한다.
 *
 * @param meetingServices     화면 순서. 코드는 {@code study.meeting_service} 에 저장된다
 * @param capacityMax         시간을 정한 비대면의 정원 상한, 주최자 포함 (PRD 4.14 v0.35, 4.15 v0.42). 상시 공부방은 정원이
 *                            없다 (PRD 4.15)
 * @param openableDays        시간을 정한 비대면의 개설·일정 수정 범위. 오늘(KST)부터 며칠 뒤까지 (PRD 4.2 v0.38). 상시
 *                            공부방은 일정이 없다
 * @param recentEntryDays     상시 공부방의 최근 입장 인원을 며칠 동안 세나 (PRD 4.15)
 * @param alwaysOpenListLimit 목록 위 상시 공부방 묶음에 몇 개까지 보이나 (PRD 4.15)
 */
@Validated
@ConfigurationProperties("everystudy.study.online")
public record OnlineMeetingProperties(
        @NotEmpty @Valid List<MeetingService> meetingServices,
        @Min(2) @DefaultValue("10") int capacityMax,
        @Min(0) @DefaultValue("6") int openableDays,
        @Min(1) @DefaultValue("7") int recentEntryDays,
        @Min(1) @DefaultValue("20") int alwaysOpenListLimit) {

    /**
     * 회의 서비스 하나.
     *
     * @param code  저장·응답 코드 (예: {@code DISCORD})
     * @param name  화면 이름 (예: 디스코드)
     * @param hosts   받는 호스트 (예: {@code discord.gg}). 하위 도메인도 받는다
     * @param retired 더 받지 않는 서비스. 새 링크로는 고를 수 없고, 이미 저장된 스터디의 이름 표시에만 쓴다 (PRD 4.2: 구글 미트 v0.37, 줌 v0.43)
     */
    public record MeetingService(
            @NotBlank String code,
            @NotBlank String name,
            @NotEmpty List<String> hosts,
            @DefaultValue("false") boolean retired) {}

    /**
     * 링크의 회의 서비스 코드. {@code https} 이고 호스트가 받는 서비스({@code retired} 가 아닌 것)의 목록에 있어야 한다.
     *
     * @return 받을 수 없는 링크면 빈 값
     */
    public Optional<String> serviceOf(String url) {
        Optional<String> host = httpsHost(url);
        return host.flatMap(value -> accepting().stream()
                .filter(service -> service.hosts().stream()
                        .map(allowed -> allowed.toLowerCase(Locale.ROOT))
                        .anyMatch(allowed -> value.equals(allowed) || value.endsWith("." + allowed)))
                .map(MeetingService::code)
                .findFirst());
    }

    /** 새 링크로 받는 서비스 (화면 순서) */
    public List<MeetingService> accepting() {
        return meetingServices.stream().filter(service -> !service.retired()).toList();
    }

    private static Optional<String> httpsHost(String url) {
        if (url == null) {
            return Optional.empty();
        }
        try {
            URI uri = new URI(url.strip());
            if (!"https".equalsIgnoreCase(uri.getScheme()) || uri.getHost() == null || uri.getUserInfo() != null) {
                return Optional.empty();
            }
            return Optional.of(uri.getHost().toLowerCase(Locale.ROOT));
        } catch (URISyntaxException ex) {
            return Optional.empty();
        }
    }
}
