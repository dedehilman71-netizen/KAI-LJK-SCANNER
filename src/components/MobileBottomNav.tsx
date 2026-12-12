import { Camera, FilePlus2, FileSpreadsheet, Home } from 'lucide-react';
import type { AppView } from '../types/ljk';

interface MobileBottomNavProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
  onTriggerExport: () => void;
}

export function MobileBottomNav({
  currentView,
  onNavigate,
  onTriggerExport,
}: MobileBottomNavProps) {
  const tabs: Array<{
    id: string;
    label: string;
    icon: typeof Home;
    activeMatch: AppView[];
    onClick: () => void;
  }> = [
    {
      id: 'home',
      label: 'Menu Utama',
      icon: Home,
      activeMatch: ['home', 'delete_data'],
      onClick: () => onNavigate('home'),
    },
    {
      id: 'template',
      label: 'Konfigurasi',
      icon: FilePlus2,
      activeMatch: [
        'template_menu',
        'scan_elements',
        'template_builder',
        'template_upload',
        'template_scan',
        'answer_key',
      ],
      onClick: () => onNavigate('template_menu'),
    },
    {
      id: 'scan',
      label: 'Scan LJK',
      icon: Camera,
      activeMatch: ['scan_ljk'],
      onClick: () => onNavigate('scan_ljk'),
    },
    {
      id: 'export',
      label: 'Ekspor Hasil',
      icon: FileSpreadsheet,
      activeMatch: ['analytics_export'],
      onClick: onTriggerExport,
    },
  ];

  return (
    <nav
      aria-label="Navigasi Utama Android"
      className="no-print md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200/90 pb-safe px-safe shadow-[0_-2px_10px_rgba(15,23,42,0.04)]"
    >
      <div className="grid grid-cols-4 items-center h-14">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = tab.activeMatch.includes(currentView);
          return (
            <button
              key={tab.id}
              type="button"
              onClick={tab.onClick}
              aria-current={isActive ? 'page' : undefined}
              className={`relative min-h-[44px] h-full flex flex-col items-center justify-center gap-0.5 transition-colors active:scale-[0.96] cursor-pointer ${
                isActive ? 'text-[#0284C7]' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <div
                className={`px-3 py-0.5 rounded-xl flex items-center justify-center transition-colors ${
                  isActive ? 'bg-sky-50' : ''
                }`}
              >
                <Icon className="w-5 h-5" strokeWidth={isActive ? 2.4 : 1.9} />
              </div>
              <span className="text-[10px] font-semibold tracking-tight leading-none whitespace-nowrap">
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
