// 고객용 API
import {
  HttpError, bad, json, readJson, cleanText, cleanPhone, isLocalDateTime, rentalPeriod, nextNo, int,
  getSettings, upsertCustomer, recordConsent, maskName, won, randomHex, shortRent, shortQuote, parsePromo, promoFor, promoHint, periodText, insNameFor, fixedPlan, parseRateTable,
} from '../lib/util.js';
import { availableByModel, pushHold } from '../lib/erp.js';
import { notifyAdmins, buildMailHtml } from '../lib/mail.js';
import { hashPassword, verifyPassword } from '../lib/auth.js';
import { saveUpload } from './upload.js';
import { pricingOf, quote, describe } from '../../public/assets/longcalc.js';
import { PUBLIC_STATUS } from '../../public/assets/longopts.js';
import { computeUsed, loadQuoteConfig, planAdjust } from '../lib/rentcalc.js';
import { startPayment } from './pay.js';

const jsonList = (s) => { try { const a = JSON.parse(s || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };

// R2 사진은 /img/키, 사이트에 같이 들어 있는 이미지는 '/assets/...' 경로 그대로
// 단기 예약 부가 옵션 (화면 short.html 의 체크박스와 같게 유지)
const SHORT_OPTIONS = ['추가 운전자'];

// 차량 조회가 잠시 안 될 때는 오류 대신 안내 문구
async function availableSafe(env, args) {
  try {
    return await availableByModel(env, args);
  } catch (e) {
    console.error('차량 조회 실패', e);
    throw new HttpError(503, '실시간 차량 조회가 잠시 안 됩니다. 1644-8891로 전화 주시면 바로 예약해 드립니다.');
  }
}

// 단기 최소 대여일: 관리자 '회사 정보'의 short_min_days (비우면 1 = 제한 없음)
const minDaysOf = (s) => Math.max(1, Math.min(30, parseInt(s.short_min_days, 10) || 1));
const tooShortMsg = (n) => `온라인 예약은 ${n}일 이상부터 가능합니다. 짧은 대여는 1644-8891로 문의해 주세요.`;
async function checkMinDays(env, days) {
  const n = minDaysOf(await getSettings(env.DB));
  if (days < n) throw bad(tooShortMsg(n));
}

const img = (key) => (key ? (key.startsWith('/') ? key : `/img/${key}`) : '');

// 단기 성수기 · 준성수기 기간 (관리자 '단기 차종 · 요금'에서 관리)
async function loadPeaks(db) {
  const { results } = await db.prepare('SELECT name, start_date, end_date, rate FROM short_peaks WHERE active = 1').all();
  return results;
}

// 기간 한정 특가 (겨울 특가 등)
const loadPromo = async (db) => parsePromo((await getSettings(db)).short_promo);
const todayKst = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);

// 메인 팝업용 특가 정보: 대상 차종의 최소 일수(예: 7일) 원래 가격 · 특가, 바로 조회할 날짜. 특가가 없거나 끝났으면 null → 기존 팝업
async function promoInfo(env, s) {
  const p = parsePromo(s.short_promo);
  if (!p || !p.on || !p.valid) return null;
  const add = (d, n) => new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10);
  const next = add(todayKst(), 1);
  let d = next > p.from ? next : p.from;
  const fits = (x) => promoFor(p, { id: p.models[0] }, x, add(x, p.minDays), p.minDays);
  while (d <= p.to && !fits(d)) d = add(d, 1);
  if (d > p.to) return null;
  const from = d + 'T10:00', to = add(d, p.minDays) + 'T10:00';
  const { results } = await env.DB.prepare('SELECT * FROM short_models WHERE active = 1 ORDER BY sort, id').all();
  const cars = results.filter((m) => p.models.includes(m.id)).map((m) => {
    const q = shortQuote(m, from, to, [], 0, p);
    return { name: m.name, class: m.class, fuel: m.fuel, image: img(m.image_key), list: q.listRent, rent: q.rent };
  });
  if (!cars.length) return null;
  return { name: p.name, rate: p.rate, from: p.from, to: p.to, minDays: p.minDays, maxDays: p.maxDays, exFrom: p.exFrom, exTo: p.exTo, goFrom: from, goTo: to, cars };
}

