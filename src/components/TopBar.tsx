import {
  Cloud,
  CloudOff,
  HardDrive,
  LogIn,
  LogOut,
  RefreshCw,
  User as UserIcon,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { PWAInstallButton } from './PWAInstallButton';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

interface TopBarProps {
  user: User | null;
  isSyncing?: boolean;
  pendingSyncCount?: number;
  onManualSync?: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function TopBar({
  user,
  isSyncing = false,
  pendingSyncCount = 0,
  onManualSync,
  onSignIn,
  onSignOut,
}: TopBarProps) {
  const isOnline = useOnlineStatus();

  return (
    <header className="no-print sticky top-0 z-30 bg-white/92 backdrop-blur-md border-b border-slate-200/80 pt-safe px-safe">
      <div className="max-w-[1280px] mx-auto px-3 sm:px-6 min-h-12 md:min-h-14 py-1 flex items-center justify-end gap-2">
        <PWAInstallButton />

        {user ? (
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            {isOnline ? (
              <button
                type="button"
                onClick={onManualSync}
                disabled={isSyncing}
                title="Sinkronkan data antara perangkat dan cloud"
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 min-h-[40px] rounded-xl border text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-70 ${
                  pendingSyncCount > 0
                    ? 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100/80'
                    : 'bg-emerald-50/80 border-emerald-200 text-[#059669] hover:bg-emerald-100/70'
                }`}
              >
                {isSyncing ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <Cloud className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="hidden sm:inline">
                  {isSyncing
                    ? 'Menyinkronkan...'
                    : pendingSyncCount > 0
                      ? `Sinkron (${pendingSyncCount})`
                      : 'Online · Cloud'}
                </span>
                <span className="sm:hidden">
                  {isSyncing
                    ? 'Sync...'
                    : pendingSyncCount > 0
                      ? `Sync (${pendingSyncCount})`
                      : 'Online'}
                </span>
              </button>
            ) : (
              <div
                title="Mode Offline — Perubahan tersimpan di perangkat dan akan tersinkron saat online"
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 min-h-[40px] rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-800 whitespace-nowrap shrink-0"
              >
                <CloudOff className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Offline{pendingSyncCount > 0 ? ` (${pendingSyncCount})` : ''}
                </span>
              </div>
            )}

            <div className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 min-h-[40px] rounded-xl bg-slate-100/80 border border-slate-200/80 text-xs font-medium text-slate-700 min-w-0">
              <UserIcon className="w-3.5 h-3.5 text-[#0284C7] shrink-0" />
              <span className="max-w-[90px] sm:max-w-[200px] truncate">
                {user.displayName || user.email || 'Pengguna'}
              </span>
            </div>

            <button
              type="button"
              onClick={onSignOut}
              title="Keluar dari akun"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 min-h-[40px] rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-red-50 hover:text-[#DC2626] hover:border-red-200 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Log Out</span>
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2 min-w-0">
            <div className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 min-h-[40px] rounded-xl bg-slate-100/80 border border-slate-200/80 text-xs font-medium text-slate-700 whitespace-nowrap">
              <HardDrive className="w-3.5 h-3.5 text-[#059669] shrink-0" />
              <span className="sm:hidden">Lokal</span>
              <span className="hidden sm:inline">Perangkat Lokal</span>
            </div>

            {isOnline && (
              <button
                type="button"
                onClick={onSignIn}
                title="Masuk akun Google untuk sinkronisasi online antar perangkat"
                className="inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5 text-[#0284C7]" />
                <span>Masuk Cloud</span>
              </button>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
