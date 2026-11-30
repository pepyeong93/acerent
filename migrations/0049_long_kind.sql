-- 중장기 차량 구분 (2026-12-01): used = 중고장기렌트(/long.html), new = 신차장기렌트 즉시출고(/newcar.html)
ALTER TABLE long_vehicles ADD COLUMN kind TEXT NOT NULL DEFAULT 'used';
-- 2026-11-30 등록한 레이 프레스티지 3대는 신차
UPDATE long_vehicles SET kind = 'new' WHERE plate IN ('109허7970', '109허7971', '109허7972');
