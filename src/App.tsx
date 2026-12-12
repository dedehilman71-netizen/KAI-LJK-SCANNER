import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { CheckCircle2, Loader2, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { auth, logoutUser, signInWithGoogle } from './firebase';
import {
  createTemplate,
  deleteDataPermanently,
  listScanResults,
  listTemplates,
  LOCAL_DEVICE_OWNER_ID,
  updateTemplateAnswerKey,
  updateTemplateLayoutBlocks,
} from './services/localDbService';
import {
  getPendingSyncCount,
  pushDeleteIfOnline,
  pushScanIfOnline,
  pushTemplateIfOnline,
  subscribeSyncQueue,
  syncAllWithCloud,
} from './services/syncService';
import {
  applyTemplateConfigMeta,
  DEFAULT_SCAN_ELEMENTS,
  getTemplateConfigMeta,
  normalizeScanElementList,
  type AnswerKeyItem,
  type AppView,
  type LjkTemplate,
  type QuestionNumberingMode,
  type ScanElementKey,
  type ScanResult,
} from './types/ljk';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TopBar } from './components/TopBar';
import { MobileBottomNav } from './components/MobileBottomNav';
import { OfflineIndicator } from './components/OfflineIndicator';
import { MainMenu } from './components/MainMenu';
import { TemplateMenu } from './components/TemplateMenu';
import { ScanElementsEditor } from './components/ScanElementsEditor';
import { TemplateBuilder } from './components/TemplateBuilder';
import { TemplateUpload } from './components/TemplateUpload';
import { TemplateCameraScan } from './components/TemplateCameraScan';
import { AnswerKeyEditor } from './components/AnswerKeyEditor';
import { LjkScannerView } from './components/LjkScannerView';
import { AnalyticsExportView } from './components/AnalyticsExportView';
import { DeleteDataView } from './components/DeleteDataView';

const LS_SCAN_ELEMENTS_KEY = 'kai_ljk_default_scan_elements_v1';

