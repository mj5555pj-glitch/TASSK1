import React, { useState } from 'react';
import { CardOrderSettings, NavOrderKey, TechCardOrderKey } from '../types';
import {
  DEFAULT_NAV_ORDER,
  DEFAULT_TECH_CARDS_ORDER,
  NAV_CARD_META,
  TECH_CARD_META,
  normalizeNavOrder,
  normalizeTechCardsOrder,
} from '../utils/cardOrder';
import {
  LayoutGrid,
  X,
  ArrowUp,
  ArrowDown,
  GripVertical,
  RotateCcw,
  Save,
  CheckCircle2,
  Wrench,
  Layers,
} from 'lucide-react';

interface Props {
  currentOrder: CardOrderSettings;
  onSave: (next: CardOrderSettings) => Promise<void>;
  onClose: () => void;
}

type OrderTab = 'tech' | 'nav';

export const CardOrderModal: React.FC<Props> = ({ currentOrder, onSave, onClose }) => {
  const [activeTab, setActiveTab] = useState<OrderTab>('nav');
  const [navOrder, setNavOrder] = useState<NavOrderKey[]>(() =>
    normalizeNavOrder(currentOrder.navOrder)
  );
  const [techCardsOrder, setTechCardsOrder] = useState<TechCardOrderKey[]>(() =>
    normalizeTechCardsOrder(currentOrder.techCardsOrder)
  );
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const moveItem = <T,>(list: T[], from: number, to: number): T[] => {
    if (to < 0 || to >= list.length || from === to) return list;
    const copy = [...list];
    const [moved] = copy.splice(from, 1);
    copy.splice(to, 0, moved);
    return copy;
  };

  const handleMove = (from: number, to: number) => {
    if (activeTab === 'nav') {
      setNavOrder((prev) => moveItem(prev, from, to));
    } else {
      setTechCardsOrder((prev) => moveItem(prev, from, to));
    }
  };

  const handleDragStart = (idx: number) => {
    setDragIndex(idx);
    setDragOverIndex(idx);
  };

  const handleDragOver = (e: React.DragEvent, idx: number) => {
    e.preventDefault();
    if (dragOverIndex !== idx) {
      setDragOverIndex(idx);
    }
  };

  const handleDrop = (e: React.DragEvent, targetIdx: number) => {
    e.preventDefault();
    if (dragIndex !== null && dragIndex !== targetIdx) {
      handleMove(dragIndex, targetIdx);
    }
    setDragIndex(null);
    setDragOverIndex(null);
  };

  const handleDragEnd = () => {
    setDragIndex(null);
    setDragOverIndex(null);
  };

  const handleResetActiveTab = () => {
    if (activeTab === 'nav') {
      setNavOrder([...DEFAULT_NAV_ORDER]);
    } else {
      setTechCardsOrder([...DEFAULT_TECH_CARDS_ORDER]);
    }
    setError(null);
  };

  const handleSave = async () => {
    try {
      setSaving(true);
      setError(null);
      await onSave({
        navOrder,
        techCardsOrder,
      });
      setSavedNotice('تم حفظ ترتيب البطاقات وتعميمه بنجاح!');
      setTimeout(() => {
        setSavedNotice(null);
        onClose();
      }, 850);
    } catch (err) {
      console.error('Failed to save card order:', err);
      setError('تعذر حفظ ترتيب البطاقات، يرجى المحاولة مرة أخرى.');
    } finally {
      setSaving(false);
    }
  };

  const activeKeys = activeTab === 'nav' ? navOrder : techCardsOrder;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-slate-900/50 dark:bg-slate-950/85 backdrop-blur-sm animate-in fade-in duration-200">
      <div
        className="relative w-full max-w-[calc(100vw-1.25rem)] sm:max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-4 sm:p-6 text-slate-900 dark:text-slate-100 animate-in zoom-in-95 duration-200 flex flex-col gap-4 max-h-[92vh]"
        dir="rtl"
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-violet-50 dark:bg-violet-500/15 text-violet-600 dark:text-violet-400 border border-violet-200 dark:border-violet-500/30 flex items-center justify-center shrink-0">
              <LayoutGrid className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-lg font-bold text-slate-900 dark:text-white truncate">
                ترتيب البطاقات
              </h3>
              <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-400">
                اسحب البطاقة أو استخدم أسهم الأعلى والأسفل لتغيير ترتيب الظهور
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
            title="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Two Tabs: Top Bar Pages | Technician Home Cards */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shrink-0">
          <button
            type="button"
            onClick={() => {
              setActiveTab('nav');
              setDragIndex(null);
              setDragOverIndex(null);
            }}
            className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'nav'
                ? 'bg-violet-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span>صفحات الشريط العلوي ({navOrder.length})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('tech');
              setDragIndex(null);
              setDragOverIndex(null);
            }}
            className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'tech'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Wrench className="w-3.5 h-3.5 shrink-0" />
            <span>بطاقات واجهة الفني ({techCardsOrder.length})</span>
          </button>
        </div>

        {/* Feedback */}
        {error && (
          <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs font-bold text-rose-700 dark:text-rose-300 shrink-0">
            {error}
          </div>
        )}
        {savedNotice && (
          <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-2 shrink-0">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{savedNotice}</span>
          </div>
        )}

        {/* Reorderable List */}
        <div className="overflow-y-auto flex-1 space-y-1.5 pl-1 pr-0.5 min-h-[200px]">
          {activeKeys.map((key, idx) => {
            const meta =
              activeTab === 'nav'
                ? NAV_CARD_META[key as NavOrderKey]
                : TECH_CARD_META[key as TechCardOrderKey];
            const isDragging = dragIndex === idx;
            const isOver = dragOverIndex === idx && dragIndex !== null && dragIndex !== idx;

            return (
              <div
                key={key}
                draggable
                onDragStart={() => handleDragStart(idx)}
                onDragOver={(e) => handleDragOver(e, idx)}
                onDrop={(e) => handleDrop(e, idx)}
                onDragEnd={handleDragEnd}
                className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border transition-all select-none ${
                  isDragging
                    ? 'opacity-50 scale-[0.98] border-violet-400 bg-violet-50/50 dark:bg-violet-500/10'
                    : isOver
                    ? 'border-violet-500 bg-violet-50/70 dark:bg-violet-500/15 ring-1 ring-violet-400'
                    : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <span
                    className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-grab active:cursor-grabbing shrink-0"
                    title="اسحب لإعادة الترتيب"
                  >
                    <GripVertical className="w-4 h-4" />
                  </span>
                  <span className="w-6 h-6 rounded-lg bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-black tabular-nums flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-md text-xs font-bold border truncate ${meta.accentClass}`}
                      >
                        {meta.label}
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {meta.description}
                    </p>
                  </div>
                </div>

                {/* Up / Down Buttons */}
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => handleMove(idx, idx - 1)}
                    className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-violet-50 hover:border-violet-300 hover:text-violet-700 dark:hover:bg-violet-500/15 dark:hover:text-violet-300 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    title="تحريك للأعلى"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === activeKeys.length - 1}
                    onClick={() => handleMove(idx, idx + 1)}
                    className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-violet-50 hover:border-violet-300 hover:text-violet-700 dark:hover:bg-violet-500/15 dark:hover:text-violet-300 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    title="تحريك للأسفل"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer Actions */}
        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={handleResetActiveTab}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/10 dark:hover:bg-amber-500/20 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs font-bold transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>الترتيب الافتراضي</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 active:bg-violet-700 disabled:opacity-50 text-white text-xs font-bold shadow-lg shadow-violet-600/20 cursor-pointer transition-colors"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'جاري الحفظ...' : 'حفظ الترتيب'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
