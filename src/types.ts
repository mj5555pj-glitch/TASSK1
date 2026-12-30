export type UserRole = 'owner' | 'manager' | 'supervisor' | 'follow_up' | 'technician';

export type SubscriptionPlanId = '1w' | '1m' | '6m' | '1y' | '3y';

export interface CompanyRecord {
  id: string;
  name: string;
  managerId: string;
  managerName: string;
  subscriptionPlan: SubscriptionPlanId;
  subscriptionStartedAt: string;
  subscriptionExpiresAt: string;
  isActive: boolean;
  maxEmployees?: number | null; // Optional max employee limit set by owner (0 or null = unlimited)
  isTrial?: boolean; // True when created via public 1-week trial signup
  disabledPages?: PageView[]; // Pages/cards hidden for this company by the platform owner
  usernameExample?: string; // Manager-configured example username used for auto-cutting on paste
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
  disabledAt?: string | null;
  disabledBy?: string;
}

export type SupervisorType = 'maintenance' | 'accounts';

export interface SupervisorPermissions {
  canDispatchTasks: boolean;
  canUseTaskBoard: boolean;
  canMonitorTasks: boolean;
  canViewEvaluation: boolean;
  canAccessWarehouse: boolean;
  canViewArchive: boolean;
  canManageTechnicians: boolean;
  canManageDeductions: boolean;
  canEditWhatsAppTemplate: boolean;
  canSettleDebts: boolean;
  canViewLocations: boolean;
  canViewFollowUp: boolean;
  canViewActivations: boolean;
}

export interface User {
  id: string;
  username: string;
  password?: string;
  fullName: string;
  role: UserRole;
  supervisorType?: SupervisorType; // Sub-classification when role === 'supervisor'
  phone: string;
  avatar?: string;
  specialty?: string;
  status: 'available' | 'busy' | 'offline';
  deductionBalance?: number; // Strictly employee deduction balance only
  materialDebtBalance?: number; // Total unsettled IQD amount owed by technician for consumed materials
  permissions?: SupervisorPermissions; // Granular manager-controlled permissions for supervisor accounts
  lastLocation?: GeoPointRecord | null; // Most recent captured GPS coordinate
  locationTrackingEnabled?: boolean; // Whether employee is included in GPS location tracking (defaults true for technician/supervisor)
  isActive?: boolean; // Whether the account is active/enabled (defaults true)
  disabledAt?: string | null; // ISO timestamp when account was disabled by manager
  disabledBy?: string; // Full name of manager who disabled the account
  credentialsUpdatedAt?: string; // ISO timestamp when username or password was last changed
  activeSessionId?: string | null; // Single-device lock session ID (technician/follow_up only)
  activeDeviceId?: string | null; // Persistent device ID holding the active session
  activeDeviceLabel?: string; // Human-readable Arabic device label
  activeSessionAt?: string | null; // ISO timestamp when current session was claimed
  companyId?: string; // Tenant company ID (undefined for owner)
  companyName?: string; // Display name of the user's company
}

// Allowed task types including Delivery (دلفري)
export type AllowedTaskType = 'صيانة' | 'تنصيب' | 'ضعف' | 'دلفري' | 'مشاكل اخرى';

export const TASK_TYPES: { id: AllowedTaskType; label: string; description: string; icon: string }[] = [
  { id: 'صيانة', label: 'صيانة', description: 'إصلاح أعطال الراوتر، انقطاع الإشارة، أو كابلات الشبكة', icon: 'wrench' },
  { id: 'تنصيب', label: 'تنصيب', description: 'تركيب اشتراك جديد، مد كوابل، أو برمجة راوتر جديد', icon: 'plus-circle' },
  { id: 'ضعف', label: 'ضعف', description: 'معالجة بطء التصفح، ضعف الإشارة، وفقدان الحزم (Packet Loss)', icon: 'activity' },
  { id: 'دلفري', label: 'دلفري', description: 'توصيل اشتراك، راوتر، أو مستلزمات للمشترك', icon: 'truck' },
  { id: 'مشاكل اخرى', label: 'مشاكل اخرى', description: 'بلاغات واستفسارات فنية أخرى لم تذكر أعلاه', icon: 'help-circle' },
];

