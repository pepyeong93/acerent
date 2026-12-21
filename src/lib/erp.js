// 단기 예약 가능 여부 · rentcarerp.com 연동
// 2026-12-21 rentcarerp 연동을 끊음: 단기 차종은 날짜와 상관없이 항상 예약을 받는다 (잔여 대수 계산 없음).
//   배차는 예약 접수 뒤 관리자가 확인해 고객에게 확정 안내한다.
//   ERP_API_BASE 가 비어 있으면 아래 ERP 호출(가예약 전달 · 차량 정보 조회)은 모두 하지 않는다.

function erpEnabled(env) {
  return !!(env.ERP_API_BASE && env.ERP_API_BASE.trim());
}

async function erpFetch(env, path, init = {}) {
  const url = env.ERP_API_BASE.replace(/\/$/, '') + path;
  const res = await fetch(url, {
    ...init,
    headers: {
      authorization: `Bearer ${env.ERP_API_KEY || ''}`,
      'content-type': 'application/json',
      ...(init.headers || {}),
    },
  });
  if (!res.ok) throw new Error(`rentcarerp 응답 오류 ${res.status}`);
  return res.json();
}

const baseCode = (code) => String(code || '').replace(/(_6S)?(_HEV)?$/, '');

// 반환: { counts: Map<model_id, 1>, vehicles: Map<model_id, []> }
// 사용 중인 단기 차종은 모두 예약 가능 (차량은 자동 배정하지 않음 — 관리자가 배정)
export async function availableByModel(env) {
  const { results: models } = await env.DB.prepare('SELECT id FROM short_models WHERE active = 1 ORDER BY sort, id').all();
  return {
    counts: new Map(models.map((m) => [m.id, 1])),
    vehicles: new Map(models.map((m) => [m.id, []])),
  };
}

// 홈페이지 예약을 ERP 에 '가예약'으로 전달 (연동이 꺼져 있으면 아무것도 하지 않음)
export async function pushHold(env, reservation, model) {
  if (!erpEnabled(env)) return false;
  try {
    const hold = await erpFetch(env, '/api/public/short/holds', {
      method: 'POST',
      body: JSON.stringify({
        no: reservation.no,
        model_code: baseCode(model.erp_code),
        fuel: model.fuel || undefined,
        pickup_at: reservation.pickup_at,
        return_at: reservation.return_at,
        vehicle_id: reservation.erp_vehicle_id || undefined,
        location: reservation.location_name,
        name: reservation.name,
        phone: reservation.phone,
      }),
    });
    // ERP 가 잡은 차량번호(외장색상)를 '배정 차량'에 넣는다 (관리자가 이미 적어 둔 값은 그대로)
    const vehicle = hold?.plate ? (hold.color ? `${hold.plate} (${hold.color})` : hold.plate) : '';
    await env.DB.prepare(
      `UPDATE reservations SET erp_synced = 1, vehicle_ref = CASE WHEN vehicle_ref = '' THEN ? ELSE vehicle_ref END WHERE no = ?`
    )
      .bind(vehicle, reservation.no)
      .run();
    return true;
  } catch {
    return false;
  }
}

// 중장기 차량 등록 시 ERP 차량 정보 자동 채우기 (연동이 꺼져 있으면 빈 결과)
export async function searchErpVehicles(env, q) {
  if (!erpEnabled(env)) return { enabled: false, vehicles: [] };
  const data = await erpFetch(env, `/api/public/vehicles?q=${encodeURIComponent(q || '')}`);
  return { enabled: true, vehicles: data.vehicles || [] };
}
