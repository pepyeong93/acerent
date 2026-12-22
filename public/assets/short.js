import { api, $, $$, esc, won, shortDt, defaultPeriod, initLayout, setBusy, classImage, validBirth, trackConversion, trackFunnel } from './common.js';

const qs = new URLSearchParams(location.search);
// 주단위렌트(?days=7) · 월렌트(?days=30) 메뉴 · 광고
const qDays = parseInt(qs.get('days'), 10);
const daysMode = qDays > 0 && qDays <= 60 ? qDays : 0;
// 월 · 주단위는 공항보다 집 근처 인수가 많아 장소 기본값을 '경기도지역'(4)으로
const initLoc = qs.get('loc') || (daysMode ? '4' : '');
const [df, dt] = defaultPeriod();
const initFrom = qs.get('from') || df;
let initTo = qs.get('to') || dt;
if (daysMode && !qs.get('to')) {
  const d = new Date(initFrom.slice(0, 10) + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + daysMode);
  initTo = d.toISOString().slice(0, 10) + initFrom.slice(10);
}
// 장소가 정해져 있으면(광고 도착 주소) 사이트 정보와 동시에 차량 조회를 시작 — 첫 목록이 빨리 뜨게
const searchUrl = (from, to, loc) => `/api/short/search?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&location=${loc}`;
let prefetch = initLoc ? { url: searchUrl(initFrom, initTo, initLoc), p: api(searchUrl(initFrom, initTo, initLoc)) } : null;
if (prefetch) prefetch.p.catch(() => {});

const site = await initLayout();
trackFunnel('land');
const st = { models: [], days: 0, hours: 0, periodText: '', cls: '전체', modelId: null, insId: null };
const locs = ((site && site.locations) || []).filter((l) => l.can_pickup);
const ins = (site && site.insurance) || [];
if (site && site.driverNote) $('#driverNote').textContent = site.driverNote;

$('#loc').innerHTML = locs.length
  ? locs.map((l) => `<option value="${l.id}">${esc(l.name)}</option>`).join('')
  : '<option value="">예약 장소 준비 중</option>';
if (initLoc && locs.some((l) => String(l.id) === initLoc)) $('#loc').value = initLoc;
// 딜리버리 지역(서울 등)은 탁송비 별도 안내
const locNote = () => { const l = locs.find((x) => String(x.id) === $('#loc').value); $('#locNote').hidden = !(l && l.type === '딜리버리'); };
locNote();
$('#loc').addEventListener('change', locNote);
$('#from').value = initFrom;
$('#to').value = initTo;
// 주단위 · 월렌트: 제목 · 메뉴 표시를 바꿈
const modeName = daysMode === 7 ? '주단위렌트' : daysMode === 30 ? '월렌트' : daysMode ? `${daysMode}일 렌트` : '';
if (daysMode) {
  $('#pageTitle').textContent = `${modeName} 실시간 예약`;
  $('#crumb').innerHTML = `홈 &gt; ${esc(modeName)} &gt; 실시간 예약`;
  document.title = `${modeName} 실시간 예약 | 에이스렌터카`;
  const cur = $(`.gnb a[href="/short.html?days=${daysMode}"]`);
  if (cur) {
    $$('.gnb a').forEach((a) => { a.classList.remove('on'); a.removeAttribute('aria-current'); });
    cur.classList.add('on');
    cur.setAttribute('aria-current', 'page');
  }
}
$('#from').min = df.slice(0, 10) + 'T00:00';

