import React, { useEffect, useMemo, useState } from 'react';
import {
  ACTIVATION_CHANNELS,
  ACTIVATION_PRICE_PRESETS,
  ActivationChannel,
  ActivationOutletSettlement,
  ActivationRecord,
  ActivationSettings,
  User,
} from '../types';
import { OutletCollectionsPanel } from './OutletCollectionsPanel';
import { ActionSignatureFooter } from './ActionSignatureFooter';
import { getAccountRoleLabel } from '../utils/permissions';
import { parsePastedActivationNotes } from '../utils/activationParser';
import { mightContainUsername } from '../utils/usernamePattern';
import {
  buildActivationWhatsAppMessage,
  copyTextToClipboard,
  exportActivationsToExcel,
  formatArabicDayHeading,
  formatTimeOnlyArabic,
  getActivationWhatsAppUrl,
  getChannelBadgeClasses,
  getEffectiveOutletStatus,
  getLocalDateKey,
  shiftDateKey,
} from '../utils/activations';
import {
  isMobileDevice,
  normalizePhoneForWhatsApp,
  openWhatsAppExternalUrl,
} from '../utils/whatsapp';
import {
  Zap,
  MessageSquare,
  Settings2,
  Sparkles,
  Undo2,
  CheckCircle2,
  AlertTriangle,
  Truck,
  Store,
  Receipt,
  Calendar,
  ChevronRight,
  ChevronLeft,
  Download,
  Search,
  Pencil,
  Copy,
  Check,
  ExternalLink,
  Wallet,
  Send,
  UserCheck,
  Lock,
  X,
  RotateCcw,
  History,
} from 'lucide-react';

interface Props {
  currentUser: User;
  technicians: User[];
  allUsers?: User[];
  activations: ActivationRecord[];
  outletSettlements: ActivationOutletSettlement[];
  activationSettings: ActivationSettings;
  onAddActivation: (params: {
    subscriberName: string;
    bg: string;
    price: number;
    channel: ActivationChannel;
    receiptNumber?: string;
    deliveryTechnicianId?: string;
    deliveryTechnicianName?: string;
    notes?: string;
    dateKey: string;
    markWhatsAppSent?: boolean;
  }) => Promise<{
    record: ActivationRecord;
    linkedTask?: {
      id: string;
      taskNumber: string;
      taskType: string;
      assignedToName: string;
    };
  }>;
  onUpdateActivation: (params: {
    existing: ActivationRecord;
    subscriberName: string;
    bg: string;
    price: number;
    channel: ActivationChannel;
    receiptNumber?: string;
    deliveryTechnicianId?: string;
    deliveryTechnicianName?: string;
    notes?: string;
  }) => Promise<void>;
  onMarkWhatsAppSent: (id: string) => Promise<void>;
  onCollectOutletToTechnician: (params: {
    activationIds: string[];
    technicianId: string;
    technicianName: string;
    outletChannel: ActivationChannel;
    outletPhone: string;
    records: ActivationRecord[];
  }) => Promise<{ taskId?: string; taskNumber?: string; collectionAmountIqd?: number } | void>;
  onSettleTechnicianOutletDebt: (params: {
    activationIds: string[];
    linkedTaskIds?: string[];
    technicianId: string;
    technicianName: string;
    outlets: string[];
    totalAmount: number;
    collectedAt?: string;
    note?: string;
  }) => Promise<ActivationOutletSettlement & { syncedTasksCount?: number }>;
  onResetCollectedToday?: (params: {
    dateKey: string;
    previousCollectedAmount: number;
    previousCollectedCount: number;
    shopAmount: number;
    deliveryAmount: number;
    settledOutletsAmount: number;
  }) => Promise<void>;
  onOpenWhatsAppSettings?: () => void;
  usernameExample?: string;
}

