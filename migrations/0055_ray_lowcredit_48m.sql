-- 신차장기렌트 레이 저신용자상품(무보증) 조건 변경 (2026-12-31)
--  60개월 46만원 운영 종료 → 48개월 49만원 (기존 48개월 50만원에서 인하). 36개월과 일반상품은 그대로.
--  0054 적용 전 · 후 차량번호 모두 대상, 두 번 실행해도 결과가 같다.
UPDATE long_plans SET monthly = 490000 WHERE product = '저신용자상품(무보증)' AND term = 48
  AND vehicle_id IN (SELECT id FROM long_vehicles WHERE plate IN ('109허7970', '109허7971', '109허7972', '109허7993', '109허7994', '109허7995', '109허7996', '109허7997'));
DELETE FROM long_plans WHERE product = '저신용자상품(무보증)' AND term = 60
  AND vehicle_id IN (SELECT id FROM long_vehicles WHERE plate IN ('109허7970', '109허7971', '109허7972', '109허7993', '109허7994', '109허7995', '109허7996', '109허7997'));
-- 고객 화면 이름을 '저신용상품'으로 통일 (목록 구분과 같은 이름)
UPDATE long_plans SET product = '저신용상품(무보증)' WHERE product = '저신용자상품(무보증)'
  AND vehicle_id IN (SELECT id FROM long_vehicles WHERE plate IN ('109허7970', '109허7971', '109허7972', '109허7993', '109허7994', '109허7995', '109허7996', '109허7997'));
