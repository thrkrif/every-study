package com.everystudy.meta;

import static org.assertj.core.api.Assertions.assertThat;

import com.everystudy.attendance.service.AttendanceProperties;
import com.everystudy.meta.service.MetaOptions;
import com.everystudy.meta.service.MetaOptionsService;
import com.everystudy.study.service.OnlineMeetingProperties;
import com.everystudy.study.service.StudyProperties;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class MetaOptionsServiceTest {

    private static final StudyProperties DEFAULT_STUDY =
            new StudyProperties(2, 6, 14, 10, 10, 30, 720, List.of(50, 60, 70, 80, 90, 100), 10, 30, 180);

    private static MetaOptions options(StudyProperties study, AttendanceProperties attendance) {
        return new MetaOptionsService(
                        study,
                        attendance,
                        new OnlineMeetingProperties(
                                List.of(new OnlineMeetingProperties.MeetingService(
                                        "DISCORD", "디스코드", List.of("discord.gg"), false)),
                                10,
                                6,
                                7,
                                20))
                .options();
    }

    @Test
    @DisplayName("수치는 설정 객체에서 읽는다. 설정을 바꾸면 응답이 바뀐다")
    void numbersComeFromSettings() {
        MetaOptions defaults = options(DEFAULT_STUDY, new AttendanceProperties(150, 10, 5, 48, 7, 3, 90, 30));
        MetaOptions changed = options(
                new StudyProperties(3, 8, 7, 30, 15, 60, 480, List.of(80, 90), 10, 30, 180),
                new AttendanceProperties(200, 10, 5, 48, 7, 3, 90, 30));

        assertThat(defaults.study())
                .isEqualTo(new MetaOptions.Study(2, 6, 14, 10, 10, 30, 720, List.of(50, 60, 70, 80, 90, 100)));
        assertThat(defaults.checkin()).isEqualTo(new MetaOptions.Checkin(150));
        assertThat(changed.study()).isEqualTo(new MetaOptions.Study(3, 8, 7, 30, 15, 60, 480, List.of(80, 90)));
        assertThat(changed.checkin()).isEqualTo(new MetaOptions.Checkin(200));
    }

    @Test
    @DisplayName("직군은 대분류 아래 세부 직무를, 지역은 경기 묶음 아래 권역 5개를 둔다")
    void codeTrees() {
        MetaOptions options = options(DEFAULT_STUDY, new AttendanceProperties(150, 10, 5, 48, 7, 3, 90, 30));

        MetaOptions.Option it = options.jobs().getFirst();
        assertThat(it.code()).isEqualTo("IT");
        assertThat(it.children()).extracting(MetaOptions.Option::code).startsWith("IT_BACKEND", "IT_FRONTEND");
        assertThat(options.jobs()).extracting(MetaOptions.Option::code).doesNotContain("IT_BACKEND");

        assertThat(options.regions()).hasSize(16);
        assertThat(options.regions().getFirst())
                .isEqualTo(new MetaOptions.Region("SEOUL", "서울", true, null, List.of()));
        MetaOptions.Region gyeonggi = options.regions().get(1);
        assertThat(gyeonggi.code()).isEqualTo("GYEONGGI");
        assertThat(gyeonggi.selectable()).isFalse();
        assertThat(gyeonggi.children())
                .extracting(MetaOptions.Region::code)
                .containsExactly(
                        "GYEONGGI_SOUTH",
                        "GYEONGGI_SOUTHWEST",
                        "GYEONGGI_SOUTHEAST",
                        "GYEONGGI_NORTHWEST",
                        "GYEONGGI_NORTHEAST");
        assertThat(gyeonggi.children().getFirst().description()).isEqualTo("수원·용인·화성·오산·평택·안성");
        assertThat(options.regions().get(2).code()).isEqualTo("INCHEON");
        assertThat(options.online().meetingServices())
                .containsExactly(new MetaOptions.MeetingService("DISCORD", "디스코드", List.of("discord.gg"), false));
        assertThat(options.topics())
                .extracting(MetaOptions.Option::code)
                .containsExactly("JOB_PREP", "CERTIFICATE", "LANGUAGE", "CIVIL_SERVICE", "DEVELOPMENT", "ETC");
    }
}
