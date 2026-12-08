import { ArrowLeft, Home } from 'lucide-react';

interface SubMenuNavButtonsProps {
  onBack: () => void;
  onHome: () => void;
  backLabel?: string;
  homeLabel?: string;
}

export function SubMenuNavButtons({
  onBack,
  onHome,
  backLabel = 'Kembali ke Menu Sebelumnya',
  homeLabel = 'Kembali ke Menu Utama',
}: SubMenuNavButtonsProps) {
  return (
    <div className="flex items-center gap-2 shrink-0">
      <button
        type="button"
        onClick={onBack}
        aria-label={backLabel}
        title={backLabel}
        className="w-11 h-11 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 active:scale-[0.96] transition-all inline-flex items-center justify-center shrink-0 cursor-pointer"
      >
        <ArrowLeft className="w-5 h-5" />
      </button>
      <button
        type="button"
        onClick={onHome}
        aria-label={homeLabel}
        title={homeLabel}
        className="w-11 h-11 rounded-xl border border-sky-200 bg-sky-50/70 text-[#0284C7] hover:bg-sky-100 active:scale-[0.96] transition-all inline-flex items-center justify-center shrink-0 cursor-pointer"
      >
        <Home className="w-5 h-5" />
      </button>
    </div>
  );
}