export type TaskStatus = 'ready' | 'pending' | 'in_progress' | 'paused' | 'suspended' | 'rejected' | 'completed';

export interface MaintenanceTask {
  id: string;
  companyId?: string;
  taskNumber: string;
  taskType: AllowedTaskType;
  subscriberName: string;
  phone: string;
  notes: string;
  assignedToId: string;
  assignedToName: string;
  createdBy: string;
  createdByRole?: UserRole;
  dispatchedFromBoard?: boolean;
  dispatchedById?: string;
  dispatchedBy?: string;
  dispatchedByRole?: UserRole;
  dispatchedAt?: string | null;
  createdAt: string; // ISO string
  acceptedAt: string | null; // ISO string
  pausedAt?: string | null; // ISO string when paused
  suspendedAt?: string | null; // ISO string when put on hold
  resumedAt?: string | null; // ISO string when last resumed
  pauseReason?: string; // Reason for pausing the task
  suspendReason?: string; // Reason for suspending/holding the task
  rejectedAt?: string | null; // ISO string when rejected/closed by technician
  rejectReason?: string; // Mandatory reason for rejecting the task
  rejectedById?: string; // ID of technician who rejected the task
  rejectedByName?: string; // Name of technician who rejected the task
  accumulatedSeconds?: number; // Active working seconds accumulated prior to pause/hold
  completedAt: string | null; // ISO string
  durationSeconds: number | null; // Calculated duration in seconds
  durationFormatted: string | null; // e.g. "35 دقيقة"
  completionNotes?: string;
  expiresAt: string; // 7 days from createdAt ISO
  status: TaskStatus;
  lastBroadcastAt?: string;
  resentCount?: number;
  originallyBroadcast?: boolean; // True if task was dispatched to 'all'
  deductionExempt?: boolean; // True if secondary task while an earlier task was active
  deductionExemptReason?: string;
  acceptDeductionApplied?: boolean;
  acceptDeductionAmount?: number;
  completionDeductionApplied?: boolean;
  completionDeductionAmount?: number;
  collectionAmount?: number; // IQD amount to collect from subscriber (stays in technician custody until manager settles)
  collectionSettled?: boolean; // True once settled/cleared by manager
  collectionSettledAt?: string | null;
  collectionSettledBy?: string;
  activationOutletChannel?: string; // Source outlet channel when auto-created from activation collection
  activationCollectionBatchId?: string; // Batch ID matching collected ActivationRecord items
  activationIds?: string[]; // Linked ActivationRecord IDs for bi-directional settlement sync
  dispatchLocation?: GeoPointRecord | null;
  acceptLocation?: GeoPointRecord | null;
  completeLocation?: GeoPointRecord | null;
  followUpStatus?: FollowUpReviewStatus;
  followUpReviewedById?: string;
  followUpReviewedBy?: string;
  followUpReviewedAt?: string | null;
  followUpNote?: string;
  followUpActionSnapshot?: TaskStatus;
  followUpWhatsAppSentAt?: string | null;
  followUpWhatsAppSentBy?: string;
  returnedByFollowUp?: boolean;
  followUpRejectionHistory?: FollowUpRejectionRecord[];
  speedTest?: TaskSpeedTestRecord | null;
  bg?: string; // Subscriber BG account username (e.g. bg-11-11-11@hr)
  reopenedCount?: number;
  lastReopenedAt?: string | null;
  lastReopenedBy?: string;
  lastReopenedByRole?: UserRole;
  reopenHistory?: TaskReopenHistoryRecord[];
}

export interface TaskReopenHistoryRecord {
  round: number;
  reopenedAt: string;
  reopenedById?: string;
  reopenedBy: string;
  reopenedByRole?: UserRole;
  previousStatus: TaskStatus;
  previousTaskType: AllowedTaskType;
  previousAssignedToId: string;
  previousAssignedToName: string;
  previousCreatedAt: string;
  previousAcceptedAt?: string | null;
  previousCompletedAt?: string | null;
  previousDurationFormatted?: string | null;
  previousNotes?: string;
  previousCompletionNotes?: string;
  previousPauseReason?: string;
  previousSuspendReason?: string;
  previousRejectReason?: string;
  previousRejectedByName?: string;
  previousCollectionAmount?: number;
  previousDispatchedBy?: string;
  newNotes?: string;
}

