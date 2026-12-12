export default function ReceiptModal({ receiptData, onClose }) {
  if (!receiptData) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="receipt-print-area w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
        <div className="text-center">
          <h2 className="text-xl font-bold text-slate-900">
            ZR LAUNDRY
          </h2>
          <p className="text-sm text-slate-500">
            Struk Pembayaran
          </p>
        </div>

        <div className="my-5 border-t border-dashed border-slate-300" />

        <div className="space-y-2 text-sm">
          <div className="flex justify-between gap-3">
            <span className="text-slate-500">No. Resi</span>
            <span className="font-semibold">{receiptData.orderId}</span>
          </div>

          <div className="flex justify-between gap-3">
            <span className="text-slate-500">Tanggal</span>
            <span>{receiptData.tanggal}</span>
          </div>

          <div className="flex justify-between gap-3">
            <span className="text-slate-500">Pelanggan</span>
            <span>{receiptData.nama}</span>
          </div>

          <div className="flex justify-between gap-3">
            <span className="text-slate-500">No. HP</span>
            <span>{receiptData.noHp}</span>
          </div>

          <div className="flex justify-between gap-3">
            <span className="text-slate-500">Layanan</span>
            <span className="text-right">{receiptData.layanan}</span>
          </div>

          <div className="flex justify-between gap-3">
            <span className="text-slate-500">Berat / Qty</span>
            <span>{receiptData.berat}</span>
          </div>

          <div className="flex justify-between gap-3">
            <span className="text-slate-500">Pembayaran</span>
            <span>{receiptData.metode}</span>
          </div>

          {receiptData.catatan && (
            <div className="pt-1 text-xs text-slate-500">
              <span className="font-semibold">Catatan:</span>{' '}
              {receiptData.catatan}
            </div>
          )}
        </div>

        <div className="my-5 border-t border-dashed border-slate-300" />

        <div className="flex justify-between text-lg font-bold">
          <span>Total</span>
          <span>
            {receiptData.isMemberFree
              ? 'Rp 0 (Member)'
              : `Rp ${Number(receiptData.total).toLocaleString('id-ID')}`}
          </span>
        </div>

        <p className="mt-4 text-center text-xs text-slate-500">
          Terima kasih telah menggunakan ZR Laundry!
        </p>

        <div className="no-print mt-6 flex gap-2">
          <button
            onClick={() => window.print()}
            className="flex-1 rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white"
          >
            Cetak
          </button>

          <button
            onClick={onClose}
            className="flex-1 rounded-xl bg-slate-100 px-4 py-2 text-sm font-bold text-slate-700"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
