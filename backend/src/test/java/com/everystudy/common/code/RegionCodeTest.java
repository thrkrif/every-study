package com.everystudy.common.code;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Arrays;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

class RegionCodeTest {

    @Test
    @DisplayName("권역 20개를 화면 순서로 둔다. 경기만 5개로 나눈다")
    void regions() {
        assertThat(Arrays.stream(RegionCode.values()).map(RegionCode::label))
                .containsExactly(
                        "서울", "경기 남부", "경기 서남부", "경기 동남부", "경기 북서부", "경기 북동부", "인천", "강원", "대전/세종", "충남", "충북", "대구",
                        "경북", "부산", "울산", "경남", "광주", "전남", "전북", "제주");
    }

    @Test
    @DisplayName("경기 권역은 \"경기\" 묶음 아래에 있고 시 이름을 안다. 나머지는 묶음이 없다")
    void groups() {
        assertThat(RegionCode.GYEONGGI_SOUTH.group()).isEqualTo(RegionCode.Group.GYEONGGI);
        assertThat(RegionCode.GYEONGGI_SOUTH.cities()).containsExactly("수원", "용인", "화성", "오산", "평택", "안성");
        assertThat(RegionCode.SEOUL.group()).isNull();
        assertThat(RegionCode.SEOUL.cities()).isEmpty();
    }

    @Test
    @DisplayName("코드는 DB 컬럼 길이(20자) 안이다")
    void everyCodeFitsColumn() {
        assertThat(RegionCode.values())
                .allSatisfy(region -> assertThat(region.name()).hasSizeLessThanOrEqualTo(20));
    }

    @Test
    @DisplayName("코드 문자열로 찾는다. 없는 코드와 묶음 이름(GYEONGGI)은 비어 있다")
    void find() {
        assertThat(RegionCode.find("DAEJEON_SEJONG")).contains(RegionCode.DAEJEON_SEJONG);
        assertThat(RegionCode.find("GYEONGGI")).isEmpty();
        assertThat(RegionCode.find("SUWON")).isEmpty();
    }

    @ParameterizedTest(name = "{0} → {1}")
    @CsvSource({
        "서울 강남구 테헤란로 1, SEOUL",
        "서울특별시 마포구 양화로 45, SEOUL",
        "경기 수원시 영통구 광교로 1, GYEONGGI_SOUTH",
        "경기도 오산시 오산로 1, GYEONGGI_SOUTH",
        "경기 부천시 원미구 1, GYEONGGI_SOUTHWEST",
        "경기 광주시 오포읍 1, GYEONGGI_SOUTHEAST",
        "경기 성남시 분당구 1, GYEONGGI_SOUTHEAST",
        "경기 고양시 일산동구 1, GYEONGGI_NORTHWEST",
        "경기 가평군 가평읍 1, GYEONGGI_NORTHEAST",
        "광주 북구 1, GWANGJU",
        "광주광역시 서구 1, GWANGJU",
        "세종특별자치시 한누리대로 1, DAEJEON_SEJONG",
        "대전 유성구 1, DAEJEON_SEJONG",
        "강원특별자치도 춘천시 1, GANGWON",
        "전북특별자치도 전주시 1, JEONBUK",
        "전라남도 목포시 1, JEONNAM",
        "경상북도 포항시 1, GYEONGBUK",
        "경남 창원시 1, GYEONGNAM",
        "충청북도 청주시 1, CHUNGBUK",
        "제주특별자치도 제주시 1, JEJU"
    })
    @DisplayName("장소 주소의 시·도와 (경기면) 시·군 이름으로 권역을 정한다")
    void fromAddress(String address, RegionCode expected) {
        assertThat(RegionCode.fromAddress(address)).contains(expected);
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "  ", "경기", "경기 없는시 1", "Seoul Gangnam", "평양 중구 1"})
    @DisplayName("권역을 정할 수 없는 주소는 비어 있다")
    void unknownAddress(String address) {
        assertThat(RegionCode.fromAddress(address)).isEmpty();
    }
}