// 첫 화면 안내: 어떤 광고 · 메뉴로 들어왔는지(월 · 주단위 / 장소)에 맞춰 가격 · 조건을 보여 줌
// 가격은 조회 결과의 가장 싼 차 기준으로 채움 (요금표가 바뀌어도 자동으로 맞음)
function promo() {
  const l = loc();
  const cheapest = st.models.reduce((a, m) => (!a || m.rent < a.rent ? m : a), null);
  const price = cheapest ? `${won(cheapest.rent)}원` : '';
  const km = cheapest && cheapest.kmText ? cheapest.kmText.split(' (')[0] : '';
  // 일반 단기: '하루 N원부터' (차종 요금표의 1일 요금 중 최저)
  const day1 = st.models.map((m) => (m.samples ? m.samples[0][1] : m.tiers[0])).filter((v) => v > 0);
  const dayPrice = day1.length ? `하루 ${won(Math.min(...day1))}원` : '';
  let title, items;
  if (daysMode === 30 || daysMode === 7) {
    const unit = daysMode === 30 ? '한 달' : '일주일';
    title = price ? `${modeName} ${unit} <span class="nw"><em>${price}</em>부터</span>` : `${modeName} (${daysMode}일)`;
    items = [km && `주행 ${km} 포함`, '자차보험 포함', '예약금 없이 신청', '전화 · 카톡 상담 가능'];
  } else if (l && l.type === '공항') {
    title = `${esc(l.name.replace(/ 제\dT?터미널/, ''))} 렌트카${dayPrice ? ` <span class="nw"><em>${dayPrice}</em>부터</span>` : ''}`;
    items = [`${esc(l.name)} 인수 · 반납`, l.hours === '24시간' ? '24시간 운영' : '', '자차보험 포함', '예약금 없이 신청'];
  } else if (l && l.type === '딜리버리') {
    // 서울 등 탁송 지역: 지역명 + 탁송비 별도를 제목에 같이 보여 줌 (가격만 보고 오해하지 않게)
    const area = l.name.split('(')[0].trim().replace(/지역$/, '');
    title = `${esc(area)} 렌트카${dayPrice ? ` <span class="nw"><em>${dayPrice}</em>부터</span>` : ''} <span class="nw" style="font-size:15px;color:#ddd">(탁송비 별도)</span>`;
    items = [`${esc(area)} 원하는 곳으로 차량 탁송`, '탁송비는 상담 시 안내', '자차보험 포함', '예약금 없이 신청'];
  } else if (l && String(l.id) === '4') {
    title = `경기도 렌트카${dayPrice ? ` <span class="nw"><em>${dayPrice}</em>부터</span>` : ''}`;
    items = ['고양 · 일산 · 김포 · 파주 등 경기도 지역', '본사 일산 대화동', l.hours === '24시간' ? '24시간 상담' : '', '자차보험 포함', '예약금 없이 신청'];
  } else {
    title = dayPrice ? `<span class="nw"><em>${dayPrice}</em>부터</span>` : '';
    items = ['자차보험 포함', '예약금 없이 신청', '전화 · 카톡 상담 가능'];
  }
  // 연식 강점: 일·주·월 렌트 차량 90%가 2025년식, 나머지 24·26년식 (사장님 확인 2026-12-08) — 다른 업체 광고는 21~22년식이 많음
  const yearBadge = '<span class="year-badge">전 차량 24~26년식 · 90%가 2025년식</span>';
  $('#promo').hidden = !title;
  if (title) $('#promo').innerHTML = `${yearBadge}<strong>${title}</strong><ul>${items.filter(Boolean).map((t) => `<li>${t}</li>`).join('')}</ul>`;
}

// 모바일: 입력칸 대신 한 줄 요약 (변경을 누르면 펼침)
function searchSum() {
  const l = loc();
  $('#searchSumText').textContent = `${l ? l.name : ''} · ${shortDt($('#from').value)} ~ ${shortDt($('#to').value)}${st.periodText ? ` · ${st.periodText}` : ''}`;
}
$('#searchEdit').addEventListener('click', () => {
  const open = $('#searchForm').classList.toggle('folded') === false;
  $('#searchEdit').textContent = open ? '접기' : '변경';
});

