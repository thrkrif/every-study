-- 입장 기준의 신규 허용/불허를 없앴다 (PRD 4.7 v0.25). 신규는 기준과 관계없이 참여할 수 있어 이 열을 쓰지 않는다.
ALTER TABLE study DROP COLUMN allow_newcomer;
