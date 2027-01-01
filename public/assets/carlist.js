import { api, $, $$, esc, won, classImage } from './common.js';
import { quote } from './longcalc.js';

// 장기렌트 차량 목록 — 장기렌트(신차 · 중고차) · 영업정보(에이전트용) 공용
const W = (n) => won(n) + '원';
const depText = (n) => (n ? W(n) : '없음');

// 저신용상품(관리자 이용금액 줄의 상품명에 '저신용')이 있는 차량은 '저신용상품'로 한 장 더 보여 줌
export const isLow = (product) => /저신용/.test(product || '');
export const KIND_NAME = { new: '신차', used: '중고', low: '저신용상품' };
export const carHref = (v) => `/car?id=${v.id}${v.kind === 'low' ? '&p=low' : ''}`;

// 기간별 금액 줄: 대표 줄과 같은 상품만, 짧은 기간부터. 이용금액 줄이 없는 차량은 대표 금액 한 줄
export function priceRows(v) {
  if (v.plans && v.plans.length) {
    const own = v.kind === 'low' ? v.plans : v.plans.filter((p) => !isLow(p.product));
    const main = own.find((p) => p.is_main) || own[0] || v.plans[0];
    return v.plans.filter((p) => p.product === main.product).sort((a, b) => a.term - b.term);
  }
  if (v.mainPlan && v.mainPlan.monthly) return [v.mainPlan];
  if (!v.bases || !v.bases.length) return [];
  return [...v.bases].sort((a, b) => a.term - b.term).map((b) => ({ term: b.term, deposit: 0, monthly: quote(v, v.pricing, v.bases, { term: b.term }).monthly }));
}
const lowest = (v) => Math.min(...v.rows.map((r) => r.monthly), Infinity);
const stText = (v) => (v.status === 'reserved' ? '계약 진행 중' : v.status === 'soon' ? '출고 예정' + (v.avail_note ? ' · ' + v.avail_note : '') : '');

// 신차 · 중고를 한 번에 불러옴. 이름 · 연식 · 상태 · 금액이 모두 같은 신차는 한 장으로 묶음
// 저신용상품(kind 'low', from 'new' | 'used')는 같은 차량의 저신용상품 금액 줄만 담은 항목
export async function loadCars() {
  const [n, u] = await Promise.all([api('/api/long?kind=new'), api('/api/long')]);
  const cars = [...n.vehicles.map((v) => ({ ...v, from: 'new', kind: 'new' })), ...u.vehicles.map((v) => ({ ...v, from: 'used', kind: 'used' }))]
    .flatMap((v) => {
      const low = (v.plans || []).filter((p) => isLow(p.product));
      if (!low.length) return [v];
      const l = { ...v, kind: 'low', plans: low };
      return low.length < v.plans.length ? [{ ...v, plans: v.plans.filter((p) => !isLow(p.product)) }, l] : [l];
    })
    .map((v) => ({ ...v, rows: priceRows(v), plates: v.plate ? [v.plate] : [], count: 1, ids: [v.id] }));
  const groups = new Map();
  for (const v of cars) {
    const key = v.from === 'new' ? JSON.stringify([v.kind, v.name, v.year, v.status, v.avail_note, v.plans, v.mainPlan]) : v.kind + v.id;
    const g = groups.get(key);
    if (g) { g.count += 1; g.ids.push(v.id); g.plates.push(...v.plates); } else groups.set(key, v);
  }
  return [...groups.values()];
}

const card = (v) => {
  const rows = v.rows.slice(-2);
  const kmYear = rows.length && rows[rows.length - 1].km_year;
  return `<a class="lc" href="${carHref(v)}">
<span class="lc-photo">${v.photo ? `<img src="${esc(v.photo)}" alt="${esc(v.name)} 실차 사진" loading="lazy">` : `<img src="${classImage(v.class)}" alt="" style="object-fit:contain">`}<em class="${v.kind}">${KIND_NAME[v.kind]}</em></span>
<strong class="lc-name">${esc(v.name)}</strong>
<span class="lc-meta">${[v.kind === 'low' ? (v.from === 'new' ? '신차' : '중고차') : '', v.year ? v.year + '년식' : '', won(v.km) + 'km', v.count > 1 ? `같은 차 ${v.count}대` : ''].filter(Boolean).join(', ')}${stText(v) ? ` <b class="red">${esc(stText(v))}</b>` : ''}</span>
${rows.length
  ? `<table><thead><tr><th scope="col">기간</th><th scope="col">보증금</th><th scope="col">월납입금</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${r.term}개월</td><td>${depText(r.deposit)}</td><td><strong>${W(r.monthly)}</strong></td></tr>`).join('')}</tbody></table>`
  : '<span class="lc-meta">월납입금은 상담으로 안내해 드립니다.</span>'}