// 보험 선택지 (기본: 두 번째 = 일반 자차)
st.insId = ins.length > 1 ? ins[1].id : ins[0] ? ins[0].id : null;
$('#insBox').insertAdjacentHTML(
  'beforeend',
  ins
    .map(
      (i) => `<label class="check"><input type="radio" name="ins" value="${i.id}" ${i.id === st.insId ? 'checked' : ''}><span class="ins-name" data-id="${i.id}">${esc(i.name)}</span><span class="p">${insPriceText(i)}</span></label>`
    )
    .join('')
);
$$('input[name=ins]').forEach((r) => r.addEventListener('change', () => { st.insId = +r.value; summary(); }));
$$('input[name=opt]').forEach((r) => r.addEventListener('change', summary));

// 보험 요금 표시: 정액은 '+20,000원', 1일 요금은 '1일 N원'
function insPriceText(i) {
  const parts = [];
  if (i.per_day) parts.push(`1일 ${won(i.per_day)}원`);
  if (i.flat_fee) parts.push(`+${won(i.flat_fee)}원`);
  return parts.join(' ') || '0원';
}

const loc = () => locs.find((l) => String(l.id) === $('#loc').value);
const model = () => st.models.find((m) => m.id === st.modelId);
const insCur = () => ins.find((i) => i.id === st.insId);
// 차종별 자차 한도 (예: 카니발 700만원) — 보험 이름의 '자차한도 N만원'을 바꿔 보여 줌
const insName = (i) => { const lim = model()?.insLimit || 0; return lim > 0 ? i.name.replace(/자차한도\s*[\d,]+\s*만원/, `자차한도 ${lim}만원`) : i.name; };

let timer;
// 대여 일시를 바꾸면 반납 일시도 원래 기간만큼 따라 움직임 (대여일을 반납일보다 뒤로 바꾸면 오류만 나고 차량 목록이 사라지던 문제, 2026-12-04 광고 손님 이탈)
//   반납 일시를 대여 일시보다 앞으로 고르면 대여 일시 + 기본 기간(주 · 월렌트는 그 일수, 아니면 1일)으로 맞춤
const dtMs = (v) => Date.parse(v + ':00Z');
const msDt = (n) => new Date(n).toISOString().slice(0, 16);
const DAY = 86400000;
let spanMs = Math.max(dtMs(initTo) - dtMs(initFrom), 0) || (daysMode || 1) * DAY;
const syncTo = (fromChanged) => {
  const f = dtMs($('#from').value), t = dtMs($('#to').value);
  if (Number.isNaN(f)) return;
  if (fromChanged || Number.isNaN(t) || t <= f) $('#to').value = msDt(f + (fromChanged ? spanMs : (daysMode || Math.max(1, (site && site.shortMinDays) || 1)) * DAY));
  $('#to').min = msDt(f + 1800000);
  spanMs = dtMs($('#to').value) - f;
};
syncTo(false);
$('#from').addEventListener('change', () => syncTo(true));
$('#to').addEventListener('change', () => syncTo(false));
['loc', 'from', 'to'].forEach((id) => $('#' + id).addEventListener('change', () => { clearTimeout(timer); timer = setTimeout(search, 150); }));
$('#searchForm').addEventListener('submit', (e) => { e.preventDefault(); search(); });

// 최소 대여일(관리자 설정) 미만이면 조회하지 않고 안내 + '○일로 보기' · 전화 (서버도 같은 검사)
const minDays = Math.max(1, (site && site.shortMinDays) || 1);
const dateGap = (f, t) => Math.round((Date.parse(t.slice(0, 10)) - Date.parse(f.slice(0, 10))) / 86400000);
function tooShort(from, to) {
  if (dateGap(from, to) >= minDays || dtMs(to) <= dtMs(from)) return false;
  prefetch = null;
  st.models = []; st.upcoming = []; st.modelId = null;
  promo();
  $('#period').textContent = '-';
  $('#soldOut').innerHTML = '';
  $('#classTabs').innerHTML = '';
  $('#carList').innerHTML = `<div class="empty" style="display:flex;flex-direction:column;gap:12px;align-items:center;text-align:center">
<p style="margin:0">온라인 예약은 <strong>${minDays}일 이상</strong>부터 가능합니다.<br>짧은 대여는 전화로 문의해 주세요.</p>
<div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center"><button type="button" class="btn btn-red" id="toMin" style="height:42px">${minDays}일로 다시 보기</button><a class="btn" href="tel:16448891" style="height:42px;display:inline-flex;align-items:center">전화 1644-8891</a></div></div>`;
  $('#toMin').addEventListener('click', () => {
    $('#to').value = msDt(dtMs($('#from').value) + minDays * DAY);
    syncTo(false);
    search();
  });
  trackFunnel('empty', `[min${minDays}] ${dateGap(from, to)}일 조회`);
  summary();
  return true;
}

