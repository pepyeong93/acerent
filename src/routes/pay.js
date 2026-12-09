// 단기 예약 온라인 결제 (키움페이 통합결제창) — 흐름 설명은 src/lib/kiwoom.js
import { HttpError, bad, json, readJson, won, periodText } from '../lib/util.js';
import { notifyAdmins, buildMailHtml } from '../lib/mail.js';
import { kiwoomConfig, notifyIpAllowed, newOrderNo, requestHash, readNotify, RESULT_OK, RESULT_FAIL } from '../lib/kiwoom.js';

const ORDER_RE = /^[A-Z0-9]{10,50}$/;
const noPipe = (s, n) => String(s || '').replace(/[|^\r\n]/g, ' ').trim().slice(0, n); // 키움페이는 '|' 를 구분자로 씀 (9011 오류)
const html = (body, status = 200) => new Response(body, { status, headers: { 'content-type': 'text/html; charset=euc-kr', 'cache-control': 'no-store' } });
const maskCard = (s) => String(s || '').replace(/^(\d{6})\d+(\d{4})$/, '$1******$2').slice(0, 20);

// 예약 1건에 결제 시도 하나를 만들고, 화면이 결제창을 여는 데 필요한 값을 돌려줌
export async function startPayment(env, { reservation, type, origin }) {
  const cfg = kiwoomConfig(env);
  if (!cfg) throw new HttpError(400, '지금은 온라인 결제를 이용할 수 없습니다. 예약 신청 후 현장에서 결제해 주세요.');
  const amount = Math.round(+reservation.total_amt || 0);
  if (!(amount > 0)) throw bad('결제할 금액이 없습니다.');
  const payType = type === 'M' ? 'M' : 'P';
  const orderNo = newOrderNo(reservation.no);
  const enc = await requestHash(cfg, { type: payType, orderNo, amount });
  await env.DB.prepare('INSERT INTO payments (order_no, reservation_id, reservation_no, amount, mode, cpid, pay_type) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(orderNo, reservation.id, reservation.no, amount, cfg.mode, cfg.cpid, payType).run();
  await env.DB.prepare("UPDATE reservations SET pay_status = 'ready' WHERE id = ? AND pay_status != 'paid'").bind(reservation.id).run();
  const back = (st) => `${origin}/short.html?pay=${st}&o=${orderNo}`;
  return {
    mode: cfg.mode,
    sdk: cfg.sdkUrl,
    params: {
      KIWOOM_ENC: enc, TYPE: payType, CPID: cfg.cpid, ORDERNO: orderNo, AMOUNT: String(amount),
      PRODUCTNAME: noPipe(`에이스렌터카 단기렌트 ${reservation.model_name}`, 50),
      USERID: noPipe(reservation.no, 30), USERNAME: noPipe(reservation.name, 50), PRODUCTCODE: 'SHORT',
      HOMEURL: back('ok'), FAILURL: back('fail'), CLOSEURL: back('close'), DIRECTRESULTFLAG: 'Y',
    },
  };
}

export function registerPay(r) {
  // 화면: 결제 버튼을 보일지
  r.get('/api/pay/config', async ({ env }) => {
    const cfg = kiwoomConfig(env);
    return json({ enabled: !!cfg, mode: cfg ? cfg.mode : '' }, 200, { 'cache-control': 'public, max-age=60' });
  });

  // 결제 결과 확인 (HOMEURL · FAILURL · CLOSEURL 로 돌아온 화면) — 주문번호를 아는 사람만, 개인정보 없이
  r.get('/api/pay/status', async ({ env, url }) => {
    const o = String(url.searchParams.get('o') || '');
    if (!ORDER_RE.test(o)) throw bad('주문번호를 확인해 주세요.');
    const p = await env.DB.prepare(
      `SELECT p.status, p.amount, p.mode, p.card_name, p.auth_no, r.no, r.model_name, r.location_name, r.pickup_at, r.return_at, r.days, r.extra_hours, r.pay_status
       FROM payments p JOIN reservations r ON r.id = p.reservation_id WHERE p.order_no = ?`
    ).bind(o).first();
    if (!p) throw new HttpError(404, '결제 정보를 찾을 수 없습니다.');
    return json({
      status: p.status, paid: p.pay_status === 'paid', amount: p.amount, mode: p.mode, card: p.card_name, authNo: p.auth_no,
      no: p.no, model: p.model_name, location: p.location_name, pickupAt: p.pickup_at, returnAt: p.return_at, periodText: periodText(p.days, p.extra_hours),
    });
  });

  // 결제창을 닫았거나 실패한 예약을 다시 결제 (같은 예약, 새 주문번호)
  r.post('/api/pay/retry', async ({ env, request, url }) => {
    const b = await readJson(request);
    const o = String(b.o || '');
    if (!ORDER_RE.test(o)) throw bad('주문번호를 확인해 주세요.');
    const p = await env.DB.prepare('SELECT reservation_id FROM payments WHERE order_no = ?').bind(o).first();
    if (!p) throw new HttpError(404, '결제 정보를 찾을 수 없습니다.');
    const res = await env.DB.prepare('SELECT id, no, name, model_name, total_amt, pay_status, status FROM reservations WHERE id = ?').bind(p.reservation_id).first();
    if (!res) throw new HttpError(404, '예약을 찾을 수 없습니다.');
    if (res.pay_status === 'paid') throw bad('이미 결제가 끝난 예약입니다.');
    if (/취소/.test(res.status || '')) throw bad('취소된 예약입니다. 1644-8891로 문의해 주세요.');
    return json({ ok: true, pay: await startPayment(env, { reservation: res, type: b.type, origin: url.origin }) });
  });

  // 키움페이 → 결제 결과 통지 (상점관리자 > 고객지원 > 연동정보설정 의 통지URL 에 등록)
  const notify = async ({ env, request, ctx }) => {
    const cfg = kiwoomConfig(env);
    if (!cfg) return html(RESULT_FAIL);
    const ip = request.headers.get('cf-connecting-ip');
    const d = await readNotify(request);
    if (!notifyIpAllowed(cfg, ip)) {
      console.warn('키움페이 통지: 허용되지 않은 IP', ip, d.ORDERNO);
      return html(RESULT_FAIL, 403);
    }
    const p = d.ORDERNO && ORDER_RE.test(d.ORDERNO) ? await env.DB.prepare('SELECT * FROM payments WHERE order_no = ?').bind(d.ORDERNO).first() : null;
    if (!p) { console.warn('키움페이 통지: 없는 주문번호', d.ORDERNO); return html(RESULT_FAIL); }
    const raw = JSON.stringify({ ...d, CARDNO: d.CARDNO ? maskCard(d.CARDNO) : undefined }).slice(0, 4000);
    // 재통지: 이미 같은 거래번호로 처리했으면 성공으로 답함
    if (p.status === 'paid' && (!d.DAOUTRX || p.daoutrx === d.DAOUTRX)) return html(RESULT_OK);
    const fail = async (msg) => {
      await env.DB.prepare("UPDATE payments SET status = CASE WHEN status = 'paid' THEN status ELSE 'error' END, error = ?, notify_json = ? WHERE id = ?").bind(msg, raw, p.id).run();
      console.error('키움페이 통지 오류', p.order_no, msg);
      return html(RESULT_FAIL);
    };
    if (d.CPID !== p.cpid) return fail(`상점ID 불일치 (${d.CPID})`);
    if (parseInt(d.AMOUNT, 10) !== p.amount) return fail(`금액 불일치 (요청 ${p.amount} / 통지 ${d.AMOUNT})`);
    if (!d.DAOUTRX) return fail('거래번호(DAOUTRX) 없음');
    try {
      await env.DB.prepare(
        `UPDATE payments SET status = 'paid', daoutrx = ?, pay_method = ?, auth_no = ?, card_name = ?, card_no = ?, install = ?, settdate = ?, notify_json = ?, error = '', paid_at = datetime('now')
         WHERE id = ? AND status != 'paid'`
      ).bind(d.DAOUTRX, String(d.PAYMETHOD || '').slice(0, 20), String(d.AUTHNO || '').slice(0, 20), String(d.CARDNAME || '').slice(0, 30),
        maskCard(d.CARDNO), String(d.INSTALL || '').slice(0, 2), String(d.SETTDATE || '').slice(0, 14), raw, p.id).run();
    } catch (e) {
      if (/UNIQUE/i.test(String(e.message))) return html(RESULT_OK); // 같은 거래번호가 이미 저장됨
      throw e;
    }
    await env.DB.prepare("UPDATE reservations SET pay_status = 'paid' WHERE id = ?").bind(p.reservation_id).run();

    const res = await env.DB.prepare('SELECT * FROM reservations WHERE id = ?').bind(p.reservation_id).first();
    if (res) {
      const test = p.mode === 'DEV' ? ' (테스트)' : '';
      const mail = buildMailHtml({
        title: `[결제완료] ${res.no}${test}`,
        intro: `단기 예약 ${res.no} 의 온라인 결제가 완료되었습니다.${test ? ' 키움페이 테스트 환경 결제입니다.' : ''}`,
        rows: [
          ['신청번호', res.no], ['고객', `${res.name} · ${res.phone}`], ['차종', res.model_name], ['장소', res.location_name],
          ['기간', `${res.pickup_at.replace('T', ' ')} ~ ${res.return_at.replace('T', ' ')}`], ['결제 금액', won(p.amount)],
          ['결제 수단', [d.PAYMETHOD, d.CARDNAME, d.INSTALL && d.INSTALL !== '00' ? d.INSTALL + '개월' : d.PAYMETHOD === 'CARD' ? '일시불' : ''].filter(Boolean).join(' · ')],
          ['승인번호', d.AUTHNO || ''], ['키움페이 거래번호', d.DAOUTRX], ['주문번호', p.order_no],
        ],
        linkUrl: `${env.SITE_URL}/admin/#reservations`, linkText: '관리자에서 예약 보기',
      });
      ctx.waitUntil(notifyAdmins(env, { kind: '단기 예약', refNo: res.no, subject: `[결제완료] ${res.no} · ${won(p.amount)}원 · ${res.model_name}${test}`, html: mail }).catch(() => {}));
    }
    return html(RESULT_OK);
  };
  r.get('/api/pay/kiwoom/notify', notify);
  r.post('/api/pay/kiwoom/notify', notify);
}
