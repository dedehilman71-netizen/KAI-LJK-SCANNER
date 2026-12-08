import { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  GripVertical,
  Plus,
  Printer,
  Save,
  Trash2,
} from 'lucide-react';
import type {
  AnswerKeyItem,
  BuilderBlockType,
  LayoutBlock,
  LjkTemplate,
} from '../types/ljk';
import { ConfirmSaveModal } from './ConfirmSaveModal';
import { SubMenuNavButtons } from './SubMenuNavButtons';

interface TemplateBuilderProps {
  onBack: () => void;
  onReturnHome: () => void;
  onSaved: (
    draft: Omit<LjkTemplate, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
}

interface PaletteItem {
  type: BuilderBlockType;
  label: string;
  defaultW: number;
  defaultH: number;
  description: string;
}

const PALETTE_ITEMS: PaletteItem[] = [
  {
    type: 'header',
    label: 'Kop & Judul Ujian',
    defaultW: 540,
    defaultH: 64,
    description: 'Header sekolah, nama ujian & petunjuk pengisian',
  },
  {
    type: 'nama_lengkap',
    label: 'Nama Lengkap',
    defaultW: 330,
    defaultH: 56,
    description: 'Kotak pengisian huruf nama peserta',
  },
  {
    type: 'kelas',
    label: 'Kelas',
    defaultW: 160,
    defaultH: 52,
    description: 'Kolom kelas atau rombongan belajar',
  },
  {
    type: 'mata_pelajaran',
    label: 'Mata Pelajaran',
    defaultW: 160,
    defaultH: 52,
    description: 'Kolom nama mata pelajaran',
  },
  {
    type: 'tanggal_lahir',
    label: 'Tanggal Lahir',
    defaultW: 160,
    defaultH: 52,
    description: 'Kolom DD / MM / YYYY tanggal lahir',
  },
  {
    type: 'tanggal_ujian',
    label: 'Tanggal Ujian',
    defaultW: 160,
    defaultH: 52,
    description: 'Kolom tanggal pelaksanaan ujian',
  },
  {
    type: 'nomor_peserta',
    label: 'Nomor Peserta Ujian',
    defaultW: 196,
    defaultH: 136,
    description: 'Grid bulatan angka 0–9 nomor peserta',
  },
  {
    type: 'kode_paket',
    label: 'Kode Paket Soal',
    defaultW: 160,
    defaultH: 52,
    description: 'Pilihan paket A / B / C / D',
  },
  {
    type: 'pilihan_bulatan',
    label: 'Pilihan Bulatan A–Z',
    defaultW: 540,
    defaultH: 340,
    description: 'Kisi bulatan jawaban nomor soal (A s/d Z)',
  },
  {
    type: 'tanda_tangan',
    label: 'Tanda Tangan Peserta',
    defaultW: 256,
    defaultH: 74,
    description: 'Area tanda tangan peserta ujian',
  },
  {
    type: 'tanda_tangan_pengawas',
    label: 'Tanda Tangan Pengawas',
    defaultW: 256,
    defaultH: 74,
    description: 'Area paraf & nama pengawas ruang',
  },
  {
    type: 'catatan',
    label: 'Petunjuk / Catatan',
    defaultW: 320,
    defaultH: 60,
    description: 'Instruksi penghitaman bulatan pensil 2B',
  },
];

const INITIAL_BLOCKS: LayoutBlock[] = [
  {
    id: 'blk_init_1',
    type: 'header',
    label: 'LEMBAR JAWABAN KOMPUTER (LJK)',
    x: 28,
    y: 24,
    width: 538,
    height: 62,
  },
  {
    id: 'blk_init_2',
    type: 'nama_lengkap',
    label: 'Nama Lengkap',
    x: 28,
    y: 98,
    width: 328,
    height: 56,
  },
  {
    id: 'blk_init_3',
    type: 'nomor_peserta',
    label: 'Nomor Peserta Ujian',
    x: 370,
    y: 98,
    width: 196,
    height: 166,
  },
  {
    id: 'blk_init_4',
    type: 'kelas',
    label: 'Kelas',
    x: 28,
    y: 164,
    width: 158,
    height: 48,
  },
  {
    id: 'blk_init_5',
    type: 'mata_pelajaran',
    label: 'Mata Pelajaran',
    x: 198,
    y: 164,
    width: 158,
    height: 48,
  },
  {
    id: 'blk_init_6',
    type: 'tanggal_lahir',
    label: 'Tanggal Lahir',
    x: 28,
    y: 222,
    width: 158,
    height: 48,
  },
  {
    id: 'blk_init_7',
    type: 'tanggal_ujian',
    label: 'Tanggal Ujian',
    x: 198,
    y: 222,
    width: 158,
    height: 48,
  },
  {
    id: 'blk_init_8',
    type: 'pilihan_bulatan',
    label: 'Pilihan Bulatan Jawaban',
    x: 28,
    y: 286,
    width: 538,
    height: 360,
  },
  {
    id: 'blk_init_9',
    type: 'tanda_tangan',
    label: 'Tanda Tangan Peserta',
    x: 28,
    y: 662,
    width: 260,
    height: 76,
  },
  {
    id: 'blk_init_10',
    type: 'tanda_tangan_pengawas',
    label: 'Tanda Tangan Pengawas',
    x: 306,
    y: 662,
    width: 260,
    height: 76,
  },
];

export function TemplateBuilder({ onBack, onReturnHome, onSaved }: TemplateBuilderProps) {
  const [name, setName] = useState('Ujian Tengah Semester');
  const [subject, setSubject] = useState('Matematika');
  const [className, setClassName] = useState('IX-A');
  const [totalQuestions, setTotalQuestions] = useState(40);
  const [optionsCount, setOptionsCount] = useState(5);
  const [passingGrade, setPassingGrade] = useState(75);
  const [blocks, setBlocks] = useState<LayoutBlock[]>(INITIAL_BLOCKS);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>('blk_init_8');
  const [mobileTab, setMobileTab] = useState<'canvas' | 'palette' | 'settings'>('canvas');
  const [dragInfo, setDragInfo] = useState<{
    id: string;
    offsetX: number;
    offsetY: number;
  } | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const CANVAS_W = 595;
  const CANVAS_H = 770;

  const selectedBlock = blocks.find((b) => b.id === selectedBlockId) || null;

  const addBlock = (item: PaletteItem, x = 32, y = 40) => {
    const newId = `blk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const clampedX = Math.max(12, Math.min(CANVAS_W - item.defaultW - 12, Math.round(x)));
    const clampedY = Math.max(12, Math.min(CANVAS_H - item.defaultH - 12, Math.round(y)));
    const newBlock: LayoutBlock = {
      id: newId,
      type: item.type,
      label: item.label,
      x: clampedX,
      y: clampedY,
      width: item.defaultW,
      height: item.defaultH,
    };
    setBlocks((prev) => [...prev.slice(0, 59), newBlock]);
    setSelectedBlockId(newId);
    setMobileTab('canvas');
  };

  const handleCanvasDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const blockType = e.dataTransfer.getData('application/ljk-block-type') as BuilderBlockType;
    if (!blockType || !canvasRef.current) return;
    const paletteItem = PALETTE_ITEMS.find((p) => p.type === blockType);
    if (!paletteItem) return;

    const rect = canvasRef.current.getBoundingClientRect();
    const scaleX = CANVAS_W / rect.width;
    const scaleY = CANVAS_H / rect.height;
    const dropX = (e.clientX - rect.left) * scaleX - paletteItem.defaultW / 2;
    const dropY = (e.clientY - rect.top) * scaleY - 24;
    addBlock(paletteItem, dropX, dropY);
  };

  const handleBlockPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    block: LayoutBlock
  ) => {
    e.stopPropagation();
    if (!canvasRef.current) return;
    setSelectedBlockId(block.id);
    const rect = canvasRef.current.getBoundingClientRect();
    const scaleX = CANVAS_W / rect.width;
    const scaleY = CANVAS_H / rect.height;
    const pointerX = (e.clientX - rect.left) * scaleX;
    const pointerY = (e.clientY - rect.top) * scaleY;
    setDragInfo({
      id: block.id,
      offsetX: pointerX - block.x,
      offsetY: pointerY - block.y,
    });
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragInfo || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const scaleX = CANVAS_W / rect.width;
    const scaleY = CANVAS_H / rect.height;
    const pointerX = (e.clientX - rect.left) * scaleX;
    const pointerY = (e.clientY - rect.top) * scaleY;

    setBlocks((prev) =>
      prev.map((blk) => {
        if (blk.id !== dragInfo.id) return blk;
        const nextX = Math.max(
          8,
          Math.min(CANVAS_W - blk.width - 8, Math.round(pointerX - dragInfo.offsetX))
        );
        const nextY = Math.max(
          8,
          Math.min(CANVAS_H - blk.height - 8, Math.round(pointerY - dragInfo.offsetY))
        );
        return { ...blk, x: nextX, y: nextY };
      })
    );
  };

  const handleCanvasPointerUp = () => {
    setDragInfo(null);
  };

  const updateSelectedBlock = (patch: Partial<LayoutBlock>) => {
    if (!selectedBlockId) return;
    setBlocks((prev) =>
      prev.map((blk) => (blk.id === selectedBlockId ? { ...blk, ...patch } : blk))
    );
  };

  const nudgeSelectedBlock = (dx: number, dy: number) => {
    if (!selectedBlock) return;
    updateSelectedBlock({
      x: Math.max(8, Math.min(CANVAS_W - selectedBlock.width - 8, selectedBlock.x + dx)),
      y: Math.max(8, Math.min(CANVAS_H - selectedBlock.height - 8, selectedBlock.y + dy)),
    });
  };

  const removeSelectedBlock = () => {
    if (!selectedBlockId) return;
    setBlocks((prev) => prev.filter((blk) => blk.id !== selectedBlockId));
    setSelectedBlockId(null);
  };

  const handleConfirmSave = async () => {
    setIsSaving(true);
    setErrorMsg(null);
    try {
      const safeCount = Math.max(1, Math.min(200, Math.round(totalQuestions)));
      const safeOpts = Math.max(2, Math.min(26, Math.round(optionsCount)));
      const initialAnswerKey: AnswerKeyItem[] = Array.from(
        { length: safeCount },
        (_, idx) => ({
          number: idx + 1,
          type: 'PG',
          answer: '',
          points: 1,
          topic: '',
        })
      );

      await onSaved({
        name: name.trim() || 'Template LJK Custom',
        subject: subject.trim(),
        className: className.trim(),
        sourceType: 'builder',
        sourceFormat: 'custom',
        totalQuestions: safeCount,
        optionsCount: safeOpts,
        passingGrade: Math.max(0, Math.min(100, Number(passingGrade) || 75)),
        layoutBlocks: blocks.map((b) =>
          b.type === 'pilihan_bulatan'
            ? { ...b, config: { totalQuestions: safeCount, optionsCount: safeOpts } }
            : b
        ),
        answerKey: initialAnswerKey,
        status: 'draft',
      });
      setShowConfirm(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan template.');
      setShowConfirm(false);
    } finally {
      setIsSaving(false);
    }
  };

  const optionLetters = Array.from(
    { length: Math.min(26, Math.max(2, optionsCount)) },
    (_, i) => String.fromCharCode(65 + i)
  );

  const renderBlockContent = (blk: LayoutBlock) => {
    switch (blk.type) {
      case 'header':
        return (
          <div className="h-full flex flex-col justify-center items-center text-center px-3 bg-slate-900 text-white rounded-xs">
            <div className="text-[11px] font-bold tracking-wider uppercase truncate max-w-full">
              {blk.label}
            </div>
            <div className="text-[9px] text-slate-300 mt-0.5 truncate max-w-full">
              {subject || 'Mata Pelajaran'} · Kelas {className || '—'} · Hitamkan bulatan dengan pensil 2B
            </div>
          </div>
        );

      case 'nomor_peserta':
        return (
          <div className="h-full flex flex-col p-1.5 bg-white">
            <div className="text-[9px] font-bold text-slate-800 uppercase border-b border-slate-300 pb-0.5 mb-1">
              {blk.label}
            </div>
            <div className="grid grid-cols-6 gap-1 mb-1">
              {Array.from({ length: 6 }).map((_, c) => (
                <div key={c} className="h-3.5 border border-slate-400 rounded-[2px]" />
              ))}
            </div>
            <div className="grid grid-cols-6 gap-1 flex-1 overflow-hidden">
              {Array.from({ length: 6 }).map((_, col) => (
                <div key={col} className="flex flex-col items-center justify-between">
                  {[0, 1, 2, 3, 4, 5].map((num) => (
                    <span
                      key={num}
                      className="w-2.5 h-2.5 rounded-full border border-slate-500 text-[6px] flex items-center justify-center text-slate-600 leading-none"
                    >
                      {num}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </div>
        );

      case 'pilihan_bulatan': {
        const previewRows = Math.min(totalQuestions, 30);
        const cols = previewRows > 20 ? 3 : previewRows > 10 ? 2 : 1;
        const perCol = Math.ceil(previewRows / cols);
        const displayLetters = optionLetters.slice(0, 10);
        return (
          <div className="h-full flex flex-col p-2 bg-white overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-300 pb-1 mb-1.5">
              <span className="text-[9px] font-bold text-slate-800 uppercase">
                {blk.label} ({totalQuestions} Soal · A–{optionLetters[optionLetters.length - 1]})
              </span>
              {optionsCount > 10 && (
                <span className="text-[8px] text-slate-500">10 opsi awal</span>
              )}
            </div>
            <div
              className="grid gap-3 flex-1 overflow-hidden"
              style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
            >
              {Array.from({ length: cols }).map((_, colIdx) => (
                <div key={colIdx} className="space-y-1">
                  {Array.from({ length: perCol }).map((__, rowIdx) => {
                    const qNum = colIdx * perCol + rowIdx + 1;
                    if (qNum > previewRows) return null;
                    return (
                      <div key={qNum} className="flex items-center gap-1.5 text-[8px]">
                        <span className="w-4 text-right font-mono font-semibold text-slate-700">
                          {qNum}.
                        </span>
                        <div className="flex items-center gap-1 flex-wrap">
                          {displayLetters.map((ltr) => (
                            <span
                              key={ltr}
                              className="w-3 h-3 rounded-full border border-slate-600 flex items-center justify-center text-[6px] font-semibold text-slate-700"
                            >
                              {ltr}
                            </span>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        );
      }

      case 'tanda_tangan':
      case 'tanda_tangan_pengawas':
        return (
          <div className="h-full flex flex-col justify-between p-2 bg-white">
            <div className="text-[9px] font-bold text-slate-700 uppercase">{blk.label}</div>
            <div className="border-b border-dashed border-slate-400 mb-1" />
          </div>
        );

      case 'kode_paket':
        return (
          <div className="h-full flex flex-col justify-between p-2 bg-white">
            <div className="text-[9px] font-bold text-slate-700 uppercase">{blk.label}</div>
            <div className="flex items-center gap-2">
              {['A', 'B', 'C', 'D'].map((p) => (
                <span
                  key={p}
                  className="w-4 h-4 rounded-full border border-slate-600 text-[8px] font-bold flex items-center justify-center text-slate-700"
                >
                  {p}
                </span>
              ))}
            </div>
          </div>
        );

      default:
        return (
          <div className="h-full flex flex-col justify-between p-1.5 bg-white">
            <div className="text-[8px] font-bold text-slate-700 uppercase truncate">
              {blk.label}
            </div>
            <div className="h-5 border border-slate-400 rounded-[2px] bg-slate-50/40" />
          </div>
        );
    }
  };

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-4 sm:py-6 space-y-4 sm:space-y-6">
      {/* Header Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200/80">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <SubMenuNavButtons onBack={onBack} onHome={onReturnHome} />
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-slate-900">
              Buat Template LJK
            </h1>
            <p className="text-xs text-slate-500 hidden sm:block">
              Seret komponen dari kiri ke kertas LJK atau geser blok di kanvas untuk mengatur posisi.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-3.5 min-h-[44px] rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span className="hidden sm:inline">Cetak LJK</span>
          </button>
          <button
            type="button"
            onClick={() => setShowConfirm(true)}
            className="inline-flex items-center gap-2 px-4 min-h-[44px] rounded-xl bg-[#0284C7] text-white text-xs font-semibold hover:bg-[#0369A1] active:scale-[0.98] transition-all cursor-pointer"
          >
            <Save className="w-4 h-4" />
            Simpan Template
          </button>
        </div>
      </div>

      {/* Mobile Segmented Switcher (< lg) */}
      <div className="no-print lg:hidden grid grid-cols-3 gap-1 p-1 bg-slate-200/70 rounded-xl">
        <button
          type="button"
          onClick={() => setMobileTab('canvas')}
          className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            mobileTab === 'canvas' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
          }`}
        >
          Kertas LJK
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('palette')}
          className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            mobileTab === 'palette' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
          }`}
        >
          + Komponen
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('settings')}
          className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            mobileTab === 'settings' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
          }`}
        >
          Pengaturan
        </button>
      </div>

      {errorMsg && (
        <div className="no-print p-3 rounded-xl border border-red-200 bg-red-50 text-sm text-red-700">
          {errorMsg}
        </div>
      )}

      {/* 3-Column Builder Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Palette */}
        <aside
          className={`no-print lg:col-span-3 bg-white border border-slate-200/90 rounded-2xl p-4 space-y-3 ${
            mobileTab === 'palette' ? 'block' : 'hidden lg:block'
          }`}
        >
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Komponen LJK</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Seret ke kertas atau ketuk + untuk menambahkan elemen.
            </p>
          </div>
          <div className="space-y-2 max-h-[680px] overflow-y-auto pr-1">
            {PALETTE_ITEMS.map((item) => (
              <div
                key={item.type}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData('application/ljk-block-type', item.type);
                }}
                className="group border border-slate-200 rounded-xl p-3 bg-slate-50/50 hover:bg-sky-50/60 hover:border-[#0284C7]/50 transition-colors cursor-grab active:cursor-grabbing flex items-center justify-between gap-2.5"
              >
                <div className="flex items-start gap-2 min-w-0">
                  <GripVertical className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-800 truncate">
                      {item.label}
                    </div>
                    <div className="text-[11px] text-slate-500 leading-snug">
                      {item.description}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => addBlock(item)}
                  title={`Tambah ${item.label}`}
                  className="min-w-[40px] min-h-[40px] rounded-xl bg-white border border-slate-200 text-slate-600 hover:text-[#0284C7] hover:border-[#0284C7] flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </aside>

        {/* Center A4 Canvas */}
        <div
          className={`lg:col-span-6 space-y-3 ${
            mobileTab === 'canvas' ? 'block' : 'hidden lg:block'
          }`}
        >
          {/* Mobile Quick Nudge Bar when block selected */}
          {selectedBlock && (
            <div className="no-print lg:hidden bg-white border border-slate-200 rounded-xl p-2.5 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800 truncate pl-1">
                {selectedBlock.label}
              </span>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => nudgeSelectedBlock(-12, 0)}
                  className="w-9 h-9 rounded-lg border border-slate-200 flex items-center justify-center text-slate-700"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => nudgeSelectedBlock(0, -12)}
                  className="w-9 h-9 rounded-lg border border-slate-200 flex items-center justify-center text-slate-700"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => nudgeSelectedBlock(0, 12)}
                  className="w-9 h-9 rounded-lg border border-slate-200 flex items-center justify-center text-slate-700"
                >
                  <ArrowDown className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => nudgeSelectedBlock(12, 0)}
                  className="w-9 h-9 rounded-lg border border-slate-200 flex items-center justify-center text-slate-700"
                >
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={removeSelectedBlock}
                  className="w-9 h-9 rounded-lg border border-red-200 bg-red-50 flex items-center justify-center text-red-600"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          <div className="flex justify-start lg:justify-center overflow-x-auto pb-3 rounded-xl">
            <div
              ref={canvasRef}
              onDragOver={(e) => e.preventDefault()}
              onDrop={handleCanvasDrop}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={handleCanvasPointerUp}
              onPointerLeave={handleCanvasPointerUp}
              onClick={() => setSelectedBlockId(null)}
              className="relative bg-white border border-slate-300 shadow-sm select-none shrink-0"
              style={{ width: CANVAS_W, height: CANVAS_H }}
            >
              {/* OMR Corner Fiducial Markers */}
              <div className="absolute top-2 left-2 w-3 h-3 bg-slate-900" />
              <div className="absolute top-2 right-2 w-3 h-3 bg-slate-900" />
              <div className="absolute bottom-2 left-2 w-3 h-3 bg-slate-900" />
              <div className="absolute bottom-2 right-2 w-3 h-3 bg-slate-900" />

              {blocks.map((blk) => {
                const isSelected = blk.id === selectedBlockId;
                return (
                  <div
                    key={blk.id}
                    onPointerDown={(e) => handleBlockPointerDown(e, blk)}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedBlockId(blk.id);
                    }}
                    style={{
                      left: blk.x,
                      top: blk.y,
                      width: blk.width,
                      height: blk.height,
                    }}
                    className={`absolute rounded-[3px] border cursor-move touch-none transition-shadow ${
                      isSelected
                        ? 'border-[#0284C7] ring-2 ring-[#0284C7]/25 z-20'
                        : 'border-slate-400 hover:border-slate-600 z-10'
                    }`}
                  >
                    {renderBlockContent(blk)}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Properties Inspector */}
        <aside
          className={`no-print lg:col-span-3 space-y-5 ${
            mobileTab === 'settings' ? 'block' : 'hidden lg:block'
          }`}
        >
          <div className="bg-white border border-slate-200/90 rounded-2xl p-4 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">Konfigurasi Template</h2>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Nama Template LJK
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={120}
                  className="w-full px-3 min-h-[44px] rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#0284C7]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Mata Pelajaran
                  </label>
                  <input
                    type="text"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    maxLength={100}
                    className="w-full px-3 min-h-[44px] rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#0284C7]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Kelas
                  </label>
                  <input
                    type="text"
                    value={className}
                    onChange={(e) => setClassName(e.target.value)}
                    maxLength={60}
                    className="w-full px-3 min-h-[44px] rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#0284C7]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Jumlah Soal (1–200)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={totalQuestions}
                    onChange={(e) => setTotalQuestions(Number(e.target.value) || 1)}
                    className="w-full px-3 min-h-[44px] rounded-xl border border-slate-200 text-sm font-mono tabular-nums focus:outline-none focus:border-[#0284C7]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Opsi A–Z (2–26)
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={26}
                    value={optionsCount}
                    onChange={(e) => setOptionsCount(Number(e.target.value) || 4)}
                    className="w-full px-3 min-h-[44px] rounded-xl border border-slate-200 text-sm font-mono tabular-nums focus:outline-none focus:border-[#0284C7]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Nilai KKM (0–100)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={passingGrade}
                  onChange={(e) => setPassingGrade(Number(e.target.value) || 75)}
                  className="w-full px-3 min-h-[44px] rounded-xl border border-slate-200 text-sm font-mono tabular-nums focus:outline-none focus:border-[#0284C7]"
                />
              </div>
            </div>
          </div>

          {/* Selected Block Inspector */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Properti Elemen</h2>
              {selectedBlock && (
                <button
                  type="button"
                  onClick={removeSelectedBlock}
                  className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:underline min-h-[36px] px-2 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Hapus
                </button>
              )}
            </div>

            {selectedBlock ? (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Label Elemen
                  </label>
                  <input
                    type="text"
                    value={selectedBlock.label}
                    onChange={(e) => updateSelectedBlock({ label: e.target.value })}
                    className="w-full px-3 min-h-[44px] rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-[#0284C7]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Lebar (px)</label>
                    <input
                      type="number"
                      min={60}
                      max={570}
                      value={selectedBlock.width}
                      onChange={(e) =>
                        updateSelectedBlock({
                          width: Math.max(60, Math.min(570, Number(e.target.value) || 120)),
                        })
                      }
                      className="w-full px-2.5 min-h-[44px] rounded-xl border border-slate-200 text-xs font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Tinggi (px)</label>
                    <input
                      type="number"
                      min={36}
                      max={500}
                      value={selectedBlock.height}
                      onChange={(e) =>
                        updateSelectedBlock({
                          height: Math.max(36, Math.min(500, Number(e.target.value) || 48)),
                        })
                      }
                      className="w-full px-2.5 min-h-[44px] rounded-xl border border-slate-200 text-xs font-mono tabular-nums"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Ketuk salah satu kotak pada kertas LJK untuk mengubah label atau ukurannya.
              </p>
            )}
          </div>
        </aside>
      </div>

      <ConfirmSaveModal
        open={showConfirm}
        title="Konfirmasi Simpan Template LJK"
        templateName={name.trim() || 'Template LJK Custom'}
        subject={subject.trim()}
        totalQuestions={Math.max(1, Math.min(200, Math.round(totalQuestions)))}
        optionsCount={Math.max(2, Math.min(26, Math.round(optionsCount)))}
        isSaving={isSaving}
        onCancel={() => setShowConfirm(false)}
        onConfirm={handleConfirmSave}
      />
    </div>
  );
}
