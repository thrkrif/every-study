-- 이의의 주최자 1차 의견을 없앤다 (PRD 4.9 v0.31, PLAN T-098, 결정 D-26).
-- 주최자는 노쇼 판정의 책임자가 아니라, 운영자가 필요할 때 따로 묻는 정보 제공자다.
ALTER TABLE appeal DROP COLUMN host_opinion;
