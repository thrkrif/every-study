package com.everystudy.meta.service;

import com.everystudy.attendance.service.AttendanceProperties;
import com.everystudy.common.code.JobCode;
import com.everystudy.common.code.RegionCode;
import com.everystudy.common.code.TopicCode;
import com.everystudy.study.service.OnlineMeetingProperties;
import com.everystudy.study.service.StudyProperties;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;

/**
 * {@link MetaOptions} 를 만든다. 코드 목록은 enum, 수치는 각 모듈의 설정 객체에서 읽는다.
 * 그래서 설정을 바꾸면 이 응답도 바뀌고, 클라이언트는 숫자를 따로 갖지 않는다 (ARCHITECTURE 4.9).
 */
@Service
public class MetaOptionsService {

    private final StudyProperties study;
    private final AttendanceProperties attendance;
    private final OnlineMeetingProperties online;

    public MetaOptionsService(StudyProperties study, AttendanceProperties attendance, OnlineMeetingProperties online) {
        this.study = study;
        this.attendance = attendance;
        this.online = online;
    }

    public MetaOptions options() {
        return new MetaOptions(
                Arrays.stream(TopicCode.values())
                        .map(t -> new MetaOptions.Option(t.name(), t.label(), List.of()))
                        .toList(),
                JobCode.categories().stream().map(MetaOptionsService::job).toList(),
                regions(),
                new MetaOptions.Study(
                        study.capacityMin(),
                        study.capacityMax(),
                        study.openableDays(),
                        study.startMinuteUnit(),
                        study.durationMinuteUnit(),
                        study.durationMinMinutes(),
                        study.durationMaxMinutes(),
                        List.copyOf(study.minAttendanceRateOptions())),
                new MetaOptions.Checkin(attendance.checkinRadiusMeters()),
                new MetaOptions.Online(
                        online.capacityMax(),
                        online.meetingServices().stream()
                                .map(service -> new MetaOptions.MeetingService(
                                        service.code(),
                                        service.name(),
                                        List.copyOf(service.hosts()),
                                        service.retired()))
                                .toList(),
                        online.openableDays(),
                        online.recentEntryDays()));
    }

    /** 권역을 화면 순서로 두되, 묶음이 있는 권역은 그 묶음이 처음 나온 자리에 묶음의 {@code children} 으로 모은다. */
    private static List<MetaOptions.Region> regions() {
        List<Object> order = new ArrayList<>();
        Map<RegionCode.Group, List<MetaOptions.Region>> grouped = new LinkedHashMap<>();
        for (RegionCode region : RegionCode.values()) {
            MetaOptions.Region option = new MetaOptions.Region(
                    region.name(),
                    region.label(),
                    true,
                    region.cities().isEmpty() ? null : String.join("·", region.cities()),
                    List.of());
            if (region.group() == null) {
                order.add(option);
            } else {
                grouped.computeIfAbsent(region.group(), group -> {
                            order.add(group);
                            return new ArrayList<>();
                        })
                        .add(option);
            }
        }
        return order.stream()
                .map(item -> item instanceof RegionCode.Group group
                        ? new MetaOptions.Region(
                                group.name(), group.label(), false, null, List.copyOf(grouped.get(group)))
                        : (MetaOptions.Region) item)
                .toList();
    }

    private static MetaOptions.Option job(JobCode job) {
        return new MetaOptions.Option(
                job.name(),
                job.label(),
                job.details().stream().map(MetaOptionsService::job).toList());
    }
}