export interface TaskSpeedTestRecord {
  downloadMbps: number;
  uploadMbps: number;
  ispName: string;
  publicIp?: string;
  serverSource?: string;
  testedAt: string;
}

export type FollowUpReviewStatus = 'pending_review' | 'approved' | 'rejected';

export interface FollowUpRejectionRecord {
  round: number;
  rejectedAt: string;
  rejectedById: string;
  rejectedBy: string;
  followUpNote: string;
  previousCompletionNotes?: string;
  previousCompletedAt?: string | null;
}

export type LocationEventType = 'dispatch' | 'accept' | 'complete' | 'login' | 'periodic' | 'live';

export interface GeoPointRecord {
  lat: number;
  lng: number;
  accuracy?: number;
  capturedAt: string; // ISO string
  eventType?: LocationEventType;
  taskId?: string;
  taskNumber?: string;
  subscriberName?: string;
  actorId?: string;
  actorName?: string;
}

export interface TechnicianLocationLog {
  id: string;
  companyId?: string;
  eventType: LocationEventType;
  lat: number;
  lng: number;
  accuracy?: number;
  capturedAt: string; // ISO string
  technicianId: string;
  technicianName: string;
  actorId?: string;
  actorName?: string;
  taskId?: string;
  taskNumber?: string;
  subscriberName?: string;
}

export type PageView = 'dispatch' | 'task_board' | 'monitoring' | 'follow_up' | 'activations' | 'evaluation' | 'quiz_results' | 'warehouse' | 'material_requests' | 'technician_locations' | 'technician_queue' | 'archive';

export type TechnicianSubPage =
  | 'home'
  | 'broadcast'
  | 'pending'
  | 'in_progress'
  | 'paused'
  | 'suspended'
  | 'rejected'
  | 'completed'
  | 'evaluation'
  | 'deductions'
  | 'quiz';

export interface CleanupLog {
  timestamp: string;
  deletedCount: number;
}

