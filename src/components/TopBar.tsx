import { LogIn, LogOut, User as UserIcon } from 'lucide-react';
import type { User } from 'firebase/auth';

interface TopBarProps {
  user: User | null;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function TopBar({ user, onSignIn, onSignOut }: TopBarProps) {
  return (
    <header className="no-print sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200/80">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-12 md:h-14 flex items-center justify-end gap-3">
        {user ? (
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="inline-flex items-center gap-2 px-3 min-h-[38px] rounded-xl bg-slate-100/80 border border-slate-200/80 text-xs font-medium text-slate-700 min-w-0">
              <UserIcon className="w-3.5 h-3.5 text-[#0284C7] shrink-0" />
              <span className="max-w-[160px] sm:max-w-[260px] truncate">
                {user.displayName || user.email || 'Pengguna'}
              </span>
            </div>

            <button
              type="button"
              onClick={onSignOut}
              title="Keluar dari akun"
              className="inline-flex items-center gap-1.5 px-3.5 min-h-[38px] rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-red-50 hover:text-[#DC2626] hover:border-red-200 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Log Out</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onSignIn}
            className="inline-flex items-center gap-2 px-4 min-h-[38px] rounded-xl bg-[#0284C7] text-white text-xs font-semibold hover:bg-[#0369A1] active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogIn className="w-3.5 h-3.5" />
            Masuk
          </button>
        )}
      </div>
    </header>
  );
}
