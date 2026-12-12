import { isDbConfigured, query } from '../config/db.js';

const OUTLET_ADDRESS =
  process.env.OUTLET_ADDRESS ||
  'Jl. Medan - Banda Aceh, Alue Dua, Kec. Langsa Baro, Kota Langsa, Aceh 24452';
const OUTLET_PHONE = process.env.OUTLET_PHONE || '+62 812-3456-7890';
const OUTLET_INFO = `Alamat ZR Laundry: ${OUTLET_ADDRESS}. WhatsApp Admin: ${OUTLET_PHONE}.`;

async function askGeminiWithContext(userMessage, contextText) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Kamu adalah Asisten CS AI ramah untuk ZR Laundry (bahasa Indonesia, singkat, jelas, maksimal 3-4 kalimat). Gunakan HANYA fakta dari konteks di bawah ini.\n\nKONTEKS DATABASE:\n${contextText}\n\nPERTANYAAN PELANGGAN:\n${userMessage}`,
                },
              ],
            },
          ],
        }),
      }
    );

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      console.warn('[Gemini API Error]', response.status, errBody);
      return null;
    }
    const data = await response.json();
    const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    return reply || null;
  } catch (err) {
    console.warn('[Gemini API Exception]', err.message);
    return null;
  }
}

/**
 * POST /api/chat
 * Asisten otomatis ZR Laundry: cek resi, cek member via WA, hitung tarif dari DB, & opsional Gemini AI.
 */
export async function handleChatMessage(req, res, next) {
  try {
    const message = req.body?.message;
    if (typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Pesan tidak boleh kosong.',
      });
    }

    const trimmed = message.trim();
    const lower = trimmed.toLowerCase();

    let services = [];
    let matchedOrder = null;
    let matchedMember = null;

    if (isDbConfigured) {
      const { rows: serviceRows } = await query(
        `SELECT id, title, category, unit, price, is_member_included
         FROM public.services
         WHERE is_active = TRUE
         ORDER BY sort_order ASC`
      );
      services = serviceRows;

      // Cek jika ada nomor resi di pesan
      const receiptMatch = message.match(/\b(ZRL|LND)-\d+\b/i);
      if (receiptMatch) {
        const code = receiptMatch[0].toUpperCase();
        const { rows: orderRows } = await query(
          `SELECT receipt_code, service_name, qty, total_nominal, status, payment_status, order_date
           FROM public.orders
           WHERE UPPER(TRIM(receipt_code)) = $1
           LIMIT 1`,
          [code]
        );
        matchedOrder = { code, data: orderRows[0] || null };
      }

      // Cek jika ada nomor HP/WhatsApp di pesan (08xxx, +628xxx, atau pakai tanda '-' / spasi)
      const phoneMatch = message.match(/(?:\+?62|0)[\s-]*8[\d\s-]{7,16}/);
      if (phoneMatch) {
        const digitsOnly = phoneMatch[0].replace(/[^0-9]/g, '');
        const normalizedPhone = digitsOnly.startsWith('62')
          ? `0${digitsOnly.slice(2)}`
          : digitsOnly;
        const { rows: memberRows } = await query(
          `SELECT member_code, name, status,
                  quota_kg::float8 AS quota_kg,
                  used_kg::float8 AS used_kg,
                  GREATEST(0, quota_kg - used_kg)::float8 AS remaining_kg
           FROM public.members
           WHERE regexp_replace(
                   regexp_replace(phone, '[^0-9]', '', 'g'),
                   '^62',
                   '0'
                 ) = $1
           ORDER BY created_at DESC
           LIMIT 1`,
          [normalizedPhone]
        );
        matchedMember = { phone: phoneMatch[0].trim(), data: memberRows[0] || null };
      }
    }

    // Jika ada GEMINI_API_KEY, biarkan Gemini menjawab secara natural dengan data live DB
    if (process.env.GEMINI_API_KEY) {
      const servicesText = services
        .map(
          (s) =>
            `- ${s.title}: Rp ${Number(s.price).toLocaleString('id-ID')} ${s.unit}${s.is_member_included ? ' (termasuk kiloan)' : ''}`
        )
        .join('\n');

      const contextParts = [
        `Daftar Layanan:\n${servicesText || 'Belum tersedia'}`,
        `Paket Member: Rp 150.000 untuk kuota maksimal 60 kg (gratis Cuci Kiloan Reguler hingga 60 kg + diskon 20% layanan lain selama kuota masih aktif; otomatis nonaktif bila 60 kg habis).`,
        `Menu Angka Cepat (jika pelanggan hanya mengetik angka): 1 = Cek tarif & hitung biaya, 2 = Lacak resi (minta kode ZRL-xxxx), 3 = Cek/info member (minta no WA 08xxx), 4 = Alamat & WA outlet.`,
        OUTLET_INFO,
      ];

      if (matchedOrder) {
        contextParts.push(
          matchedOrder.data
            ? `Hasil Cek Resi ${matchedOrder.code}: ${matchedOrder.data.service_name}, Qty ${matchedOrder.data.qty}, Total Rp ${Number(matchedOrder.data.total_nominal).toLocaleString('id-ID')}, Status ${matchedOrder.data.status}, Pembayaran ${matchedOrder.data.payment_status}.`
            : `Hasil Cek Resi ${matchedOrder.code}: tidak ditemukan.`
        );
      }

      if (matchedMember) {
        contextParts.push(
          matchedMember.data
            ? `Hasil Cek Member ${matchedMember.phone}: ${matchedMember.data.name}, Kode ${matchedMember.data.member_code}, Status ${matchedMember.data.status}, Terpakai ${matchedMember.data.used_kg} kg dari ${matchedMember.data.quota_kg} kg (Sisa ${matchedMember.data.remaining_kg} kg).`
            : `Hasil Cek Member ${matchedMember.phone}: belum terdaftar sebagai member.`
        );
      }

      const aiReply = await askGeminiWithContext(
        message,
        contextParts.join('\n\n')
      );
      if (aiReply) {
        return res.json({ success: true, reply: aiReply, mode: 'gemini' });
      }
    }

    // ==================== SMART AUTO-REPLY BERBASIS DATABASE ====================

    // 0. Menu angka cepat (1, 2, 3, 4)
    if (trimmed === '1') {
      if (services.length > 0) {
        const summary = services
          .slice(0, 6)
          .map(
            (s) =>
              `${s.title} (Rp ${Number(s.price).toLocaleString('id-ID')}${s.unit})`
          )
          .join(', ');

        return res.json({
          success: true,
          reply: `Tarif layanan kami: ${summary}, dan lainnya. Ketik nama layanan + berat (mis. "kiloan 3 kg") untuk hitung otomatis!`,
        });
      }
      return res.json({
        success: true,
        reply:
          'Tarif kami mulai dari Cuci Kiloan Reguler Rp 8.000/Kg, Express 1 Hari Rp 10.000/Kg, Express Pagi/Sore Rp 15.000/Kg. Ketik nama layanan + berat (mis. "kiloan 3 kg") untuk hitung otomatis!',
      });
    }

    if (trimmed === '2') {
      return res.json({
        success: true,
        reply:
          'Silakan ketik nomor resi Anda langsung di sini (contoh: ZRL-1234) agar saya cek status cuciannya sekarang!',
      });
    }

    if (trimmed === '3') {
      return res.json({
        success: true,
        reply:
          'Paket Member Kuota 60 Kg Rp 150.000 (gratis Cuci Kiloan Reguler hingga 60 kg + diskon 20% layanan lain selama kuota aktif). Untuk cek sisa kuota member Anda, ketik langsung nomor WhatsApp Anda (contoh: 081234567890) di sini!',
      });
    }

    if (trimmed === '4') {
      return res.json({
        success: true,
        reply: OUTLET_INFO,
      });
    }

    // 1. Jawaban otomatis cek resi
    if (matchedOrder) {
      if (!matchedOrder.data) {
        return res.json({
          success: true,
          reply: `Nomor resi ${matchedOrder.code} belum ditemukan. Pastikan penulisannya benar ya (contoh: ZRL-1234).`,
        });
      }
      const o = matchedOrder.data;
      return res.json({
        success: true,
        reply: `Resi ${o.receipt_code} (${o.service_name}, Qty ${o.qty}) → Status: ${o.status} | Pembayaran: ${o.payment_status} | Total: Rp ${Number(o.total_nominal).toLocaleString('id-ID')}.`,
      });
    }

    // 2. Jawaban otomatis cek status member via nomor WA
    if (matchedMember) {
      if (!matchedMember.data) {
        return res.json({
          success: true,
          reply: `Nomor ${matchedMember.phone} belum terdaftar sebagai Member. Anda bisa daftar paket kuota 60 kg (Rp 150.000) di Portal Pembayaran & Pesanan.`,
        });
      }
      const m = matchedMember.data;
      if (m.status === 'active' && Number(m.remaining_kg) > 0) {
        return res.json({
          success: true,
          reply: `Member ${m.name} (${m.member_code}) berstatus AKTIF! Sisa kuota: ${m.remaining_kg} kg (terpakai ${m.used_kg}/${m.quota_kg} kg). Masukkan nomor WA ini saat memesan Cuci Kiloan Reguler!`,
        });
      }
      if (m.status === 'expired' || Number(m.remaining_kg) <= 0) {
        return res.json({
          success: true,
          reply: `Kuota 60 kg milik ${m.name} (${m.member_code}) sudah HABIS dan member otomatis nonaktif. Silakan daftar langganan member baru (Rp 150.000) di Portal Pelanggan!`,
        });
      }
      return res.json({
        success: true,
        reply: `Member ${m.name} (${m.member_code}) saat ini berstatus "${m.status}". Silakan hubungi kasir atau admin untuk verifikasi aktivasi.`,
      });
    }

    // 3. Hitung estimasi atau cari layanan spesifik (mis. "3 kg kiloan", "harga sepatu", "boneka")
    const serviceKeywords = [
      { key: 'reguler', match: 'reguler' },
      { key: '1 hari', match: '1 hari' },
      { key: 'sameday', match: 'pagi/sore' },
      { key: 'pagi', match: 'pagi/sore' },
      { key: 'express', match: 'express' },
      { key: 'kilat', match: 'express' },
      { key: 'sprei', match: 'sprei' },
      { key: 'bed cover', match: 'bed cover' },
      { key: 'bedcover', match: 'bed cover' },
      { key: 'gaun', match: 'gaun' },
      { key: 'setelan', match: 'setelan' },
      { key: 'jas', match: 'jas' },
      { key: 'sepatu', match: 'sepatu' },
      { key: 'tas', match: 'tas' },
      { key: 'gorden', match: 'gorden' },
      { key: 'boneka', match: 'boneka' },
      { key: 'kiloan', match: 'kiloan' },
    ];

    const matchedKeyword = serviceKeywords.find((item) =>
      lower.includes(item.key)
    );
    const cleanedForQty = message.replace(/\b[12]\s*hari\b/gi, ' ');
    const qtyMatch = cleanedForQty.match(
      /(\d+(?:[.,]\d+)?)\s*(kg|kilo|pcs|pasang)?/i
    );

    if (matchedKeyword && services.length > 0) {
      const foundServices = services.filter((s) =>
        s.title.toLowerCase().includes(matchedKeyword.match)
      );

      if (foundServices.length > 0) {
        const first = foundServices[0];
        if (qtyMatch) {
          const parsedQty = parseFloat(qtyMatch[1].replace(',', '.'));
          if (Number.isFinite(parsedQty) && parsedQty > 0) {
            const total = Math.round(parsedQty * Number(first.price));
            return res.json({
              success: true,
              reply: `Estimasi ${first.title} untuk ${parsedQty} ${first.unit.replace('/', '').trim()}: Rp ${total.toLocaleString('id-ID')} (tarif Rp ${Number(first.price).toLocaleString('id-ID')} ${first.unit}). Berat akhir ditimbang ulang di outlet ya!`,
            });
          }
        }

        const listText = foundServices
          .map(
            (s) =>
              `${s.title}: Rp ${Number(s.price).toLocaleString('id-ID')} ${s.unit}`
          )
          .join(' • ');

        return res.json({
          success: true,
          reply: `${listText}. Untuk pemesanan, langsung pilih layanan & perkiraan berat di Portal Pelanggan!`,
        });
      }
    }

    // 4. Tanya daftar harga umum
    if (
      lower.includes('harga') ||
      lower.includes('tarif') ||
      lower.includes('biaya') ||
      lower.includes('daftar') ||
      lower.includes('layanan')
    ) {
      if (services.length > 0) {
        const summary = services
          .slice(0, 6)
          .map(
            (s) =>
              `${s.title} (Rp ${Number(s.price).toLocaleString('id-ID')}${s.unit})`
          )
          .join(', ');

        return res.json({
          success: true,
          reply: `Tarif layanan kami: ${summary}, dan lainnya. Ketik nama layanan + jumlah (mis. "kiloan 3 kg") untuk hitung otomatis!`,
        });
      }
    }

    // 5. Tanya member
    if (lower.includes('member') || lower.includes('langganan') || lower.includes('gratis')) {
      return res.json({
        success: true,
        reply:
          'Paket Member Kuota 60 Kg Rp 150.000 (gratis Cuci Kiloan Reguler hingga 60 kg + diskon 20% layanan lain; otomatis nonaktif bila kuota 60 kg habis). Untuk cek sisa kuota Anda, ketik nomor WhatsApp Anda (contoh: 081234567890) di sini!',
      });
    }

    // 6. Tanya resi / lacak tanpa kode
    if (lower.includes('resi') || lower.includes('lacak') || lower.includes('status')) {
      return res.json({
        success: true,
        reply:
          'Ketik langsung nomor resi Anda di chat ini (contoh: ZRL-1234) atau gunakan kotak "Lacak Cucian" untuk melihat status cucian real-time!',
      });
    }

    // 7. Tanya alamat, lokasi, kontak, atau jam buka
    if (
      lower.includes('alamat') ||
      lower.includes('lokasi') ||
      lower.includes('dimana') ||
      lower.includes('di mana') ||
      lower.includes('kontak') ||
      lower.includes('wa') ||
      lower.includes('whatsapp') ||
      lower.includes('buka')
    ) {
      return res.json({
        success: true,
        reply: OUTLET_INFO,
      });
    }

    // 8. Sapaan
    if (
      lower.includes('halo') ||
      lower.includes('hai') ||
      lower.includes('hi') ||
      lower.includes('pagi') ||
      lower.includes('siang') ||
      lower.includes('sore') ||
      lower.includes('malam')
    ) {
      return res.json({
        success: true,
        reply:
          'Halo! Saya bisa bantu cek harga, hitung estimasi cucian (ketik mis. "kiloan 3 kg"), cek status resi (ketik ZRL-xxxx), atau cek status member (ketik no WA 08xxx). Mau dibantu yang mana?',
      });
    }

    return res.json({
      success: true,
      reply:
        'Saya bisa bantu otomatis untuk: 1) Cek tarif & hitung biaya (mis. "kiloan 3 kg"), 2) Lacak resi (ketik kode ZRL-xxxx), 3) Cek member (ketik 08xxx), atau 4) Alamat & WA outlet. Silakan ketik salah satunya!',
    });
  } catch (err) {
    next(err);
  }
}
