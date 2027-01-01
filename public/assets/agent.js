import { $, $$, esc, won, initLayout } from './common.js';
import { loadCars, shareText, copyText, carHref, total, KIND_NAME } from './carlist.js';

initLayout();

// 영업정보: 로그인 없이 보는 재고표. 고객 화면에 이미 나오는 금액만 보여 줌 (원가 · 수수료 없음)
const box = $('#stock');
try {
  const list = await loadCars();
  const row = (v, i) => {
    const r = v.rows[v.rows.length - 1];
    return `<li><span class="s-kind">${KIND_NAME[v.kind]}</span>
<div><a href="${carHref(v)}"><strong>${esc(v.name)}</strong></a><span class="muted">${[v.plates[0] ? v.plates[0] + (v.count > 1 ? ` 외 ${v.count - 1}대` : '') : '', v.year ? v.year + '년식' : '', won(v.km) + 'km', v.status === 'reserved' ? '계약 진행 중' : v.status === 'soon' ? '출고 예정' : ''].filter(Boolean).map(esc).join(', ')}</span></div>
<span class="s-price">${r ? `<strong>월 ${won(r.monthly)}원</strong><span class="muted">${r.term}개월, 보증금 ${r.deposit ? won(r.deposit) + '원' : '없음'}</span>` : '상담'}</span>
<button type="button" class="btn" data-i="${i}">카톡 문구 복사</button></li>`;
  };
  box.innerHTML = `<p class="l-count">총 <strong class="red">${total(list)}</strong>대</p><ul class="stock">${list.map(row).join('')}</ul><p class="small muted">금액은 가장 긴 기간 기준입니다. 복사한 문구에는 모든 기간의 금액이 들어갑니다.</p>`;
  $$('[data-i]', box).forEach((b) => b.addEventListener('click', () => { const v = list[+b.dataset.i]; copyText(b, shareText(v, v.plans && v.plans.length ? v.plans : v.rows)); }));
} catch (e) {
  box.innerHTML = `<p class="empty">${esc(e.message)}</p>`;
}
