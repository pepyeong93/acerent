// 차량 상세(/car?id=) 화면: 카톡 · 문자로 보냈을 때 차량별 제목 · 금액 · 사진이 보이도록 미리보기(og) 값만 바꿔서 내려줌
import { int } from './util.js';

const won = (n) => Number(n || 0).toLocaleString('ko-KR');

export async function carPage(env, request, url) {
  const page = await env.ASSETS.fetch(request);
  const id = int(url.searchParams.get('id'));
  if (!id || !page.ok || !(page.headers.get('content-type') || '').includes('text/html')) return page;
  const low = url.searchParams.get('p') === 'low'; // 저신용상품 링크
  try {
    const v = await env.DB.prepare('SELECT id, name, kind, year, km, price_mode FROM long_vehicles WHERE id = ? AND visible = 1').bind(id).first();
    if (!v) return page;
    const [plan, photo] = await Promise.all([
      v.price_mode === 'quote' ? null : env.DB.prepare(low ? "SELECT term, deposit, monthly FROM long_plans WHERE vehicle_id = ? AND product LIKE '%저신용%' ORDER BY term DESC LIMIT 1" : 'SELECT term, deposit, monthly FROM long_plans WHERE vehicle_id = ? ORDER BY is_main DESC, sort, id LIMIT 1').bind(id).first(),
      env.DB.prepare('SELECT image_key FROM long_photos WHERE vehicle_id = ? ORDER BY sort, id LIMIT 1').bind(id).first(),
    ]);
    const origin = 'https://www.acerentcar.co.kr';
    const title = `${v.name} ${v.kind === 'new' ? '신차' : '중고'}장기렌트${low && plan ? ' (저신용상품)' : ''} | 에이스렌터카`;
    const desc = [plan ? `${plan.term}개월 월 ${won(plan.monthly)}원, 보증금 ${plan.deposit ? won(plan.deposit) + '원' : '없음'}` : '', `${v.year ? v.year + '년식, ' : ''}${won(v.km)}km`].filter(Boolean).join(' / ');
    const key = photo && photo.image_key;
    const image = key ? (/^https?:/.test(key) ? key : origin + (key.startsWith('/') ? key : '/img/' + key)) : '';
    const set = (value) => ({ element: (el) => { el.setAttribute('content', value); } });
    let rw = new HTMLRewriter()
      .on('title', { element: (el) => { el.setInnerContent(title); } })
      .on('meta[name="description"]', set(desc))
      .on('meta[property="og:title"]', set(title))
      .on('meta[property="og:description"]', set(desc))
      .on('head', { element: (el) => { el.append(`<link rel="canonical" href="${origin}/car?id=${v.id}">`, { html: true }); } });
    if (image) rw = rw.on('meta[property="og:image"]', set(image));
    return rw.transform(page);
  } catch (e) {
    console.error('차량 미리보기 값 만들기 실패', id, e);
    return page;
  }
}
