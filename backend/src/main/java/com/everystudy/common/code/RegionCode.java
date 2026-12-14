package com.everystudy.common.code;

import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * 지역 = 권역 (DATA-MODEL 1장 고정 목록, PRD 4.3). 비슷한 생활권을 묶은 20개다.
 *
 * <ul>
 *   <li>경기만 5개 권역으로 나누고 화면에서 "경기" 묶음({@link Group}) 아래에 둔다. 묶음은 저장하는 코드가 아니다.</li>
 *   <li>나머지는 시·도 하나씩이다. 대전과 세종은 한 권역이다(생활권이 겹치고 세종만으로는 스터디가 적다).</li>
 *   <li>회원의 내 지역(1~3개)과 대면 스터디의 지역이 이 코드다. 스터디는 서버가 장소 주소로 정한다({@link #fromAddress}).</li>
 * </ul>
 *
 * <p>선언 순서가 화면에 보일 순서다.
 */
public enum RegionCode {
    SEOUL("서울"),
    GYEONGGI_SOUTH("경기 남부", Group.GYEONGGI, "수원", "용인", "화성", "오산", "평택", "안성"),
    GYEONGGI_SOUTHWEST("경기 서남부", Group.GYEONGGI, "안양", "군포", "의왕", "과천", "안산", "시흥", "광명", "부천"),
    GYEONGGI_SOUTHEAST("경기 동남부", Group.GYEONGGI, "성남", "하남", "광주", "이천", "여주", "양평"),
    GYEONGGI_NORTHWEST("경기 북서부", Group.GYEONGGI, "고양", "파주", "김포"),
    GYEONGGI_NORTHEAST("경기 북동부", Group.GYEONGGI, "의정부", "양주", "남양주", "구리", "포천", "동두천", "연천", "가평"),
    INCHEON("인천"),
    GANGWON("강원"),
    DAEJEON_SEJONG("대전/세종"),
    CHUNGNAM("충남"),
    CHUNGBUK("충북"),
    DAEGU("대구"),
    GYEONGBUK("경북"),
    BUSAN("부산"),
    ULSAN("울산"),
    GYEONGNAM("경남"),
    GWANGJU("광주"),
    JEONNAM("전남"),
    JEONBUK("전북"),
    JEJU("제주");

    /** 화면에서 권역을 묶는 이름. 저장·요청에 쓰지 않는다. */
    public enum Group {
        GYEONGGI("경기");

        private final String label;

        Group(String label) {
            this.label = label;
        }

        public String label() {
            return label;
        }
    }

    /**
     * 주소 첫 낱말(시·도)의 앞부분 → 권역. 카카오 주소는 "서울", "서울특별시", "전북특별자치도"처럼 짧거나 긴 이름을 쓴다.
     * 경기는 시·군으로 다시 나누므로 여기에 없다. 긴 이름("충청남도")은 짧은 이름("충남")으로 바꿔 맞춘다.
     */
    private static final Map<String, RegionCode> PROVINCES = Map.ofEntries(
            Map.entry("서울", SEOUL),
            Map.entry("인천", INCHEON),
            Map.entry("강원", GANGWON),
            Map.entry("대전", DAEJEON_SEJONG),
            Map.entry("세종", DAEJEON_SEJONG),
            Map.entry("충남", CHUNGNAM),
            Map.entry("충북", CHUNGBUK),
            Map.entry("대구", DAEGU),
            Map.entry("경북", GYEONGBUK),
            Map.entry("부산", BUSAN),
            Map.entry("울산", ULSAN),
            Map.entry("경남", GYEONGNAM),
            Map.entry("광주", GWANGJU),
            Map.entry("전남", JEONNAM),
            Map.entry("전북", JEONBUK),
            Map.entry("제주", JEJU));

    private static final Map<String, String> LONG_PROVINCE_NAMES = Map.of(
            "충청남도", "충남",
            "충청북도", "충북",
            "경상남도", "경남",
            "경상북도", "경북",
            "전라남도", "전남",
            "전라북도", "전북");

    private final String label;
    private final Group group;
    private final List<String> cities;

    RegionCode(String label) {
        this(label, null);
    }

    RegionCode(String label, Group group, String... cities) {
        this.label = label;
        this.group = group;
        this.cities = List.of(cities);
    }

    public static Optional<RegionCode> find(String code) {
        return Arrays.stream(values())
                .filter(region -> region.name().equals(code))
                .findFirst();
    }

    /**
     * 장소 주소로 권역을 정한다. 첫 낱말이 시·도이고, 경기면 둘째 낱말(시·군, 끝의 "시"·"군"을 뗀 이름)로 권역을 고른다.
     *
     * @return 정할 수 없으면 빈 값 (시·도를 모르거나, 경기인데 어느 권역의 시·군도 아님)
     */
    public static Optional<RegionCode> fromAddress(String address) {
        String[] words = address == null ? new String[0] : address.strip().split("\\s+");
        if (words.length == 0 || words[0].isEmpty()) {
            return Optional.empty();
        }
        String province = LONG_PROVINCE_NAMES.getOrDefault(words[0], words[0]);
        if (province.startsWith(Group.GYEONGGI.label())) {
            return words.length < 2 ? Optional.empty() : gyeonggiRegion(cityName(words[1]));
        }
        return PROVINCES.entrySet().stream()
                .filter(entry -> province.startsWith(entry.getKey()))
                .map(Map.Entry::getValue)
                .findFirst();
    }

    private static Optional<RegionCode> gyeonggiRegion(String city) {
        return Arrays.stream(values())
                .filter(region -> region.group == Group.GYEONGGI && region.cities.contains(city))
                .findFirst();
    }

    private static String cityName(String word) {
        boolean suffixed = word.length() > 1 && (word.endsWith("시") || word.endsWith("군"));
        return suffixed ? word.substring(0, word.length() - 1) : word;
    }

    public String label() {
        return label;
    }

    /** 화면 묶음. 묶음이 없는 권역이면 {@code null}. */
    public Group group() {
        return group;
    }

    /** 권역에 드는 시·군 이름 (화면 설명용). 시·도 하나인 권역은 비어 있다. */
    public List<String> cities() {
        return cities;
    }
}