async function search() {
  const from = $('#from').value, to = $('#to').value;
  if (!from || !to) return;
  if (tooShort(from, to)) return;
  $('#carList').innerHTML = '<p class="loading">예약 가능한 차량을 확인하고 있습니다…</p>';
  searchSum();
  try {
    const url = searchUrl(from, to, $('#loc').value);
    const retryable = (e) => !e.status || e.status >= 500 || e.raw;
    const r = await (prefetch && prefetch.url === url ? prefetch.p : api(url)).catch(async (e) => {
      if (!retryable(e)) throw e;
      trackFunnel('retry', `[${e.status || 'net'}${e.raw ? ' html' : ''} loc${$('#loc').value}] ${e.message}`);
      await new Promise((ok) => setTimeout(ok, 1000));
      return api(url + '&retry=1');
    });
    prefetch = null;
    st.models = r.models;
    st.upcoming = [];
    st.days = r.days;
    st.hours = r.hours || 0;
    st.periodText = r.periodText || `${r.days}일`;
    if (!model()) st.modelId = null;
    $('#period').textContent = `총 ${st.periodText}`;
    $('#soldOut').innerHTML = r.soldOut.length ? `<strong style="color:var(--ink)">예약 마감</strong> &nbsp; ${r.soldOut.map((n) => `<span style="text-decoration:line-through">${esc(n)}</span>`).join(' &nbsp; ')}` : '';
    history.replaceState(null, '', `?loc=${$('#loc').value}&from=${from}&to=${to}${daysMode ? `&days=${daysMode}` : ''}`);
    render();
    promo();
    searchSum();
    trackFunnel(st.models.length ? 'list' : 'empty', st.models.length ? st.models.length + '대' : '차량 없음');
    // 마감 차종이 며칠 뒤에 되는지 (목록을 먼저 보여 주고 뒤이어 붙임)
    if (r.soldOut && r.soldOut.length) {
      const key = url;
      api(`/api/short/upcoming?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&location=${$('#loc').value}`)
        .then((u) => { if (searchUrl($('#from').value, $('#to').value, $('#loc').value) !== key) return; st.upcoming = u.models || []; if (st.upcoming.length) render(); })
        .catch(() => {});
    }
  } catch (e) {
    prefetch = null;
    st.models = [];
    promo();
    $('#period').textContent = '-';
    $('#carList').innerHTML = `<p class="empty">${esc(e.message)}</p>`;
    trackFunnel('empty', `[${e.status || 'net'}${e.raw ? ' html' : ''} loc${$('#loc').value}] ${e.message}`);
    summary();
  }
}

