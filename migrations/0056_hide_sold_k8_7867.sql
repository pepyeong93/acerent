-- 매각하기로 한 K8 109하7867 을 장기렌트 목록에서 내림 (2026-12-31, 자료는 그대로 두고 노출만 끔)
--  다시 올리려면 관리자 → 중장기 차량에서 노출을 켬
UPDATE long_vehicles SET visible = 0, updated_at = datetime('now') WHERE plate = '109하7867';
