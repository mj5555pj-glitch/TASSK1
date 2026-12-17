import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  GraduationCap,
  Clock,
  Award,
  RotateCcw,
  ChevronLeft,
  BookOpen,
  Router,
  Cpu,
  Cable,
  Layers,
  KeyRound,
  AlertCircle,
  Trophy,
  History,
  Check,
  Sparkles,
} from 'lucide-react';
import { QuizAttempt, QuizCategoryId, QuizTopicId, User } from '../types';
import {
  buildQuizSession,
  getTopicMeta,
  QUIZ_CATEGORY_LABELS,
  QUIZ_TOPIC_CATEGORIES,
  ShuffledQuizQuestion,
  TECHNICIAN_QUIZ_QUESTIONS,
} from '../data/technicianQuizQuestions';
import { formatQuizDuration } from '../utils/quizRanking';
import { formatArabicDateTime } from '../utils/time';

interface Props {
  technician: User;
  attempts: QuizAttempt[];
  onSubmitAttempt: (payload: {
    technicianId: string;
    technicianName: string;
    category: QuizCategoryId;
    categoryLabel: string;
    totalQuestions: number;
    correctCount: number;
    wrongCount: number;
    points: number;
    maxPoints: number;
    percentage: number;
    durationSeconds: number;
  }) => Promise<QuizAttempt>;
}

interface AnswerRecord {
  item: ShuffledQuizQuestion;
  selectedIndex: number;
  isCorrect: boolean;
  earnedPoints: number;
}

const OPTION_LETTERS = ['أ', 'ب', 'ج', 'د'];

const TOPIC_ICONS: Record<QuizTopicId, React.ReactNode> = {
  router_issues: <Router className="w-4 h-4" />,
  onu_issues: <Cpu className="w-4 h-4" />,
  fiber_optic: <Cable className="w-4 h-4" />,
  router_types: <Layers className="w-4 h-4" />,
  router_login: <KeyRound className="w-4 h-4" />,
};

