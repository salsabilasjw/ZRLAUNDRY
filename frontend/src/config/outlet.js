export const OUTLET_CONFIG = {
  whatsappNumber:
    import.meta.env.VITE_OUTLET_WA || '6281234567890',
  phoneDisplay:
    import.meta.env.VITE_OUTLET_PHONE || '+62 812-3456-7890',
  address:
    import.meta.env.VITE_OUTLET_ADDRESS ||
    'Jl. Medan - Banda Aceh, Alue Dua, Kec. Langsa Baro, Kota Langsa, Aceh 24452',
  bankAccounts: [
    import.meta.env.VITE_BANK_1 ||
      'BCA: 1234-5678-90 a.n. ZR-Laundry (ganti di frontend/.env)',
    import.meta.env.VITE_BANK_2 ||
      'Mandiri: 9876-5432-10 a.n. ZR-Laundry (ganti di frontend/.env)',
  ].filter(Boolean),
};
