-- 지역을 시·도 16개에서 권역 20개로 바꾸고, 회원의 지역을 1~3개로 넓힌다 (PRD 4.1·4.3 v0.27, DATA-MODEL 1장·3장, PLAN T-082).
-- 경기(GYEONGGI)만 5개 권역으로 나눈다. 나머지 코드는 그대로다. 출시 전이라 기존 값은 개발 데이터뿐이다.

-- 회원: 지역 하나(district_code) → 내 지역 여러 개를 쉼표로 이은 region_codes.
-- 경기 회원은 어느 권역인지 알 수 없어 남부로 옮긴다(정보 수정에서 다시 고를 수 있다).
ALTER TABLE user CHANGE COLUMN district_code region_codes VARCHAR(100) NULL;
UPDATE user SET region_codes = 'GYEONGGI_SOUTH' WHERE region_codes = 'GYEONGGI';

-- 스터디: 장소 주소의 둘째 낱말(시·군)로 경기 권역을 정한다. 정할 수 없으면 남부로 옮긴다.
UPDATE study
SET district_code = CASE
        WHEN SUBSTRING_INDEX(SUBSTRING_INDEX(place_address, ' ', 2), ' ', -1)
             IN ('수원시', '용인시', '화성시', '오산시', '평택시', '안성시') THEN 'GYEONGGI_SOUTH'
        WHEN SUBSTRING_INDEX(SUBSTRING_INDEX(place_address, ' ', 2), ' ', -1)
             IN ('안양시', '군포시', '의왕시', '과천시', '안산시', '시흥시', '광명시', '부천시') THEN 'GYEONGGI_SOUTHWEST'
        WHEN SUBSTRING_INDEX(SUBSTRING_INDEX(place_address, ' ', 2), ' ', -1)
             IN ('성남시', '하남시', '광주시', '이천시', '여주시', '양평군') THEN 'GYEONGGI_SOUTHEAST'
        WHEN SUBSTRING_INDEX(SUBSTRING_INDEX(place_address, ' ', 2), ' ', -1)
             IN ('고양시', '파주시', '김포시') THEN 'GYEONGGI_NORTHWEST'
        WHEN SUBSTRING_INDEX(SUBSTRING_INDEX(place_address, ' ', 2), ' ', -1)
             IN ('의정부시', '양주시', '남양주시', '구리시', '포천시', '동두천시', '연천군', '가평군') THEN 'GYEONGGI_NORTHEAST'
        ELSE 'GYEONGGI_SOUTH'
    END
WHERE district_code = 'GYEONGGI';
