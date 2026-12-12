import { useState } from 'react';
import { Download, MoreVertical, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { canInstall, hasNativePrompt, isInstalled, isAndroid, isIOS, promptInstall } =
    usePWAInstall();
  const [guideMode, setGuideMode] = useState<'android' | 'ios' | null>(null);

  if (isInstalled || !canInstall) return null;

  const handleClick = async () => {
    if (hasNativePrompt) {
      const outcome = await promptInstall();
      if (outcome === 'unavailable' && isAndroid) {
        setGuideMode('android');
      }
    } else if (isAndroid) {
      setGuideMode('android');
    } else if (isIOS) {
      setGuideMode('ios');
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title="Pasang KAI LJK SCANNER sebagai aplikasi Android offline"
        className="inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-xl bg-sky-50 border border-sky-200 text-xs font-semibold text-[#0284C7] hover:bg-sky-100 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5" />
        <span>{isAndroid ? 'Pasang di Android' : 'Pasang App'}</span>
      </button>

      {guideMode && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 max-w-sm w-full space-y-4 shadow-xl pb-safe">
            <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto sm:hidden -mt-1" />
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-sky-50 text-[#0284C7] flex items-center justify-center shrink-0">
                  <Smartphone className="w-4 h-4" />
                </div>
                <div className="font-bold text-base text-slate-900">
                  {guideMode === 'android'
                    ? 'Pasang Aplikasi di Android'
                    : 'Pasang di Layar Utama iOS'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGuideMode(null)}
                aria-label="Tutup panduan"
                className="min-w-[44px] min-h-[44px] -mr-2 -mt-2 rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {guideMode === 'android' ? (
              <>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Aplikasi ini dapat langsung terpasang di HP Android sebagai aplikasi layar penuh (tanpa perlu Play Store) dan tetap bisa menyimpan data saat offline:
                </p>
                <ol className="text-xs text-slate-700 space-y-2.5 list-decimal pl-4 leading-relaxed">
                  <li>
                    Buka halaman ini menggunakan browser <strong>Google Chrome</strong> di Android.
                  </li>
                  <li>
                    Ketuk ikon menu{' '}
                    <strong className="inline-flex items-center gap-0.5 align-middle">
                      <MoreVertical className="w-3.5 h-3.5 text-[#0284C7]" /> titik tiga
                    </strong>{' '}
                    di pojok kanan atas Chrome.
                  </li>
                  <li>
                    Pilih <strong>Instal aplikasi</strong> atau{' '}
                    <strong>Tambahkan ke layar utama</strong>, lalu ketuk <strong>Instal</strong>.
                  </li>
                </ol>
              </>
            ) : (
              <>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Untuk menggunakan KAI LJK SCANNER secara offline di iPhone atau iPad:
                </p>
                <ol className="text-xs text-slate-700 space-y-2.5 list-decimal pl-4 leading-relaxed">
                  <li>
                    Ketuk ikon{' '}
                    <strong className="inline-flex items-center gap-1">
                      <Share className="w-3.5 h-3.5 text-[#0284C7]" /> Bagikan (Share)
                    </strong>{' '}
                    di bilah Safari.
                  </li>
                  <li>
                    Pilih <strong>Tambah ke Layar Utama (Add to Home Screen)</strong>.
                  </li>
                  <li>Ketuk <strong>Tambah</strong> untuk membuka dalam mode aplikasi offline.</li>
                </ol>
              </>
            )}

            <button
              type="button"
              onClick={() => setGuideMode(null)}
              className="w-full min-h-[46px] rounded-xl bg-[#0284C7] text-white text-xs font-semibold hover:bg-[#0369A1] cursor-pointer"
            >
              Mengerti
            </button>
          </div>
        </div>
      )}
    </>
  );
}
