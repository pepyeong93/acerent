-- 단기 예약 온라인 결제 (키움페이 통합결제창)
-- 예약 1건에 결제 시도가 여러 번 생길 수 있음(창 닫기 · 실패 후 다시 결제) → 시도마다 주문번호(order_no) 하나
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no TEXT NOT NULL UNIQUE,          -- 키움페이 ORDERNO (영문 · 숫자)
  reservation_id INTEGER NOT NULL,
  reservation_no TEXT NOT NULL,
  amount INTEGER NOT NULL,                -- 결제 요청 금액 (서버 계산 예약 금액)
  status TEXT NOT NULL DEFAULT 'ready',   -- ready 결제대기 / paid 결제완료 / error 통지 금액 불일치 등
  mode TEXT NOT NULL DEFAULT 'DEV',       -- DEV 테스트 / REAL 운영
  cpid TEXT NOT NULL DEFAULT '',
  pay_type TEXT NOT NULL DEFAULT 'P',     -- P PC / M 모바일
  daoutrx TEXT UNIQUE,                    -- 키움페이 거래번호 (재통지 중복 확인)
  pay_method TEXT NOT NULL DEFAULT '',
  auth_no TEXT NOT NULL DEFAULT '',
  card_name TEXT NOT NULL DEFAULT '',
  card_no TEXT NOT NULL DEFAULT '',
  install TEXT NOT NULL DEFAULT '',
  settdate TEXT NOT NULL DEFAULT '',
  notify_json TEXT NOT NULL DEFAULT '',
  error TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  paid_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_payments_reservation ON payments (reservation_id);

-- 예약 목록에서 바로 보이게: '' 현장결제(예약 신청만) / ready 결제대기 / paid 결제완료
ALTER TABLE reservations ADD COLUMN pay_status TEXT NOT NULL DEFAULT '';