function render() {
  const classes = ['전체', ...new Set(st.models.map((m) => m.class).filter(Boolean))];
  if (!classes.includes(st.cls)) st.cls = '전체';
  $('#classTabs').innerHTML = classes.map((c) => `<button type="button" class="${c === st.cls ? 'on' : ''}" aria-pressed="${c === st.cls}" data-c="${esc(c)}">${esc(c)}</button>`).join('');
  $$('#classTabs button').forEach((b) => b.addEventListener('click', () => { st.cls = b.dataset.c; render(); }));
  // 월렌트(고정 요금제)는 싼 차부터 · '월 60만원' 처럼 크게 보여 줌 (12/7 월렌트 광고 손님 9명 전원이 목록에서 이탈)
  const isMonthly = (m) => m.fixed && m.planName === '월렌트'; // 30일 월렌트만 (20일 상한 · 45일 일할은 일반 표시)
  const man = (v) => (v % 10000 === 0 ? `${won(v / 10000)}만원` : `${won(v)}원`);
  const list = st.models.filter((m) => st.cls === '전체' || m.class === st.cls);
  const monthly = list.length > 0 && list.every(isMonthly);
  // 마감 차(며칠 뒤 가능)는 차를 고르기 전에만 · 월렌트는 가격순 안에 섞고, 그 밖에는 맨 뒤에
  const soon = st.modelId ? [] : (st.upcoming || []).filter((u) => st.cls === '전체' || u.class === st.cls).map((u) => ({ ...u, soon: true }));
  const rows = monthly ? [...list, ...soon].sort((x, y) => x.rent - y.rent) : [...list, ...soon];
  const md = (v) => { const d = new Date(v.slice(0, 10) + 'T00:00:00Z'); return `${d.getUTCMonth() + 1}/${d.getUTCDate()}(${'일월화수목금토'[d.getUTCDay()]})`; };
  const soonCard = (u) => `<article class="car-row soon">
<div class="photo"><img src="${esc(u.image || classImage(u.class))}" alt="${esc(u.maker + ' ' + u.name)}" loading="lazy" style="object-fit:contain;background:#fff"></div>
<div class="info"><span class="small muted">${[u.class, u.fuel, u.seats ? u.seats + '인승' : ''].filter(Boolean).map(esc).join(' · ')}</span><strong style="font-size:18px">${esc(u.maker)} ${esc(u.name)}</strong>
<span class="soon-when">이 날짜는 마감 · ${md(u.from)}부터 가능</span>${u.kmText ? `<span class="small muted">${isMonthly(u) ? '한 달 주행' : '주행 가능 거리'} ${esc(u.kmText)}</span>` : ''}</div>
<div class="pay">${isMonthly(u) ? `<span class="small muted">한 달 대여료</span><strong style="font-size:24px">월 ${man(u.rent)}</strong>` : `<span class="small muted">${md(u.from)}부터 ${esc(st.periodText)}</span><strong>${won(u.rent)}원</strong>`}
<button type="button" class="btn btn-block" style="height:42px;margin-top:8px" data-soon="${u.id}">${md(u.from)}부터로 보기</button></div>
</article>`;
  $('#carList').innerHTML = rows.length
    ? rows
        .map(
          (m) => m.soon ? soonCard(m) : `<article class="car-row ${st.modelId && m.id !== st.modelId ? 'other' : ''}">
<div class="photo"><img src="${esc(m.image || classImage(m.class))}" alt="${esc(m.maker + ' ' + m.name)}" loading="lazy" style="object-fit:contain;background:#fff"></div>
<div class="info"><span class="small muted">${[m.class, m.fuel, m.seats ? m.seats + '인승' : ''].filter(Boolean).map(esc).join(' · ')}</span><strong style="font-size:18px">${esc(m.maker)} ${esc(m.name)}</strong>
${m.features ? `<span class="small muted">${esc(m.features)}</span>` : ''}${isMonthly(m) ? (m.kmText ? `<span class="small" style="font-weight:700">한 달 주행 ${esc(m.kmText)}</span>` : '') : `<span class="small muted">${m.samples ? `대여료 ${m.samples.map(([d, v]) => `${d}일 ${won(v)}`).join(' · ')}` : `1일 요금 1~2일 ${won(m.tiers[0])} · 3~4일 ${won(m.tiers[1])} · 5~6일 ${won(m.tiers[2])} · 7일째부터 ${won(m.tiers[3])}`}</span>${m.kmText ? `<span class="small" style="font-weight:700">${esc(m.planName)} 주행 가능 거리 ${esc(m.kmText)}</span>` : ''}`}</div>
<div class="pay">${isMonthly(m) ? `<span class="small muted">한 달 대여료</span><strong style="color:var(--red);font-size:24px">월 ${man(m.rent)}</strong>` : `<span class="small muted">${esc(m.rentLabel || `${st.periodText} 대여료`)}</span><strong>${won(m.rent)}원</strong>`}
<button type="button" class="btn ${m.id === st.modelId ? 'btn-red' : ''} btn-block" style="height:42px;margin-top:8px" data-id="${m.id}" aria-pressed="${m.id === st.modelId}">${m.id === st.modelId ? '선택됨' : '선택'}</button></div>
</article>`
        )
        .join('') + (st.modelId ? '<div class="show-all" style="justify-content:center;padding:14px 0"><button type="button" class="btn" id="showAll" style="height:42px">다른 차량 보기</button></div>' : '')
    : '<p class="empty">선택하신 기간에 예약 가능한 차량이 없습니다. 날짜를 바꾸거나 1644-8891로 문의해 주세요.</p>';
  // 마감 차: 그 차가 되는 날짜로 대여 · 반납 일시를 옮겨 다시 조회 (기간 길이는 그대로)
  $$('#carList button[data-soon]').forEach((b) => b.addEventListener('click', () => {
    const u = (st.upcoming || []).find((x) => String(x.id) === b.dataset.soon);
    if (!u) return;
    trackFunnel('soon', u.name);
    $('#from').value = u.from;
    $('#to').value = u.to;
    syncTo(false);
    search();
    $('#carList').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));
  $$('#carList button[data-id]').forEach((b) => b.addEventListener('click', () => {
    st.modelId = +b.dataset.id;
    render();
    const pm = model();
    if (pm) trackFunnel('select', pm.name);
    // 차량번호는 고르지 않음 (차종만 선택 → 서버가 빈 차량 자동 배정)
    if (innerWidth < 760) $('.summary').scrollIntoView({ behavior: 'smooth' });
  }));
  // 모바일에서는 고른 차만 보여 줌 (화면 폭 760px 이하, CSS 로 처리)
  $('#carList').classList.toggle('picked', !!model());
  $('#showAll')?.addEventListener('click', () => { st.modelId = null; render(); $('#carList').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  summary();
}

function amounts() {
  const m = model(), i = insCur(), l = loc();
  const rent = m ? m.rent : 0;
  const insAmt = i ? i.per_day * st.days + (i.flat_fee || 0) : 0;
  // 배회차비는 서버가 대여료(rent)에 포함해서 내려줌 — 따로 더하지 않음
  return { rent, insAmt, total: rent + insAmt };
}

function summary() {
  const m = model();
  $('#noCar').hidden = !!m;
  $('#sumBody').hidden = !m;
  if (!m) return;
  const a = amounts();
  $$('.ins-name').forEach((el) => { const i = ins.find((x) => String(x.id) === el.dataset.id); if (i) el.textContent = insName(i); });
  $('#sumCar').textContent = `${m.maker} ${m.name}`;
  $('#sumPeriod').textContent = `${shortDt($('#from').value)} ~ ${shortDt($('#to').value)} · ${st.periodText}`;
  $('#sumRent').textContent = won(a.rent) + '원';
  $('#sumIns').textContent = won(a.insAmt) + '원';
  $('#sumTotal').textContent = won(a.total) + '원';
  $('#sumKmT').hidden = $('#sumKm').hidden = !m.kmText;
  $('#sumKm').textContent = m.kmText || '';
}

function step(n) {
  $('#stepSelect').hidden = n !== 1;
  $('#stepInfo').hidden = n !== 2;
  $('#stepDone').hidden = n !== 3;
  ['#st1', '#st2', '#st3'].forEach((s, i) => $(s).classList.toggle('on', i === n - 1));
  $('.searchbar').style.display = n === 1 ? '' : 'none';
  $('#searchSum').style.display = n === 1 ? '' : 'none';
  $('#promo').parentElement.style.display = n === 1 ? '' : 'none';
  scrollTo({ top: 0, behavior: 'smooth' });
}

$('#goInfo').addEventListener('click', () => {
  const m = model(), a = amounts(), i = insCur();
  const opts = $$('input[name=opt]:checked').map((x) => x.value);
  $('#cCar').textContent = `${m.maker} ${m.name}`;
  $('#cLoc').textContent = loc() ? loc().name : '';
  $('#cPeriod').textContent = `${$('#from').value.replace('T', ' ')} ~ ${$('#to').value.replace('T', ' ')} (${st.periodText})`;
  $('#cIns').textContent = [i ? insName(i) : '', ...opts].filter(Boolean).join(' · ');
  $('#cTotal').textContent = won(a.total) + '원';
  $('#cKmRow').hidden = !m.kmText;
  $('#cKm').textContent = m.kmText ? `${m.planName} ${m.kmText}` : '';
  step(2);
  trackFunnel('info');
});
$('#backSelect').addEventListener('click', () => step(1));

// ── 결제하기 (키움페이 통합결제창) ──
// 예약 접수 → 서버가 결제 값(KIWOOM_ENC 포함)을 돌려줌 → SDK 로 결제창 이동 → 결제 후 /short.html?pay=ok&o=주문번호 로 돌아옴
const isMobile = /iPhone|iPod|iPad|Android|Mobile|Windows Phone/i.test(navigator.userAgent);
let payCfg = null;
function loadKiwoomSdk(src) {
  if (window.KiwoomPaySDK) return Promise.resolve();
  return new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = src; s.charset = 'EUC-KR'; s.onload = ok; s.onerror = () => no(new Error('결제창을 불러오지 못했습니다. 잠시 후 다시 눌러 주세요.'));
    document.head.appendChild(s);
  });
}
async function openPay(pay) {
  await loadKiwoomSdk(pay.sdk);
  // 페이지 전환 방식(PC · 모바일 같게) — 결제가 끝나면 HOMEURL/FAILURL/CLOSEURL 로 돌아옴
  window.KiwoomPaySDK.f_setInit(pay.mode, 'PAGE');
  window.KiwoomPaySDK.f_payTotalLink(pay.params);
}
api('/api/pay/config').then((c) => {
  payCfg = c;
  if (!c || !c.enabled) return;
  // 테스트 모드(DEV)에서는 실제 손님에게 숨김 — /short.html?paytest=1 로 들어온 사람만 (한 번 들어오면 이 창에서 유지)
  if (c.mode === 'DEV') {
    if (qs.get('paytest') === '1') sessionStorage.setItem('ace_paytest', '1');
    if (sessionStorage.getItem('ace_paytest') !== '1') return;
  }
  $('#payRes').hidden = false;
  $('#payNote').hidden = false;
  if (c.mode === 'DEV') { $('#payRes').textContent = '결제하기 (테스트)'; $('#payNote').textContent += ' 지금은 키움페이 테스트 결제입니다.'; }
}).catch(() => {});

function showDone(r) {
  $('#dNo').textContent = r.no;
  $('#dCar').textContent = r.model;
  $('#dPeriod').textContent = `${r.location} · ${r.pickupAt.replace('T', ' ')} ~ ${r.returnAt.replace('T', ' ')} (${r.periodText || r.days + '일'})`;
  $('#dTotal').textContent = won(r.total ?? r.amount) + '원';
  step(3);
}
function payMsg(text, ok) {
  const el = $('#dPay');
  el.hidden = !text; el.textContent = text || '';
  el.style.color = ok ? '#0a7a3d' : 'var(--red)';
}

// 결제창에서 돌아온 경우: ?pay=ok|fail|close&o=주문번호
const payBack = qs.get('pay'), payOrder = qs.get('o');
async function showPayResult() {
  let d = null;
  for (let i = 0; i < 8; i++) {
    try { d = await api('/api/pay/status?o=' + encodeURIComponent(payOrder)); } catch (e) { payMsg(e.message); step(3); return; }
    // 결제 성공 통지는 키움페이 서버가 따로 보내서 몇 초 늦을 수 있음 → 잠깐 기다리며 다시 확인
    if (d.paid || payBack !== 'ok') break;
    if (i === 0) { showDone(d); payMsg('결제 결과를 확인하고 있습니다…', true); }
    await new Promise((ok) => setTimeout(ok, 2000));
  }
  showDone(d);
  $('#dTotal').previousElementSibling && ($('#dTotal').previousElementSibling.textContent = d.paid ? '결제 금액' : '결제 예정 금액');
  if (d.paid) {
    $('#dTitle').textContent = '결제가 완료되었습니다.';
    payMsg(`${won(d.amount)}원 결제 완료${d.card ? ' · ' + d.card : ''}${d.authNo ? ' (승인번호 ' + d.authNo + ')' : ''}${d.mode === 'DEV' ? ' — 테스트 결제' : ''}`, true);
    $('#payRetry').hidden = true;
  } else {
    $('#dTitle').textContent = '예약 신청은 접수되었습니다.';
    payMsg(payBack === 'ok' ? '결제 확인이 늦어지고 있습니다. 잠시 후 이 화면을 새로고침하거나 1644-8891로 확인해 주세요.' : payBack === 'close' ? '결제를 취소하셨습니다. 아래 다시 결제하기를 누르거나, 현장에서 결제하실 수 있습니다.' : '결제가 완료되지 않았습니다. 다시 결제하기를 누르거나, 현장에서 결제하실 수 있습니다.');
    $('#payRetry').hidden = payBack === 'ok';
  }
}
$('#payRetry').addEventListener('click', async () => {
  const btn = $('#payRetry');
  setBusy(btn, true, '결제창 여는 중…');
  try {
    const r = await api('/api/pay/retry', { method: 'POST', body: { o: payOrder, type: isMobile ? 'M' : 'P' } });
    await openPay(r.pay);
  } catch (e) { payMsg(e.message); setBusy(btn, false); }
});

$('#submitRes').addEventListener('click', () => submitReservation(false));
$('#payRes').addEventListener('click', () => submitReservation(true));
async function submitReservation(pay) {
  const f = $('#infoForm');
  const err = $('#infoErr');
  err.textContent = '';
  if (!f.name.value.trim()) return (err.textContent = '이름을 입력해 주세요.'), f.name.focus();
  if (!/^01\d{9}$/.test(f.phone.value.replace(/\D/g, ''))) return (err.textContent = '휴대폰 번호 11자리를 입력해 주세요. (예: 010-1234-5678)'), f.phone.focus();
  if (f.birth.value && !validBirth(f.birth.value)) return (err.textContent = '생년월일 8자리를 입력해 주세요. (예: 1990-01-01)'), f.birth.focus();
  if (!$('#agree1').checked || !$('#agree2').checked) return (err.textContent = '필수 확인 항목에 체크해 주세요.');
  const btn = $(pay ? '#payRes' : '#submitRes');
  setBusy(btn, true, pay ? '결제창 여는 중…' : '접수 중…');
  trackFunnel('try');
  try {
    const r = await api('/api/short/reservations', {
      method: 'POST',
      body: {
        locationId: +$('#loc').value, pickupAt: $('#from').value, returnAt: $('#to').value, modelId: st.modelId, insuranceId: st.insId,
        options: $$('input[name=opt]:checked').map((x) => x.value),
        name: f.name.value, phone: f.phone.value, birth: f.birth.value, license: f.license.value, flight: f.flight.value, request: f.request.value,
        website: f.website.value, agree: true, marketing: $('#agree3').checked,
        pay, payType: isMobile ? 'M' : 'P',
      },
    });
    trackConversion('reserve', r.total);
    trackFunnel('done');
    if (pay && r.pay) {
      try { await openPay(r.pay); return; } // 결제창으로 페이지가 넘어감
      catch (e) { r.payError = e.message + ' 예약 신청은 접수되었습니다.'; }
    }
    showDone(r);
    if (pay) payMsg(r.payError || '결제창을 열지 못했습니다. 예약 신청은 접수되었습니다.');
  } catch (e) {
    err.textContent = e.message;
    trackFunnel('fail', e.message);
    if (/마감/.test(e.message)) setTimeout(() => { step(1); search(); }, 1500);
  } finally {
    setBusy(btn, false);
  }
}

if (payBack && payOrder) showPayResult();
else search();
