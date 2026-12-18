-- 내 지역 개수 상한(3개)을 없앤다 (PRD 4.1 v0.30, 사용자 결정 2026-12-15, PLAN T-095).
-- 권역 20개를 모두 고르면 쉼표 포함 212자라 100자 열에 들어가지 않는다. 권역이 늘어도 넉넉하게 255자로 넓힌다.
ALTER TABLE user MODIFY COLUMN region_codes VARCHAR(255) NULL;
