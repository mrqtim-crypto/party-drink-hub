import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { X, Copy, Check } from 'lucide-react';

export default function QrModal({ roomCode, onClose }) {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [shareUrl, setShareUrl] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const base = `${window.location.origin}${window.location.pathname}`;
    const url = `${base}?room=${roomCode}`;
    setShareUrl(url);

    QRCode.toDataURL(url, {
      width: 320,
      margin: 2,
      color: {
        dark: '#0b0914',
        light: '#ffffff',
      },
    })
      .then((dataUrl) => setQrDataUrl(dataUrl))
      .catch(() => {});
  }, [roomCode]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-3xl bg-[#161229] border border-fuchsia-500/40 p-6 text-center shadow-2xl relative"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="absolute right-4 top-4 rounded-full bg-white/10 p-2 text-white/70 active:scale-95"
          aria-label="關閉"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="text-sm font-medium text-fuchsia-300 tracking-wider uppercase mb-1">
          掃碼秒進《誰是臥底》
        </div>
        <div className="text-4xl font-black tracking-[0.22em] text-white mb-4">
          {roomCode}
        </div>

        <div className="mx-auto w-60 h-60 rounded-2xl bg-white p-3 flex items-center justify-center shadow-lg mb-4">
          {qrDataUrl ? (
            <img src={qrDataUrl} alt="房間 QR Code" className="w-full h-full object-contain" />
          ) : (
            <div className="text-slate-500 text-sm">產生 QR Code 中...</div>
          )}
        </div>

        <div className="text-xs text-white/60 break-all bg-black/30 rounded-xl px-3 py-2 mb-4">
          {shareUrl}
        </div>

        <button
          onClick={handleCopy}
          className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-fuchsia-600 to-violet-600 font-bold text-white flex items-center justify-center gap-2 active:scale-95 transition"
        >
          {copied ? <Check className="w-5 h-5" /> : <Copy className="w-5 h-5" />}
          {copied ? '已複製邀請連結！' : '複製房間連結'}
        </button>
      </div>
    </div>
  );
}
