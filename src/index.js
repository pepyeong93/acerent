// 에이스렌터카 홈페이지 Worker
//  - /api/*  : 고객용·관리자용 API
//  - /img/*  : R2 에 저장된 사진
//  - 그 외   : public 폴더의 화면 (Cloudflare 가 바로 제공)
import { Router } from './lib/router.js';
import { HttpError, json } from './lib/util.js';
import { requireAdmin, currentAdmin } from './lib/auth.js';
import QUOTE_HTML from './pages/quote.html';
import { retryFailed } from './lib/mail.js';
import { registerPublic } from './routes/public.js';
import { registerAdmin } from './routes/admin.js';
import { registerQuote } from './routes/quote.js';
import { registerQuoteReview } from './routes/quoteReview.js';
import { registerCommunity } from './routes/community.js';
import { registerAdClicks, purgeAdClicks } from './routes/adclicks.js';
import { registerAds } from './routes/ads.js';
import { registerPay } from './routes/pay.js';
import { adsScheduled } from './lib/adsEngine.js';
import { serveImage } from './routes/upload.js';
import { legacyRedirect, robotsTxt, sitemapXml } from './lib/legacy.js';
import { carPage } from './lib/carpage.js';

const router = new Router();
registerPublic(router);
registerAdmin(router);
registerQuote(router);
registerQuoteReview(router);
registerCommunity(router);
registerAdClicks(router);
registerAds(router);
registerPay(router);

// /api/admin/file 은 폼 POST(페이지 이동)라 JSON 오류 대신 204 로 답하도록 안에서 직접 로그인 확인
const OPEN_ADMIN = new Set(['/api/admin/me', '/api/admin/setup', '/api/admin/login', '/api/admin/logout', '/api/admin/file']);

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // www 없는 주소로 들어오면 www 로 영구 이동 — GET · HEAD 만. 단, 화면(HTML · 이미지 등 정적 파일)은 Worker 를 거치지 않으므로
    // 여기서는 API 등만 이동됨. 화면까지 옮기려면 Cloudflare 대시보드 Redirect Rule 사용. 각 화면에는 canonical(www) 표시가 있음
    // API(/api/*)는 이동하지 않음 — www 없는 주소의 화면이 부르는 fetch 가 다른 사이트(www)로 넘어가면 브라우저가 막아 'Failed to fetch' 가 됨
    if (url.hostname === 'acerentcar.co.kr' && !url.pathname.startsWith('/api/') && (request.method === 'GET' || request.method === 'HEAD')) {
      return Response.redirect('https://www.acerentcar.co.kr' + url.pathname + url.search, 301);
    }
    try {
      if (url.pathname === '/robots.txt') return robotsTxt(url);
      if (url.pathname === '/sitemap.xml') return await sitemapXml(env, url);
      const old = legacyRedirect(url);
      if (old) return old;
      if (url.pathname.startsWith('/img/')) {
        return await serveImage(env, decodeURIComponent(url.pathname.slice(5)));
      }
      // 장기렌트 견적기: 원가·AG수수료·금리가 들어 있어 관리자 로그인한 사람만
      if (url.pathname === '/admin/quote' || url.pathname === '/admin/quote/') {
        const admin = await currentAdmin(request, env.DB);
        if (!admin) return Response.redirect(url.origin + '/admin/?next=quote', 302);
        return new Response(QUOTE_HTML, {
          headers: {
            'content-type': 'text/html; charset=utf-8',
            'cache-control': 'no-store',
            'x-robots-tag': 'noindex, nofollow',
            'x-frame-options': 'DENY',
            'referrer-policy': 'same-origin',
          },
        });
      }
      if (url.pathname === '/car') return await carPage(env, request, url);
      if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);

      const found = router.match(request.method, url.pathname);
      if (!found) throw new HttpError(404, '없는 주소입니다.');

      let admin = null;
      // 다른 사이트에서 로그인 · 계정 기능을 호출하지 못하도록 출처 확인
      if ((url.pathname.startsWith('/api/admin/') || url.pathname.startsWith('/api/quote/')) && request.method !== 'GET') {
        const origin = request.headers.get('origin');
        if (origin && origin !== url.origin) throw new HttpError(403, '허용되지 않은 요청입니다.');
      }
      if (url.pathname.startsWith('/api/admin/')) {
        if (!OPEN_ADMIN.has(url.pathname)) admin = await requireAdmin(request, env.DB);
      }
      return await found.handler({ request, env, ctx, url, params: found.params, admin });
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: '일시적인 오류가 발생했습니다. 잠시 후 다시 시도하거나 1644-8891로 연락해 주세요.' }, 500);
    }
  },

  // 10분마다 실패한 알림 메일 재발송 · 90일 지난 광고 클릭 기록 삭제
  async scheduled(event, env, ctx) {
    ctx.waitUntil(retryFailed(env));
    ctx.waitUntil(purgeAdClicks(env).catch(() => {}));
    // 네이버 광고: 매시 정각 무렵 분석 · 제안, 한국시간 오전 9시 무렵 일별 리포트 · 새 키워드 추천 (API 키가 있을 때만)
    ctx.waitUntil(adsScheduled(env, new Date(event.scheduledTime || Date.now())).catch(() => {}));
  },
};