export interface WhatsAppTemplateSettings {
  template: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface TaskTypeDeductionRule {
  acceptDelayMinutes: number; // Allowed minutes before accept delay deduction applies
  acceptDelayDeduction: number; // Deduction amount / percentage for late acceptance
  completionDelayMinutes: number; // Allowed active minutes before completion delay deduction applies
  completionDelayDeduction: number; // Deduction amount / percentage for late completion
}

export interface DeductionSettings {
  enabled: boolean;
  unitLabel: string; // e.g., 'د.ع' | '%' | 'نقطة' | '$'
  acceptDelayMinutes: number; // Global fallback allowed minutes before accept delay deduction applies
  acceptDelayDeduction: number; // Global fallback deduction amount / percentage for late acceptance
  completionDelayMinutes: number; // Global fallback allowed active minutes before completion delay deduction applies
  completionDelayDeduction: number; // Global fallback deduction amount / percentage for late completion
  perTaskType?: Partial<Record<AllowedTaskType, TaskTypeDeductionRule>>; // Per-task-type overrides
  updatedAt?: string;
  updatedBy?: string;
}

export type DeductionReason = 'accept_delay' | 'completion_delay';

export interface DeductionRecord {
  id: string;
  companyId?: string;
  userId: string;
  userName: string;
  taskId: string;
  taskNumber: string;
  reason: DeductionReason;
  delayMinutes: number;
  allowedMinutes: number;
  amount: number;
  unitLabel: string;
  createdAt: string;
  note?: string;
}

export interface MaterialItem {
  id: string;
  companyId?: string;
  name: string;
  unit: string;
  stockQuantity: number;
  unitPrice: number; // IQD
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TechnicianMaterialStock {
  id: string;
  companyId?: string;
  technicianId: string;
  technicianName: string;
  materialId: string;
  materialName: string;
  unit: string;
  unitPrice: number; // Reference warehouse price in IQD
  quantity: number;
  totalReceived: number;
  totalUsed: number;
  updatedAt: string;
}

export type MaterialBillingType = 'free' | 'paid';

export interface MaterialUsageRecord {
  id: string;
  companyId?: string;
  taskId: string;
  taskNumber: string;
  subscriberName: string;
  technicianId: string;
  technicianName: string;
  materialId: string;
  materialName: string;
  unit: string;
  quantity: number;
  referenceUnitPrice: number;
  billingType: MaterialBillingType;
  saleUnitPrice: number;
  totalAmount: number; // IQD amount owed (0 if free)
  isSettled: boolean;
  settledAt?: string | null;
  settledBy?: string;
  returnedQuantity?: number;
  note?: string;
  createdAt: string;
}

export type MaterialTransferType = 'issue_to_tech' | 'return_to_warehouse' | 'debt_settlement';

export interface MaterialTransferRecord {
  id: string;
  companyId?: string;
  type: MaterialTransferType;
  technicianId: string;
  technicianName: string;
  materialId?: string;
  materialName?: string;
  unit?: string;
  quantity?: number;
  amountCleared?: number;
  performedBy: string;
  note?: string;
  createdAt: string;
}

export type MaterialRequestStatus =
  | 'pending_supervisor'
  | 'pending_manager'
  | 'approved'
  | 'rejected_supervisor'
  | 'rejected_manager';

export interface MaterialRequestItem {
  materialId?: string;
  materialName: string;
  unit: string;
  quantity: number;
  disbursementPrice: number; // سعر الصرف الإجمالي لهذا البند بالدينار العراقي (IQD)
}

export interface WarehouseMaterialRequest {
  id: string;
  companyId?: string;
  taskId: string;
  taskNumber: string;
  subscriberName: string;
  technicianId: string;
  technicianName: string;
  materialId?: string;
  materialName: string;
  unit: string;
  quantity: number;
  disbursementPrice: number; // سعر الصرف الإجمالي بالدينار العراقي (IQD)
  items?: MaterialRequestItem[]; // قائمة الأغراض عند طلب أكثر من غرض بنفس الطلب
  note?: string;
  status: MaterialRequestStatus;
  createdAt: string;
  updatedAt: string;
  supervisorReviewedById?: string;
  supervisorReviewedBy?: string;
  supervisorReviewedAt?: string | null;
  supervisorNote?: string;
  managerReviewedById?: string;
  managerReviewedBy?: string;
  managerReviewedAt?: string | null;
  managerNote?: string;
  usageRecordId?: string;
  transferRecordId?: string;
  custodyStatus?: 'in_custody' | 'pending_return' | 'reconciled';
  pendingReturnItems?: MaterialRequestItem[];
  custodyReconciledAt?: string | null;
  custodyReconciledBy?: string;
  custodyReconciledNote?: string;
}

export type QuizTopicId =
  | 'router_issues'
  | 'onu_issues'
  | 'fiber_optic'
  | 'router_types'
  | 'router_login';

export type QuizCategoryId = 'all' | 'challenge' | QuizTopicId;

export interface QuizQuestion {
  id: string;
  category: QuizTopicId;
  difficulty: 'easy' | 'medium' | 'hard';
  points: number;
  question: string;
  correctAnswer: string;
  wrongAnswers: [string, string, string];
  explanation: string;
}

export interface QuizAttempt {
  id: string;
  companyId?: string;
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
  completedAt: string;
}

export interface WeeklyWinnerRecord {
  id: string;
  companyId?: string; // Deterministic: week_YYYY-MM-DD (Sunday start)
  weekStartIso: string;
  weekEndIso: string;
  weekLabel: string;
  technicianId: string;
  technicianName: string;
  totalScore: number;
  stars: number;
  completedCount: number;
  avgCompletionFormatted: string;
  recordedAt: string;
}

export type ActivationChannel =
  | 'الشوب'
  | 'دلفري'
  | 'منفذ اسواق حمودي'
  | 'منفذ اسواق الخير'
  | 'منفذ اسواق ابو نورس'
  | 'منفذ مكتبه شغف';

export const ACTIVATION_CHANNELS: ActivationChannel[] = [
  'الشوب',
  'دلفري',
  'منفذ اسواق حمودي',
  'منفذ اسواق الخير',
  'منفذ اسواق ابو نورس',
  'منفذ مكتبه شغف',
];

export const ACTIVATION_OUTLET_CHANNELS: ActivationChannel[] = [
  'منفذ مكتبه شغف',
  'منفذ اسواق حمودي',
  'منفذ اسواق ابو نورس',
  'منفذ اسواق الخير',
];

export type OutletCollectionStatus = 'pending_outlet' | 'with_technician' | 'settled';

export const ACTIVATION_PRICE_PRESETS = [35, 45, 65, 100] as const;

export interface ActivationCollectedResetLog {
  id: string;
  dateKey: string;
  resetAt: string; // ISO string
  resetById: string;
  resetByName: string;
  previousCollectedAmount: number;
  previousCollectedCount: number;
  shopAmount: number;
  deliveryAmount: number;
  settledOutletsAmount: number;
}

export interface ActivationSettings {
  whatsappPhone: string;
  whatsappTemplate?: string;
  outletPhones?: Record<string, string>;
  collectedResetAt?: string;
  collectedResetById?: string;
  collectedResetByName?: string;
  collectedResetDateKey?: string;
  collectedResetHistory?: ActivationCollectedResetLog[];
  updatedAt?: string;
  updatedBy?: string;
}

export interface ActivationRecord {
  id: string;
  companyId?: string;
  subscriberName: string;
  bg: string;
  price: number;
  channel: ActivationChannel;
  receiptNumber?: string;
  deliveryTechnicianId?: string;
  deliveryTechnicianName?: string;
  notes?: string;
  dateKey: string; // YYYY-MM-DD local date for day-by-day grouping
  createdAt: string; // ISO string
  createdById: string;
  createdByName: string;
  whatsappSentAt?: string | null;
  // Outlet collection & technician custody tracking (for the 4 outlet channels only)
  outletCollectionStatus?: OutletCollectionStatus;
  outletCollectorTechId?: string;
  outletCollectorTechName?: string;
  outletCollectedAt?: string | null;
  outletCollectedBy?: string;
  outletCollectionBatchId?: string;
  outletCollectionTaskId?: string;
  outletSettledAt?: string | null;
  outletSettledBy?: string;
  outletSettlementId?: string;
}

export interface ActivationOutletSettlement {
  id: string;
  companyId?: string;
  technicianId: string;
  technicianName: string;
  outlets: string[];
  totalAmount: number;
  recordsCount: number;
  activationIds: string[];
  collectedAt?: string;
  settledAt: string;
  settledBy: string;
  note?: string;
}

export type TechCardOrderKey =
  | 'broadcast'
  | 'pending'
  | 'in_progress'
  | 'paused'
  | 'suspended'
  | 'rejected'
  | 'completed';

export type NavOrderKey = Exclude<PageView, 'technician_queue'>;

export type CollectionCategory = 'installation' | 'delivery' | 'other';

export interface CollectionRecord {
  id: string;
  companyId?: string;
  taskId: string;
  taskNumber: string;
  taskType: AllowedTaskType;
  category: CollectionCategory;
  subscriberName: string;
  technicianId: string;
  technicianName: string;
  amount: number;
  settledAt: string;
  settledBy: string;
  note?: string;
}

export interface CollectionCycleSettings {
  installationResetAt?: string;
  installationResetBy?: string;
  deliveryResetAt?: string;
  deliveryResetBy?: string;
  otherResetAt?: string;
  otherResetBy?: string;
  updatedAt?: string;
}

export interface CollectionCycleResetRecord {
  id: string;
  companyId?: string;
  category: CollectionCategory;
  totalAmount: number;
  recordsCount: number;
  periodStartAt?: string;
  resetAt: string;
  resetBy: string;
  note?: string;
}

export interface CardOrderSettings {
  navOrder: NavOrderKey[];
  techCardsOrder: TechCardOrderKey[];
  updatedAt?: string;
  updatedBy?: string;
}

export interface SubscriptionPricingSettings {
  prices: Partial<Record<SubscriptionPlanId, number | null>>;
  currency: string;
  contactPhone?: string;
  pricesUpdatedAt?: string;
  pricesUpdatedBy?: string;
  contactUpdatedAt?: string;
  contactUpdatedBy?: string;
}
