-- 광고 손님 예약 단계 기록 (2026-12-04)
--   광고(네이버 · 구글)로 들어온 방문만, 예약 화면(/short)에서 어디까지 갔는지 단계별로 기록 → 전환이 안 나는 원인(어디서 나가는지) 확인용.
--   land 도착 · list 차량 목록 표시(detail=대수) · empty 예약 가능 차량 없음/오류 · select 차량 선택(detail=차종) · info 예약자 정보 화면
--   try 예약 신청 버튼(입력 확인 통과) · fail 접수 실패(detail=사유) · done 예약 완료 · call 전화 버튼 · talk 메신저 버튼
--   개인정보(이름 · 전화 · IP)는 저장하지 않음. sid 는 탭마다 만든 임의 값. 90일 지난 기록은 purgeAdClicks 에서 삭제.
CREATE TABLE ad_funnel (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  sid        TEXT NOT NULL DEFAULT '',
  step       TEXT NOT NULL DEFAULT '',
  detail     TEXT NOT NULL DEFAULT '',
  keyword    TEXT NOT NULL DEFAULT '',
  days       INTEGER NOT NULL DEFAULT 0,   -- 주소의 days (7 주단위 · 30 월렌트 · 0 일반)
  landing    TEXT NOT NULL DEFAULT '',
  mobile     INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_ad_funnel_time ON ad_funnel(created_at);
CREATE INDEX idx_ad_funnel_sid ON ad_funnel(sid, step);
