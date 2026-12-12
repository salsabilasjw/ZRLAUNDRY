export function generateCode(prefix = 'ZRL', digits = 4) {
  const min = Math.pow(10, digits - 1);
  const max = Math.pow(10, digits) - 1;
  return `${prefix}-${Math.floor(min + Math.random() * (max - min + 1))}`;
}

export function parseServiceOption(serviceLabel = '') {
  const priceMatch = String(serviceLabel).match(/Rp\s?([\d.]+)/i);
  const unitPrice = priceMatch
    ? parseInt(priceMatch[1].replace(/\./g, ''), 10)
    : 8000;
  const serviceName = String(serviceLabel).split(' - ')[0].trim();
  return { serviceName, unitPrice };
}

/**
 * Cari keanggotaan member aktif berdasarkan nomor HP/WhatsApp (kuota 60 kg tersisa > 0).
 */
export async function findActiveMemberByPhone(queryFn, phone) {
  const cleanPhone = String(phone || '').trim();
  if (!cleanPhone || cleanPhone === '-') return null;

  const { rows } = await queryFn(
    `SELECT id, member_code, name, status,
            quota_kg::float8 AS quota_kg,
            used_kg::float8 AS used_kg,
            GREATEST(0, quota_kg - used_kg)::float8 AS remaining_kg
     FROM public.members
     WHERE regexp_replace(regexp_replace(phone, '[^0-9]', '', 'g'), '^62', '0') =
           regexp_replace(regexp_replace($1, '[^0-9]', '', 'g'), '^62', '0')
       AND status = 'active'
       AND used_kg < quota_kg
     ORDER BY created_at DESC
     LIMIT 1`,
    [cleanPhone]
  );

  return rows[0] || null;
}

/**
 * Hitung harga satuan, total pesanan, dan pemakaian kuota member (maks. 60 kg):
 * - Member aktif + Reguler -> gratis hingga sisa kuota (sisanya dihitung normal)
 * - Member aktif + layanan lain -> diskon 20% (selama kuota masih aktif)
 */
export function calculateMemberOrderPricing({
  serviceName = '',
  unitPrice = 0,
  qty = 1,
  isActiveMember = false,
  remainingKg = 0,
}) {
  const numericQty = Number(qty) || 1;
  const baseUnitPrice = Number(unitPrice) || 0;
  const availKg = Math.max(0, Number(remainingKg) || 0);

  if (!isActiveMember || availKg <= 0) {
    return {
      isMemberFree: false,
      memberUsedKg: 0,
      billableQty: numericQty,
      discountPercent: 0,
      finalUnitPrice: baseUnitPrice,
      totalNominal: Math.round(numericQty * baseUnitPrice),
    };
  }

  if (String(serviceName).toLowerCase().includes('reguler')) {
    const coveredKg = Number(Math.min(numericQty, availKg).toFixed(2));
    const billableQty = Number(Math.max(0, numericQty - coveredKg).toFixed(2));
    const isMemberFree = billableQty === 0;
    const totalNominal = Math.round(billableQty * baseUnitPrice);

    return {
      isMemberFree,
      memberUsedKg: coveredKg,
      billableQty,
      discountPercent: isMemberFree ? 100 : 0,
      finalUnitPrice: isMemberFree ? 0 : baseUnitPrice,
      totalNominal,
    };
  }

  const discountedUnitPrice = Math.round(baseUnitPrice * 0.8);
  return {
    isMemberFree: false,
    memberUsedKg: 0,
    billableQty: numericQty,
    discountPercent: 20,
    finalUnitPrice: discountedUnitPrice,
    totalNominal: Math.round(numericQty * discountedUnitPrice),
  };
}

/**
 * Tambah/kurangi pemakaian kuota (deltaKg) dan otomatis nonaktifkan ('expired') bila >= 60 kg.
 */
export async function applyMemberQuotaUsage(queryFn, memberId, deltaKg) {
  if (!memberId || !Number.isFinite(Number(deltaKg)) || Number(deltaKg) === 0) {
    return null;
  }

  const { rows } = await queryFn(
    `UPDATE public.members
     SET used_kg = ROUND(GREATEST(0, LEAST(quota_kg, used_kg + $1)), 2),
         status = CASE
           WHEN GREATEST(0, LEAST(quota_kg, used_kg + $1)) >= quota_kg THEN 'expired'
           WHEN status = 'expired' AND GREATEST(0, LEAST(quota_kg, used_kg + $1)) < quota_kg THEN 'active'
           ELSE status
         END
     WHERE id = $2
     RETURNING id, member_code, name, status,
               quota_kg::float8 AS quota_kg,
               used_kg::float8 AS used_kg,
               GREATEST(0, quota_kg - used_kg)::float8 AS remaining_kg`,
    [Number(deltaKg), memberId]
  );

  return rows[0] || null;
}
