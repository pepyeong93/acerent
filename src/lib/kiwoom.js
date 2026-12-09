// 키움페이 통합결제창(SDK V1.3) 연동 — 단기 예약 온라인 결제
// 자료: 바탕화면 에이스렌트카/키움페이연동/KIWOOMPAY_TOTALLINK_SDK (키움페이_통합결제창SDK_V1.3.pdf)
//
// 흐름
//  1) 서버 → 키움페이 /pay/hash 에 {PAYMETHOD:TOTAL, TYPE, CPID, ORDERNO, AMOUNT} 를 보내 KIWOOM_ENC(위변조 방지 값)를 받음
//  2) 화면에서 SDK(kiwoompayEnc.js) f_payTotalLink 로 결제창 호출 (KIWOOM_ENC + 같은 값)
//  3) 결제 성공 시 키움페이가 상점관리자에 등록한 통지URL(/api/pay/kiwoom/notify)로 결과를 보냄
//     → 주문번호 · 금액 · 상점ID 확인 후 DB 처리, <RESULT>SUCCESS</RESULT> 응답 (실패 시 3분마다 1시간 재통지)
//  4) 고객은 HOMEURL(/short?pay=ok&o=주문번호)로 돌아와 결제 상태를 확인
//
// 설정 (wrangler.jsonc vars)
//  KIWOOM_MODE = DEV(테스트) | REAL(운영)   KIWOOM_CPID = 키움페이가 준 상점ID(8자리) — 비우면 결제 버튼이 안 보임

export function kiwoomConfig(env) {
  const cpid = String(env.KIWOOM_CPID || '').trim();
  const mode = env.KIWOOM_MODE === 'REAL' ? 'REAL' : 'DEV';
  if (!/^[A-Za-z0-9]{8}$/.test(cpid)) return null;
  return {
    cpid,
    mode,
    hashUrl: mode === 'REAL' ? 'https://api.kiwoompay.co.kr/pay/hash' : 'https://apitest.kiwoompay.co.kr/pay/hash',
    sdkUrl: 'https://ssl-v2.kiwoompay.co.kr/sdk/v1/latest/kiwoompayEnc.js',
  };
}

// 결제 결과 통지를 보내는 키움페이 서버 IP (문서 1.3)
const NOTIFY_IPS = {
  DEV: ['123.140.121.205'],
  REAL: ['27.102.213.200', '27.102.213.201', '27.102.213.202', '27.102.213.203'],
};
export function notifyIpAllowed(cfg, ip) {
  return (NOTIFY_IPS[cfg.mode] || []).includes(String(ip || '').trim());
}

// 주문번호: 예약번호(S-20261209-0001) 영문 · 숫자만 + P + 무작위 8자 — 결과 확인 주소에 쓰여서 짐작하기 어렵게
export function newOrderNo(reservationNo) {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const rnd = crypto.getRandomValues(new Uint8Array(8));
  return String(reservationNo).replace(/[^A-Za-z0-9]/g, '') + 'P' + Array.from(rnd, (b) => abc[b % abc.length]).join('');
}

// 1단계: KIWOOM_ENC 받기
export async function requestHash(cfg, { type, orderNo, amount }) {
  const res = await fetch(cfg.hashUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json; charset=EUC-KR' },
    body: JSON.stringify({ PAYMETHOD: 'TOTAL', TYPE: type, CPID: cfg.cpid, ORDERNO: orderNo, AMOUNT: String(amount) }),
  });
  const text = await res.text();
  let d = null;
  try { d = JSON.parse(text); } catch {}
  if (!res.ok || !d || d.RESULTCODE !== '0000' || !d.KIWOOM_ENC) {
    throw new Error(`키움페이 결제 준비 실패 (${(d && (d.RESULTCODE + ' ' + (d.ERRORMESSAGE || ''))) || res.status})`);
  }
  return d.KIWOOM_ENC;
}

// 통지 값 읽기: GET 쿼리 또는 POST 폼 (키움페이는 EUC-KR 로 보냄 → 카드사명 등 한글 깨짐 방지)
const decoder = (() => {
  try { return new TextDecoder('euc-kr'); } catch { return new TextDecoder(); }
})();
const encoder = new TextEncoder();
function decodePart(s) {
  const t = String(s).replace(/\+/g, ' ');
  const bytes = [];
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '%' && /^[0-9a-fA-F]{2}$/.test(t.slice(i + 1, i + 3))) { bytes.push(parseInt(t.slice(i + 1, i + 3), 16)); i += 2; }
    else for (const b of encoder.encode(t[i])) bytes.push(b);
  }
  return decoder.decode(new Uint8Array(bytes));
}
function parseQuery(q) {
  const out = {};
  for (const pair of String(q || '').split('&')) {
    if (!pair) continue;
    const i = pair.indexOf('=');
    const k = decodePart(i < 0 ? pair : pair.slice(0, i)).trim();
    if (k) out[k] = decodePart(i < 0 ? '' : pair.slice(i + 1)).trim();
  }
  return out;
}
export async function readNotify(request) {
  const url = new URL(request.url);
  const data = parseQuery(url.search.slice(1));
  if (request.method === 'POST') {
    const ct = request.headers.get('content-type') || '';
    if (/multipart\/form-data/i.test(ct)) {
      const f = await request.formData();
      for (const [k, v] of f) if (typeof v === 'string') data[k] = v.trim();
    } else {
      // application/x-www-form-urlencoded — 바이트로 받아 EUC-KR 퍼센트 인코딩을 직접 풂
      const buf = new Uint8Array(await request.arrayBuffer());
      if (buf.some((b) => b >= 128)) Object.assign(data, parseQuery(decoder.decode(buf))); // 한글 바이트가 인코딩 없이 온 경우
      else Object.assign(data, parseQuery(new TextDecoder().decode(buf)));
    }
  }
  return data;
}

export const RESULT_OK = '<html>\n<body>\n<RESULT>SUCCESS</RESULT>\n</body>\n</html>';
export const RESULT_FAIL = '<html>\n<body>\n<RESULT>FAIL</RESULT>\n</body>\n</html>';
