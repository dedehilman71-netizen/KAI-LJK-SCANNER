import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { canInstall, hasNativePrompt, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [showIosGuide, setShowIosGuide] = useState(false);

  if (isInstalled || !canInstall) return null;

  const handleClick = async () => {
    if (hasNativePrompt) {
      await promptInstall();
    } else if (isIOS) {
      setShowIosGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title="Pasang KAI LJK SCANNER sebagai aplikasi offline di perangkat"
        className="inline-flex items-center gap-1.5 px-3 min-h-[38px] rounded-xl bg-sky-50 border border-sky-200 text-xs font-semibold text-[#0284C7] hover:bg-sky-100 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5" />
        <span>Pasang App</span>
      </button>

      {showIosGuide && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 max-w-sm w-full space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="font-bold text-base text-slate-900">
                Pasang di Layar Utama iOS
              </div>
              <button
                type="button"
                onClick={() => setShowIosGuide(false)}
                aria-label="Tutup panduan"
                className="w-8 h-8 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Untuk menggunakan KAI LJK SCANNER secara offline di iPhone atau iPad:
            </p>
            <ol className="text-xs text-slate-700 space-y-2 list-decimal pl-4">
              <li>
                Ketuk ikon <strong className="inline-flex items-center gap-1"><Share className="w-3.5 h-3.5 text-[#0284C7]" /> Bagikan (Share)</strong> di bilah Safari.
              </li>
              <li>
                Pilih <strong>Tambah ke Layar Utama (Add to Home Screen)</strong>.
              </li>
              <li>Ketuk <strong>Tambah</strong> untuk membuka dalam mode aplikasi offline.</li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIosGuide(false)}
              className="w-full min-h-[42px] rounded-xl bg-[#0284C7] text-white text-xs font-semibold hover:bg-[#0369A1] cursor-pointer"
            >
              Mengerti
            </button>
          </div>
        </div>
      )}
    </>
  );
}
