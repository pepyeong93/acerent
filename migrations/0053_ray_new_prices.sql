-- 신차장기렌트 레이 프레스티지 3대 이용금액 변경 (2026-12-09) — 보증금 · 선납금 면제, 연 3만km
-- 일반상품 36개월 53만 · 48개월 46만 · 60개월 42만(대표) / 저신용자상품(무보증) 36개월 57만 · 48개월 50만 · 60개월 46만
DELETE FROM long_plans WHERE vehicle_id IN (SELECT id FROM long_vehicles WHERE plate IN ('109허7970', '109허7971', '109허7972'));
INSERT INTO long_plans (vehicle_id, product, deposit, term, monthly, km_year, buyout, is_main, sort) SELECT id, '일반상품', 0, 36, 530000, 30000, 0, 0, 1 FROM long_vehicles WHERE plate IN ('109허7970', '109허7971', '109허7972');
INSERT INTO long_plans (vehicle_id, product, deposit, term, monthly, km_year, buyout, is_main, sort) SELECT id, '일반상품', 0, 48, 460000, 30000, 0, 0, 2 FROM long_vehicles WHERE plate IN ('109허7970', '109허7971', '109허7972');
INSERT INTO long_plans (vehicle_id, product, deposit, term, monthly, km_year, buyout, is_main, sort) SELECT id, '일반상품', 0, 60, 420000, 30000, 0, 1, 3 FROM long_vehicles WHERE plate IN ('109허7970', '109허7971', '109허7972');
INSERT INTO long_plans (vehicle_id, product, deposit, term, monthly, km_year, buyout, is_main, sort) SELECT id, '저신용자상품(무보증)', 0, 36, 570000, 30000, 0, 0, 4 FROM long_vehicles WHERE plate IN ('109허7970', '109허7971', '109허7972');
INSERT INTO long_plans (vehicle_id, product, deposit, term, monthly, km_year, buyout, is_main, sort) SELECT id, '저신용자상품(무보증)', 0, 48, 500000, 30000, 0, 0, 5 FROM long_vehicles WHERE plate IN ('109허7970', '109허7971', '109허7972');
INSERT INTO long_plans (vehicle_id, product, deposit, term, monthly, km_year, buyout, is_main, sort) SELECT id, '저신용자상품(무보증)', 0, 60, 460000, 30000, 0, 0, 6 FROM long_vehicles WHERE plate IN ('109허7970', '109허7971', '109허7972');