export function registerPublic(r) {
  // 사이트 공통 정보: 연락처, 배너, 예약 장소, 보험
  r.get('/api/site', async ({ env }) => {
    const s = await getSettings(env.DB);
    const [banners, locations, insurance, promo] = await Promise.all([
      env.DB.prepare('SELECT id, image_key, text, sub_text, link FROM banners WHERE visible = 1 ORDER BY sort, id').all(),
      // 배회차비(fee)는 고객에게 보이지 않게 내려주지 않음 — 대여료에 포함해서 계산
      env.DB.prepare('SELECT id, name, type, hours, can_pickup, can_return FROM locations WHERE active = 1 ORDER BY sort, id').all(),
      env.DB.prepare('SELECT id, name, per_day, flat_fee FROM insurance_options WHERE active = 1 ORDER BY sort, id').all(),
      promoInfo(env, s).catch((e) => { console.error('특가 정보 실패', e); return null; }),
    ]);
    return json({
      phone: s.site_phone,
      messenger: s.site_messenger,
      kakaoUrl: s.site_kakao_url || '', lineUrl: s.site_line_url || '', wechatUrl: s.site_wechat_url || '', naverWa: s.site_naver_wa || '',
      address: s.company_address,
      bizNo: s.company_biz_no,
      ceo: s.company_ceo,
      driverNote: s.short_min_age_note,
      // 단기 온라인 예약 최소 대여일 (2026-12-22 사장님: 하루짜리는 도움이 안 돼 취소 → 2일 이상만 온라인 접수, 짧은 대여는 전화)
      shortMinDays: minDaysOf(s),
      promo,
      banners: banners.results.map((b) => ({ ...b, image: img(b.image_key) })),
      locations: locations.results,
      insurance: insurance.results,
    });
  });

  // 단기: 기간에 맞는 예약 가능 차종 검색
  r.get('/api/short/search', async ({ env, url, ctx }) => {
    // 같은 조건 조회는 60초 동안 캐시 (ERP 조회가 2초쯤 걸려 광고로 들어온 첫 화면이 늦게 뜸).
    // 예약 신청 때는 서버가 ERP 로 다시 확인하므로 잠깐의 캐시는 안전함
    const cache = typeof caches !== 'undefined' ? caches.default : null;
    const cacheKey = new Request(url.toString(), { method: 'GET' });
    if (cache) { const hit = await cache.match(cacheKey).catch(() => null); if (hit) return hit; }
    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');
    const locationId = int(url.searchParams.get('location'));
    if (!isLocalDateTime(from) || !isLocalDateTime(to)) throw bad('대여·반납 일시를 확인해 주세요.');
    const period = rentalPeriod(from, to);
    if (!period) throw bad('반납 일시는 대여 일시보다 뒤여야 합니다.');
    const { days, hours } = period;
    await checkMinDays(env, days);
    const [{ counts }, peaks, loc, promo] = await Promise.all([
      availableSafe(env, { from, to, locationId }),
      loadPeaks(env.DB),
      locationId ? env.DB.prepare('SELECT fee FROM locations WHERE id = ? AND active = 1').bind(locationId).first() : null,
      loadPromo(env.DB),
    ]);
    // 배회차비: 고객 화면에는 따로 보이지 않고 대여료에 포함
    const fee = (loc && loc.fee) || 0;
    const { results } = await env.DB.prepare('SELECT * FROM short_models WHERE active = 1 ORDER BY sort, id').all();
    const models = [];
    const soldOut = [];
    for (const m of results) {
      const n = counts.get(m.id) || 0;
      if (n > 0) {
        const sr = shortQuote(m, from, to, peaks, fee, promo);
        models.push({
          id: m.id, maker: m.maker, name: m.name, class: m.class, fuel: m.fuel, seats: m.seats,
          features: m.features, rent: sr.shownRent, rentLabel: sr.shownLabel, image: img(m.image_key),
          weekendFee: m.weekend_fee || 0,
          listRent: sr.listRent || 0, promoName: sr.promoName || '', promoRate: sr.promoRate || 0, promoHint: promoHint(promo, m, todayKst()),
          insLimit: m.self_ins_limit || 0,
          fixed: sr.fixed, planName: sr.planName, kmLimit: sr.kmLimit, overKmFee: sr.overKmFee, kmText: sr.kmText,
          tiers: [m.day_rate, m.rate_3_4 || m.day_rate, m.rate_5_6 || m.rate_3_4 || m.day_rate, m.rate_7 || m.rate_5_6 || m.rate_3_4 || m.day_rate],
          // 일수별 요금표가 있는 차종: 대표 일수의 총액 [[일수, 금액], …] (화면 안내용)
          samples: parseRateTable(m.rate_table).length ? [1, 3, 7, 30].map((d) => [d, fixedPlan(m, d) ? fixedPlan(m, d).price : shortRent(m, d).rent + fee]) : null,
        });
      } else soldOut.push(m.name);
    }
    const res = json({ days, hours, periodText: periodText(days, hours), models, soldOut }, 200, { 'cache-control': 'public, max-age=60' });
    if (cache && ctx) ctx.waitUntil(cache.put(cacheKey, res.clone()).catch(() => {}));
    return res;
  });

  // 단기: 지금 기간엔 마감인 차종이 언제부터 되는지 (같은 기간 길이로 대여일을 1~28일 뒤로 옮겨 조회)
  //   광고 문구의 차(예: 레이 월 55만원)가 마감이면 목록에서 사라져 광고와 다르게 보이던 문제 (2026-12-14 이탈 분석)
  //   → 화면에 '○월 ○일부터 가능' 회색 카드로 보여 주고, 누르면 그 날짜로 다시 조회. 30분 캐시
  r.get('/api/short/upcoming', async ({ env, url, ctx }) => {
    const cache = typeof caches !== 'undefined' ? caches.default : null;
    const cacheKey = new Request(url.toString(), { method: 'GET' });
    if (cache) { const hit = await cache.match(cacheKey).catch(() => null); if (hit) return hit; }
    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');
    const locationId = int(url.searchParams.get('location'));
    if (!isLocalDateTime(from) || !isLocalDateTime(to)) throw bad('대여·반납 일시를 확인해 주세요.');
    const span = Date.parse(to + ':00Z') - Date.parse(from + ':00Z');
    if (!(span > 0)) throw bad('반납 일시는 대여 일시보다 뒤여야 합니다.');
    const shift = (v, d) => new Date(Date.parse(v + ':00Z') + d * 86400000).toISOString().slice(0, 16);
    const [{ counts: now }, peaks, loc, { results }, promo] = await Promise.all([
      availableSafe(env, { from, to, locationId }),
      loadPeaks(env.DB),
      locationId ? env.DB.prepare('SELECT fee FROM locations WHERE id = ? AND active = 1').bind(locationId).first() : null,
      env.DB.prepare('SELECT * FROM short_models WHERE active = 1 ORDER BY sort, id').all(),
      loadPromo(env.DB),
    ]);
    const fee = (loc && loc.fee) || 0;
    const want = results.filter((m) => !(now.get(m.id) > 0));
    const found = new Map();
    if (want.length) {
      // ERP 조회를 한 번에 많이 하면 느려서(10번 동시 → 12~38초) 2단계로: 1 · 3 · 7 · 14 · 28일 뒤 → 찾은 구간 사이 하루씩 더
      const probe = (days) => Promise.all(
        days.map((d) => availableByModel(env, { from: shift(from, d), to: shift(to, d), locationId }).then((r) => [d, r.counts]).catch(() => [d, null]))
      );
      const STEP1 = [1, 3, 7, 14, 28];
      const REFINE = { 3: [2], 7: [5], 14: [10], 28: [21] };
      const hits = new Map(); // 차종 → 되는 일수 목록
      const mark = (rows) => { for (const [d, c] of rows) if (c) for (const m of want) if (c.get(m.id) > 0) hits.set(m.id, [...(hits.get(m.id) || []), d]); };
      mark(await probe(STEP1));
      const more = new Set();
      for (const list of hits.values()) for (const d of REFINE[Math.min(...list)] || []) more.add(d);
      if (more.size) mark(await probe([...more]));
      for (const [id, list] of hits) found.set(id, Math.min(...list));
    }
    const models = want
      .filter((m) => found.has(m.id))
      .map((m) => {
        const f2 = shift(from, found.get(m.id)), t2 = shift(to, found.get(m.id));
        const sr = shortQuote(m, f2, t2, peaks, fee, promo);
        return {
          id: m.id, maker: m.maker, name: m.name, class: m.class, fuel: m.fuel, seats: m.seats, image: img(m.image_key),
          from: f2, to: t2, rent: sr.shownRent, rentLabel: sr.shownLabel, fixed: sr.fixed, planName: sr.planName, kmText: sr.kmText,
        };
      });
    const res = json({ models }, 200, { 'cache-control': 'public, max-age=1800' });
    if (cache && ctx) ctx.waitUntil(cache.put(cacheKey, res.clone()).catch(() => {}));
    return res;
  });

  // 단기: 예약 신청
  r.post('/api/short/reservations', async ({ env, request, ctx, url }) => {
    const b = await readJson(request);
    if (b.website) return json({ ok: true }); // 스팸 방지용 숨김 칸
    const name = cleanText(b.name, 30);
    const phone = cleanPhone(b.phone);
    if (!name) throw bad('이름을 입력해 주세요.');
    if (!phone || !/^01\d{9}$/.test(phone.replace(/\D/g, ''))) throw bad('휴대폰 번호 11자리를 확인해 주세요. (예: 010-1234-5678)');
    // 생년월일: 비우거나 YYYY-MM-DD (숫자 8자리)
    const birthRaw = String(b.birth || '').replace(/\D/g, '');
    if (birthRaw && !/^(19|20)\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])$/.test(birthRaw)) throw bad('생년월일 8자리를 확인해 주세요. (예: 1990-01-01)');
    const birth = birthRaw ? `${birthRaw.slice(0, 4)}-${birthRaw.slice(4, 6)}-${birthRaw.slice(6)}` : '';
    if (!b.agree) throw bad('필수 동의 항목에 체크해 주세요.');
    const from = b.pickupAt, to = b.returnAt;
    if (!isLocalDateTime(from) || !isLocalDateTime(to)) throw bad('대여·반납 일시를 확인해 주세요.');
    const period = rentalPeriod(from, to);
    if (!period) throw bad('반납 일시는 대여 일시보다 뒤여야 합니다.');
    const { days, hours } = period;
    await checkMinDays(env, days);

    const loc = await env.DB.prepare('SELECT * FROM locations WHERE id = ? AND active = 1').bind(int(b.locationId)).first();
    if (!loc) throw bad('대여 장소를 다시 선택해 주세요.');
    const model = await env.DB.prepare('SELECT * FROM short_models WHERE id = ? AND active = 1').bind(int(b.modelId)).first();
    if (!model) throw bad('차량을 다시 선택해 주세요.');
    const { counts, vehicles } = await availableSafe(env, { from, to, locationId: loc.id });
    if (!(counts.get(model.id) > 0)) throw new HttpError(409, '방금 선택하신 차량이 마감되었습니다. 다른 차량을 선택해 주세요.');
    // 고객은 차종만 고름 → ERP 연동 시 그 차종의 비어 있는 첫 차량을 자동 배정 (관리자 화면에서 바꿀 수 있음)
    const choices = vehicles.get(model.id) || [];
    const picked = choices[0] || null;
    const vehicleRef = picked ? `${picked.plate}${picked.color ? ` (${picked.color})` : ''}` : '';

    const ins = b.insuranceId
      ? await env.DB.prepare('SELECT * FROM insurance_options WHERE id = ? AND active = 1').bind(int(b.insuranceId)).first()
      : null;
    // 실제로 제공하는 부가 옵션만 받는다 (카시트는 보유하지 않아 제외)
    const options = Array.isArray(b.options) ? b.options.map((o) => cleanText(o, 30)).filter((o) => SHORT_OPTIONS.includes(o)) : [];
    const sr = shortQuote(model, from, to, await loadPeaks(env.DB), 0, await loadPromo(env.DB));
    const rate = sr.dayRate, rent = sr.rent;
    // 자차: 1일 요금 × 일수 + 정액(건당 한 번)
    const insAmt = ins ? ins.per_day * days + (ins.flat_fee || 0) : 0;
    // 주단위렌트 · 월렌트(확정 가격)는 배회차비 없음
    const locFee = sr.fixed ? 0 : loc.fee || 0;
    const total = rent + insAmt + locFee;

    const customerId = await upsertCustomer(env.DB, { name, phone, source: '홈페이지 단기 예약' });
    await recordConsent(env.DB, customerId, { marketing: !!b.marketing });
    const no = await nextNo(env.DB, 'reservations', 'S');
    const row = {
      no, location_id: loc.id, location_name: loc.name, location_fee: locFee, pickup_at: from, return_at: to, days, extra_hours: hours, rent_detail: sr.label,
      model_id: model.id, model_name: model.name, vehicle_ref: vehicleRef, erp_vehicle_id: picked ? picked.id : '', day_rate: rate, rent_amt: rent,
      insurance_name: ins ? insNameFor(ins.name, model.self_ins_limit) : '', insurance_amt: insAmt, options: JSON.stringify(options), total_amt: total,
      customer_id: customerId, name, phone, birth, license: cleanText(b.license, 20),
      flight: cleanText(b.flight, 30), request: cleanText(b.request, 500),
    };
    const cols = Object.keys(row);
    const ins1 = await env.DB.prepare(`INSERT INTO reservations (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).bind(...cols.map((c) => row[c])).run();
    const reservationId = ins1.meta && ins1.meta.last_row_id;

    const html = buildMailHtml({
      title: `[단기예약] ${no}`,
      intro: '홈페이지로 새 단기렌트 예약 신청이 접수되었습니다. 배차를 확인한 뒤 고객에게 확정 안내해 주세요.' + (b.pay ? ' (고객이 온라인 결제를 진행 중입니다 — 결제가 끝나면 [결제완료] 메일이 따로 갑니다)' : ''),
      rows: [
        ['신청번호', no], ['고객', `${name} · ${phone}`], ['생년월일', row.birth], ['면허', row.license],
        ['차종', model.name], ['차량', vehicleRef], ['장소', loc.name], ['기간', `${from.replace('T', ' ')} ~ ${to.replace('T', ' ')} (${periodText(days, hours)})`],
        ['보험', row.insurance_name], ['옵션', options.join(', ')], ['대여료', `${won(rent)} (${sr.label})`],
        ['배회차비', locFee ? won(locFee) : ''], ['예상 요금', won(total)],
        ['항공편', row.flight], ['요청 사항', row.request],
      ],
      linkUrl: `${env.SITE_URL}/admin/#reservations`, linkText: '관리자에서 배차 확정하기',
    });
    ctx.waitUntil(
      Promise.all([
        notifyAdmins(env, { kind: '단기 예약', refNo: no, subject: `[단기예약] ${no} · ${model.name} · ${from.replace('T', ' ')} ${loc.name}`, html }),
        pushHold(env, row, model),
      ])
    );
    // 결제하기: 예약은 그대로 접수하고, 결제창 값을 같이 돌려줌 (결제 준비 실패해도 예약은 남음 → 화면에서 안내)
    let pay = null, payError = '';
    if (b.pay) {
      try {
        pay = await startPayment(env, { reservation: { id: reservationId, no, name, model_name: model.name, total_amt: total }, type: b.payType, origin: url.origin });
      } catch (e) {
        console.error('결제 준비 실패', no, e);
        payError = '결제창을 열지 못했습니다. 예약 신청은 접수되었으니 담당자 안내에 따라 결제해 주세요.';
      }
    }
    return json({ ok: true, no, total, days, hours, periodText: periodText(days, hours), model: model.name, location: loc.name, pickupAt: from, returnAt: to, pay, payError });
  });

  // 중장기: 노출 중인 차량 목록 (기간별 기준 월 렌트료 + 가격 조건)
  r.get('/api/long', async ({ env, request }) => {
    // ?kind=new → 신차장기렌트 즉시출고 차량, 그 외 → 중고장기렌트 차량
    const kind = new URL(request.url).searchParams.get('kind') === 'new' ? 'new' : 'used';
    const { results: vs } = await env.DB
      .prepare(`SELECT * FROM long_vehicles WHERE visible = 1 AND kind = ? AND status IN (${PUBLIC_STATUS.map(() => '?').join(',')}) ORDER BY sort, id DESC`)
      .bind(kind, ...PUBLIC_STATUS)
      .all();
    if (!vs.length) return json({ vehicles: [] });
    const ids = vs.map((v) => v.id);
    const q = ids.map(() => '?').join(',');
    const [prices, photos, plans] = await Promise.all([
      env.DB.prepare(`SELECT vehicle_id, term, monthly FROM long_prices WHERE dep_pct = 0 AND vehicle_id IN (${q})`).bind(...ids).all(),
      env.DB.prepare(`SELECT vehicle_id, image_key FROM long_photos WHERE vehicle_id IN (${q}) ORDER BY sort, id`).bind(...ids).all(),
      env.DB.prepare(`SELECT * FROM long_plans WHERE vehicle_id IN (${q}) ORDER BY is_main DESC, sort, id`).bind(...ids).all(),
    ]);
    const cfg = vs.some((v) => v.price_mode === 'quote') ? await loadQuoteConfig(env.DB) : null;
    // 견적형: 가장 긴 기간 · 보증금 0 · 선납금 0 · 자차 불포함 금액을 대표 가격으로
    const usedMain = (v) => {
      const q = computeUsed(v, {}, cfg);
      if (!q.ok) return {};
      const r = q.rows[q.rows.length - 1];
      return { term: r.term, monthly: r.month, deposit: 0, km_year: q.km };
    };
    const firstPhoto = new Map();
    for (const p of photos.results) if (!firstPhoto.has(p.vehicle_id)) firstPhoto.set(p.vehicle_id, p.image_key);
    return json({
      vehicles: vs.map((v) => ({
        id: v.id, name: v.name, plate: v.show_plate ? v.plate : '', class: v.class, year: v.year, km: v.km, fuel: v.fuel, badge: v.badge, car_value: v.car_value,
        status: v.status, avail_note: v.avail_note, photo: img(firstPhoto.get(v.id)), pricing: pricingOf(v.pricing),
        bases: prices.results.filter((p) => p.vehicle_id === v.id).map((p) => ({ term: p.term, monthly: p.monthly })),
        mainPlan: v.price_mode === 'quote' ? usedMain(v) : (({ id, vehicle_id, is_main, sort, ...x }) => x)(plans.results.find((p) => p.vehicle_id === v.id) || {}),
        // 카드의 기간별 금액 표용 (견적형은 mainPlan 만)
        plans: v.price_mode === 'quote' ? [] : plans.results.filter((p) => p.vehicle_id === v.id).map((p) => ({ product: p.product || '', deposit: p.deposit, term: p.term, monthly: p.monthly, km_year: p.km_year, is_main: p.is_main })),
        price_mode: v.price_mode,
        maker: v.maker, model_group: v.model_group,
      })),
    });
  });

  // 중장기: 차량 상세
  r.get('/api/long/:id', async ({ env, params }) => {
    const v = await env.DB.prepare(`SELECT * FROM long_vehicles WHERE id = ? AND visible = 1`).bind(int(params.id)).first();
    if (!v) throw new HttpError(404, '차량을 찾을 수 없습니다.');
    const [prices, photos, plans] = await Promise.all([
      env.DB.prepare('SELECT term, monthly FROM long_prices WHERE vehicle_id = ? AND dep_pct = 0 ORDER BY term DESC').bind(v.id).all(),
      env.DB.prepare('SELECT image_key FROM long_photos WHERE vehicle_id = ? ORDER BY sort, id').bind(v.id).all(),
      env.DB.prepare('SELECT * FROM long_plans WHERE vehicle_id = ? ORDER BY sort, id').bind(v.id).all(),
    ]);
    const { plate, erp_ref, sort, created_at, acq_cost, rv_rates, ...pub } = v;
    let used = null;
    if (v.price_mode === 'quote') {
      const cfg = await loadQuoteConfig(env.DB);
      const q = computeUsed(v, {}, cfg);
      used = q.ok ? { terms: q.terms, base: q.base, selfIns: cfg.usedSelfIns, rows: q.rows, km: q.km, kms: q.kms }  : { terms: [], error: q.error };
    }
    return json({
      vehicle: {
        ...pub, plate: v.show_plate ? plate : '', pricing: pricingOf(v.pricing),
        added_options: jsonList(v.added_options), usage_history: jsonList(v.usage_history), repair_history: jsonList(v.repair_history),
        photos: photos.results.map((p) => img(p.image_key)),
        option_list: jsonList(v.option_list), terms: (() => { try { return JSON.parse(v.terms || '{}'); } catch { return {}; } })(),
      },
      bases: prices.results,
      plans: v.price_mode === 'quote' ? [] : plans.results.map((p) => ({ id: p.id, product: p.product || '', deposit: p.deposit, term: p.term, monthly: p.monthly, km_year: p.km_year, buyout: p.buyout, is_main: p.is_main })),
      used,
    });
  });

  // 견적형 차량: 고객이 고른 보증금 · 선납금 · 자차 포함으로 기간별 월 렌트료 계산
  r.post('/api/long/used-quote', async ({ env, request }) => {
    const b = await readJson(request);
    const v = await env.DB.prepare(`SELECT * FROM long_vehicles WHERE id = ? AND visible = 1 AND price_mode = 'quote'`).bind(int(b.vehicleId)).first();
    if (!v) throw new HttpError(404, '차량을 찾을 수 없습니다.');
    const q = computeUsed(v, { dep: int(b.dep), pre: int(b.pre), self: !!b.self, km: int(b.km) }, await loadQuoteConfig(env.DB));
    if (!q.ok) throw bad(q.error);
    return json(q);
  });

  // 이용금액 표 차량: 고객이 넣은 보증금 · 선납금으로 줄마다 월 렌트료 다시 계산
  r.post('/api/long/plan-quote', async ({ env, request }) => {
    const b = await readJson(request);
    const v = await env.DB.prepare(`SELECT id, new_price FROM long_vehicles WHERE id = ? AND visible = 1`).bind(int(b.vehicleId)).first();
    if (!v) throw new HttpError(404, '차량을 찾을 수 없습니다.');
    const { results: plans } = await env.DB.prepare('SELECT id, deposit, term, monthly FROM long_plans WHERE vehicle_id = ? ORDER BY sort, id').bind(v.id).all();
    if (!plans.length) throw bad('이용 조건이 없습니다.');
    const cfg = await loadQuoteConfig(env.DB);
    const rows = plans.map((p) => planAdjust(p, { dep: b.dep === null || b.dep === undefined ? p.deposit : int(b.dep), pre: int(b.pre) }, cfg, int(v.new_price)));
    const cur = rows.find((x) => x.planId === int(b.planId)) || rows[0];
    if (!cur.ok) throw bad(cur.error);
    return json({ ok: true, rows: rows.filter((x) => x.ok) });
  });

  // 중장기 신청 · 법인 견적 (월 렌트료 · 보증금 · 선납금은 서버에서 다시 계산)
  r.post('/api/long/applications', async ({ env, request, ctx }) => {
    const b = await readJson(request);
    if (b.website) return json({ ok: true });
    const name = cleanText(b.name, 30);
    const phone = cleanPhone(b.phone);
    const corp = b.applicantType === 'corp';
    if (!name) throw bad(corp ? '담당자 이름을 입력해 주세요.' : '이름을 입력해 주세요.');
    if (!phone) throw bad('휴대폰 번호를 확인해 주세요.');
    if (!b.agree) throw bad('필수 동의 항목에 체크해 주세요.');
    const company = cleanText(b.company, 60);
    if (corp && !company) throw bad('법인명을 입력해 주세요.');

    let vehicle = null, q = null, plan = null;
    if (b.vehicleId) {
      vehicle = await env.DB.prepare('SELECT * FROM long_vehicles WHERE id = ? AND visible = 1').bind(int(b.vehicleId)).first();
      if (!vehicle) throw bad('차량 정보를 다시 확인해 주세요.');
      if (b.planId) {
        plan = await env.DB.prepare('SELECT * FROM long_plans WHERE id = ? AND vehicle_id = ?').bind(int(b.planId), vehicle.id).first();
        if (!plan) throw bad('선택하신 이용 조건이 바뀌었습니다. 새로고침 후 다시 선택해 주세요.');
      }
    }
    let planQ = null;
    if (plan) {
      planQ = planAdjust(plan, { dep: b.dep === null || b.dep === undefined ? plan.deposit : int(b.dep), pre: int(b.pre) }, await loadQuoteConfig(env.DB), int(vehicle.new_price));
      if (!planQ.ok) throw bad(planQ.error);
    }
    let usedQ = null;
    if (vehicle && vehicle.price_mode === 'quote' && !plan) {
      const uq = computeUsed(vehicle, { dep: int(b.dep), pre: int(b.pre), self: !!b.self, km: int(b.km) }, await loadQuoteConfig(env.DB));
      if (!uq.ok) throw bad(uq.error);
      const row = uq.rows.find((x) => x.term === int(b.term));
      if (!row) throw bad('선택하신 계약 기간이 없습니다. 다시 선택해 주세요.');
      usedQ = { ...uq, row };
    }
    if (vehicle && !plan && !usedQ) {
      const { results: bases } = await env.DB.prepare('SELECT term, monthly FROM long_prices WHERE vehicle_id = ? AND dep_pct = 0').bind(vehicle.id).all();
      if (bases.length) {
        if (!bases.some((x) => x.term === int(b.term))) throw bad('선택하신 계약 기간이 없습니다. 다시 선택해 주세요.');
        q = quote(vehicle, vehicle.pricing, bases, { term: int(b.term), km: int(b.km), dep: int(b.dep), pre: int(b.pre), liab: int(b.liab), maint: !!b.maint, region: cleanText(b.region, 40) });
      }
    }
    // 이용금액 줄을 고른 경우: 그 줄의 보증금 · 개월 · 월렌트료 · 주행거리를 그대로 사용
    const s = plan ? { term: plan.term, km: plan.km_year, dep: planQ.dep, pre: planQ.pre } : usedQ ? { term: usedQ.row.term, km: usedQ.km, dep: usedQ.dep, pre: usedQ.pre } : q ? q.sel : null;
    const monthly = plan ? planQ.month : usedQ ? usedQ.row.month : q ? q.monthly : 0;
    const depositAmt = s ? s.dep : 0;
    const prepayAmt = s ? s.pre : 0;
    const baseVal = vehicle ? (vehicle.price_mode === 'quote' || plan ? vehicle.new_price : vehicle.car_value) : 0;
    const depPct = s && baseVal ? Math.round((s.dep / baseVal) * 1000) / 10 : 0;
    const kind = corp ? '법인 견적' : '중장기 신청';

    const customerId = await upsertCustomer(env.DB, {
      name: corp ? company : name, phone, kind: corp ? '법인' : '개인', company, biz_no: cleanText(b.bizNo, 20),
      source: corp ? '홈페이지 법인 견적' : '홈페이지 중장기 신청',
    });
    await recordConsent(env.DB, customerId, { marketing: !!b.marketing });
    const no = await nextNo(env.DB, 'applications', 'L');
    const extra = usedQ
      ? [usedQ.self ? '자차 포함' : '자차 불포함', `만기 인수가 ${won(usedQ.row.buyout)}`].join(' · ')
      : plan
      ? [plan.product || '', plan.km_year ? `연 ${plan.km_year.toLocaleString('ko-KR')}km` : '', planQ.dep > planQ.baseDep ? `보증금 추가 할인 -${won(planQ.depDeduct)}` : '', planQ.pre ? `선납금 차감 -${won(planQ.preDeduct)}` : '', plan.buyout ? `만기 인수가 ${won(plan.buyout)}` : ''].filter(Boolean).join(' · ')
      : q ? describe(q.p, s) : '';
    const row = {
      no, applicant_type: corp ? 'corp' : 'person', vehicle_id: vehicle ? vehicle.id : null, vehicle_name: vehicle ? vehicle.name : cleanText(b.vehicleWish, 100),
      term: s ? s.term : null, dep_pct: s ? Math.round(depPct) : null, deposit_amt: depositAmt, prepay_amt: prepayAmt, monthly,
      km: s && s.km ? `연 ${s.km.toLocaleString('ko-KR')}km` : '', extra, plan_id: plan ? plan.id : null,
      quote_json: planQ ? JSON.stringify({ planId: plan.id, term: plan.term, std: planQ.std, baseDep: planQ.baseDep, dep: planQ.dep, pre: planQ.pre, depDeduct: planQ.depDeduct, preDeduct: planQ.preDeduct, month: planQ.month }) : usedQ ? JSON.stringify({ term: usedQ.row.term, km: usedQ.km, dep: usedQ.dep, pre: usedQ.pre, self: usedQ.self, month: usedQ.row.month, std: usedQ.row.std, buyout: usedQ.row.buyout }) : '',
      company, biz_no: cleanText(b.bizNo, 20), qty: cleanText(b.qty, 20), name, phone, wish_date: cleanText(b.wishDate, 20),
      request: cleanText(b.request, 1000), customer_id: customerId,
    };
    const cols = Object.keys(row);
    await env.DB.prepare(`INSERT INTO applications (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).bind(...cols.map((c) => row[c])).run();
    if (vehicle && ['available', 'soon'].includes(vehicle.status)) {
      await env.DB.prepare(`UPDATE long_vehicles SET status = 'reserved', updated_at = datetime('now') WHERE id = ?`).bind(vehicle.id).run();
    }

    const cond = s ? [`${s.term}개월`, usedQ ? row.km : '', extra].filter(Boolean).join(' · ') : '';
    const html = buildMailHtml({
      title: `[${kind}] ${no}`,
      intro: corp ? '홈페이지로 법인 장기렌트 견적 요청이 접수되었습니다.' : '홈페이지로 중장기렌트 신청이 접수되었습니다. 심사 후 고객에게 연락해 주세요.',
      rows: [
        ['신청번호', no], ['구분', corp ? '법인' : '개인 · 개인사업자'], ['법인명', company], ['사업자번호', row.biz_no], ['필요 대수', row.qty],
        [corp ? '담당자' : '고객', `${name} · ${phone}`], ['차량', row.vehicle_name], ['조건', cond],
        ['보증금', s ? `${won(depositAmt)}${depPct ? ` (${depPct}%)` : ''}` : ''], ['선납금', s && prepayAmt ? won(prepayAmt) : ''],
        ['월 렌트료', s ? won(monthly) + ' (VAT 포함)' : ''], ['희망 출고일', row.wish_date], ['요청 사항', row.request],
      ],
      linkUrl: `${env.SITE_URL}/admin/#applications`, linkText: '관리자에서 확인하기',
    });
    ctx.waitUntil(notifyAdmins(env, { kind, refNo: no, subject: `[${kind}] ${no} · ${corp ? company : name}${row.vehicle_name ? ' · ' + row.vehicle_name : ''}`, html }));
    return json({ ok: true, no, monthly, depositAmt, prepayAmt, vehicle: row.vehicle_name, cond });
  });

  // 게시판 (공지 · 이벤트 · FAQ)
  r.get('/api/posts', async ({ env, url }) => {
    const board = url.searchParams.get('board') || 'notice';
    if (!['notice', 'event', 'faq'].includes(board)) throw bad('게시판을 확인해 주세요.');
    const order = board === 'faq' ? 'sort, id' : 'pinned DESC, id DESC';
    const { results } = await env.DB
      .prepare(`SELECT id, board, title, ${board === 'faq' ? 'body,' : ''} pinned, created_at FROM posts WHERE board = ? AND visible = 1 ORDER BY ${order} LIMIT 100`)
      .bind(board)
      .all();
    return json({ posts: results });
  });
  r.get('/api/posts/:id', async ({ env, params }) => {
    const p = await env.DB.prepare('SELECT * FROM posts WHERE id = ? AND visible = 1').bind(int(params.id)).first();
    if (!p) throw new HttpError(404, '게시글을 찾을 수 없습니다.');
    return json({ post: { ...p, attachments: JSON.parse(p.attachments || '[]').map(img) } });
  });

  // 1:1 문의 목록 (이름 가림)
  r.get('/api/inquiries', async ({ env, url }) => {
    const page = Math.max(1, int(url.searchParams.get('page'), 1));
    const { results } = await env.DB
      .prepare('SELECT id, no, type, name, title, is_secret, status, created_at FROM inquiries ORDER BY id DESC LIMIT 20 OFFSET ?')
      .bind((page - 1) * 20)
      .all();
    const total = await env.DB.prepare('SELECT COUNT(*) AS n FROM inquiries').first();
    return json({
      total: total.n,
      inquiries: results.map((q) => ({ ...q, name: maskName(q.name) })),
    });
  });

  // 1:1 문의 등록 (사진 첨부 최대 5장)
  r.post('/api/inquiries', async ({ env, request, ctx }) => {
    const form = await request.formData().catch(() => null);
    if (!form) throw bad('요청 형식이 올바르지 않습니다.');
    if (form.get('website')) return json({ ok: true });
    const name = cleanText(form.get('name'), 30);
    const phone = cleanPhone(form.get('phone'));
    const title = cleanText(form.get('title'), 100);
    const body = cleanText(form.get('body'), 3000);
    const pw = String(form.get('password') || '');
    if (!name) throw bad('이름을 입력해 주세요.');
    if (!phone) throw bad('휴대폰 번호를 확인해 주세요.');
    if (!title || !body) throw bad('제목과 내용을 입력해 주세요.');
    if (!/^\d{4,8}$/.test(pw)) throw bad('비밀번호는 숫자 4~8자리로 입력해 주세요.');
    if (form.get('agree') !== 'true') throw bad('필수 동의 항목에 체크해 주세요.');

    const files = form.getAll('files').filter((f) => f && typeof f === 'object' && f.size > 0).slice(0, 5);
    const keys = [];
    for (const f of files) keys.push(await saveUpload(env, f, 'inquiry', 5 * 1024 * 1024));

    const { hash, salt } = await hashPassword(pw);
    const customerId = await upsertCustomer(env.DB, { name, phone, source: '홈페이지 1:1 문의' });
    await recordConsent(env.DB, customerId, { marketing: form.get('marketing') === 'true' });
    const no = await nextNo(env.DB, 'inquiries', 'Q');
    const type = cleanText(form.get('type'), 30) || '기타';
    await env.DB
      .prepare('INSERT INTO inquiries (no, type, name, phone, title, body, is_secret, pw_hash, attachments, customer_id) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .bind(no, type, name, phone, title, body, 1, `${salt}:${hash}`, JSON.stringify(keys), customerId)
      .run();
    const html = buildMailHtml({
      title: `[1:1 문의] ${no}`,
      intro: '홈페이지 고객센터에 새 문의가 등록되었습니다.',
      rows: [['신청번호', no], ['유형', type], ['고객', `${name} · ${phone}`], ['제목', title], ['내용', body], ['첨부 사진', keys.length ? `${keys.length}장` : '']],
      linkUrl: `${env.SITE_URL}/admin/#inquiries`, linkText: '관리자에서 답변하기',
    });
    ctx.waitUntil(notifyAdmins(env, { kind: '1:1 문의', refNo: no, subject: `[1:1 문의] ${type} · ${title}`, html }));
    return json({ ok: true, no });
  });

  // 비밀글 열람 (작성 시 비밀번호)
  r.post('/api/inquiries/:id/view', async ({ env, params, request }) => {
    const b = await readJson(request);
    const q = await env.DB.prepare('SELECT * FROM inquiries WHERE id = ?').bind(int(params.id)).first();
    if (!q) throw new HttpError(404, '문의를 찾을 수 없습니다.');
    const [salt, hash] = (q.pw_hash || ':').split(':');
    if (!(await verifyPassword(String(b.password || ''), hash, salt))) throw new HttpError(403, '비밀번호가 맞지 않습니다.');
    return json({
      inquiry: {
        no: q.no, type: q.type, title: q.title, body: q.body, status: q.status, answer: q.answer, answered_at: q.answered_at,
        created_at: q.created_at, attachments: JSON.parse(q.attachments || '[]').map(img),
      },
    });
  });
}