export const ActivationsPage: React.FC<Props> = ({
  currentUser,
  technicians,
  allUsers = [],
  activations,
  outletSettlements,
  activationSettings,
  onAddActivation,
  onUpdateActivation,
  onMarkWhatsAppSent,
  onCollectOutletToTechnician,
  onSettleTechnicianOutletDebt,
  onResetCollectedToday,
  onOpenWhatsAppSettings,
  usernameExample,
}) => {
  // Form state
  const [subscriberName, setSubscriberName] = useState('');
  const [bg, setBg] = useState('');
  const [price, setPrice] = useState<string>('');
  const [channel, setChannel] = useState<ActivationChannel>('الشوب');
  const [deliveryTechId, setDeliveryTechId] = useState<string>('');
  const [receiptNumber, setReceiptNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [pasteNotice, setPasteNotice] = useState<{
    message: string;
    previous: {
      subscriberName: string;
      bg: string;
      notes: string;
    };
  } | null>(null);

  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [lastActivated, setLastActivated] = useState<{
    record: ActivationRecord;
    whatsappUrl: string;
    messageText: string;
    linkedTask?: {
      id: string;
      taskNumber: string;
      taskType: string;
      assignedToName: string;
    };
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Records filter / strict day-by-day state (7-day retention with midnight auto-reset)
  const [todayKey, setTodayKey] = useState<string>(() => getLocalDateKey(new Date()));
  const yesterdayKey = shiftDateKey(todayKey, -1);
  const oldestAllowedDateKey = shiftDateKey(todayKey, -6);
  const [selectedDateKey, setSelectedDateKey] = useState<string>(() => getLocalDateKey(new Date()));

  // Automatically roll over to the new day at midnight if the tab stays open
  useEffect(() => {
    const timer = setInterval(() => {
      const current = getLocalDateKey(new Date());
      setTodayKey((prev) => {
        if (prev !== current) {
          setSelectedDateKey((sel) => (sel === prev ? current : sel));
          return current;
        }
        return prev;
      });
    }, 60_000);
    return () => clearInterval(timer);
  }, []);
  const [channelFilter, setChannelFilter] = useState<'all' | ActivationChannel>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showResetConfirmModal, setShowResetConfirmModal] = useState(false);
  const [showResetHistoryModal, setShowResetHistoryModal] = useState(false);
  const [isResettingCollected, setIsResettingCollected] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetSuccessMsg, setResetSuccessMsg] = useState<string | null>(null);
  const [editingRecord, setEditingRecord] = useState<ActivationRecord | null>(null);
  const [editName, setEditName] = useState('');
  const [editBg, setEditBg] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editChannel, setEditChannel] = useState<ActivationChannel>('الشوب');
  const [editDeliveryTechId, setEditDeliveryTechId] = useState('');
  const [editReceiptNumber, setEditReceiptNumber] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const normalizedTargetPhone = normalizePhoneForWhatsApp(
    activationSettings.whatsappPhone || '',
    '964'
  );
  const hasWhatsAppPhone = normalizedTargetPhone.length >= 10;

  const isManager = currentUser.role === 'manager';

  const isMobile = isMobileDevice();
  // Trigger WhatsApp URL via synthetic anchor click (safe inside iframes)
  const openWhatsAppLink = (url: string) => openWhatsAppExternalUrl(url);

  const applySmartPaste = (pastedText: string, replaceWholeNotes: boolean) => {
    const parsed = parsePastedActivationNotes(pastedText, usernameExample);
    if (!parsed.didExtractAny) return false;

    const prevSnapshot = {
      subscriberName,
      bg,
      notes,
    };

    const parts: string[] = [];
    if (parsed.subscriberName) {
      setSubscriberName(parsed.subscriberName);
      parts.push(`الاسم: ${parsed.subscriberName}`);
    }
    if (parsed.bg) {
      setBg(parsed.bg);
      parts.push(`يوزر: ${parsed.bg}`);
    }

    if (replaceWholeNotes) {
      setNotes(parsed.remainingNotes);
    } else {
      const combined = [notes.trim(), parsed.remainingNotes].filter(Boolean).join('\n');
      setNotes(combined);
    }

    setPasteNotice({
      message: `تم قص ولصق تلقائياً ← ${parts.join(' · ')}`,
      previous: prevSnapshot,
    });
    setFormError(null);
    return true;
  };

  const handleNotesPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pastedText =
      e.clipboardData?.getData('text/plain') || e.clipboardData?.getData('text') || '';
    if (!pastedText || !pastedText.trim()) return;

    const parsed = parsePastedActivationNotes(pastedText, usernameExample);
    if (!parsed.didExtractAny) return;

    e.preventDefault();
    const textarea = e.currentTarget;
    const start = textarea.selectionStart ?? notes.length;
    const end = textarea.selectionEnd ?? notes.length;

    const prevSnapshot = {
      subscriberName,
      bg,
      notes,
    };

    const parts: string[] = [];
    if (parsed.subscriberName) {
      setSubscriberName(parsed.subscriberName);
      parts.push(`الاسم: ${parsed.subscriberName}`);
    }
    if (parsed.bg) {
      setBg(parsed.bg);
      parts.push(`يوزر: ${parsed.bg}`);
    }

    const before = notes.slice(0, start).trim();
    const after = notes.slice(end).trim();
    const updatedNotes = [before, parsed.remainingNotes, after].filter(Boolean).join('\n');
    setNotes(updatedNotes);

    setPasteNotice({
      message: `تم قص ولصق تلقائياً ← ${parts.join(' · ')}`,
      previous: prevSnapshot,
    });
    setFormError(null);
  };

  const handleNotesChange = (value: string) => {
    // Support mobile/keyboard autofill or paste managers that bypass onPaste
    const delta = value.length - notes.length;
    if (delta >= 10 && mightContainUsername(value, usernameExample)) {
      if (applySmartPaste(value, true)) return;
    }
    setNotes(value);
  };

  const handleUndoPaste = () => {
    if (!pasteNotice) return;
    setSubscriberName(pasteNotice.previous.subscriberName);
    setBg(pasteNotice.previous.bg);
    setNotes(pasteNotice.previous.notes);
    setPasteNotice(null);
  };

  const handleCopyText = (text: string, id: string) => {
    copyTextToClipboard(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  };

  const handleActivateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanName = subscriberName.trim();
    const cleanBg = bg.trim();
    const numericPrice = Number(price);

    if (!cleanName) {
      setFormError('يرجى إدخال اسم المشترك (أو لصق النص في خانة الملاحظات).');
      return;
    }
    if (!cleanBg) {
      setFormError('يرجى إدخال يوزر المشترك.');
      return;
    }
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      setFormError('يرجى تحديد السعر (35 / 45 / 65 / 100 أو قيمة صحيحة).');
      return;
    }

    let selectedTech: User | undefined;
    if (channel === 'دلفري') {
      selectedTech = technicians.find((t) => t.id === deliveryTechId);
      if (!selectedTech) {
        setFormError('عند اختيار الدلفري يجب تحديد الفني المستلم للمبلغ.');
        return;
      }
    }

    // Copy message text synchronously inside the user gesture so mobile/iframe browsers always allow clipboard write
    const draftMessageText = buildActivationWhatsAppMessage(
      {
        subscriberName: cleanName,
        bg: cleanBg,
        price: numericPrice,
        channel,
        deliveryTechnicianName: selectedTech?.fullName,
        receiptNumber: receiptNumber.trim() || undefined,
        notes: notes.trim() || undefined,
      },
      activationSettings.whatsappTemplate
    );
    if (draftMessageText) {
      copyTextToClipboard(draftMessageText);
    }

    try {
      setSubmitting(true);
      const dateKey = getLocalDateKey(new Date());
      const { record: created, linkedTask } = await onAddActivation({
        subscriberName: cleanName,
        bg: cleanBg,
        price: numericPrice,
        channel,
        receiptNumber: receiptNumber.trim() || undefined,
        deliveryTechnicianId: selectedTech?.id,
        deliveryTechnicianName: selectedTech?.fullName,
        notes: notes.trim() || undefined,
        dateKey,
        markWhatsAppSent: hasWhatsAppPhone,
      });

      const messageData = {
        subscriberName: created.subscriberName,
        bg: created.bg,
        price: created.price,
        channel: created.channel,
        deliveryTechnicianName: created.deliveryTechnicianName,
        receiptNumber: created.receiptNumber,
        notes: created.notes,
      };
      const messageText = buildActivationWhatsAppMessage(
        messageData,
        activationSettings.whatsappTemplate
      );
      const whatsappUrl = getActivationWhatsAppUrl(
        activationSettings.whatsappPhone || '',
        messageData,
        '964',
        'auto',
        activationSettings.whatsappTemplate
      );

      setLastActivated({
        record: created,
        whatsappUrl,
        messageText,
        linkedTask,
      });

      // Reset form fields cleanly (keep channel for rapid entry)
      setSubscriberName('');
      setBg('');
      setPrice('');
      setReceiptNumber('');
      setNotes('');
      setPasteNotice(null);
      if (channel !== 'دلفري') {
        setDeliveryTechId('');
      }

      // Switch day view to today so the newly added record appears immediately
      if (selectedDateKey !== dateKey) {
        setSelectedDateKey(dateKey);
      }

      // Copy message text automatically and open WhatsApp
      copyTextToClipboard(messageText);
      setCopiedId('last');
      setTimeout(() => setCopiedId((prev) => (prev === 'last' ? null : prev)), 2500);
      if (hasWhatsAppPhone) {
        openWhatsAppLink(whatsappUrl);
      }
    } catch (err) {
      console.error('Failed to add activation:', err);
      setFormError(err instanceof Error ? err.message : 'تعذر حفظ التفعيل، يرجى المحاولة مرة أخرى.');
    } finally {
      setSubmitting(false);
    }
  };

  // Filtered records strictly for the selected day (day-by-day view only)
  const dateFilteredRecords = useMemo(() => {
    return activations.filter((r) => r.dateKey === selectedDateKey);
  }, [activations, selectedDateKey]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return dateFilteredRecords.filter((rec) => {
      if (channelFilter !== 'all' && rec.channel !== channelFilter) return false;
      if (!q) return true;
      const hay = [
        rec.subscriberName,
        rec.bg,
        String(rec.price),
        rec.channel,
        rec.receiptNumber || '',
        rec.deliveryTechnicianName || '',
        rec.notes || '',
        rec.createdByName || '',
        rec.dateKey,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [dateFilteredRecords, channelFilter, searchQuery]);

  // Active shift reset boundary for the selected day (only applies when reset occurred on selectedDateKey)
  const activeCollectedReset = useMemo(() => {
    const rawAt = activationSettings.collectedResetAt;
    if (!rawAt) return null;
    if (activationSettings.collectedResetDateKey !== selectedDateKey) return null;
    const ms = new Date(rawAt).getTime();
    if (Number.isNaN(ms)) return null;
    return {
      atIso: rawAt,
      atMs: ms,
      byName: activationSettings.collectedResetByName || 'موظف',
    };
  }, [
    activationSettings.collectedResetAt,
    activationSettings.collectedResetDateKey,
    activationSettings.collectedResetByName,
    selectedDateKey,
  ]);

  const selectedDayResetHistory = useMemo(() => {
    const list = Array.isArray(activationSettings.collectedResetHistory)
      ? activationSettings.collectedResetHistory
      : [];
    return list
      .filter((entry) => entry.dateKey === selectedDateKey)
      .sort((a, b) => String(b.resetAt).localeCompare(String(a.resetAt)));
  }, [activationSettings.collectedResetHistory, selectedDateKey]);

  const computeCollectedStatsForRecords = (
    records: ActivationRecord[],
    resetCutoffMs: number | null
  ) => {
    let totalAmount = 0;
    let collectedCount = 0;
    let collectedAmount = 0;
    let fullDayCollectedCount = 0;
    let fullDayCollectedAmount = 0;
    let uncollectedCount = 0;
    let uncollectedAmount = 0;
    let deliveryAmount = 0;
    let shopAmount = 0;
    let settledOutletsAmount = 0;
    let pendingOutletsAmount = 0;
    let withTechniciansAmount = 0;

    const isAfterReset = (iso?: string | null) => {
      if (resetCutoffMs === null) return true;
      if (!iso) return false;
      const ms = new Date(iso).getTime();
      return !Number.isNaN(ms) && ms > resetCutoffMs;
    };

    records.forEach((r) => {
      const amt = Number(r.price) || 0;
      totalAmount += amt;

      if (r.channel === 'دلفري') {
        const deliveryStatus = getEffectiveOutletStatus(r);
        if (deliveryStatus === 'settled') {
          fullDayCollectedCount += 1;
          fullDayCollectedAmount += amt;
          if (isAfterReset(r.outletSettledAt || r.createdAt)) {
            collectedCount += 1;
            collectedAmount += amt;
            deliveryAmount += amt;
          }
        } else {
          uncollectedCount += 1;
          uncollectedAmount += amt;
          withTechniciansAmount += amt;
        }
        return;
      }

      if (r.channel === 'الشوب') {
        fullDayCollectedCount += 1;
        fullDayCollectedAmount += amt;
        if (isAfterReset(r.createdAt)) {
          collectedCount += 1;
          collectedAmount += amt;
          shopAmount += amt;
        }
        return;
      }

      const outletStatus = getEffectiveOutletStatus(r);
      if (outletStatus === 'settled') {
        fullDayCollectedCount += 1;
        fullDayCollectedAmount += amt;
        if (isAfterReset(r.outletSettledAt || r.createdAt)) {
          collectedCount += 1;
          collectedAmount += amt;
          settledOutletsAmount += amt;
        }
      } else if (outletStatus === 'with_technician') {
        uncollectedCount += 1;
        uncollectedAmount += amt;
        withTechniciansAmount += amt;
      } else {
        uncollectedCount += 1;
        uncollectedAmount += amt;
        pendingOutletsAmount += amt;
      }
    });

    return {
      count: records.length,
      totalAmount,
      collectedCount,
      collectedAmount,
      fullDayCollectedCount,
      fullDayCollectedAmount,
      uncollectedCount,
      uncollectedAmount,
      deliveryAmount,
      shopAmount,
      settledOutletsAmount,
      pendingOutletsAmount,
      withTechniciansAmount,
    };
  };

  // KPIs for current view (date + search/channel, respecting shift collected reset)
  const stats = useMemo(
    () => computeCollectedStatsForRecords(filteredRecords, activeCollectedReset?.atMs ?? null),
    [filteredRecords, activeCollectedReset]
  );

  // Full selected-day shift collected totals (ignores search/channel filters so reset snapshot is accurate)
  const fullShiftStats = useMemo(
    () => computeCollectedStatsForRecords(dateFilteredRecords, activeCollectedReset?.atMs ?? null),
    [dateFilteredRecords, activeCollectedReset]
  );

  const handleConfirmResetCollected = async () => {
    if (!onResetCollectedToday) return;
    try {
      setIsResettingCollected(true);
      setResetError(null);
      await onResetCollectedToday({
        dateKey: selectedDateKey,
        previousCollectedAmount: fullShiftStats.collectedAmount,
        previousCollectedCount: fullShiftStats.collectedCount,
        shopAmount: fullShiftStats.shopAmount,
        deliveryAmount: fullShiftStats.deliveryAmount,
        settledOutletsAmount: fullShiftStats.settledOutletsAmount,
      });
      setShowResetConfirmModal(false);
      setResetSuccessMsg(
        `تم تصفير المبالغ المحصلة (${fullShiftStats.collectedAmount}) بواسطة ${currentUser.fullName} — يبدأ الجمع الآن من الصفر للموظف التالي.`
      );
      window.setTimeout(() => setResetSuccessMsg(null), 5000);
    } catch (err) {
      setResetError(
        err instanceof Error ? err.message : 'تعذر تصفير المبالغ المحصلة، يرجى المحاولة مرة أخرى.'
      );
    } finally {
      setIsResettingCollected(false);
    }
  };

  // Per-technician delivery totals for the current filtered view
  const deliveryTechSummary = useMemo(() => {
    const map = new Map<string, { name: string; count: number; total: number }>();
    filteredRecords.forEach((r) => {
      if (r.channel !== 'دلفري') return;
      const key = r.deliveryTechnicianId || r.deliveryTechnicianName || 'unknown';
      const existing = map.get(key) || {
        name: r.deliveryTechnicianName || 'فني غير محدد',
        count: 0,
        total: 0,
      };
      existing.count += 1;
      existing.total += Number(r.price) || 0;
      map.set(key, existing);
    });
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [filteredRecords]);

  const handleExportExcel = () => {
    if (filteredRecords.length === 0) return;
    const sheetTitle = `تفعيلات ${selectedDateKey}`;
    const fileName = `تفعيلات_${selectedDateKey}.xlsx`;
    exportActivationsToExcel(filteredRecords, sheetTitle, fileName);
  };

  const openEditModal = (rec: ActivationRecord) => {
    setEditingRecord(rec);
    setEditName(rec.subscriberName);
    setEditBg(rec.bg);
    setEditPrice(String(rec.price));
    setEditChannel(rec.channel);
    setEditDeliveryTechId(rec.deliveryTechnicianId || rec.outletCollectorTechId || '');
    setEditReceiptNumber(rec.receiptNumber || '');
    setEditNotes(rec.notes || '');
    setEditError(null);
  };

  const closeEditModal = () => {
    if (savingEdit) return;
    setEditingRecord(null);
    setEditError(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRecord) return;
    setEditError(null);

    const isSettled = editingRecord.outletCollectionStatus === 'settled';
    const cleanName = editName.trim();
    const cleanBg = editBg.trim();
    const numericPrice = Number(editPrice);

    if (!cleanName) {
      setEditError('يرجى إدخال اسم المشترك.');
      return;
    }
    if (!cleanBg) {
      setEditError('يرجى إدخال يوزر المشترك.');
      return;
    }
    if (!isSettled && (!Number.isFinite(numericPrice) || numericPrice <= 0)) {
      setEditError('يرجى تحديد سعر صحيح للتفعيل.');
      return;
    }

    let selectedTech: User | undefined;
    if (!isSettled && editChannel === 'دلفري') {
      selectedTech = technicians.find((t) => t.id === editDeliveryTechId);
      if (!selectedTech) {
        setEditError('عند اختيار الدلفري يجب تحديد الفني المستلم للمبلغ.');
        return;
      }
    }

    try {
      setSavingEdit(true);
      await onUpdateActivation({
        existing: editingRecord,
        subscriberName: cleanName,
        bg: cleanBg,
        price: isSettled ? editingRecord.price : numericPrice,
        channel: isSettled ? editingRecord.channel : editChannel,
        receiptNumber: editReceiptNumber.trim() || undefined,
        deliveryTechnicianId: selectedTech?.id,
        deliveryTechnicianName: selectedTech?.fullName,
        notes: editNotes.trim() || undefined,
      });

      if (lastActivated?.record.id === editingRecord.id) {
        const updatedPrice = isSettled ? editingRecord.price : numericPrice;
        const updatedChannel = isSettled ? editingRecord.channel : editChannel;
        const updatedReceipt = editReceiptNumber.trim() || undefined;
        const updatedNotes = editNotes.trim() || undefined;
        const updatedTechName = selectedTech?.fullName || (updatedChannel === 'دلفري' ? editingRecord.deliveryTechnicianName : undefined);
        const msgData = {
          subscriberName: cleanName,
          bg: cleanBg,
          price: updatedPrice,
          channel: updatedChannel,
          deliveryTechnicianName: updatedTechName,
          receiptNumber: updatedReceipt,
          notes: updatedNotes,
        };
        const msgText = buildActivationWhatsAppMessage(
          msgData,
          activationSettings.whatsappTemplate
        );
        const waUrl = getActivationWhatsAppUrl(
          activationSettings.whatsappPhone || '',
          msgData,
          '964',
          'auto',
          activationSettings.whatsappTemplate
        );
        setLastActivated({
          record: {
            ...lastActivated.record,
            subscriberName: cleanName,
            bg: cleanBg,
            price: updatedPrice,
            channel: isSettled ? editingRecord.channel : editChannel,
            receiptNumber: editReceiptNumber.trim() || undefined,
            notes: editNotes.trim() || undefined,
            ...(selectedTech
              ? {
                  deliveryTechnicianId: selectedTech.id,
                  deliveryTechnicianName: selectedTech.fullName,
                }
              : {}),
          },
          whatsappUrl: waUrl,
          messageText: msgText,
        });
      }

      setEditingRecord(null);
    } catch (err) {
      console.error('Failed to update activation:', err);
      setEditError(err instanceof Error ? err.message : 'تعذر تعديل السجل، يرجى المحاولة مرة أخرى.');
    } finally {
      setSavingEdit(false);
    }
  };

  const renderRecordRows = (list: ActivationRecord[]) => (
    <>
      {/* Desktop Table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-right text-xs border-collapse">
          <thead>
            <tr className="bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <th className="py-2.5 px-3 font-bold whitespace-nowrap">الوقت</th>
              <th className="py-2.5 px-3 font-bold">اسم المشترك</th>
              <th className="py-2.5 px-3 font-bold">يوزر</th>
              <th className="py-2.5 px-3 font-bold text-center">السعر</th>
              <th className="py-2.5 px-3 font-bold">التفعيل عن طريق</th>
              <th className="py-2.5 px-3 font-bold">الفني المستلم</th>
              <th className="py-2.5 px-3 font-bold">رقم الوصل</th>
              <th className="py-2.5 px-3 font-bold">ملاحظات</th>
              <th className="py-2.5 px-3 font-bold">بواسطة</th>
              <th className="py-2.5 px-3 font-bold text-center">إجراءات</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {list.map((rec) => {
              const recMsgData = {
                subscriberName: rec.subscriberName,
                bg: rec.bg,
                price: rec.price,
                channel: rec.channel,
                deliveryTechnicianName: rec.deliveryTechnicianName,
                receiptNumber: rec.receiptNumber,
                notes: rec.notes,
              };
              const waUrl = getActivationWhatsAppUrl(
                activationSettings.whatsappPhone || '',
                recMsgData,
                '964',
                'auto',
                activationSettings.whatsappTemplate
              );
              const msgText = buildActivationWhatsAppMessage(
                recMsgData,
                activationSettings.whatsappTemplate
              );
              const canEdit = isManager || rec.createdById === currentUser.id;
              return (
                <tr
                  key={rec.id}
                  className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400 whitespace-nowrap tabular-nums">
                    {formatTimeOnlyArabic(rec.createdAt)}
                  </td>
                  <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-white whitespace-nowrap">
                    {rec.subscriberName}
                  </td>
                  <td
                    className="py-2.5 px-3 font-mono font-semibold text-blue-700 dark:text-blue-300 whitespace-nowrap"
                    dir="ltr"
                  >
                    {rec.bg}
                  </td>
                  <td className="py-2.5 px-3 text-center whitespace-nowrap">
                    <span className="inline-block px-2.5 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 font-black tabular-nums">
                      {rec.price}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold border ${getChannelBadgeClasses(rec.channel)}`}
                    >
                      {rec.channel === 'دلفري' ? (
                        <Truck className="w-3 h-3 shrink-0" />
                      ) : (
                        <Store className="w-3 h-3 shrink-0" />
                      )}
                      <span>{rec.channel}</span>
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {rec.channel === 'دلفري' ? (
                      getEffectiveOutletStatus(rec) === 'settled' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30">
                          <CheckCircle2 className="w-3 h-3 shrink-0" />
                          <span>
                            مُصفّى
                            {rec.outletCollectorTechName || rec.deliveryTechnicianName
                              ? ` (${rec.outletCollectorTechName || rec.deliveryTechnicianName})`
                              : ''}
                          </span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-violet-50 dark:bg-violet-500/15 text-violet-800 dark:text-violet-300 border border-violet-200 dark:border-violet-500/30">
                          <UserCheck className="w-3 h-3 shrink-0" />
                          <span>
                            بذمة: {rec.outletCollectorTechName || rec.deliveryTechnicianName || 'فني'}
                          </span>
                        </span>
                      )
                    ) : (() => {
                      const outletStatus = getEffectiveOutletStatus(rec);
                      if (!outletStatus) return <span className="text-slate-400">—</span>;
                      if (outletStatus === 'pending_outlet') {
                        return (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30">
                            عند المنفذ
                          </span>
                        );
                      }
                      if (outletStatus === 'with_technician') {
                        return (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-violet-50 dark:bg-violet-500/15 text-violet-800 dark:text-violet-300 border border-violet-200 dark:border-violet-500/30">
                            <UserCheck className="w-3 h-3 shrink-0" />
                            <span>بذمة: {rec.outletCollectorTechName || 'فني'}</span>
                          </span>
                        );
                      }
                      return (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30">
                          <CheckCircle2 className="w-3 h-3 shrink-0" />
                          <span>مُصفّى{rec.outletCollectorTechName ? ` (${rec.outletCollectorTechName})` : ''}</span>
                        </span>
                      );
                    })()}
                  </td>
                  <td
                    className="py-2.5 px-3 font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap tabular-nums"
                    dir="ltr"
                  >
                    {rec.receiptNumber || '—'}
                  </td>
                  <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400 max-w-[180px] truncate" title={rec.notes || ''}>
                    {rec.notes || '—'}
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap text-[11px] text-slate-600 dark:text-slate-400">
                    <div className="space-y-0.5">
                      <div className="font-bold text-slate-800 dark:text-slate-200">
                        {rec.createdByName || '—'}
                      </div>
                      {rec.outletCollectedBy && rec.outletCollectedBy !== rec.createdByName && (
                        <div className="text-[10px] text-violet-700 dark:text-violet-300">
                          تحصيل: {rec.outletCollectedBy}
                        </div>
                      )}
                      {rec.outletSettledBy && (
                        <div className="text-[10px] text-emerald-700 dark:text-emerald-300">
                          تصفير: {rec.outletSettledBy}
                        </div>
                      )}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <div className="flex items-center justify-center gap-1">
                      {hasWhatsAppPhone ? (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => {
                            handleCopyText(msgText, rec.id);
                            void onMarkWhatsAppSent(rec.id);
                          }}
                          className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-600 dark:bg-emerald-500/15 dark:hover:bg-emerald-600 text-emerald-700 dark:text-emerald-300 hover:text-white border border-emerald-200 dark:border-emerald-500/30 transition-colors"
                          title={`نسخ الرسالة وفتح الواتساب (+${normalizedTargetPhone})`}
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            if (onOpenWhatsAppSettings) {
                              onOpenWhatsAppSettings();
                            } else {
                              setFormError('يرجى تحديد رقم واتساب التفعيلات من الإعدادات أولاً.');
                            }
                          }}
                          className="p-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 transition-colors cursor-pointer"
                          title="يرجى تحديد رقم واتساب التفعيلات من الإعدادات أولاً"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleCopyText(msgText, rec.id)}
                        className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
                        title="نسخ نص الرسالة (الاسم + يوزر + السعر)"
                      >
                        {copiedId === rec.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => openEditModal(rec)}
                          className="p-1.5 rounded-lg bg-blue-50 hover:bg-blue-600 dark:bg-blue-500/15 dark:hover:bg-blue-600 text-blue-700 dark:text-blue-300 hover:text-white border border-blue-200 dark:border-blue-500/30 transition-colors cursor-pointer"
                          title="تعديل السجل"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
        {list.map((rec) => {
          const recMsgData = {
            subscriberName: rec.subscriberName,
            bg: rec.bg,
            price: rec.price,
            channel: rec.channel,
            deliveryTechnicianName: rec.deliveryTechnicianName,
            receiptNumber: rec.receiptNumber,
            notes: rec.notes,
          };
          const waUrl = getActivationWhatsAppUrl(
            activationSettings.whatsappPhone || '',
            recMsgData,
            '964',
            'auto',
            activationSettings.whatsappTemplate
          );
          const msgText = buildActivationWhatsAppMessage(
            recMsgData,
            activationSettings.whatsappTemplate
          );
          const canEdit = isManager || rec.createdById === currentUser.id;
          return (
            <div key={rec.id} className="p-3.5 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold text-sm text-slate-900 dark:text-white truncate">
                    {rec.subscriberName}
                  </div>
                  <div className="font-mono text-xs font-semibold text-blue-700 dark:text-blue-300 mt-0.5" dir="ltr">
                    {rec.bg}
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 text-sm font-black tabular-nums shrink-0">
                  {rec.price}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg font-bold border ${getChannelBadgeClasses(rec.channel)}`}
                >
                  {rec.channel}
                </span>
                {(() => {
                  const outletStatus = getEffectiveOutletStatus(rec);
                  if (!outletStatus) return null;
                  if (outletStatus === 'pending_outlet') {
                    return (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 font-bold">
                        عند المنفذ
                      </span>
                    );
                  }
                  if (outletStatus === 'with_technician') {
                    return (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-violet-50 dark:bg-violet-500/15 text-violet-800 dark:text-violet-300 border border-violet-200 dark:border-violet-500/30 font-bold">
                        <UserCheck className="w-3 h-3" />
                        <span>
                          بذمة: {rec.outletCollectorTechName || rec.deliveryTechnicianName || 'فني'}
                        </span>
                      </span>
                    );
                  }
                  return (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 font-bold">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>
                        مُصفّى
                        {rec.outletCollectorTechName || rec.deliveryTechnicianName
                          ? ` (${rec.outletCollectorTechName || rec.deliveryTechnicianName})`
                          : ''}
                      </span>
                    </span>
                  );
                })()}
                {rec.receiptNumber && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono tabular-nums" dir="ltr">
                    #{rec.receiptNumber}
                  </span>
                )}
                <span className="text-slate-500 dark:text-slate-400 mr-auto tabular-nums">
                  {formatTimeOnlyArabic(rec.createdAt)}
                </span>
              </div>

              {rec.notes && (
                <p className="text-[11px] text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-950 rounded-lg px-2.5 py-1.5 border border-slate-200/70 dark:border-slate-800">
                  {rec.notes}
                </p>
              )}

              <div className="flex items-center gap-1.5 pt-1">
                {hasWhatsAppPhone ? (
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      handleCopyText(msgText, rec.id);
                      void onMarkWhatsAppSent(rec.id);
                    }}
                    className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>إرسال واتساب</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (onOpenWhatsAppSettings) {
                        onOpenWhatsAppSettings();
                      } else {
                        setFormError('يرجى تحديد رقم واتساب التفعيلات من الإعدادات أولاً.');
                      }
                    }}
                    className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors cursor-pointer"
                  >
                    <Settings2 className="w-3.5 h-3.5" />
                    <span>حدد رقم الواتساب</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleCopyText(msgText, rec.id)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 text-xs font-bold cursor-pointer"
                >
                  {copiedId === rec.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => openEditModal(rec)}
                    className="px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30 cursor-pointer"
                    title="تعديل السجل"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <ActionSignatureFooter
                compact
                allUsers={allUsers}
                items={[
                  { label: 'التفعيل بواسطة', name: rec.createdByName, userId: rec.createdById, tone: 'blue' },
                  ...(rec.outletCollectedBy && rec.outletCollectedBy !== rec.createdByName
                    ? [{ label: 'التحصيل', name: rec.outletCollectedBy, tone: 'violet' as const }]
                    : []),
                  ...(rec.outletSettledBy
                    ? [{ label: 'التصفير', name: rec.outletSettledBy, tone: 'emerald' as const }]
                    : []),
                ]}
              />
            </div>
          );
        })}
      </div>
    </>
  );

  return (
    <div className="space-y-4 sm:space-y-5" dir="rtl">
      {/* Activation Entry Form Card */}
      <form
        onSubmit={handleActivateSubmit}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4 shadow-sm dark:shadow-none"
      >
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
          <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Zap className="w-4 h-4 text-teal-600 dark:text-teal-400" />
            <span>تسجيل تفعيل جديد</span>
          </h2>
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
            {todayKey}
          </span>
        </div>

        {/* Core Inputs Row: Name, BG, Receipt # */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              اسم المشترك <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={subscriberName}
              onChange={(e) => setSubscriberName(e.target.value)}
              placeholder="مثال: علي حسن محمد"
              className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              يوزر <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={bg}
              onChange={(e) => setBg(e.target.value)}
              placeholder=""
              dir="ltr"
              className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              <span className="inline-flex items-center gap-1">
                <Receipt className="w-3.5 h-3.5 text-slate-500" />
                <span>رقم الوصل</span>
              </span>
            </label>
            <input
              type="text"
              value={receiptNumber}
              onChange={(e) => setReceiptNumber(e.target.value)}
              placeholder="اختياري — مثال: 1024"
              dir="ltr"
              className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm font-mono tabular-nums text-slate-900 dark:text-white focus:outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
            />
          </div>
        </div>

        {/* Price Selection: 35 / 45 / 65 / 100 */}
        <div className="space-y-1.5">
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
            تحديد السعر <span className="text-rose-500">*</span>
          </label>
          <div className="flex flex-wrap items-center gap-2">
            {ACTIVATION_PRICE_PRESETS.map((preset) => {
              const selected = Number(price) === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setPrice(String(preset));
                    setFormError(null);
                  }}
                  className={`min-w-[68px] px-4 py-2 rounded-xl text-sm font-black tabular-nums border transition-all cursor-pointer ${
                    selected
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-md shadow-emerald-600/20 scale-[1.02]'
                      : 'bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:border-emerald-400 dark:hover:border-emerald-500/50'
                  }`}
                >
                  {preset}
                </button>
              );
            })}
            <input
              type="number"
              min="1"
              step="any"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="سعر آخر"
              dir="ltr"
              className="w-28 px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm font-bold tabular-nums text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        {/* Activation Channel Options */}
        <div className="space-y-2">
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
            التفعيل عن طريق <span className="text-rose-500">*</span>
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {ACTIVATION_CHANNELS.map((opt) => {
              const selected = channel === opt;
              const isDelivery = opt === 'دلفري';
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => {
                    setChannel(opt);
                    if (opt !== 'دلفري') setDeliveryTechId('');
                    setFormError(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 px-2.5 py-2.5 rounded-xl text-xs font-bold border transition-all cursor-pointer text-center ${
                    selected
                      ? isDelivery
                        ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-sm shadow-amber-500/20'
                        : 'bg-teal-600 text-white border-teal-600 shadow-sm shadow-teal-600/20'
                      : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-teal-400 dark:hover:border-teal-500/40'
                  }`}
                >
                  {isDelivery ? (
                    <Truck className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Store className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="leading-tight">{opt}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Conditional Delivery Technician Selector */}
        {channel === 'دلفري' && (
          <div className="p-3.5 rounded-xl bg-amber-50/80 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/35 space-y-2 animate-in fade-in slide-in-from-top-1 duration-150">
            <label className="block text-xs font-black text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
              <Truck className="w-4 h-4 shrink-0" />
              <span>تحديد الفني المستلم للمبلغ <span className="text-rose-600">*</span></span>
            </label>
            <select
              value={deliveryTechId}
              onChange={(e) => {
                setDeliveryTechId(e.target.value);
                setFormError(null);
              }}
              className="w-full sm:max-w-sm px-3 py-2.5 bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-500/40 rounded-xl text-xs sm:text-sm font-bold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 cursor-pointer"
            >
              <option value="">— اختر الفني المستلم للمبلغ —</option>
              {technicians.map((tech) => (
                <option key={tech.id} value={tech.id}>
                  {tech.fullName}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Notes Box AT THE BOTTOM with Smart BG & Name Auto-Cut Paste */}
        <div className="space-y-1.5 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
              <span>الملاحظات (الصق النص هنا لقص الاسم واليوزر تلقائياً)</span>
            </label>
          </div>
          <textarea
            value={notes}
            onChange={(e) => handleNotesChange(e.target.value)}
            onPaste={handleNotesPaste}
            rows={2}
            placeholder="الصق نص يحتوي على اسم المشترك واليوزر ليتم تعبئة الخانات تلقائياً..."
            className="w-full p-3 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500 resize-none"
          />

          {pasteNotice && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-teal-50 dark:bg-teal-500/15 border border-teal-200 dark:border-teal-500/30 text-[11px] font-bold text-teal-800 dark:text-teal-300 animate-in fade-in">
              <span className="flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>{pasteNotice.message}</span>
              </span>
              <button
                type="button"
                onClick={handleUndoPaste}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white dark:bg-slate-900 border border-teal-300 dark:border-teal-500/40 text-teal-700 dark:text-teal-300 hover:bg-teal-100 cursor-pointer"
              >
                <Undo2 className="w-3 h-3" />
                <span>تراجع</span>
              </button>
            </div>
          )}
        </div>

        {/* Form Error */}
        {formError && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        {/* Primary Activate Button */}
        <button
          type="submit"
          disabled={submitting}
          className="w-full py-3 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 disabled:opacity-50 text-white text-sm font-black shadow-lg shadow-emerald-600/20 dark:shadow-emerald-950/40 flex items-center justify-center gap-2 transition-all cursor-pointer"
        >
          <Send className="w-4 h-4" />
          <span>{submitting ? 'جاري حفظ التفعيل...' : 'تفعيل وإرسال عبر الواتساب'}</span>
        </button>

        {/* Last Activated Success & Direct WhatsApp Link */}
        {lastActivated && (
          <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-500/40 space-y-2.5 animate-in fade-in">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-xs sm:text-sm font-black text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  تم تسجيل التفعيل ({lastActivated.record.subscriberName}) بنجاح!
                </span>
              </div>
              <button
                type="button"
                onClick={() => setLastActivated(null)}
                className="p-1 text-emerald-700/70 hover:text-emerald-900 dark:text-emerald-300 cursor-pointer"
                title="إخفاء"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {lastActivated.linkedTask && (
              <div className="px-3 py-2 rounded-lg bg-cyan-50 dark:bg-cyan-950/40 border border-cyan-300 dark:border-cyan-500/40 text-xs font-bold text-cyan-900 dark:text-cyan-200">
                تم ربط تفعيل الدلفري بالمهمة الموجودة ({lastActivated.linkedTask.taskNumber} — {lastActivated.linkedTask.taskType}) التي تحمل نفس اليوزر دون إنشاء مهمة جديدة.
              </div>
            )}

            <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-500/30 text-xs font-mono text-slate-800 dark:text-slate-200 whitespace-pre-line">
              {lastActivated.messageText}
            </div>

            <ActionSignatureFooter
              compact
              allUsers={allUsers}
              className="mt-1 pt-1.5 border-emerald-200/70 dark:border-emerald-500/20"
              items={[
                { label: 'تم التفعيل بواسطة', name: lastActivated.record.createdByName, userId: lastActivated.record.createdById, tone: 'emerald' },
              ]}
            />

            <div className="flex flex-wrap items-center gap-2">
              {hasWhatsAppPhone ? (
                <>
                  <a
                    href={lastActivated.whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      handleCopyText(lastActivated.messageText, 'last');
                      void onMarkWhatsAppSent(lastActivated.record.id);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>
                      {isMobile
                        ? `فتح واتساب وإرسال الرسالة (+${normalizedTargetPhone})`
                        : `فتح المحادثة في واتساب ويب (+${normalizedTargetPhone})`}
                    </span>
                    <ExternalLink className="w-3.5 h-3.5 opacity-80" />
                  </a>
                  <a
                    href={getActivationWhatsAppUrl(
                      activationSettings.whatsappPhone || '',
                      {
                        subscriberName: lastActivated.record.subscriberName,
                        bg: lastActivated.record.bg,
                        price: lastActivated.record.price,
                        channel: lastActivated.record.channel,
                        deliveryTechnicianName: lastActivated.record.deliveryTechnicianName,
                        receiptNumber: lastActivated.record.receiptNumber,
                        notes: lastActivated.record.notes,
                      },
                      '964',
                      'wa_me',
                      activationSettings.whatsappTemplate
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      handleCopyText(lastActivated.messageText, 'last');
                      void onMarkWhatsAppSent(lastActivated.record.id);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                    title="رابط wa.me الرسمي"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span dir="ltr">wa.me</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => handleCopyText(`+${normalizedTargetPhone}`, 'last-phone')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    title="نسخ الرقم للبحث داخل واتساب ويب"
                  >
                    {copiedId === 'last-phone' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedId === 'last-phone' ? 'تم نسخ الرقم' : 'نسخ الرقم'}</span>
                  </button>
                  {!isMobile && (
                    <a
                      href={getActivationWhatsAppUrl(
                        activationSettings.whatsappPhone || '',
                        {
                          subscriberName: lastActivated.record.subscriberName,
                          bg: lastActivated.record.bg,
                          price: lastActivated.record.price,
                          channel: lastActivated.record.channel,
                          deliveryTechnicianName: lastActivated.record.deliveryTechnicianName,
                          receiptNumber: lastActivated.record.receiptNumber,
                          notes: lastActivated.record.notes,
                        },
                        '964',
                        'app',
                        activationSettings.whatsappTemplate
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        handleCopyText(lastActivated.messageText, 'last');
                        void onMarkWhatsAppSent(lastActivated.record.id);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold hover:bg-emerald-50 dark:hover:bg-emerald-500/10 transition-colors"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>فتح بالتطبيق</span>
                    </a>
                  )}
                </>
              ) : (
                onOpenWhatsAppSettings && (
                  <button
                    type="button"
                    onClick={onOpenWhatsAppSettings}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors cursor-pointer"
                  >
                    <Settings2 className="w-3.5 h-3.5" />
                    <span>حدد رقم الواتساب من الإعدادات لإرسال الرسالة</span>
                  </button>
                )
              )}

              <button
                type="button"
                onClick={() => handleCopyText(lastActivated.messageText, 'last')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                {copiedId === 'last' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedId === 'last' ? 'تم النسخ' : 'نسخ الرسالة'}</span>
              </button>
            </div>
          </div>
        )}
      </form>

      {/* Outlet Balances, Technician Custody & Settlements Panel */}
      <OutletCollectionsPanel
        technicians={technicians}
        activations={activations}
        outletSettlements={outletSettlements}
        selectedDateKey={selectedDateKey}
        outletPhones={activationSettings.outletPhones}
        onOpenWhatsAppSettings={onOpenWhatsAppSettings}
        onCollectOutletToTechnician={onCollectOutletToTechnician}
        onSettleTechnicianOutletDebt={onSettleTechnicianOutletDebt}
        onFilterByOutlet={(ch) => {
          setChannelFilter(ch);
        }}
      />

      {/* Day-by-Day Records Section */}
      <div className="space-y-3">
        {/* Controls Toolbar */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 shadow-sm dark:shadow-none">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* Day Switcher (strict day-by-day + jump to any day in last 7 days) */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedDateKey(todayKey)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                  selectedDateKey === todayKey
                    ? 'bg-teal-600 text-white border-teal-600'
                    : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-teal-400'
                }`}
              >
                اليوم
              </button>
              <button
                type="button"
                onClick={() => setSelectedDateKey(yesterdayKey)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                  selectedDateKey === yesterdayKey
                    ? 'bg-teal-600 text-white border-teal-600'
                    : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-teal-400'
                }`}
              >
                أمس
              </button>

              <div className="inline-flex items-center gap-1 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-1.5 py-1">
                <button
                  type="button"
                  disabled={selectedDateKey <= oldestAllowedDateKey}
                  onClick={() =>
                    setSelectedDateKey((prev) => {
                      const next = shiftDateKey(prev, -1);
                      return next < oldestAllowedDateKey ? oldestAllowedDateKey : next;
                    })
                  }
                  className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-35 disabled:cursor-not-allowed text-slate-700 dark:text-slate-300 cursor-pointer"
                  title="اليوم السابق"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <div className="flex items-center gap-1.5 px-1">
                  <Calendar className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
                  <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 hidden sm:inline">
                    العودة ليوم:
                  </span>
                  <input
                    type="date"
                    min={oldestAllowedDateKey}
                    max={todayKey}
                    value={selectedDateKey}
                    onChange={(e) => {
                      if (e.target.value) {
                        setSelectedDateKey(e.target.value);
                      }
                    }}
                    className="bg-transparent text-xs font-bold tabular-nums text-slate-900 dark:text-white focus:outline-none cursor-pointer"
                    dir="ltr"
                  />
                </div>
                <button
                  type="button"
                  disabled={selectedDateKey >= todayKey}
                  onClick={() =>
                    setSelectedDateKey((prev) => {
                      const next = shiftDateKey(prev, 1);
                      return next > todayKey ? todayKey : next;
                    })
                  }
                  className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-35 disabled:cursor-not-allowed text-slate-700 dark:text-slate-300 cursor-pointer"
                  title="اليوم التالي"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>

              <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
                يُحتفظ بالسجل لمدة 7 أيام ثم يُحذف تلقائياً
              </span>
            </div>

            {/* Export Excel Button */}
            <button
              type="button"
              disabled={filteredRecords.length === 0}
              onClick={handleExportExcel}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-black shadow-sm transition-colors cursor-pointer shrink-0"
            >
              <Download className="w-4 h-4" />
              <span>تصدير هذا اليوم Excel</span>
            </button>
          </div>

          {/* Search & Channel Filters */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute right-3 top-2.5 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="بحث بالاسم، اليوزر، رقم الوصل، الفني أو الملاحظات..."
                className="w-full pr-9 pl-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:border-teal-500"
              />
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setChannelFilter('all')}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
                  channelFilter === 'all'
                    ? 'bg-teal-600 text-white border-teal-600'
                    : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                }`}
              >
                الكل
              </button>
              {ACTIVATION_CHANNELS.map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setChannelFilter(ch)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
                    channelFilter === ch
                      ? 'bg-teal-600 text-white border-teal-600'
                      : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {ch}
                </button>
              ))}
            </div>
          </div>
        </div>

        {resetSuccessMsg && (
          <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-2 animate-in fade-in">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{resetSuccessMsg}</span>
          </div>
        )}

        {/* Daily KPI Strip (strictly for the selected day — collected supports shift reset) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 shadow-sm dark:shadow-none">
            <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
              عدد تفعيلات {selectedDateKey === todayKey ? 'اليوم' : selectedDateKey}
            </div>
            <div className="text-2xl font-black text-slate-900 dark:text-white mt-0.5 tabular-nums">
              {stats.count}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-500/30 rounded-2xl p-3.5 shadow-sm dark:shadow-none space-y-1">
            <div className="flex items-start justify-between gap-2">
              <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1 min-w-0">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  المبالغ المحصله {selectedDateKey === todayKey ? 'اليوم' : selectedDateKey} ({stats.collectedCount})
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {selectedDayResetHistory.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowResetHistoryModal(true)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-[10px] font-bold transition-colors cursor-pointer"
                    title="سجل التصفير لهذا اليوم"
                  >
                    <History className="w-3 h-3" />
                    <span className="tabular-nums">{selectedDayResetHistory.length}</span>
                  </button>
                )}
                {onResetCollectedToday && selectedDateKey === todayKey && (
                  <button
                    type="button"
                    disabled={fullShiftStats.collectedAmount <= 0 && fullShiftStats.collectedCount <= 0}
                    onClick={() => {
                      setResetError(null);
                      setShowResetConfirmModal(true);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 dark:disabled:text-slate-500 text-white text-[10px] font-bold transition-colors cursor-pointer disabled:cursor-not-allowed"
                    title="تصفير المبالغ المحصلة اليوم لبدء دوام موظف جديد من الصفر"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>تصفير</span>
                  </button>
                )}
              </div>
            </div>
            <div className="text-2xl font-black text-emerald-700 dark:text-emerald-300 tabular-nums">
              {stats.collectedAmount}
            </div>
            <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums truncate">
              شوب: {stats.shopAmount} · دلفري مُصفّى: {stats.deliveryAmount} · منافذ مُصفّاة: {stats.settledOutletsAmount}
            </div>
            {activeCollectedReset && (
              <div className="pt-1 border-t border-emerald-100 dark:border-emerald-500/20 flex flex-wrap items-center justify-between gap-1 text-[10px] text-emerald-800 dark:text-emerald-300/90 tabular-nums">
                <span className="truncate">
                  آخر تصفير: {formatTimeOnlyArabic(activeCollectedReset.atIso)} — {activeCollectedReset.byName}
                </span>
                <span className="font-bold text-slate-500 dark:text-slate-400 shrink-0">
                  إجمالي اليوم الكلي: {stats.fullDayCollectedAmount}
                </span>
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-500/30 rounded-2xl p-3.5 shadow-sm dark:shadow-none">
            <div className="text-[11px] font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>
                المبالغ الغير محصله {selectedDateKey === todayKey ? 'اليوم' : selectedDateKey} ({stats.uncollectedCount})
              </span>
            </div>
            <div className="text-2xl font-black text-amber-700 dark:text-amber-300 mt-0.5 tabular-nums">
              {stats.uncollectedAmount}
            </div>
            <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 mt-1 tabular-nums truncate">
              بذمة المنافذ: {stats.pendingOutletsAmount} · بذمة الفنيين: {stats.withTechniciansAmount}
            </div>
          </div>
        </div>

        {/* Delivery Tech Breakdown Strip (when delivery activations exist) */}
        {deliveryTechSummary.length > 0 && (
          <div className="bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-2xl p-3 flex flex-wrap items-center gap-2 text-xs">
            <span className="font-black text-amber-900 dark:text-amber-300 flex items-center gap-1.5 ml-1">
              <Truck className="w-4 h-4 shrink-0" />
              <span>مبالغ الدلفري حسب الفني:</span>
            </span>
            {deliveryTechSummary.map((item) => (
              <span
                key={item.name}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-500/30 font-bold text-slate-800 dark:text-slate-200"
              >
                <span>{item.name}</span>
                <span className="text-amber-700 dark:text-amber-300 tabular-nums">
                  ({item.count}) — {item.total}
                </span>
              </span>
            ))}
          </div>
        )}

        {/* Saved Records List (strictly for the selected day) */}
        {filteredRecords.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center space-y-2 shadow-sm dark:shadow-none">
            <Zap className="w-9 h-9 mx-auto text-slate-300 dark:text-slate-600" />
            <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
              {`لا توجد تفعيلات مسجلة ليوم ${selectedDateKey}`}
            </p>
            {(channelFilter !== 'all' || searchQuery) && (
              <button
                type="button"
                onClick={() => {
                  setChannelFilter('all');
                  setSearchQuery('');
                }}
                className="text-xs font-bold text-teal-600 dark:text-teal-400 hover:underline cursor-pointer"
              >
                إعادة ضبط البحث والفلاتر
              </button>
            )}
          </div>
        ) : (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm dark:shadow-none">
            <div className="px-4 py-3 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                <Calendar className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                <span>{formatArabicDayHeading(selectedDateKey)}</span>
              </div>
              <div className="flex items-center gap-2 text-xs font-bold">
                <span className="px-2.5 py-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300 tabular-nums">
                  {filteredRecords.length} سجل
                </span>
              </div>
            </div>
            {renderRecordRows(filteredRecords)}
          </div>
        )}
      </div>

      {/* Edit Activation Modal (replaces record deletion) */}
      {editingRecord && (() => {
        const isSettled = editingRecord.outletCollectionStatus === 'settled';
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
            onClick={closeEditModal}
            dir="rtl"
          >
            <form
              onSubmit={handleSaveEdit}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30 flex items-center justify-center shrink-0">
                    <Pencil className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                      تعديل سجل التفعيل
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      تاريخ التسجيل: {editingRecord.dateKey} · {formatTimeOnlyArabic(editingRecord.createdAt)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeEditModal}
                  disabled={savingEdit}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  title="إغلاق"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isSettled && (
                <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-[11px] font-bold text-emerald-800 dark:text-emerald-300 flex items-start gap-2">
                  <Lock className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    هذا السجل مُصفّى مالياً بالفعل، لذلك السعر وجهة التفعيل والفني مقفلة لحماية دقة الحسابات. يمكنك تعديل الاسم وBG ورقم الوصل والملاحظات فقط.
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    اسم المشترك <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    maxLength={120}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                    placeholder="اسم المشترك"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    يوزر <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={editBg}
                    onChange={(e) => setEditBg(e.target.value)}
                    maxLength={120}
                    dir="ltr"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                    placeholder=""
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    السعر <span className="text-rose-500">*</span>
                  </label>
                  <div className="flex flex-wrap gap-1.5 mb-1.5">
                    {ACTIVATION_PRICE_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        disabled={isSettled}
                        onClick={() => setEditPrice(String(preset))}
                        className={`px-2.5 py-1 rounded-lg text-xs font-black border tabular-nums transition-colors ${
                          Number(editPrice) === preset
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        } ${isSettled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  <input
                    type="number"
                    min={1}
                    max={10000000}
                    disabled={isSettled}
                    value={editPrice}
                    onChange={(e) => setEditPrice(e.target.value)}
                    className={`w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm font-bold tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40 ${
                      isSettled ? 'opacity-60 cursor-not-allowed' : ''
                    }`}
                    placeholder="السعر"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    رقم الوصل
                  </label>
                  <input
                    type="text"
                    value={editReceiptNumber}
                    onChange={(e) => setEditReceiptNumber(e.target.value)}
                    maxLength={60}
                    dir="ltr"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm font-mono tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                    placeholder="اختياري"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  التفعيل عن طريق
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {ACTIVATION_CHANNELS.map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      disabled={isSettled}
                      onClick={() => {
                        setEditChannel(ch);
                        if (ch !== 'دلفري') setEditDeliveryTechId('');
                      }}
                      className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                        editChannel === ch
                          ? 'bg-teal-600 text-white border-teal-600'
                          : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      } ${isSettled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
                    >
                      {ch}
                    </button>
                  ))}
                </div>
              </div>

              {editChannel === 'دلفري' && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    الفني المستلم (يبقى المبلغ بذمته لحين التصفير) <span className="text-rose-500">*</span>
                  </label>
                  <select
                    disabled={isSettled}
                    value={editDeliveryTechId}
                    onChange={(e) => setEditDeliveryTechId(e.target.value)}
                    className={`w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40 ${
                      isSettled ? 'opacity-60 cursor-not-allowed' : ''
                    }`}
                  >
                    <option value="">اختر الفني...</option>
                    {technicians.map((tech) => (
                      <option key={tech.id} value={tech.id}>
                        {tech.fullName}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  ملاحظات
                </label>
                <textarea
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  maxLength={500}
                  rows={2}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40 resize-none"
                  placeholder="ملاحظات اختيارية..."
                />
              </div>

              {editError && (
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{editError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={closeEditModal}
                  disabled={savingEdit}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black shadow-sm disabled:opacity-60 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>{savingEdit ? 'جاري الحفظ...' : 'حفظ التعديل'}</span>
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      {/* Confirm Shift Reset Modal */}
      {showResetConfirmModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in duration-150"
          dir="rtl"
          onClick={() => !isResettingCollected && setShowResetConfirmModal(false)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-500/40 rounded-2xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-emerald-50/70 dark:bg-emerald-950/30 border-b border-emerald-200/80 dark:border-emerald-500/30 flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                  <RotateCcw className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                    تصفير المبالغ المحصلة اليوم
                  </h3>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                    عند التصفير يبدأ حساب المبالغ المحصلة من الصفر للموظف التالي عند تسجيل دخوله.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isResettingCollected}
                onClick={() => setShowResetConfirmModal(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-emerald-100/70 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                title="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400 font-semibold">
                    المبلغ المحصل الذي سيتم تصفيره:
                  </span>
                  <span className="text-xl font-black text-emerald-700 dark:text-emerald-300 tabular-nums">
                    {fullShiftStats.collectedAmount}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                  <span>عدد التفعيلات: {fullShiftStats.collectedCount}</span>
                  <span>
                    شوب: {fullShiftStats.shopAmount} · دلفري: {fullShiftStats.deliveryAmount} · منافذ: {fullShiftStats.settledOutletsAmount}
                  </span>
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-500/30 text-[11px] text-amber-900 dark:text-amber-200 leading-relaxed">
                <strong>ملاحظة:</strong> لا يتم حذف أي سجل تفعيل؛ تبقى جميع السجلات محفوظة في القائمة وملف Excel، ويتم فقط تصفير عدّاد «المبالغ المحصله اليوم» وتسجيل عملية التصفير باسمك.
              </div>

              {resetError && (
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{resetError}</span>
                </div>
              )}

              <ActionSignatureFooter
                compact
                items={[
                  {
                    label: 'سيُصفَّر بواسطة',
                    name: currentUser.fullName,
                    role: currentUser.role,
                    roleLabel: getAccountRoleLabel(currentUser.role, currentUser),
                    tone: 'emerald',
                  },
                ]}
              />
            </div>

            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isResettingCollected}
                onClick={() => setShowResetConfirmModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={isResettingCollected}
                onClick={handleConfirmResetCollected}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black shadow-sm disabled:opacity-60 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{isResettingCollected ? 'جاري التصفير...' : 'تأكيد التصفير الآن'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Shift Reset History Modal */}
      {showResetHistoryModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in duration-150"
          dir="rtl"
          onClick={() => setShowResetHistoryModal(false)}
        >
          <div
            className="w-full max-w-lg max-h-[85vh] flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <h3 className="text-sm font-black text-slate-900 dark:text-white">
                  سجل تصفير المبالغ المحصلة — {selectedDateKey}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowResetHistoryModal(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                title="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-2.5 text-xs">
              {selectedDayResetHistory.length === 0 ? (
                <p className="text-center text-slate-500 dark:text-slate-400 py-6">
                  لا توجد عمليات تصفير مسجلة لهذا اليوم.
                </p>
              ) : (
                selectedDayResetHistory.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-black text-emerald-700 dark:text-emerald-300 text-sm tabular-nums">
                        {item.previousCollectedAmount}
                        <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 mr-1.5">
                          ({item.previousCollectedCount} تفعيل)
                        </span>
                      </span>
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatTimeOnlyArabic(item.resetAt)}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                      شوب: {item.shopAmount} · دلفري مُصفّى: {item.deliveryAmount} · منافذ مُصفّاة: {item.settledOutletsAmount}
                    </div>
                    <ActionSignatureFooter
                      compact
                      allUsers={allUsers}
                      items={[
                        { label: 'بواسطة', name: item.resetByName, userId: item.resetById, tone: 'emerald' },
                      ]}
                    />
                  </div>
                ))
              )}
            </div>

            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end">
              <button
                type="button"
                onClick={() => setShowResetHistoryModal(false)}
                className="px-4 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
