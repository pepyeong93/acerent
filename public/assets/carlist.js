import { api, $, esc, won, classImage } from './common.js';
import { quote } from './longcalc.js';

// 즉시출고 차량 카드 목록 — 중고장기렌트(kind=used) · 신차장기렌트(kind=new) 공용
function priceOf(v) {
  // 관리자가 고른 대표 이용금액 줄 (없으면 예전 자동계산)
  if (v.mainPlan && v.mainPlan.monthly) return { term: v.mainPlan.term, monthly: v.mainPlan.monthly, deposit: v.mainPlan.deposit, km: v.mainPlan.km_year };
  if (!v.bases || !v.bases.length) return null;
  const term = Math.max(...v.bases.map((b) => b.term));
  return { term, monthly: quote(v, v.pricing, v.bases, { term }).monthly };
}
const ST = (v) => (v.status === 'reserved' ? '계약 진행 중' : v.status === 'soon' ? '출고 예정' + (v.avail_note ? ' · ' + v.avail_note : '') : v.badge);
const card = (v) => `<a class="car-card" href="/car.html?id=${v.id}">
<div class="photo">${v.photo ? `<img src="${esc(v.photo)}" alt="${esc(v.name)} 실차 사진" loading="lazy">` : `<img src="${classImage(v.class)}" alt="" style="object-fit:contain">`}</div>
<div style="display:flex;flex-direction:column;gap:4px">
<span class="badge">${esc(ST(v))}</span>
<strong class="name">${esc(v.name)}</strong>
<span class="meta">${v.year ? v.year + '년식 | ' : ''}${won(v.km)}km | ${esc(v.fuel)}${v.plate ? ` | <span style="color:var(--ink);font-weight:500">${esc(v.plate)}</span>` : ''}</span></div>
<dl>${v.p && v.p.deposit !== undefined ? `<dt>보증금</dt><dd>${v.p.deposit ? won(Math.round(v.p.deposit / 10000)) + '만원' : '없음'}${v.p.km ? ` · 연 ${v.p.km / 10000}만km` : ''}</dd>` : `<dt>현재 차량가격</dt><dd>${v.car_value ? won(v.car_value) + '원' : '-'}</dd>`}
<dt>월 렌트료${v.p ? ` (${v.p.term}개월)` : ''}</dt><dd>${v.p ? `<strong class="price">${won(v.p.monthly)}</strong>원~` : '<span class="muted">상담</span>'}</dd></dl></a>`;

// opts: { kind, grid, count, sort(select, 선택), empty(빈 목록 문구), onLoad(list) }
export function mountCarList(opts) {
  const st = { sort: 'low', list: [] };
  const draw = () => {
    const list = st.list.map((v) => ({ ...v, p: priceOf(v) }));
    if (st.sort === 'low') list.sort((a, b) => (a.p ? a.p.monthly : 9e9) - (b.p ? b.p.monthly : 9e9));
    if (st.sort === 'new') list.sort((a, b) => (b.year || 0) - (a.year || 0));
    if (st.sort === 'km') list.sort((a, b) => a.km - b.km);
    if (opts.count) $(opts.count).textContent = list.length;
    $(opts.grid).innerHTML = list.length ? list.map(card).join('') : `<p class="empty" style="grid-column:1/-1">${esc(opts.empty)}</p>`;
  };
  if (opts.sort) $(opts.sort).addEventListener('change', (e) => { st.sort = e.target.value; draw(); });
  api('/api/long' + (opts.kind === 'new' ? '?kind=new' : ''))
    .then((d) => { st.list = d.vehicles; draw(); opts.onLoad && opts.onLoad(st.list); })
    .catch((e) => ($(opts.grid).innerHTML = `<p class="empty" style="grid-column:1/-1">${esc(e.message)}</p>`));
}