function LjkStudioApp() {
  const [user, setUser] = useState<User | null>(null);
  const [currentView, setCurrentView] = useState<AppView>('home');
  const [viewHistory, setViewHistory] = useState<AppView[]>([]);
  const [templates, setTemplates] = useState<LjkTemplate[]>([]);
  const [scans, setScans] = useState<ScanResult[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [pendingSyncCount, setPendingSyncCount] = useState(() => getPendingSyncCount());

  const [activeTemplateId, setActiveTemplateId] = useState<string | null>(null);
  const [editingKeyTemplate, setEditingKeyTemplate] = useState<LjkTemplate | null>(null);
  const [editorSessionKey, setEditorSessionKey] = useState(0);
  const [scanElements, setScanElements] = useState<ScanElementKey[]>(() => {
    try {
      const raw = localStorage.getItem(LS_SCAN_ELEMENTS_KEY);
      if (raw) {
        const parsed = normalizeScanElementList(JSON.parse(raw));
        if (parsed.length > 0) return parsed;
      }
    } catch {
      // Ignore storage read errors
    }
    return DEFAULT_SCAN_ELEMENTS;
  });
  const [autoExportOnOpen, setAutoExportOnOpen] = useState(false);
  const [globalSaveToast, setGlobalSaveToast] = useState<string | null>(null);
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);

  const ownerId = user?.uid || LOCAL_DEVICE_OWNER_ID;

  useEffect(() => {
    if (!globalSaveToast) return;
    const timer = window.setTimeout(() => setGlobalSaveToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [globalSaveToast]);

  useEffect(() => {
    return subscribeSyncQueue((state) => {
      setPendingSyncCount(getPendingSyncCount(state));
    });
  }, []);

  const refreshLocalDataSilently = useCallback(async () => {
    const [tplList, scanList] = await Promise.all([
      listTemplates(),
      listScanResults(),
    ]);
    setTemplates(tplList);
    setScans(scanList);
    setActiveTemplateId((prev) => {
      if (prev && tplList.some((t) => t.id === prev)) return prev;
      return tplList[0]?.id || null;
    });
  }, []);

  const loadLocalDeviceData = useCallback(async () => {
    setLoadingData(true);
    try {
      await refreshLocalDataSilently();
    } finally {
      setLoadingData(false);
    }
  }, [refreshLocalDataSilently]);

  useEffect(() => {
    loadLocalDeviceData();
  }, [loadLocalDeviceData]);

  const runCloudSync = useCallback(
    async (targetUser: User | null, notifyUser = false) => {
      if (!targetUser || !targetUser.emailVerified) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        if (notifyUser) {
          setGlobalSaveToast('Perangkat sedang offline. Perubahan akan tersinkron otomatis saat online.');
        }
        return;
      }
      setIsSyncing(true);
      try {
        const result = await syncAllWithCloud(targetUser);
        if (result.changedLocal) {
          await refreshLocalDataSilently();
        }
        if (notifyUser) {
          if (result.error) {
            setGlobalSaveToast(result.error);
          } else if (result.pushed > 0 || result.pulled > 0) {
            setGlobalSaveToast(
              `Sinkronisasi selesai (${result.pushed} dikirim, ${result.pulled} diterima).`
            );
          } else {
            setGlobalSaveToast('Semua data perangkat & cloud sudah sinkron.');
          }
        }
      } finally {
        setIsSyncing(false);
      }
    },
    [refreshLocalDataSilently]
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        void runCloudSync(firebaseUser, false);
      }
    });
    return unsubscribe;
  }, [runCloudSync]);

  // Automatically flush pending offline writes & pull cloud updates whenever connection returns
  useEffect(() => {
    if (!user) return;
    const handleOnline = () => {
      void runCloudSync(user, false);
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [user, runCloudSync]);

  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
    } catch (err) {
      setGlobalSaveToast(
        err instanceof Error ? err.message : 'Gagal masuk dengan akun Google.'
      );
    }
  };

  const handleSignOut = async () => {
    await logoutUser();
    setCurrentView('home');
  };

  const activeTemplate =
    templates.find((t) => t.id === activeTemplateId) || templates[0] || null;

  useEffect(() => {
    if (!activeTemplate) return;
    const meta = getTemplateConfigMeta(activeTemplate);
    setScanElements(meta.scanElements);
  }, [activeTemplate]);

  const handleSaveScanElements = async (nextElements: ScanElementKey[]) => {
    const normalized = normalizeScanElementList(nextElements);
    const finalElements = normalized.length > 0 ? normalized : [...DEFAULT_SCAN_ELEMENTS];
    setScanElements(finalElements);
    try {
      localStorage.setItem(LS_SCAN_ELEMENTS_KEY, JSON.stringify(finalElements));
    } catch {
      // Ignore storage write errors
    }
    if (!activeTemplate) {
      setGlobalSaveToast('Elemen scan berhasil disimpan di perangkat!');
      return;
    }
    const nextBlocks = applyTemplateConfigMeta(activeTemplate.layoutBlocks, {
      scanElements: finalElements,
    });
    await updateTemplateLayoutBlocks(activeTemplate.id, nextBlocks);
    const updatedTpl: LjkTemplate = {
      ...activeTemplate,
      layoutBlocks: nextBlocks,
      updatedAt: new Date(),
    };
    setTemplates((prev) =>
      prev.map((t) => (t.id === activeTemplate.id ? updatedTpl : t))
    );
    void pushTemplateIfOnline(user, updatedTpl);
    setGlobalSaveToast(
      user && navigator.onLine
        ? 'Elemen scan diperbarui & disinkronkan!'
        : 'Elemen scan berhasil diperbarui!'
    );
  };

  // Android virtual keyboard detection so fixed bottom nav does not cover active form inputs
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const vv = window.visualViewport;
    let baseHeight = window.innerHeight;

    const checkKeyboard = () => {
      const currentHeight = vv ? vv.height : window.innerHeight;
      if (currentHeight > baseHeight) {
        baseHeight = currentHeight;
      }
      const heightRatio = currentHeight / Math.max(1, baseHeight);
      const activeEl = document.activeElement;
      const isTextField =
        activeEl instanceof HTMLInputElement ||
        activeEl instanceof HTMLTextAreaElement ||
        activeEl instanceof HTMLSelectElement;
      const isInputFocused =
        isTextField &&
        !(
          activeEl instanceof HTMLInputElement &&
          (activeEl.type === 'checkbox' || activeEl.type === 'radio' || activeEl.type === 'file')
        );
      setIsKeyboardOpen(window.innerWidth < 768 && (heightRatio < 0.78 || isInputFocused));
    };

    const handleFocusChange = () => {
      window.setTimeout(checkKeyboard, 80);
    };

    vv?.addEventListener('resize', checkKeyboard);
    window.addEventListener('resize', checkKeyboard);
    document.addEventListener('focusin', handleFocusChange);
    document.addEventListener('focusout', handleFocusChange);

    return () => {
      vv?.removeEventListener('resize', checkKeyboard);
      window.removeEventListener('resize', checkKeyboard);
      document.removeEventListener('focusin', handleFocusChange);
      document.removeEventListener('focusout', handleFocusChange);
    };
  }, []);

  // Android hardware / gesture Back button synchronization via History API
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!window.history.state || typeof window.history.state.ljkView !== 'string') {
      window.history.replaceState({ ljkView: 'home', ljkHistory: [] }, '');
    }

    const handlePopState = (event: PopStateEvent) => {
      const state = event.state as { ljkView?: AppView; ljkHistory?: AppView[] } | null;
      if (state && typeof state.ljkView === 'string') {
        if (state.ljkView !== 'analytics_export') {
          setAutoExportOnOpen(false);
        }
        setCurrentView(state.ljkView);
        setViewHistory(Array.isArray(state.ljkHistory) ? state.ljkHistory : []);
        window.scrollTo({ top: 0, behavior: 'auto' });
      } else {
        setAutoExportOnOpen(false);
        setCurrentView('home');
        setViewHistory([]);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigateTo = useCallback(
    (nextView: AppView) => {
      if (nextView !== 'analytics_export') {
        setAutoExportOnOpen(false);
      }
      if (nextView === 'home') {
        if (currentView !== 'home') {
          setViewHistory([]);
          setCurrentView('home');
          if (typeof window !== 'undefined') {
            window.history.pushState({ ljkView: 'home', ljkHistory: [] }, '');
          }
        }
        window.scrollTo({ top: 0, behavior: 'auto' });
        return;
      }
      if (currentView !== nextView) {
        const nextHist = [...viewHistory.slice(-15), currentView];
        setViewHistory(nextHist);
        setCurrentView(nextView);
        if (typeof window !== 'undefined') {
          window.history.pushState({ ljkView: nextView, ljkHistory: nextHist }, '');
        }
      }
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [currentView, viewHistory]
  );

  const handleGoBackPrevious = useCallback(() => {
    if (
      typeof window !== 'undefined' &&
      viewHistory.length > 0 &&
      (window.history.state as { ljkView?: string } | null)?.ljkView === currentView
    ) {
      window.history.back();
      return;
    }
    setViewHistory((hist) => {
      if (hist.length === 0) {
        setCurrentView('home');
        return [];
      }
      const prev = hist[hist.length - 1];
      setCurrentView(prev);
      return hist.slice(0, -1);
    });
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [currentView, viewHistory.length]);

  const handleGoHome = useCallback(() => {
    setAutoExportOnOpen(false);
    if (currentView !== 'home') {
      setViewHistory([]);
      setCurrentView('home');
      if (typeof window !== 'undefined') {
        window.history.pushState({ ljkView: 'home', ljkHistory: [] }, '');
      }
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [currentView]);

  const handleOpenDirectAnswerKey = () => {
    const draft: LjkTemplate = {
      id: '__new_direct__',
      ownerId,
      name:
        templates.length === 0
          ? 'Kunci Jawaban Baru'
          : `Kunci Jawaban #${templates.length + 1}`,
      subject: '',
      className: '',
      sourceType: 'builder',
      sourceFormat: 'custom',
      totalQuestions: 200,
      optionsCount: 5,
      passingGrade: 75,
      layoutBlocks: applyTemplateConfigMeta([], {
        scanElements,
        maxGrade: 100,
        semester: '',
        year: String(new Date().getFullYear()),
      }),
      answerKey: [],
      status: 'draft',
    };
    setEditingKeyTemplate(draft);
    setEditorSessionKey((k) => k + 1);
    navigateTo('answer_key');
  };

  const handleTemplateCreated = async (
    draft: Omit<LjkTemplate, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => {
    const enrichedDraft = {
      ...draft,
      layoutBlocks: applyTemplateConfigMeta(draft.layoutBlocks || [], {
        scanElements,
        maxGrade: 100,
      }),
    };
    const saved = await createTemplate(ownerId, enrichedDraft);
    setTemplates((prev) => [saved, ...prev]);
    setActiveTemplateId(saved.id);
    setEditingKeyTemplate(saved);
    setEditorSessionKey((k) => k + 1);
    void pushTemplateIfOnline(user, saved);
    setGlobalSaveToast(
      user && navigator.onLine
        ? `Konfigurasi "${saved.name}" tersimpan & disinkronkan!`
        : `Konfigurasi "${saved.name}" tersimpan di perangkat!`
    );
    navigateTo('answer_key');
  };

  const handleSaveAnswerKey = async (
    templateId: string,
    answerKey: AnswerKeyItem[],
    maxGrade: number,
    meta?: {
      name?: string;
      subject?: string;
      className?: string;
      semester?: string;
      year?: string;
      passingGrade?: number;
      numberingMode?: QuestionNumberingMode;
    }
  ) => {
    const maxRowOptions = answerKey.reduce(
      (max, item) => (item.optionsCount && item.optionsCount > max ? item.optionsCount : max),
      0
    );
    const resolvedOptionsCount = maxRowOptions >= 2 ? Math.min(26, maxRowOptions) : 5;

    if (templateId === '__new_direct__') {
      const nextBlocks = applyTemplateConfigMeta([], {
        scanElements,
        maxGrade,
        semester: meta?.semester || '',
        year: meta?.year || '',
        numberingMode: meta?.numberingMode || 'berlanjut',
      });
      const saved = await createTemplate(ownerId, {
        name: meta?.name?.trim() || 'Kunci Jawaban Ujian',
        subject: meta?.subject?.trim() || '',
        className: meta?.className?.trim() || '',
        sourceType: 'builder',
        sourceFormat: 'custom',
        totalQuestions: answerKey.length,
        optionsCount: resolvedOptionsCount,
        passingGrade: meta?.passingGrade ?? 75,
        layoutBlocks: nextBlocks,
        answerKey,
        status: 'active',
      });
      setTemplates((prev) => [saved, ...prev]);
      setActiveTemplateId(saved.id);
      setEditingKeyTemplate(saved);
      void pushTemplateIfOnline(user, saved);
      setGlobalSaveToast(
        user && navigator.onLine
          ? `Kunci jawaban "${saved.name}" tersimpan & disinkronkan!`
          : `Kunci jawaban "${saved.name}" tersimpan di perangkat!`
      );
      return;
    }

    const targetTpl = templates.find((t) => t.id === templateId);
    const nextBlocks = applyTemplateConfigMeta(targetTpl?.layoutBlocks || [], {
      scanElements,
      maxGrade,
      ...(meta?.semester !== undefined ? { semester: meta.semester } : {}),
      ...(meta?.year !== undefined ? { year: meta.year } : {}),
      ...(meta?.numberingMode !== undefined ? { numberingMode: meta.numberingMode } : {}),
    });

    await updateTemplateAnswerKey(templateId, answerKey, 'active', {
      layoutBlocks: nextBlocks,
      ...(meta?.name ? { name: meta.name } : {}),
      ...(meta?.subject !== undefined ? { subject: meta.subject } : {}),
      ...(meta?.className !== undefined ? { className: meta.className } : {}),
      ...(meta?.passingGrade !== undefined ? { passingGrade: meta.passingGrade } : {}),
    });
    const updatedTpl: LjkTemplate | null = targetTpl
      ? {
          ...targetTpl,
          ...(meta?.name ? { name: meta.name } : {}),
          ...(meta?.subject !== undefined ? { subject: meta.subject } : {}),
          ...(meta?.className !== undefined ? { className: meta.className } : {}),
          ...(meta?.passingGrade !== undefined ? { passingGrade: meta.passingGrade } : {}),
          layoutBlocks: nextBlocks,
          answerKey,
          totalQuestions: answerKey.length,
          optionsCount: maxRowOptions >= 2 ? Math.min(26, maxRowOptions) : targetTpl.optionsCount,
          status: 'active',
          updatedAt: new Date(),
        }
      : null;

    setTemplates((prev) =>
      prev.map((t) => (t.id === templateId && updatedTpl ? updatedTpl : t))
    );
    if (updatedTpl) {
      void pushTemplateIfOnline(user, updatedTpl);
    }
    setGlobalSaveToast(
      user && navigator.onLine
        ? 'Kunci jawaban disimpan & disinkronkan ke cloud!'
        : 'Kunci jawaban berhasil disimpan di perangkat!'
    );
  };

  const handleScanSaved = useCallback(
    (scan: ScanResult) => {
      setScans((prev) => [scan, ...prev]);
      const parentTpl = templates.find((t) => t.id === scan.templateId) || null;
      void pushScanIfOnline(user, scan, parentTpl);
    },
    [templates, user]
  );

  const handleScanUpdated = useCallback(
    (updated: ScanResult) => {
      setScans((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      const parentTpl = templates.find((t) => t.id === updated.templateId) || null;
      void pushScanIfOnline(user, updated, parentTpl);
    },
    [templates, user]
  );

  const handleDeletePermanent = async (
    scanIds: string[],
    templateIds: string[]
  ) => {
    await deleteDataPermanently(scanIds, templateIds);
    void pushDeleteIfOnline(user, scanIds, templateIds);
    const scanSet = new Set(scanIds);
    const tplSet = new Set(templateIds);
    setScans((prev) => prev.filter((s) => !scanSet.has(s.id)));
    setTemplates((prev) => {
      const next = prev.filter((t) => !tplSet.has(t.id));
      if (activeTemplateId && tplSet.has(activeTemplateId)) {
        setActiveTemplateId(next[0]?.id || null);
      }
      return next;
    });
  };

  const handleNavigate = (view: AppView) => {
    navigateTo(view);
  };

  const handleTriggerExport = () => {
    setAutoExportOnOpen(false);
    navigateTo('analytics_export');
  };

  return (
    <div className="min-h-[100dvh] bg-[#F4F6F9] text-[#0F172A] flex flex-col">
      <TopBar
        user={user}
        isSyncing={isSyncing}
        pendingSyncCount={pendingSyncCount}
        onManualSync={() => void runCloudSync(user, true)}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
      />

      <main className={`flex-1 ${isKeyboardOpen ? 'pb-6' : 'pb-20'} md:pb-8`}>
        {loadingData ? (
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-20 flex items-center justify-center">
            <div className="flex items-center gap-3 text-sm text-slate-600">
              <Loader2 className="w-5 h-5 animate-spin text-[#0284C7]" />
              Memuat data aplikasi...
            </div>
          </div>
        ) : (
          <>
            {currentView === 'home' && (
              <MainMenu
                templates={templates}
                scans={scans}
                activeTemplateId={activeTemplateId}
                onSelectActiveTemplate={setActiveTemplateId}
                onNavigate={handleNavigate}
                onTriggerExport={handleTriggerExport}
                onEditTemplateKey={(tpl) => {
                  setEditingKeyTemplate(tpl);
                  setEditorSessionKey((k) => k + 1);
                  navigateTo('answer_key');
                }}
              />
            )}

            {currentView === 'template_menu' && (
              <TemplateMenu
                templates={templates}
                activeTemplateId={activeTemplateId}
                scanElements={scanElements}
                onOpenScanElements={() => navigateTo('scan_elements')}
                onSelectActiveTemplate={setActiveTemplateId}
                onOpenDirectAnswerKey={handleOpenDirectAnswerKey}
                onEditTemplateKey={(tpl) => {
                  setEditingKeyTemplate(tpl);
                  setEditorSessionKey((k) => k + 1);
                  navigateTo('answer_key');
                }}
                onBackPrevious={handleGoBackPrevious}
                onReturnHome={handleGoHome}
                onNavigate={handleNavigate}
              />
            )}

            {currentView === 'scan_elements' && (
              <ScanElementsEditor
                scanElements={scanElements}
                activeTemplateName={activeTemplate?.name || null}
                onSaveScanElements={handleSaveScanElements}
                onBack={handleGoBackPrevious}
                onReturnHome={handleGoHome}
                onGoToScan={() => navigateTo('scan_ljk')}
              />
            )}

            {currentView === 'template_builder' && (
              <TemplateBuilder
                onBack={handleGoBackPrevious}
                onReturnHome={handleGoHome}
                onSaved={handleTemplateCreated}
              />
            )}

            {currentView === 'template_upload' && (
              <TemplateUpload
                onBack={handleGoBackPrevious}
                onReturnHome={handleGoHome}
                onSaved={handleTemplateCreated}
              />
            )}

            {currentView === 'template_scan' && (
              <TemplateCameraScan
                onBack={handleGoBackPrevious}
                onReturnHome={handleGoHome}
                onSaved={handleTemplateCreated}
              />
            )}

            {currentView === 'answer_key' && editingKeyTemplate && (
              <AnswerKeyEditor
                key={editorSessionKey}
                template={
                  templates.find((t) => t.id === editingKeyTemplate.id) ||
                  editingKeyTemplate
                }
                isNewDirect={editingKeyTemplate.id === '__new_direct__'}
                onSaveKey={handleSaveAnswerKey}
                onReturnPrevious={handleGoBackPrevious}
                onReturnHome={handleGoHome}
                onGoToScan={() => navigateTo('scan_ljk')}
              />
            )}

            {currentView === 'scan_ljk' && (
              <LjkScannerView
                uid={ownerId}
                templates={templates}
                activeTemplateId={activeTemplateId}
                scanElements={scanElements}
                onSelectTemplate={setActiveTemplateId}
                scans={scans}
                onScanSaved={handleScanSaved}
                onScanUpdated={handleScanUpdated}
                onBack={handleGoBackPrevious}
                onReturnHome={handleGoHome}
              />
            )}

            {currentView === 'analytics_export' && (
              <AnalyticsExportView
                templates={templates}
                scans={scans}
                activeTemplateId={activeTemplateId}
                autoExportOnOpen={autoExportOnOpen}
                onConsumeAutoExport={() => setAutoExportOnOpen(false)}
                onBack={handleGoBackPrevious}
                onReturnHome={handleGoHome}
              />
            )}

            {currentView === 'delete_data' && (
              <DeleteDataView
                templates={templates}
                scans={scans}
                onDeletePermanent={handleDeletePermanent}
                onBack={handleGoBackPrevious}
                onReturnHome={handleGoHome}
              />
            )}
          </>
        )}
      </main>

      {!isKeyboardOpen && (
        <MobileBottomNav
          currentView={currentView}
          onNavigate={handleNavigate}
          onTriggerExport={handleTriggerExport}
        />
      )}

      <OfflineIndicator isSignedIn={Boolean(user)} pendingSyncCount={pendingSyncCount} />

      <AnimatePresence>
        {globalSaveToast && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ duration: 0.2 }}
            className="no-print fixed bottom-[calc(4.25rem+env(safe-area-inset-bottom,0px))] md:bottom-6 left-4 right-4 sm:left-auto sm:right-6 z-50 bg-[#059669] text-white rounded-2xl px-4 py-3 shadow-lg border border-emerald-400/40 flex items-center justify-between gap-3 sm:max-w-md"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <CheckCircle2 className="w-5 h-5 shrink-0 text-white" />
              <span className="text-xs sm:text-sm font-semibold truncate">
                {globalSaveToast}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setGlobalSaveToast(null)}
              aria-label="Tutup pemberitahuan"
              className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-white/15 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <LjkStudioApp />
    </ErrorBoundary>
  );
}
