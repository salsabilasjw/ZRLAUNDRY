import { useEffect, useRef, useState } from 'react';
import { publicApi } from '../services/api';
import { OUTLET_CONFIG } from '../config/outlet';

function getFallbackReply(text) {
  const lower = text.toLowerCase();
  if (lower.includes('harga') || lower.includes('tarif') || lower.includes('hitung')) {
    return 'Tarif kami mulai dari Rp 8.000/Kg untuk Cuci Kiloan Reguler, Rp 10.000/Kg untuk Express (1 Hari), dan Rp 15.000/Kg untuk Express (Pagi/Sore).';
  }
  if (lower.includes('member')) {
    return 'Paket Member Kuota 60 Kg Rp 150.000 (gratis Cuci Kiloan Reguler hingga 60 kg + diskon 20% layanan lain; otomatis nonaktif bila 60 kg habis). Daftar di Portal Pembayaran & Pesanan!';
  }
  if (lower.includes('resi') || lower.includes('lacak')) {
    return 'Ketik nomor resi Anda (mis. ZRL-1234) atau cek melalui kotak "Lacak Cucian" di halaman utama.';
  }
  if (lower.includes('alamat') || lower.includes('wa') || lower.includes('lokasi')) {
    return `Alamat: ${OUTLET_CONFIG.address}. WhatsApp: ${OUTLET_CONFIG.phoneDisplay}.`;
  }
  return 'Terima kasih pertanyaannya! Silakan isi formulir pesanan di portal atau hubungi admin WhatsApp kami.';
}

export default function Chatbox({ isOpen, setIsOpen }) {
  const [chatInput, setChatInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [messages, setMessages] = useState([
    {
      sender: 'ai',
      text: 'Halo! Saya Asisten Otomatis ZR-Laundry 😊 Anda bisa langsung ketik kode resi (ZRL-xxxx), nomor WA member (08xxx), atau hitung biaya (mis. "kiloan 3 kg").',
    },
  ]);

  const messagesEndRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isSending, isOpen]);

  const sendToAssistant = async (text) => {
    setMessages((prev) => [...prev, { sender: 'user', text }]);
    setIsSending(true);
    try {
      const res = await publicApi.sendChatMessage(text);
      setMessages((prev) => [
        ...prev,
        { sender: 'ai', text: res.reply || getFallbackReply(text) },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { sender: 'ai', text: getFallbackReply(text) },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!chatInput.trim() || isSending) return;

    const userMsg = chatInput.trim();
    setChatInput('');
    await sendToAssistant(userMsg);
  };

  const handleQuickReply = async (text) => {
    if (isSending) return;
    await sendToAssistant(text);
  };

  return (
    <div className="fixed bottom-6 right-6 z-50">
      {!isOpen ? (
        <button
          onClick={() => setIsOpen(true)}
          className="bg-blue-600 hover:bg-blue-700 text-white p-4 rounded-full shadow-2xl transition flex items-center justify-center text-xl relative"
        >
          🤖
          <span className="absolute -top-2 -right-2 bg-red-500 text-white text-[10px] font-bold w-5 h-5 rounded-full flex items-center justify-center shadow">
            1
          </span>
        </button>
      ) : (
        <div className="bg-white w-80 sm:w-96 rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col">
          <div className="bg-blue-600 text-white p-4 flex justify-between items-center">
            <div className="flex items-center gap-3">
              <div className="bg-white/20 p-2 rounded-xl text-lg">🤖</div>
              <div>
                <h4 className="font-bold text-sm leading-tight">
                  Asisten Otomatis ZR-Laundry
                </h4>
                <p className="text-[10px] text-blue-100">
                  Cek harga, hitung kiloan, resi & member otomatis
                </p>
              </div>
            </div>
            <button
              onClick={() => setIsOpen(false)}
              className="text-white hover:bg-blue-700 w-8 h-8 rounded-full flex items-center justify-center font-bold text-sm transition"
            >
              ✕
            </button>
          </div>

          <div className="p-4 h-72 overflow-y-auto space-y-3 bg-slate-50 text-xs">
            {messages.map((msg, index) => (
              <div
                key={index}
                className={`flex gap-2 ${
                  msg.sender === 'user' ? 'justify-end' : 'justify-start'
                }`}
              >
                {msg.sender === 'ai' && (
                  <div className="bg-blue-100 text-blue-700 font-bold w-6 h-6 rounded-full flex items-center justify-center shrink-0 text-[10px]">
                    AI
                  </div>
                )}
                <div
                  className={`p-3 rounded-2xl max-w-[80%] leading-relaxed ${
                    msg.sender === 'user'
                      ? 'bg-blue-600 text-white rounded-br-none'
                      : 'bg-white text-slate-700 border border-slate-200 rounded-bl-none shadow-sm'
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            ))}

            {isSending && (
              <div className="flex gap-2 justify-start">
                <div className="bg-blue-100 text-blue-700 font-bold w-6 h-6 rounded-full flex items-center justify-center shrink-0 text-[10px]">
                  AI
                </div>
                <div className="p-3 rounded-2xl bg-white text-slate-400 italic border border-slate-200 rounded-bl-none shadow-sm">
                  Sedang memeriksa...
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          <div className="p-2.5 bg-white border-t border-slate-100 flex gap-1.5 overflow-x-auto text-[11px]">
            <button
              onClick={() => handleQuickReply('💰 Daftar Harga')}
              className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-1.5 rounded-full shrink-0 font-medium transition"
            >
              💰 Daftar Harga
            </button>
            <button
              onClick={() => handleQuickReply('⚖️ Hitung kiloan 3 kg')}
              className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-1.5 rounded-full shrink-0 font-medium transition"
            >
              ⚖️ Hitung 3 Kg
            </button>
            <button
              onClick={() => handleQuickReply('👑 Info Member')}
              className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-1.5 rounded-full shrink-0 font-medium transition"
            >
              👑 Info Member
            </button>
            <button
              onClick={() => handleQuickReply('🔍 Cara Cek Resi')}
              className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-1.5 rounded-full shrink-0 font-medium transition"
            >
              🔍 Cek Resi
            </button>
            <button
              onClick={() => handleQuickReply('📍 Alamat & WA')}
              className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-1.5 rounded-full shrink-0 font-medium transition"
            >
              📍 Alamat & WA
            </button>
          </div>

          <form
            onSubmit={handleSendMessage}
            className="p-3 bg-white border-t border-slate-200 flex gap-2"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Ketik pertanyaan / ZRL-xxxx / 08xxx..."
              className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-blue-500"
            />
            <button
              type="submit"
              disabled={isSending}
              className="bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white px-4 py-2.5 rounded-xl font-bold text-xs transition shadow"
            >
              Kirim
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