${kmYear ? `<span class="lc-meta small">연 ${won(kmYear)}km 기준</span>` : ''}</a>`;
};

const KINDS = [['all', '전체'], ['new', '신차'], ['used', '중고차'], ['low', '저신용상품']];
// 차급: 관리자 차량 등록의 '차종' 값을 묶음. 목록에 없는 값(화물 등)은 '전체'에서만 보임
const SIZES = [['light', '경차', ['경차']], ['compact', '준중형차', ['준중형']], ['mid', '중형차', ['중형']], ['large', '대형', ['대형']], ['rv', 'RV', ['SUV', '승합']]];
const sizeIdx = (v) => { const i = SIZES.findIndex((s) => s[2].includes(v.class)); return i < 0 ? SIZES.length : i; };
const sizeOf = (v) => (SIZES[sizeIdx(v)] || [''])[0];
// 차급 순서 → 신차 · 저신용상품 · 중고차 → 낮은 금액 순
const KIND_ORDER = { new: 0, low: 1, used: 2 };
const bySize = (a, b) => sizeIdx(a) - sizeIdx(b) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || lowest(a) - lowest(b);
// 대수는 실제 차량 수. 저신용상품으로 한 번 더 나온 같은 차량은 두 번 세지 않음
export const total = (l) => new Set(l.flatMap((v) => v.ids)).size;
const radios = (name, items, cur) => items.map(([val, label]) => `<label><input type="radio" name="${name}" value="${val}"${String(val) === String(cur) ? ' checked' : ''}>${label}${name === 'lfSize' ? '<span class="lf-n"></span>' : ''}</label>`).join('');

export function mountCarList({ root }) {
  const st = { kind: 'all', size: 'all', list: [] };
  const box = $(root);
  box.innerHTML = `<div class="lf"><fieldset><legend>구분</legend>${radios('lfKind', KINDS, st.kind)}</fieldset><fieldset><legend>차급</legend>${radios('lfSize', [['all', '전체'], ...SIZES], st.size)}</fieldset></div>
<p class="l-count" aria-live="polite"></p><div class="l-grid"><p class="loading">차량을 불러오는 중…</p></div>`;
  const draw = () => {
    const inSize = (v, size) => size === 'all' || sizeOf(v) === size;
    const ofKind = st.list.filter((v) => st.kind === 'all' || v.kind === st.kind);
    const list = ofKind.filter((v) => inSize(v, st.size)).sort(bySize);
    $$('[name=lfSize]', box).forEach((i) => { const n = total(ofKind.filter((v) => inSize(v, i.value))); i.parentElement.classList.toggle('none', !n); $('.lf-n', i.parentElement).textContent = n || ''; });
    $('.l-count', box).innerHTML = `총 <strong class="red">${total(list)}</strong>대`;
    $('.l-grid', box).innerHTML = list.length ? list.map(card).join('') : `<p class="empty" style="grid-column:1/-1">지금 바로 출고할 수 있는 ${st.kind === 'all' ? '차량' : KINDS.find((k) => k[0] === st.kind)[1]} 중에는 없습니다. 1644-8891로 문의하시면 찾아 드립니다.</p>`;
  };
  $$('input', box).forEach((i) => i.addEventListener('change', () => { if (i.name === 'lfKind') st.kind = i.value; else st.size = i.value; draw(); }));
  return loadCars()
    .then((l) => { st.list = l; draw(); })
    .catch((e) => ($('.l-grid', box).innerHTML = `<p class="empty" style="grid-column:1/-1">${esc(e.message)}</p>`));
}

// ── 카톡으로 보낼 문구 (차량 상세 · 영업정보 공용) ──
export function shareText(v, plans) {
  const prods = [...new Set(plans.map((p) => p.product || ''))];
  const lines = prods.flatMap((pr) => [
    ...(pr ? [`[${pr}]`] : []),
    ...plans.filter((p) => (p.product || '') === pr).sort((a, b) => a.term - b.term).map((p) => `${p.term}개월 월 ${W(p.monthly)}, 보증금 ${depText(p.deposit)}`),
  ]);
  const kmYear = plans.length && plans[0].km_year;
  return [`[에이스렌터카] ${v.name} (${v.kind === 'low' ? '저신용상품 ' + (v.from === 'new' ? '신차' : '중고차') : v.kind === 'new' ? '신차' : '중고'})`, `${v.year ? v.year + '년식, ' : ''}${won(v.km)}km`, ...lines, `부가세, 보험료, 자동차세 포함${kmYear ? `, 연 ${won(kmYear)}km 기준` : ''}`, `https://www.acerentcar.co.kr${carHref(v)}`].join('\n');
}
export async function copyText(btn, text) {
  const label = btn.textContent;
  try { await navigator.clipboard.writeText(text); btn.textContent = '복사했습니다'; setTimeout(() => (btn.textContent = label), 1600); } catch { window.prompt('아래 내용을 복사하세요.', text); }
}
