-- 이용금액 줄 상품 구분 (2026-12-09): '' = 구분 없음, 예) '일반상품' · '저신용자상품(무보증)'
ALTER TABLE long_plans ADD COLUMN product TEXT NOT NULL DEFAULT '';
