-- 신차장기렌트 레이 (2026-12-21)
--  1) 사진의 번호판을 가린 사진으로 교체 (public/assets/long/ray/, 원본은 R2 에 그대로 둠)
--  2) 차량번호 109허7970 · 7971 · 7972 → 109허7993 · 7994 · 7995
--     (운영 차량 id 13 · 14 · 15 만 대상)
--  3) 109허7996 · 7997 추가 (7993 · 7994 와 같은 정보 · 이용금액 · 사진)
--  두 번 실행해도 결과가 같게 작성 (D1 콘솔에서 직접 실행한 뒤 migrations apply 가 다시 돌아도 안전)

UPDATE long_photos SET image_key = '/assets/long/ray/bb45c0b3-45ab-40ed-8055-26b3eb1a48eb.jpg' WHERE image_key = 'long/202611/bb45c0b3-45ab-40ed-8055-26b3eb1a48eb.jpg';
UPDATE long_photos SET image_key = '/assets/long/ray/8d2bb9fc-5a4d-4068-a424-4123a1488d64.jpg' WHERE image_key = 'long/202611/8d2bb9fc-5a4d-4068-a424-4123a1488d64.jpg';
UPDATE long_photos SET image_key = '/assets/long/ray/00b76666-c17c-40c5-92e2-912920e0050d.jpg' WHERE image_key = 'long/202611/00b76666-c17c-40c5-92e2-912920e0050d.jpg';
UPDATE long_photos SET image_key = '/assets/long/ray/2f4a1585-7a44-4125-863e-cd22e496c839.jpg' WHERE image_key = 'long/202611/2f4a1585-7a44-4125-863e-cd22e496c839.jpg';
UPDATE long_photos SET image_key = '/assets/long/ray/220b12a0-2c6d-4fef-b4e8-257bb6ba7197.jpg' WHERE image_key = 'long/202611/220b12a0-2c6d-4fef-b4e8-257bb6ba7197.jpg';
UPDATE long_photos SET image_key = '/assets/long/ray/ac64ff4f-45fd-42e2-abc3-704d559699e6.jpg' WHERE image_key = 'long/202611/ac64ff4f-45fd-42e2-abc3-704d559699e6.jpg';
UPDATE long_photos SET image_key = '/assets/long/ray/d3005663-c58e-45b9-b3c3-34bcdeebdf48.jpg' WHERE image_key = 'long/202611/d3005663-c58e-45b9-b3c3-34bcdeebdf48.jpg';
UPDATE long_photos SET image_key = '/assets/long/ray/0bbb3f1b-68c6-419c-be21-3297806716c4.jpg' WHERE image_key = 'long/202611/0bbb3f1b-68c6-419c-be21-3297806716c4.jpg';
UPDATE long_photos SET image_key = '/assets/long/ray/53296f70-e621-40e5-9f28-8370e521c771.jpg' WHERE image_key = 'long/202611/53296f70-e621-40e5-9f28-8370e521c771.jpg';

UPDATE long_vehicles SET plate = '109허7993' WHERE id = 13 AND plate = '109허7970';
UPDATE long_vehicles SET plate = '109허7994' WHERE id = 14 AND plate = '109허7971';
UPDATE long_vehicles SET plate = '109허7995' WHERE id = 15 AND plate = '109허7972';

INSERT INTO long_vehicles (erp_ref, plate, name, class, year, first_reg, km, fuel, color, seats, accident, pickup, options, badge, car_value, km_note, status, visible, sort, new_price, tax_cut, displacement, int_color, show_plate, location, avail_note, spec_text, added_options, usage_history, repair_history, pricing, maker, model_group, option_list, terms, price_mode, acq_cost, rv_rates, kind)
  SELECT '', '109허7996', name, class, year, first_reg, km, fuel, color, seats, accident, pickup, options, badge, car_value, km_note, status, visible, sort, new_price, tax_cut, displacement, int_color, show_plate, location, avail_note, spec_text, added_options, usage_history, repair_history, pricing, maker, model_group, option_list, terms, price_mode, acq_cost, rv_rates, kind FROM long_vehicles WHERE id = 13 AND plate = '109허7993' AND NOT EXISTS (SELECT 1 FROM long_vehicles WHERE plate = '109허7996');