export const TechnicianQuizPage: React.FC<Props> = ({
  technician,
  attempts,
  onSubmitAttempt,
}) => {
  const [phase, setPhase] = useState<'hub' | 'active' | 'result'>('hub');
  const [selectedCategory, setSelectedCategory] = useState<QuizCategoryId>('all');
  const [sessionQuestions, setSessionQuestions] = useState<ShuffledQuizQuestion[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [answerHistory, setAnswerHistory] = useState<AnswerRecord[]>([]);
  const [startedAtMs, setStartedAtMs] = useState<number>(Date.now());
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [savingResult, setSavingResult] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lastSavedAttempt, setLastSavedAttempt] = useState<QuizAttempt | null>(null);
  const [showReview, setShowReview] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);

  const myAttempts = useMemo(
    () =>
      attempts
        .filter((a) => a.technicianId === technician.id)
        .sort(
          (a, b) =>
            new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime()
        ),
    [attempts, technician.id]
  );

  const personalStats = useMemo(() => {
    if (myAttempts.length === 0) {
      return {
        bestPoints: 0,
        totalPoints: 0,
        attemptsCount: 0,
        avgPercentage: 0,
      };
    }
    const bestPoints = myAttempts.reduce((max, a) => Math.max(max, Number(a.points) || 0), 0);
    const totalPoints = myAttempts.reduce((sum, a) => sum + (Number(a.points) || 0), 0);
    const avgPercentage = Math.round(
      myAttempts.reduce((sum, a) => sum + (Number(a.percentage) || 0), 0) / myAttempts.length
    );
    return {
      bestPoints,
      totalPoints,
      attemptsCount: myAttempts.length,
      avgPercentage,
    };
  }, [myAttempts]);

  // Live timer while exam is active
  useEffect(() => {
    if (phase !== 'active') return;
    const interval = window.setInterval(() => {
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - startedAtMs) / 1000)));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [phase, startedAtMs]);

  const startQuiz = (category: QuizCategoryId) => {
    const questions = buildQuizSession(category);
    setSelectedCategory(category);
    setSessionQuestions(questions);
    setCurrentIndex(0);
    setSelectedOption(null);
    setAnswerHistory([]);
    setStartedAtMs(Date.now());
    setElapsedSeconds(0);
    setSaveError(null);
    setLastSavedAttempt(null);
    setShowReview(false);
    setConfirmExit(false);
    setPhase('active');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const currentItem = sessionQuestions[currentIndex] || null;
  const livePointsEarned = answerHistory.reduce((sum, r) => sum + r.earnedPoints, 0);
  const totalMaxPoints = sessionQuestions.reduce((sum, item) => sum + item.question.points, 0);

  const handleSelectOption = (optionIdx: number) => {
    if (!currentItem || selectedOption !== null) return;
    setSelectedOption(optionIdx);
    const isCorrect = optionIdx === currentItem.correctIndex;
    const earnedPoints = isCorrect ? currentItem.question.points : 0;
    setAnswerHistory((prev) => [
      ...prev,
      {
        item: currentItem,
        selectedIndex: optionIdx,
        isCorrect,
        earnedPoints,
      },
    ]);
  };

  const persistAttempt = async (records: AnswerRecord[], finalDurationSec: number) => {
    const totalQuestions = records.length;
    const correctCount = records.filter((r) => r.isCorrect).length;
    const wrongCount = totalQuestions - correctCount;
    const points = records.reduce((sum, r) => sum + r.earnedPoints, 0);
    const maxPoints = records.reduce((sum, r) => sum + r.item.question.points, 0);
    const percentage = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;

    setSavingResult(true);
    setSaveError(null);
    try {
      const saved = await onSubmitAttempt({
        technicianId: technician.id,
        technicianName: technician.fullName,
        category: selectedCategory,
        categoryLabel: QUIZ_CATEGORY_LABELS[selectedCategory],
        totalQuestions,
        correctCount,
        wrongCount,
        points,
        maxPoints,
        percentage,
        durationSeconds: finalDurationSec,
      });
      setLastSavedAttempt(saved);
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? err.message
          : 'تعذر حفظ نتيجة الاختبار في السجل، يمكنك المحاولة مجدداً.'
      );
    } finally {
      setSavingResult(false);
    }
  };

  const handleNextQuestion = () => {
    if (selectedOption === null) return;
    if (currentIndex + 1 < sessionQuestions.length) {
      setCurrentIndex((idx) => idx + 1);
      setSelectedOption(null);
      setConfirmExit(false);
    } else {
      const finalDuration = Math.max(1, Math.floor((Date.now() - startedAtMs) / 1000));
      setElapsedSeconds(finalDuration);
      setPhase('result');
      void persistAttempt(answerHistory, finalDuration);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const getDifficultyLabel = (diff: 'easy' | 'medium' | 'hard') => {
    switch (diff) {
      case 'easy':
        return 'أساسي';
      case 'medium':
        return 'متوسط';
      case 'hard':
        return 'متقدم';
    }
  };

  // ==================== HUB PHASE ====================
  if (phase === 'hub') {
    return (
      <div className="space-y-5" dir="rtl">
        {/* Personal Stats Summary Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              أعلى نقاط حققتها
            </div>
            <div className="text-2xl font-black text-blue-600 dark:text-blue-400 tabular-nums mt-1">
              {personalStats.bestPoints}{' '}
              <span className="text-xs font-semibold text-slate-500">نقطة</span>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              مجموع نقاطك
            </div>
            <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 tabular-nums mt-1">
              {personalStats.totalPoints}{' '}
              <span className="text-xs font-semibold text-slate-500">نقطة</span>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              الاختبارات المكتملة
            </div>
            <div className="text-2xl font-black text-slate-900 dark:text-white tabular-nums mt-1">
              {personalStats.attemptsCount}{' '}
              <span className="text-xs font-semibold text-slate-500">اختبار</span>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              متوسط الدقة
            </div>
            <div className="text-2xl font-black text-amber-600 dark:text-amber-400 tabular-nums mt-1">
              {personalStats.avgPercentage}%
            </div>
          </div>
        </div>

        {/* Featured Comprehensive Exam Modes */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                ابدأ اختبار صيانة الشبكات والإنترنت
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                بنك أسئلة يحتوي على {TECHNICIAN_QUIZ_QUESTIONS.length} سؤالاً عملياً (4 خيارات لكل سؤال: إجابة صحيحة و3 غير صحيحة) · تُرسل نقاطك تلقائياً لترتيب الأفضل لدى المدير ومسؤول الصيانات
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <button
              type="button"
              onClick={() => startQuiz('all')}
              className="p-4 sm:p-5 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-right transition-all cursor-pointer shadow-sm flex flex-col justify-between gap-3 group"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-blue-100">
                    موصى به · شامل جميع الأقسام الخمسة
                  </div>
                  <div className="text-lg font-black">اختبار شامل عشوائي (15 سؤال)</div>
                  <p className="text-xs text-blue-100/90 leading-relaxed">
                    3 أسئلة من كل قسم: الراوتر، الأونيو، الكيبل الضوئي، أنواع الراوترات، والدخولية
                  </p>
                </div>
                <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                  <GraduationCap className="w-5 h-5" />
                </div>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-white/15 text-xs font-bold">
                <span>ابدأ الاختبار الآن</span>
                <ChevronLeft className="w-4 h-4 transition-transform group-hover:-translate-x-1" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => startQuiz('challenge')}
              className="p-4 sm:p-5 rounded-2xl bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-700 text-white text-right transition-all cursor-pointer shadow-sm flex flex-col justify-between gap-3 group"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-slate-300 dark:text-indigo-100">
                    لتحقيق أعلى عدد نقاط في الترتيب
                  </div>
                  <div className="text-lg font-black">تحدي الخبراء الكامل (30 سؤال)</div>
                  <p className="text-xs text-slate-300 dark:text-indigo-100/90 leading-relaxed">
                    اختبار موسّع من 30 سؤالاً متنوعاً لرفع رصيدك وتصدر قائمة أفضل الفنيين
                  </p>
                </div>
                <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                  <Trophy className="w-5 h-5 text-amber-300" />
                </div>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-white/15 text-xs font-bold">
                <span>ابدأ تحدي الـ 30 سؤالاً</span>
                <ChevronLeft className="w-4 h-4 transition-transform group-hover:-translate-x-1" />
              </div>
            </button>
          </div>
        </div>

        {/* 5 Specialized Topic Tests */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3.5">
          <div>
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
              اختبارات تخصصية حسب القسم (10 أسئلة لكل اختبار)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              اختر قسماً محدداً لاختبار معلوماتك الميدانية بدقة
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {QUIZ_TOPIC_CATEGORIES.map((cat) => {
              const countInBank = TECHNICIAN_QUIZ_QUESTIONS.filter(
                (q) => q.category === cat.id
              ).length;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => startQuiz(cat.id)}
                  className="p-4 rounded-xl bg-slate-50 hover:bg-blue-50/60 dark:bg-slate-950/70 dark:hover:bg-slate-800/80 border border-slate-200 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-500/40 text-right transition-all cursor-pointer flex flex-col justify-between gap-3 group"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="w-8 h-8 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                        {TOPIC_ICONS[cat.id]}
                      </div>
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                        {countInBank} سؤال بالبنك
                      </span>
                    </div>
                    <div className="text-sm font-extrabold text-slate-900 dark:text-white group-hover:text-blue-700 dark:group-hover:text-blue-300">
                      {cat.label}
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                      {cat.description}
                    </p>
                  </div>

                  <div className="flex items-center justify-between text-xs font-bold text-blue-600 dark:text-blue-400 pt-2 border-t border-slate-200/80 dark:border-slate-800">
                    <span>بدء الاختبار (10 أسئلة)</span>
                    <ChevronLeft className="w-4 h-4 transition-transform group-hover:-translate-x-1" />
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Technician's Own Attempts Log */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-slate-500 dark:text-slate-400" />
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                سجل اختباراتك السابقة ({myAttempts.length})
              </h3>
            </div>
          </div>

          {myAttempts.length === 0 ? (
            <div className="p-6 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500 dark:text-slate-400">
              لم تقم بأي اختبار بعد. ابدأ أول اختبار الآن لتسجيل نقاطك في لوحة الترتيب.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {myAttempts.slice(0, 12).map((att) => (
                <div
                  key={att.id}
                  className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="font-bold text-slate-900 dark:text-white">
                      {att.categoryLabel}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 flex-wrap tabular-nums">
                      <span>{formatArabicDateTime(att.completedAt)}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        صحيح: {att.correctCount} / {att.totalQuestions}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>المدة: {formatQuizDuration(att.durationSeconds)}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 tabular-nums">
                    <span
                      className={`font-black text-sm ${
                        att.percentage >= 80
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : att.percentage >= 60
                            ? 'text-blue-600 dark:text-blue-400'
                            : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {att.percentage}%
                    </span>
                    <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                      |
                    </span>
                    <span className="font-black text-sm text-slate-900 dark:text-white">
                      {att.points}{' '}
                      <span className="text-[11px] font-semibold text-slate-500">نقطة</span>
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ==================== ACTIVE QUIZ PHASE ====================
  if (phase === 'active' && currentItem) {
    const progressPercent = Math.round(
      ((currentIndex + (selectedOption !== null ? 1 : 0)) / sessionQuestions.length) * 100
    );
    const topicMeta = getTopicMeta(currentItem.question.category);
    const isAnswered = selectedOption !== null;
    const isLastQuestion = currentIndex + 1 >= sessionQuestions.length;

    return (
      <div className="max-w-3xl mx-auto space-y-4" dir="rtl">
        {/* Progress & Live Score Header */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300 font-bold tabular-nums">
              <span>
                السؤال {currentIndex + 1} من {sessionQuestions.length}
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-blue-600 dark:text-blue-400">{topicMeta.shortLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="text-slate-500 dark:text-slate-400">
                {getDifficultyLabel(currentItem.question.difficulty)} ({currentItem.question.points} نقطة)
              </span>
            </div>

            <div className="flex items-center gap-3 tabular-nums">
              <span className="flex items-center gap-1 font-bold text-emerald-700 dark:text-emerald-400">
                <Award className="w-4 h-4" />
                <span>{livePointsEarned} نقطة</span>
              </span>
              <span className="flex items-center gap-1 text-slate-500 dark:text-slate-400 font-semibold">
                <Clock className="w-3.5 h-3.5" />
                <span>{formatQuizDuration(elapsedSeconds)}</span>
              </span>
            </div>
          </div>

          <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-blue-600 transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        {/* Question Card + 4 Answer Options Underneath */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 shadow-sm space-y-5">
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {QUIZ_CATEGORY_LABELS[selectedCategory]}
            </div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white leading-relaxed">
              {currentItem.question.question}
            </h2>
          </div>

          {/* 4 Multiple-Choice Options Underneath (3 Incorrect + 1 Correct, Shuffled) */}
          <div className="space-y-2.5">
            {currentItem.options.map((optText, idx) => {
              const isSelected = selectedOption === idx;
              const isCorrectOption = idx === currentItem.correctIndex;

              let buttonClasses =
                'bg-slate-50 hover:bg-blue-50/70 dark:bg-slate-950/70 dark:hover:bg-slate-800/80 border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-500/50 text-slate-800 dark:text-slate-100';
              let letterClasses =
                'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200';

              if (isAnswered) {
                if (isCorrectOption) {
                  buttonClasses =
                    'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500 dark:border-emerald-500/70 text-emerald-950 dark:text-emerald-100';
                  letterClasses =
                    'bg-emerald-600 border-emerald-600 text-white';
                } else if (isSelected) {
                  buttonClasses =
                    'bg-rose-50 dark:bg-rose-950/50 border-rose-500 dark:border-rose-500/70 text-rose-950 dark:text-rose-100';
                  letterClasses =
                    'bg-rose-600 border-rose-600 text-white';
                } else {
                  buttonClasses =
                    'bg-slate-50/50 dark:bg-slate-950/40 border-slate-200/70 dark:border-slate-800/70 text-slate-500 dark:text-slate-500 opacity-75';
                  letterClasses =
                    'bg-slate-100 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-400';
                }
              }

              return (
                <button
                  key={idx}
                  type="button"
                  disabled={isAnswered}
                  onClick={() => handleSelectOption(idx)}
                  className={`w-full p-3.5 sm:p-4 rounded-xl border text-right transition-all flex items-center justify-between gap-3 ${
                    isAnswered ? 'cursor-default' : 'cursor-pointer active:scale-[0.995]'
                  } ${buttonClasses}`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span
                      className={`w-7 h-7 rounded-lg border text-xs font-black flex items-center justify-center shrink-0 mt-0.5 ${letterClasses}`}
                    >
                      {isAnswered && isCorrectOption ? (
                        <Check className="w-4 h-4" />
                      ) : isAnswered && isSelected ? (
                        <XCircle className="w-4 h-4" />
                      ) : (
                        OPTION_LETTERS[idx]
                      )}
                    </span>
                    <span className="text-sm font-semibold leading-relaxed">{optText}</span>
                  </div>

                  {isAnswered && isCorrectOption && (
                    <span className="text-xs font-extrabold text-emerald-700 dark:text-emerald-400 shrink-0 whitespace-nowrap">
                      الإجابة الصحيحة
                    </span>
                  )}
                  {isAnswered && isSelected && !isCorrectOption && (
                    <span className="text-xs font-extrabold text-rose-700 dark:text-rose-400 shrink-0 whitespace-nowrap">
                      إجابة خاطئة
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Immediate Technical Explanation after Answering */}
          {isAnswered && (
            <div
              className={`p-4 rounded-xl border space-y-1.5 ${
                selectedOption === currentItem.correctIndex
                  ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-500/35'
                  : 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-500/35'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs font-extrabold">
                <span
                  className={`flex items-center gap-1.5 ${
                    selectedOption === currentItem.correctIndex
                      ? 'text-emerald-800 dark:text-emerald-300'
                      : 'text-rose-700 dark:text-rose-300'
                  }`}
                >
                  {selectedOption === currentItem.correctIndex ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>أحسنت! إجابة صحيحة (+{currentItem.question.points} نقطة)</span>
                    </>
                  ) : (
                    <>
                      <XCircle className="w-4 h-4 shrink-0" />
                      <span>إجابة غير صحيحة (0 نقطة) — لاحظ الإجابة الصحيحة بالأخضر</span>
                    </>
                  )}
                </span>
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                <strong className="text-slate-900 dark:text-white">توضيح فني: </strong>
                {currentItem.question.explanation}
              </p>
            </div>
          )}

          {/* Footer Action Controls */}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            {!confirmExit ? (
              <button
                type="button"
                onClick={() => setConfirmExit(true)}
                className="px-3 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
              >
                إلغاء الاختبار
              </button>
            ) : (
              <div className="flex items-center gap-2 text-xs">
                <span className="font-bold text-rose-700 dark:text-rose-400">
                  تأكيد الخروج دون حفظ؟
                </span>
                <button
                  type="button"
                  onClick={() => setPhase('hub')}
                  className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer"
                >
                  نعم، خروج
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmExit(false)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold cursor-pointer"
                >
                  تراجع
                </button>
              </div>
            )}

            <button
              type="button"
              disabled={!isAnswered}
              onClick={handleNextQuestion}
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:dark:bg-slate-800 disabled:text-slate-400 text-white text-xs sm:text-sm font-extrabold transition-colors flex items-center gap-2 cursor-pointer disabled:cursor-not-allowed"
            >
              <span>{isLastQuestion ? 'عرض النتيجة وحفظ النقاط' : 'السؤال التالي'}</span>
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ==================== RESULT PHASE ====================
  const correctCount = answerHistory.filter((r) => r.isCorrect).length;
  const wrongCount = answerHistory.length - correctCount;
  const percentage =
    answerHistory.length > 0 ? Math.round((correctCount / answerHistory.length) * 100) : 0;

  return (
    <div className="max-w-3xl mx-auto space-y-5" dir="rtl">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm text-center space-y-5">
        <div
          className={`w-16 h-16 mx-auto rounded-2xl flex items-center justify-center border ${
            percentage >= 80
              ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/35 text-emerald-600 dark:text-emerald-400'
              : percentage >= 60
                ? 'bg-blue-50 dark:bg-blue-500/15 border-blue-200 dark:border-blue-500/35 text-blue-600 dark:text-blue-400'
                : 'bg-amber-50 dark:bg-amber-500/15 border-amber-200 dark:border-amber-500/35 text-amber-600 dark:text-amber-400'
          }`}
        >
          <Trophy className="w-8 h-8" />
        </div>

        <div className="space-y-1">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            {QUIZ_CATEGORY_LABELS[selectedCategory]}
          </div>
          <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
            {percentage >= 90
              ? 'أداء استثنائي! مستوى خبير شبكات'
              : percentage >= 75
                ? 'ممتاز! نتيجة قوية جداً'
                : percentage >= 60
                  ? 'نتيجة جيدة، يمكنك تحسينها أكثر'
                  : 'تحتاج لمراجعة بعض الأعطال والمحاولة مجدداً'}
          </h2>
        </div>

        {/* Score Metrics Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
          <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/25">
            <div className="text-[11px] font-semibold text-blue-700 dark:text-blue-300">
              النقاط المكتسبة
            </div>
            <div className="text-xl font-black text-blue-700 dark:text-blue-400 tabular-nums mt-0.5">
              {livePointsEarned}
              <span className="text-xs font-semibold text-blue-500/80"> / {totalMaxPoints}</span>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/25">
            <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
              إجابات صحيحة
            </div>
            <div className="text-xl font-black text-emerald-700 dark:text-emerald-400 tabular-nums mt-0.5">
              {correctCount}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25">
            <div className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">
              إجابات خاطئة
            </div>
            <div className="text-xl font-black text-rose-700 dark:text-rose-400 tabular-nums mt-0.5">
              {wrongCount}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
              نسبة النجاح · الوقت
            </div>
            <div className="text-xl font-black text-slate-900 dark:text-white tabular-nums mt-0.5">
              {percentage}%
            </div>
            <div className="text-[10px] text-slate-500 tabular-nums">
              {formatQuizDuration(elapsedSeconds)}
            </div>
          </div>
        </div>

        {/* Save Status Notice */}
        {savingResult && (
          <div className="text-xs font-bold text-blue-600 dark:text-blue-400">
            جاري حفظ النقاط وتحديث ترتيب أفضل الفنيين...
          </div>
        )}
        {!savingResult && lastSavedAttempt && (
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="w-4 h-4" />
            <span>تم حفظ نقاطك بنجاح وظهرت الآن في ترتيب المدير ومسؤول الصيانات</span>
          </div>
        )}
        {saveError && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/35 text-xs text-rose-700 dark:text-rose-300 flex flex-wrap items-center justify-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{saveError}</span>
            <button
              type="button"
              onClick={() => void persistAttempt(answerHistory, elapsedSeconds)}
              className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-bold cursor-pointer"
            >
              إعادة الحفظ
            </button>
          </div>
        )}

        {/* Result Action Buttons */}
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => startQuiz(selectedCategory)}
            className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-extrabold flex items-center gap-2 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>إعادة اختبار جديد</span>
          </button>

          <button
            type="button"
            onClick={() => setShowReview((prev) => !prev)}
            className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-bold flex items-center gap-2 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
          >
            <BookOpen className="w-4 h-4" />
            <span>{showReview ? 'إخفاء مراجعة الإجابات' : 'مراجعة جميع الإجابات'}</span>
          </button>

          <button
            type="button"
            onClick={() => setPhase('hub')}
            className="px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs sm:text-sm font-bold border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
          >
            العودة لقائمة الاختبارات
          </button>
        </div>
      </div>

      {/* Collapsible Full Answer Review */}
      {showReview && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3">
          <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-white">
            <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>مراجعة الأسئلة والإجابات الصحيحة ({answerHistory.length})</span>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {answerHistory.map((rec, idx) => (
              <div key={rec.item.question.id} className="py-3.5 space-y-2 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="font-bold text-slate-900 dark:text-white leading-relaxed">
                    {idx + 1}. {rec.item.question.question}
                  </div>
                  <span
                    className={`shrink-0 font-extrabold tabular-nums ${
                      rec.isCorrect
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {rec.isCorrect ? `+${rec.earnedPoints} نقطة` : 'خطأ'}
                  </span>
                </div>

                {!rec.isCorrect && (
                  <div className="text-rose-700 dark:text-rose-400">
                    إجابتك: {rec.item.options[rec.selectedIndex]}
                  </div>
                )}

                <div className="text-emerald-700 dark:text-emerald-400 font-semibold">
                  الإجابة الصحيحة: {rec.item.question.correctAnswer}
                </div>

                <div className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  {rec.item.question.explanation}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
