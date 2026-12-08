import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { CheckCircle2, Loader2, LogIn, ShieldCheck, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { auth, logoutUser, signInWithGoogle } from './firebase';
import {
  createTemplate,
  deleteDataPermanently,
  listScanResults,
  listTemplates,
  updateTemplateAnswerKey,
  updateTemplateLayoutBlocks,
} from './services/firestoreService';
import {
  applyTemplateConfigMeta,
  DEFAULT_SCAN_ELEMENTS,
  getTemplateConfigMeta,
  type AnswerKeyItem,
  type AppView,
  type LjkTemplate,
  type ScanElementKey,
  type ScanResult,
} from './types/ljk';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TopBar } from './components/TopBar';
import { MobileBottomNav } from './components/MobileBottomNav';
import { MainMenu } from './components/MainMenu';
import { TemplateMenu } from './components/TemplateMenu';
import { TemplateBuilder } from './components/TemplateBuilder';
import { TemplateUpload } from './components/TemplateUpload';
import { TemplateCameraScan } from './components/TemplateCameraScan';
import { AnswerKeyEditor } from './components/AnswerKeyEditor';
import { LjkScannerView } from './components/LjkScannerView';
import { AnalyticsExportView } from './components/AnalyticsExportView';
import { DeleteDataView } from './components/DeleteDataView';

function LjkStudioApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [currentView, setCurrentView] = useState<AppView>('home');
  const [viewHistory, setViewHistory] = useState<AppView[]>([]);
  const [templates, setTemplates] = useState<LjkTemplate[]>([]);
  const [scans, setScans] = useState<ScanResult[]>([]);
  const [loadingData, setLoadingData] = useState(false);

  const [activeTemplateId, setActiveTemplateId] = useState<string | null>(null);
  const [editingKeyTemplate, setEditingKeyTemplate] = useState<LjkTemplate | null>(null);
  const [editorSessionKey, setEditorSessionKey] = useState(0);
  const [scanElements, setScanElements] = useState<ScanElementKey[]>(DEFAULT_SCAN_ELEMENTS);
  const [autoExportOnOpen, setAutoExportOnOpen] = useState(false);
  const [globalSaveToast, setGlobalSaveToast] = useState<string | null>(null);

  useEffect(() => {
    if (!globalSaveToast) return;
    const timer = window.setTimeout(() => setGlobalSaveToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [globalSaveToast]);

  const fetchUserData = useCallback(async (uid: string) => {
    setLoadingData(true);
    try {
      const [tplList, scanList] = await Promise.all([
        listTemplates(uid),
        listScanResults(uid),
      ]);
      setTemplates(tplList);
      setScans(scanList);
      setActiveTemplateId((prev) => {
        if (prev && tplList.some((t) => t.id === prev)) return prev;
        return tplList[0]?.id || null;
      });
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (firebaseUser) {
        fetchUserData(firebaseUser.uid);
      } else {
        setTemplates([]);
        setScans([]);
        setActiveTemplateId(null);
      }
    });
    return unsubscribe;
  }, [fetchUserData]);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(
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
    setScanElements(nextElements);
    if (!activeTemplate) return;
    const nextBlocks = applyTemplateConfigMeta(activeTemplate.layoutBlocks, {
      scanElements: nextElements,
    });
    await updateTemplateLayoutBlocks(activeTemplate.id, nextBlocks);
    setTemplates((prev) =>
      prev.map((t) =>
        t.id === activeTemplate.id
          ? { ...t, layoutBlocks: nextBlocks, updatedAt: new Date() }
          : t
      )
    );
    setGlobalSaveToast('Elemen scan berhasil diperbarui!');
  };

  const navigateTo = useCallback(
    (nextView: AppView) => {
      if (nextView !== 'analytics_export') {
        setAutoExportOnOpen(false);
      }
      if (nextView === 'home') {
        setViewHistory([]);
        setCurrentView('home');
        return;
      }
      setCurrentView((prev) => {
        if (prev !== nextView) {
          setViewHistory((hist) => [...hist.slice(-15), prev]);
        }
        return nextView;
      });
    },
    []
  );

  const handleGoBackPrevious = useCallback(() => {
    setViewHistory((hist) => {
      if (hist.length === 0) {
        setCurrentView('home');
        return [];
      }
      const prev = hist[hist.length - 1];
      setCurrentView(prev);
      return hist.slice(0, -1);
    });
  }, []);

  const handleGoHome = useCallback(() => {
    setAutoExportOnOpen(false);
    setViewHistory([]);
    setCurrentView('home');
  }, []);

  const handleOpenDirectAnswerKey = (_createFresh = true) => {
    const draft: LjkTemplate = {
      id: '__new_direct__',
      ownerId: user?.uid || '',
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
    if (!user) return;
    const enrichedDraft = {
      ...draft,
      layoutBlocks: applyTemplateConfigMeta(draft.layoutBlocks || [], {
        scanElements,
        maxGrade: 100,
      }),
    };
    const saved = await createTemplate(user.uid, enrichedDraft);
    setTemplates((prev) => [saved, ...prev]);
    setActiveTemplateId(saved.id);
    setEditingKeyTemplate(saved);
    setEditorSessionKey((k) => k + 1);
    setGlobalSaveToast(`Konfigurasi "${saved.name}" berhasil disimpan!`);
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
    }
  ) => {
    const maxRowOptions = answerKey.reduce(
      (max, item) => (item.optionsCount && item.optionsCount > max ? item.optionsCount : max),
      0
    );
    const resolvedOptionsCount = maxRowOptions >= 2 ? Math.min(26, maxRowOptions) : 5;

    if (templateId === '__new_direct__') {
      if (!user) throw new Error('Anda harus masuk terlebih dahulu.');
      const nextBlocks = applyTemplateConfigMeta([], {
        scanElements,
        maxGrade,
        semester: meta?.semester || '',
        year: meta?.year || '',
      });
      const saved = await createTemplate(user.uid, {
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
      setGlobalSaveToast(`Kunci jawaban "${saved.name}" berhasil disimpan!`);
      return;
    }

    const targetTpl = templates.find((t) => t.id === templateId);
    const nextBlocks = applyTemplateConfigMeta(targetTpl?.layoutBlocks || [], {
      scanElements,
      maxGrade,
      ...(meta?.semester !== undefined ? { semester: meta.semester } : {}),
      ...(meta?.year !== undefined ? { year: meta.year } : {}),
    });

    await updateTemplateAnswerKey(templateId, answerKey, 'active', {
      layoutBlocks: nextBlocks,
      ...(meta?.name ? { name: meta.name } : {}),
      ...(meta?.subject !== undefined ? { subject: meta.subject } : {}),
      ...(meta?.className !== undefined ? { className: meta.className } : {}),
      ...(meta?.passingGrade !== undefined ? { passingGrade: meta.passingGrade } : {}),
    });
    setTemplates((prev) =>
      prev.map((t) =>
        t.id === templateId
          ? {
              ...t,
              ...(meta?.name ? { name: meta.name } : {}),
              ...(meta?.subject !== undefined ? { subject: meta.subject } : {}),
              ...(meta?.className !== undefined ? { className: meta.className } : {}),
              ...(meta?.passingGrade !== undefined ? { passingGrade: meta.passingGrade } : {}),
              layoutBlocks: nextBlocks,
              answerKey,
              totalQuestions: answerKey.length,
              optionsCount: maxRowOptions >= 2 ? Math.min(26, maxRowOptions) : t.optionsCount,
              status: 'active',
              updatedAt: new Date(),
            }
          : t
      )
    );
    setGlobalSaveToast('Kunci jawaban berhasil disimpan!');
  };

  const handleScanSaved = useCallback((scan: ScanResult) => {
    setScans((prev) => [scan, ...prev]);
  }, []);

  const handleScanUpdated = useCallback((updated: ScanResult) => {
    setScans((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
  }, []);

  const handleDeletePermanent = async (
    scanIds: string[],
    templateIds: string[]
  ) => {
    await deleteDataPermanently(scanIds, templateIds);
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
    setAutoExportOnOpen(true);
    navigateTo('analytics_export');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F4F6F9] flex items-center justify-center p-6">
        <div className="flex items-center gap-3 text-sm font-medium text-slate-600">
          <Loader2 className="w-5 h-5 animate-spin text-[#0284C7]" />
          Menyiapkan KAI LJK SCANNER...
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F4F6F9] text-[#0F172A] flex flex-col">
      <TopBar
        user={user}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
      />

      <main className={`flex-1 ${user ? 'pb-20 md:pb-8' : 'pb-8'}`}>
        {!user ? (
          <div className="max-w-[960px] mx-auto px-4 sm:px-6 py-10 sm:py-16">
            <div className="bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-12 max-w-2xl mx-auto space-y-6">
              <div className="w-12 h-12 rounded-xl bg-sky-50 text-[#0284C7] flex items-center justify-center">
                <ShieldCheck className="w-6 h-6" />
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-slate-500">
                  KAI LJK SCANNER · Akses Terverifikasi
                </p>
                <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 text-balance">
                  Masuk untuk Mengelola Template & Pemindaian LJK
                </h1>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Gunakan akun Google Anda agar setiap template LJK, kunci jawaban, hasil
                  pemindaian kamera, dan analisis butir soal tersimpan aman di database cloud.
                </p>
              </div>

              {authError && (
                <div className="p-3 rounded-xl border border-red-200 bg-red-50 text-xs text-red-700">
                  {authError}
                </div>
              )}

              <button
                type="button"
                onClick={handleSignIn}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-6 min-h-[48px] rounded-xl bg-[#0284C7] text-white text-sm font-semibold hover:bg-[#0369A1] active:scale-[0.98] transition-all cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                Masuk dengan Akun Google
              </button>
            </div>
          </div>
        ) : loadingData ? (
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-20 flex items-center justify-center">
            <div className="flex items-center gap-3 text-sm text-slate-600">
              <Loader2 className="w-5 h-5 animate-spin text-[#0284C7]" />
              Memuat template dan data hasil pemindaian...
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
                onSaveScanElements={handleSaveScanElements}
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
                uid={user.uid}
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

      {user && (
        <MobileBottomNav
          currentView={currentView}
          onNavigate={handleNavigate}
          onTriggerExport={handleTriggerExport}
        />
      )}

      <AnimatePresence>
        {globalSaveToast && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ duration: 0.2 }}
            className="no-print fixed bottom-20 md:bottom-6 left-4 right-4 sm:left-auto sm:right-6 z-50 bg-[#059669] text-white rounded-2xl px-4 py-3.5 shadow-lg border border-emerald-400/40 flex items-center justify-between gap-3 sm:max-w-md"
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
              className="w-8 h-8 rounded-lg hover:bg-white/15 flex items-center justify-center shrink-0 cursor-pointer"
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