INSERT INTO long_plans (vehicle_id, product, deposit, term, monthly, km_year, buyout, is_main, sort)
  SELECT (SELECT id FROM long_vehicles WHERE plate = '109허7996'), product, deposit, term, monthly, km_year, buyout, is_main, sort FROM long_plans WHERE vehicle_id = 13 AND (SELECT id FROM long_vehicles WHERE plate = '109허7996') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM long_plans WHERE vehicle_id = (SELECT id FROM long_vehicles WHERE plate = '109허7996'));
INSERT INTO long_prices (vehicle_id, term, dep_pct, monthly)
  SELECT (SELECT id FROM long_vehicles WHERE plate = '109허7996'), term, dep_pct, monthly FROM long_prices WHERE vehicle_id = 13 AND (SELECT id FROM long_vehicles WHERE plate = '109허7996') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM long_prices WHERE vehicle_id = (SELECT id FROM long_vehicles WHERE plate = '109허7996'));
INSERT INTO long_photos (vehicle_id, image_key, sort)
  SELECT (SELECT id FROM long_vehicles WHERE plate = '109허7996'), image_key, sort FROM long_photos WHERE vehicle_id = 13 AND (SELECT id FROM long_vehicles WHERE plate = '109허7996') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM long_photos WHERE vehicle_id = (SELECT id FROM long_vehicles WHERE plate = '109허7996')) ORDER BY sort, id;

INSERT INTO long_vehicles (erp_ref, plate, name, class, year, first_reg, km, fuel, color, seats, accident, pickup, options, badge, car_value, km_note, status, visible, sort, new_price, tax_cut, displacement, int_color, show_plate, location, avail_note, spec_text, added_options, usage_history, repair_history, pricing, maker, model_group, option_list, terms, price_mode, acq_cost, rv_rates, kind)
  SELECT '', '109허7997', name, class, year, first_reg, km, fuel, color, seats, accident, pickup, options, badge, car_value, km_note, status, visible, sort, new_price, tax_cut, displacement, int_color, show_plate, location, avail_note, spec_text, added_options, usage_history, repair_history, pricing, maker, model_group, option_list, terms, price_mode, acq_cost, rv_rates, kind FROM long_vehicles WHERE id = 14 AND plate = '109허7994' AND NOT EXISTS (SELECT 1 FROM long_vehicles WHERE plate = '109허7997');
INSERT INTO long_plans (vehicle_id, product, deposit, term, monthly, km_year, buyout, is_main, sort)
  SELECT (SELECT id FROM long_vehicles WHERE plate = '109허7997'), product, deposit, term, monthly, km_year, buyout, is_main, sort FROM long_plans WHERE vehicle_id = 14 AND (SELECT id FROM long_vehicles WHERE plate = '109허7997') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM long_plans WHERE vehicle_id = (SELECT id FROM long_vehicles WHERE plate = '109허7997'));
INSERT INTO long_prices (vehicle_id, term, dep_pct, monthly)
  SELECT (SELECT id FROM long_vehicles WHERE plate = '109허7997'), term, dep_pct, monthly FROM long_prices WHERE vehicle_id = 14 AND (SELECT id FROM long_vehicles WHERE plate = '109허7997') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM long_prices WHERE vehicle_id = (SELECT id FROM long_vehicles WHERE plate = '109허7997'));
INSERT INTO long_photos (vehicle_id, image_key, sort)
  SELECT (SELECT id FROM long_vehicles WHERE plate = '109허7997'), image_key, sort FROM long_photos WHERE vehicle_id = 14 AND (SELECT id FROM long_vehicles WHERE plate = '109허7997') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM long_photos WHERE vehicle_id = (SELECT id FROM long_vehicles WHERE plate = '109허7997')) ORDER BY sort, id;
