import { initLayout } from './common.js';
import { mountCarList } from './carlist.js';

initLayout();

// 예전 법인렌트 주소(/long.html#corp)는 신차장기렌트 견적으로
if (location.hash === '#corp') location.replace('/newcar.html');

// ── 중고장기렌트 즉시출고 차량 목록 ──
mountCarList({ kind: 'used', grid: '#grid', count: '#count', sort: '#sort', empty: '지금 즉시출고 가능한 차량을 준비 중입니다. 1644-8891로 문의하시거나 신차장기렌트 견적을 신청해 주세요.' });
