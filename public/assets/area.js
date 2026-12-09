// 지역 · 공항 전용 안내 페이지 (인천공항 · 김포공항 · 일산) — 검색 노출용
// 본문 글은 HTML 에 그대로 두고(검색엔진이 읽음), 가격 · 차종만 실시간 조회로 채움
// <body data-locs="1,2" data-name="인천공항"> : 고를 수 있는 예약 장소 id (첫 번째가 기본)
import { api, $, esc, won, defaultPeriod, initLayout, classImage } from './common.js';

const locIds = (document.body.dataset.locs || '').split(',').filter(Boolean);
const searchUrl = (from, to, loc) => `/api/short/search?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&location=${loc}`;

// 기본 날짜: 내일 10시 ~ 모레 10시 (하루 요금 기준)
const [df] = defaultPeriod();
const next = (v, days) => {
  const d = new Date(Date.parse(v + ':00Z') + days * 86400000);
  return d.toISOString().slice(0, 16);
};
const dayTo = next(df, 1);
const monthTo = next(df, 30);

// 하루 · 한 달 요금을 미리 조회 (사이트 정보와 동시에)
const pDay = api(searchUrl(df, dayTo, locIds[0])).catch(() => null);
const pMonth = api(searchUrl(df, monthTo, locIds[0])).catch(() => null);

const site = await initLayout();

// 예약 폼: 장소 · 대여 · 반납 → /short 실시간 예약으로 넘김
const locs = ((site && site.locations) || []).filter((l) => l.can_pickup && locIds.includes(String(l.id)));
const sel = $('#aLoc');
sel.innerHTML = (locs.length ? locs : locIds.map((id) => ({ id, name: document.body.dataset.name }))).map((l) => `<option value="${l.id}">${esc(l.name)}</option>`).join('');
$('#aFrom').value = df;
$('#aTo').value = dayTo;
$('#aFrom').min = df.slice(0, 10) + 'T00:00';
$('#aFrom').addEventListener('change', () => {
  const f = $('#aFrom').value;
  if (f && (!$('#aTo').value || $('#aTo').value <= f)) $('#aTo').value = next(f, 1);
});
$('#aForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const from = $('#aFrom').value, to = $('#aTo').value;
  if (!from || !to || to <= from) { $('#aErr').textContent = '반납 일시는 대여 일시보다 뒤여야 합니다.'; return; }
  location.href = `/short.html?loc=${sel.value}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
});
$('#aFrom').addEventListener('input', () => ($('#aErr').textContent = ''));
$('#aTo').addEventListener('input', () => ($('#aErr').textContent = ''));

const man = (v) => (v % 10000 === 0 ? `${won(v / 10000)}만원` : `${won(v)}원`);

// 차종별 하루 요금 (싼 차부터)
const day = await pDay;
const models = (day && day.models ? day.models : []).slice().sort((a, b) => a.rent - b.rent);
if (models.length) {
  $('#aFromPrice').textContent = `${won(models[0].rent)}원`;
  $('#aFromWrap').hidden = false;
  $('#aCars').innerHTML = models
    .map((m) => `<a class="area-car" href="/short.html?loc=${locIds[0]}&from=${encodeURIComponent(df)}&to=${encodeURIComponent(dayTo)}">
<img src="${esc(m.image || classImage(m.class))}" alt="${esc(m.maker + ' ' + m.name)}" loading="lazy" width="120" height="72">
<span class="nm"><small>${esc([m.class, m.seats ? m.seats + '인승' : ''].filter(Boolean).join(' · '))}</small>${esc(m.maker)} ${esc(m.name)}</span>
<strong>${won(m.rent)}원~</strong></a>`)
    .join('');
} else {
  $('#aCars').innerHTML = '<p class="muted">차종 요금은 실시간 예약 화면에서 확인해 주세요.</p>';
}

// 월렌트 가장 싼 차
const month = await pMonth;
const mm = (month && month.models ? month.models : []).filter((m) => m.fixed).sort((a, b) => a.rent - b.rent)[0];
if (mm) {
  $('#aMonth').innerHTML = `${esc(mm.name)} <strong>월 ${man(mm.rent)}</strong>부터`;
  $('#aMonthBox').hidden = false;
}
