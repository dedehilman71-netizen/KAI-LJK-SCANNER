import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

interface OfflineIndicatorProps {
  isSignedIn?: boolean;
  pendingSyncCount?: number;
}

export function OfflineIndicator({
  isSignedIn = false,
  pendingSyncCount = 0,
}: OfflineIndicatorProps) {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="no-print fixed bottom-[calc(4.25rem+env(safe-area-inset-bottom,0px))] md:bottom-5 left-4 right-4 sm:left-6 sm:right-auto z-40 max-w-md bg-slate-900/95 text-white border border-slate-700 rounded-2xl px-4 py-3 shadow-lg flex items-center gap-2.5">
      <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
      <span className="text-xs font-medium leading-snug">
        {isSignedIn
          ? pendingSyncCount > 0
            ? `Mode Offline — ${pendingSyncCount} perubahan tersimpan di perangkat & akan tersinkron otomatis saat online.`
            : 'Mode Offline — Perubahan disimpan di perangkat & siap sinkron otomatis saat online.'
          : 'Mode Offline — Aplikasi tetap berjalan dengan database lokal di perangkat Anda.'}
      </span>
    </div>
  );
}
