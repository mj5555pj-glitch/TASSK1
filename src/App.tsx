import React, { useState, useEffect, useRef } from 'react';
import {
  User,
  MaintenanceTask,
  PageView,
  AllowedTaskType,
  DeductionSettings,
  DeductionRecord,
  MaterialItem,
  TechnicianMaterialStock,
  MaterialUsageRecord,
  MaterialBillingType,
  MaterialTransferRecord,
  GeoPointRecord,
  WarehouseMaterialRequest,
  MaterialRequestItem,
  TechnicianSubPage,
  QuizAttempt,
  QuizCategoryId,
  WeeklyWinnerRecord,
  FollowUpReviewStatus,
  TaskStatus,
  ActivationRecord,
  ActivationChannel,
  ActivationSettings,
  ActivationOutletSettlement,
  CardOrderSettings,
  CollectionCategory,
  CollectionRecord,
  CollectionCycleSettings,
  CollectionCycleResetRecord,
  TaskSpeedTestRecord,
  CompanyRecord,
  SubscriptionPlanId,
  SubscriptionPricingSettings,
} from './types';
import { getUsers, getCurrentUser, setCurrentUser, saveUsersCache } from './utils/storage';
import { 
  subscribeToFirestoreTasks, 
  subscribeToFirestoreUsers,
  saveUserToFirebase,
  updateUserActiveStatusInFirebase,
  claimDeviceSessionInFirebase,
  releaseDeviceSessionInFirebase,
  deleteUserFromFirebase,
  addTaskToFirebase, 
  dispatchReadyTaskFromBoardInFirebase,
  acceptTaskInFirebase, 
  pauseTaskInFirebase,
  suspendTaskInFirebase,
  resumeTaskInFirebase,
  rejectTaskInFirebase,
  completeTaskInFirebase, 
  updateTaskInFirebase,
  resendExistingTaskInFirebase,
  reopenTaskByBgInFirebase,
  deleteTaskFromFirebase, 
  purgeExpiredTasksFromFirebase,
  reassignTaskToAllInFirebase,
  subscribeToWhatsAppTemplate,
  saveWhatsAppTemplateToFirebase,
  subscribeToFollowUpWhatsAppTemplate,
  saveFollowUpWhatsAppTemplateToFirebase,
  reviewTaskByFollowUpInFirebase,
  markFollowUpWhatsAppSentInFirebase,
  subscribeToDeductionSettings,
  saveDeductionSettingsToFirebase,
  subscribeToDeductions,
  applyTaskDeductionTransaction,
  waiveDeductionRecordInFirebase,
  resetEmployeeDeductionBalanceInFirebase,
  subscribeToMaterials,
  saveMaterialToFirebase,
  deleteMaterialFromFirebase,
  subscribeToTechnicianInventories,
  issueMaterialToTechnicianTransaction,
  returnMaterialFromTechnicianTransaction,
  subscribeToMaterialUsages,
  subscribeToMaterialTransfers,
  consumeMaterialOnTaskTransaction,
  returnUnusedMaterialUsageTransaction,
  settleTechnicianMaterialDebtTransaction,
  settleSingleMaterialUsageTransaction,
  settleTaskCollectionInFirebase,
  settleTechnicianCollectionsTransaction,
  subscribeToCollectionRecords,
  subscribeToCollectionCycleSettings,
  subscribeToCollectionCycleResets,
  resetCollectionCycleInFirebase,
  MaterialDebtReturnInput,
  SettleDebtResult,
  updateUserLastLocationInFirebase,
  updateUserLocationTrackingInFirebase,
  backfillTaskDispatchSourcesInFirebase,
  subscribeToMaterialRequests,
  createMaterialRequestInFirebase,
  reviewMaterialRequestBySupervisorInFirebase,
  approveMaterialRequestByManagerTransaction,
  rejectMaterialRequestByManagerInFirebase,
  reconcileTaskMaterialsTransaction,
  confirmReturnPendingRequestTransaction,
  TaskRequestItemUsageInput,
  TaskExtraStockActionInput,
  ReconcileTaskMaterialsResult,
  subscribeToQuizAttempts,
  saveQuizAttemptToFirebase,
  deleteQuizAttemptFromFirebase,
  subscribeToWeeklyWinners,
  recordWeeklyWinnerTransaction,
  deleteWeeklyWinnerFromFirebase,
  subscribeToActivationSettings,
  saveActivationSettingsToFirebase,
  resetActivationCollectedTotalsInFirebase,
  subscribeToActivations,
  addActivationToFirebase,
  markActivationWhatsAppSentInFirebase,
  updateActivationInFirebase,
  subscribeToActivationOutletSettlements,
  collectOutletActivationsToTechnicianBatch,
  settleTechnicianOutletDebtBatch,
  subscribeToCardOrderSettings,
  saveCardOrderSettingsToFirebase,
  subscribeToCompanies,
  subscribeToCompany,
  promoteUserToOwnerInFirebase,
  createCompanyWithManagerInFirebase,
  updateCompanyNameInFirebase,
  updateCompanyMaxEmployeesInFirebase,
  updateCompanyDisabledPagesInFirebase,
  updateCompanyUsernameExampleInFirebase,
  updateCompanySubscriptionInFirebase,
  updateCompanyActiveStatusInFirebase,
  deleteCompanyAndUsersInFirebase,
  assignLegacyDataToCompanyInFirebase,
  DEFAULT_SUBSCRIPTION_PRICING,
  subscribeToSubscriptionPricing,
  saveSubscriptionPricesToFirebase,
} from './firebase';
import {
  setActiveCompanyId,
  isCompanyExpired,
  isPageDisabledForCompany,
  getRemainingDays,
  normalizeLegacyOwnerUsers,
} from './utils/company';
import {
  createNewSessionId,
  getCompanyMaxEmployees,
  getDeviceId,
  getDeviceLabel,
  getStoredActiveSessionId,
  isCompanyEmployeeLimitReached,
  isSingleDeviceRestrictedRole,
  setStoredActiveSessionId,
} from './utils/device';
import {
  inferTaskDispatchedFromBoard,
  resolveLocationActorUser,
  getLegacyUnattributedBoardTasks,
} from './utils/taskSource';
import { captureCurrentGeolocation } from './utils/geolocation';
import { playNewTaskAlertSound, playSuccessSound } from './utils/audio';
import { sendDevicePushNotification, sendManagerOverdueNotification } from './utils/notifications';
import { DEFAULT_WHATSAPP_TEMPLATE, DEFAULT_FOLLOW_UP_WHATSAPP_TEMPLATE } from './utils/whatsapp';
import { getFollowUpPendingCount } from './utils/followUp';
import { isTaskUnacceptedOverdue, getElapsedMinutes } from './utils/time';
import { 
  DEFAULT_DEDUCTION_SETTINGS, 
  getDeductionRuleForTaskType,
  isTaskSecondaryOrExempt, 
  getActiveTaskWorkingSeconds 
} from './utils/deductions';
import {
  getEffectivePermissions,
  canAccessPage,
  getFirstAllowedPage,
  isUserLocationTracked,
  isAccountActive,
  getSupervisorType,
} from './utils/permissions';
import {
  evaluateAllTechnicians,
  getCompletedWeeksFromTasks,
  getEvaluationWeekId,
} from './utils/evaluation';
import { LoginScreen } from './components/LoginScreen';
import { DisabledAccountCard } from './components/DisabledAccountCard';
import { SubscriptionExpiredCard } from './components/SubscriptionExpiredCard';
import { OwnerDashboard } from './components/OwnerDashboard';
import { Navbar } from './components/Navbar';
import { DispatchPage } from './components/DispatchPage';
import { TaskBoardPage } from './components/TaskBoardPage';
import { MonitoringPage } from './components/MonitoringPage';
import { EvaluationPage } from './components/EvaluationPage';
import { QuizLeaderboardPage } from './components/QuizLeaderboardPage';
import { WarehousePage } from './components/WarehousePage';
import { ArchivePage } from './components/ArchivePage';
import { ActivationsPage } from './components/ActivationsPage';
import { TechnicianView } from './components/TechnicianView';
import { PushNotificationToast } from './components/PushNotificationToast';
import { WhatsAppPreviewModal } from './components/WhatsAppPreviewModal';
import { AccountsManagementModal } from './components/AccountsManagementModal';
import { ManagerOverdueModal } from './components/ManagerOverdueModal';
import { ManagerAccountModal } from './components/ManagerAccountModal';
import { WhatsAppTemplateModal } from './components/WhatsAppTemplateModal';
import { DeductionsModal } from './components/DeductionsModal';
import { TaskEditPayload } from './components/TaskEditModal';
import { OfflineAlertCard } from './components/OfflineAlertCard';
import { LocationRequiredGate } from './components/LocationRequiredGate';
import { TechnicianLocationsPage } from './components/TechnicianLocationsPage';
import { MaterialRequestsPanel } from './components/MaterialRequestsPanel';
import { FollowUpPage } from './components/FollowUpPage';
import { CardOrderModal } from './components/CardOrderModal';
import { DEFAULT_CARD_ORDER_SETTINGS } from './utils/cardOrder';
import { AppTheme, getStoredTheme, applyThemeToDocument } from './utils/theme';
import { ShieldAlert, PackagePlus } from 'lucide-react';

export default function App() {
  const [theme, setTheme] = useState<AppTheme>(() => getStoredTheme());
  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [companies, setCompanies] = useState<CompanyRecord[]>([]);
  const [activeCompany, setActiveCompany] = useState<CompanyRecord | null>(null);
  const [activeCompanyLoaded, setActiveCompanyLoaded] = useState(false);
  const [currentUser, setLoggedUser] = useState<User | null>(null);
  const [tasks, setTasks] = useState<MaintenanceTask[]>([]);
  const [currentPage, setCurrentPage] = useState<PageView>('dispatch');
  const [isLoaded, setIsLoaded] = useState(false);
  const [activePushToastTask, setActivePushToastTask] = useState<MaintenanceTask | null>(null);
  const [whatsAppModalTask, setWhatsAppModalTask] = useState<MaintenanceTask | null>(null);
  const [showAccountsModal, setShowAccountsModal] = useState(false);
  const [showManagerAccountModal, setShowManagerAccountModal] = useState(false);
  const [showWhatsAppTemplateModal, setShowWhatsAppTemplateModal] = useState(false);
  const [whatsAppTemplateInitialTab, setWhatsAppTemplateInitialTab] = useState<'technician' | 'follow_up' | 'activations'>('technician');
  const [showDeductionsModal, setShowDeductionsModal] = useState(false);
  const [showCardOrderModal, setShowCardOrderModal] = useState(false);
  const [showDisabledNoticeAfterLogout, setShowDisabledNoticeAfterLogout] = useState(false);
  const [showCredentialsChangedNotice, setShowCredentialsChangedNotice] = useState(false);
  const [showSessionRevokedNotice, setShowSessionRevokedNotice] = useState(false);
  const [subscriptionPricing, setSubscriptionPricing] = useState<SubscriptionPricingSettings>(
    DEFAULT_SUBSCRIPTION_PRICING
  );
  const [cardOrderSettings, setCardOrderSettings] = useState<CardOrderSettings>(DEFAULT_CARD_ORDER_SETTINGS);
  const [whatsappTemplate, setWhatsappTemplate] = useState<string>(DEFAULT_WHATSAPP_TEMPLATE);
  const [followUpWhatsAppTemplate, setFollowUpWhatsAppTemplate] = useState<string>(DEFAULT_FOLLOW_UP_WHATSAPP_TEMPLATE);
  const [activationSettings, setActivationSettings] = useState<ActivationSettings>({ whatsappPhone: '' });
  const [activations, setActivations] = useState<ActivationRecord[]>([]);
  const [outletSettlements, setOutletSettlements] = useState<ActivationOutletSettlement[]>([]);
  const [deductionSettings, setDeductionSettings] = useState<DeductionSettings>(DEFAULT_DEDUCTION_SETTINGS);
  const [deductionRecords, setDeductionRecords] = useState<DeductionRecord[]>([]);
  const [materials, setMaterials] = useState<MaterialItem[]>([]);
  const [technicianStocks, setTechnicianStocks] = useState<TechnicianMaterialStock[]>([]);
  const [materialUsages, setMaterialUsages] = useState<MaterialUsageRecord[]>([]);
  const [materialTransfers, setMaterialTransfers] = useState<MaterialTransferRecord[]>([]);
  const [collectionRecords, setCollectionRecords] = useState<CollectionRecord[]>([]);
  const [collectionCycleSettings, setCollectionCycleSettings] = useState<CollectionCycleSettings>({});
  const [collectionCycleResets, setCollectionCycleResets] = useState<CollectionCycleResetRecord[]>([]);
  const [materialRequests, setMaterialRequests] = useState<WarehouseMaterialRequest[]>([]);
  const [quizAttempts, setQuizAttempts] = useState<QuizAttempt[]>([]);
  const [weeklyWinners, setWeeklyWinners] = useState<WeeklyWinnerRecord[]>([]);
  const [weeklyWinnersLoaded, setWeeklyWinnersLoaded] = useState<boolean>(false);
  const [weekCheckTick, setWeekCheckTick] = useState<number>(0);
  const [openWarehouseRequestsSignal, setOpenWarehouseRequestsSignal] = useState<number>(0);
  const [techSubPage, setTechSubPage] = useState<TechnicianSubPage>('home');
  const [dismissedOverdueTaskIds, setDismissedOverdueTaskIds] = useState<Set<string>>(new Set());

  const knownTaskIdsRef = useRef<Set<string>>(new Set());
  const knownBroadcastsRef = useRef<Map<string, string>>(new Map());
  const alertedOverdueTaskIdsRef = useRef<Set<string>>(new Set());
  const inFlightDeductionsRef = useRef<Set<string>>(new Set());
  const isInitialSnapshotRef = useRef<boolean>(true);
  const knownMaterialReqStatusRef = useRef<Map<string, string>>(new Map());
  const isInitialMatReqSnapshotRef = useRef<boolean>(true);
  const currentUserRef = useRef<User | null>(null);
  const lastPassiveLocSyncRef = useRef<number>(0);
  const loggedSessionUserIdRef = useRef<string | null>(null);
  const lastTechPresenceAtRef = useRef<number>(0);
  const presenceSyncInFlightRef = useRef<boolean>(false);
  const backfilledTaskIdsRef = useRef<Set<string>>(new Set());
  const recordedWeekIdsRef = useRef<Set<string>>(new Set());
  const promotedOwnerRef = useRef<Set<string>>(new Set());
  const bootstrappedSessionClaimRef = useRef<Set<string>>(new Set());

  // Strictly scope visible/operational users to the current user's company (owner never runs company views)
  const users: User[] =
    currentUser?.role === 'owner'
      ? allUsers
      : currentUser?.companyId
        ? allUsers.filter((u) => (u.companyId ?? '').trim() === currentUser.companyId?.trim())
        : [];
  const companyEmployeesCount = users.filter(
    (u) => u.role !== 'manager' && u.role !== 'owner'
  ).length;

  // Keep ref synced for async callback
  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  // Apply and persist theme preference
  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  const handleToggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const isTrackedUser = (user?: Pick<User, 'role' | 'locationTrackingEnabled'> | null) =>
    isUserLocationTracked(user);

  const recordTechnicianPresenceLocation = async (
    user: User,
    eventType: 'login' | 'periodic' | 'live' = 'live'
  ) => {
    if (!isTrackedUser(user)) return;
    if (presenceSyncInFlightRef.current) return;
    presenceSyncInFlightRef.current = true;

    try {
      const point = await captureCurrentGeolocation(
        {
          eventType,
          actorId: user.id,
          actorName: user.fullName,
        },
        true
      );
      await updateUserLastLocationInFirebase(user.id, point);
      lastTechPresenceAtRef.current = Date.now();
      lastPassiveLocSyncRef.current = Date.now();
    } catch (err) {
      console.warn(`Could not capture ${eventType} location:`, err);
    } finally {
      presenceSyncInFlightRef.current = false;
    }
  };

  const handleLocationVerified = (point: GeoPointRecord) => {
    const active = currentUserRef.current;
    if (!active || !isTrackedUser(active)) return;
    const now = Date.now();
    if (now - lastPassiveLocSyncRef.current < 60000) return;
    lastPassiveLocSyncRef.current = now;
    lastTechPresenceAtRef.current = now;
    void updateUserLastLocationInFirebase(active.id, {
      ...point,
      eventType: 'live',
      actorId: active.id,
      actorName: active.fullName,
    });
  };

  const handleRefreshTechnicianLocation = async () => {
    const active = currentUserRef.current;
    if (!active || active.role !== 'technician') return;
    const point = await captureCurrentGeolocation(
      {
        eventType: 'live',
        actorId: active.id,
        actorName: active.fullName,
      },
      true
    );
    await updateUserLastLocationInFirebase(active.id, point);
    lastTechPresenceAtRef.current = Date.now();
    lastPassiveLocSyncRef.current = Date.now();
    playSuccessSound();
  };

  const captureLocationIfRequired = async (
    meta: Parameters<typeof captureCurrentGeolocation>[0],
    forceFresh = true
  ): Promise<GeoPointRecord | null> => {
    const active = currentUserRef.current || currentUser;
    if (!active || !isTrackedUser(active)) {
      return null;
    }
    return await captureCurrentGeolocation(meta, forceFresh);
  };

  const forceLogoutSession = (reason: 'disabled' | 'credentials_changed' | 'session_revoked') => {
    loggedSessionUserIdRef.current = null;
    lastTechPresenceAtRef.current = 0;
    currentUserRef.current = null;
    setStoredActiveSessionId(null);
    setActiveCompanyId(null);
    setActiveCompany(null);
    setActiveCompanyLoaded(false);
    setCompanies([]);
    setCurrentUser(null);
    setLoggedUser(null);
    setTechSubPage('home');
    setShowAccountsModal(false);
    setShowManagerAccountModal(false);
    setShowWhatsAppTemplateModal(false);
    setShowDeductionsModal(false);
    setShowCardOrderModal(false);
    setWhatsAppModalTask(null);
    if (reason === 'disabled') {
      setShowDisabledNoticeAfterLogout(true);
      setShowCredentialsChangedNotice(false);
      setShowSessionRevokedNotice(false);
    } else if (reason === 'session_revoked') {
      setShowSessionRevokedNotice(true);
      setShowDisabledNoticeAfterLogout(false);
      setShowCredentialsChangedNotice(false);
    } else {
      setShowCredentialsChangedNotice(true);
      setShowDisabledNoticeAfterLogout(false);
      setShowSessionRevokedNotice(false);
    }
    setIsLoaded(true);
  };

  // 1) Minimal bootstrap: restore local session + subscribe only to users collection.
  //    Operational collections wait until login AND active company subscription check.
  useEffect(() => {
    const localUsers = normalizeLegacyOwnerUsers(getUsers());
    setAllUsers(localUsers);

    const saved = getCurrentUser();
    if (saved) {
      if (!isAccountActive(saved)) {
        setActiveCompanyId(null);
        setCurrentUser(null);
        currentUserRef.current = null;
        setShowDisabledNoticeAfterLogout(true);
        setShowCredentialsChangedNotice(false);
        setIsLoaded(true);
      } else {
        const normalizedSaved =
          localUsers.find((u) => u.id === saved.id) ?? saved;
        setActiveCompanyId(
          normalizedSaved.role === 'owner' ? null : normalizedSaved.companyId ?? null
        );
        setLoggedUser(normalizedSaved);
        currentUserRef.current = normalizedSaved;
        if (normalizedSaved.role !== 'owner') {
          const firstPage = getFirstAllowedPage(normalizedSaved);
          if (firstPage) {
            setCurrentPage(firstPage);
          }
        }
      }
    } else {
      setActiveCompanyId(null);
      setIsLoaded(true);
    }

    // Subscribe to Firestore users collection for login verification, owner dashboard & account management
    const unsubUsers = subscribeToFirestoreUsers((loadedUsers) => {
      const normalizedUsers = normalizeLegacyOwnerUsers(loadedUsers);
      setAllUsers(normalizedUsers);
      const active = currentUserRef.current;
      if (active) {
        const found = normalizedUsers.find((u) => u.id === active.id);
        if (found) {
          if (!isAccountActive(found)) {
            forceLogoutSession('disabled');
            return;
          }
          const usernameChanged =
            found.username.trim().toLowerCase() !== active.username.trim().toLowerCase();
          const passwordChanged =
            (found.password ?? '').trim() !== (active.password ?? '').trim();
          const credTimestampChanged =
            Boolean(found.credentialsUpdatedAt) &&
            found.credentialsUpdatedAt !== active.credentialsUpdatedAt;
          if (usernameChanged || passwordChanged || credTimestampChanged) {
            forceLogoutSession('credentials_changed');
            return;
          }
          // Single-device enforcement for technician & follow_up only (owner, manager, supervisor exempt)
          if (isSingleDeviceRestrictedRole(found.role)) {
            const localSessionId = getStoredActiveSessionId();
            const remoteSessionId = (found.activeSessionId ?? '').trim();
            const remoteDeviceId = (found.activeDeviceId ?? '').trim();
            const currentDeviceId = getDeviceId();
            if (remoteSessionId) {
              if (localSessionId && remoteSessionId !== localSessionId) {
                forceLogoutSession('session_revoked');
                return;
              }
              if (!localSessionId) {
                if (remoteDeviceId && remoteDeviceId !== currentDeviceId) {
                  forceLogoutSession('session_revoked');
                  return;
                }
                setStoredActiveSessionId(remoteSessionId);
              }
            } else if (localSessionId) {
              // Session was released remotely by the manager or another flow
              forceLogoutSession('session_revoked');
              return;
            } else if (!bootstrappedSessionClaimRef.current.has(found.id)) {
              // Legacy active session created before single-device tracking: bind to this device once
              bootstrappedSessionClaimRef.current.add(found.id);
              const newSessionId = createNewSessionId();
              void claimDeviceSessionInFirebase({
                userId: found.id,
                role: found.role,
                deviceId: currentDeviceId,
                deviceLabel: getDeviceLabel(),
                sessionId: newSessionId,
              })
                .then((res) => {
                  if (!res.ok) {
                    if (currentUserRef.current?.id === found.id) {
                      forceLogoutSession('session_revoked');
                    }
                  } else if (res.sessionId && currentUserRef.current?.id === found.id) {
                    setStoredActiveSessionId(res.sessionId);
                  }
                })
                .catch((err) => {
                  console.warn('Could not bind legacy session to device:', err);
                });
            }
          }
          setActiveCompanyId(found.role === 'owner' ? null : found.companyId ?? null);
          setLoggedUser(found);
          setCurrentUser(found);
          currentUserRef.current = found;
        }
      }
    });

    const unsubPricing = subscribeToSubscriptionPricing((pricing) => {
      setSubscriptionPricing(pricing);
    });

    return () => {
      unsubUsers();
      unsubPricing();
    };
  }, []);

  const activeUserId = currentUser?.id ?? null;
  const activeUserRole = currentUser?.role ?? null;
  const activeUserCompanyId =
    currentUser && currentUser.role !== 'owner' ? (currentUser.companyId ?? '').trim() : '';
  const activeUserEnabled = isAccountActive(currentUser);
  const activePermsKey = currentUser
    ? JSON.stringify(getEffectivePermissions(currentUser))
    : '';

  // 1b) Persist legacy manager -> owner promotion once and subscribe to companies/company doc
  useEffect(() => {
    if (!currentUser || !activeUserId || !activeUserEnabled) {
      setCompanies([]);
      setActiveCompany(null);
      setActiveCompanyLoaded(false);
      setActiveCompanyId(null);
      return;
    }

    if (activeUserRole === 'owner') {
      setActiveCompanyId(null);
      setActiveCompany(null);
      setActiveCompanyLoaded(true);
      setIsLoaded(true);
      if (!promotedOwnerRef.current.has(activeUserId)) {
        promotedOwnerRef.current.add(activeUserId);
        void promoteUserToOwnerInFirebase(activeUserId);
      }
      const unsubCompanies = subscribeToCompanies((list) => {
        setCompanies(list);
      });
      return () => unsubCompanies();
    }

    // Company user (manager / supervisor / follow_up / technician)
    setCompanies([]);
    if (!activeUserCompanyId) {
      setActiveCompanyId(null);
      setActiveCompany(null);
      setActiveCompanyLoaded(true);
      setIsLoaded(true);
      return;
    }

    setActiveCompanyId(activeUserCompanyId);
    setActiveCompanyLoaded(false);
    const unsubCompany = subscribeToCompany(activeUserCompanyId, (comp) => {
      setActiveCompany(comp);
      setActiveCompanyLoaded(true);
      if (comp && comp.isActive === false) {
        forceLogoutSession('disabled');
      }
    });

    return () => unsubCompany();
  }, [activeUserId, activeUserRole, activeUserCompanyId, activeUserEnabled]);

  const companyDisabled = Boolean(activeCompany && activeCompany.isActive === false);
  const companyExpired = Boolean(
    currentUser && currentUser.role !== 'owner' && activeCompany && isCompanyExpired(activeCompany)
  );
  const companySubscriptionAllowed =
    activeUserRole !== 'owner' &&
    Boolean(activeUserCompanyId) &&
    activeCompanyLoaded &&
    !companyDisabled &&
    !companyExpired;

  // 2) Role, company & permission-gated Firestore subscriptions
  useEffect(() => {
    if (
      !currentUser ||
      !activeUserId ||
      !activeUserRole ||
      !activeUserEnabled ||
      !companySubscriptionAllowed
    ) {
      // Clear operational data cleanly on logout, owner view, or expired/disabled company
      setTasks([]);
      setActivations([]);
      setOutletSettlements([]);
      setDeductionRecords([]);
      setTechnicianStocks([]);
      setMaterialUsages([]);
      setMaterialTransfers([]);
      setCollectionRecords([]);
      setCollectionCycleResets([]);
      setMaterialRequests([]);
      setQuizAttempts([]);
      setWeeklyWinners([]);
      setWeeklyWinnersLoaded(false);
      isInitialSnapshotRef.current = true;
      isInitialMatReqSnapshotRef.current = true;
      knownTaskIdsRef.current.clear();
      knownBroadcastsRef.current.clear();
      knownMaterialReqStatusRef.current.clear();
      if (currentUser && (!activeUserEnabled || activeUserRole === 'owner' || activeCompanyLoaded)) {
        setIsLoaded(true);
      }
      return;
    }

    setActiveCompanyId(activeUserCompanyId);
    const perms = getEffectivePermissions(currentUser);
    const isTech = activeUserRole === 'technician';
    const isManager = activeUserRole === 'manager';
    const isSupervisor = activeUserRole === 'supervisor';
    const isStaff = isManager || isSupervisor;

    const unsubs: Array<() => void> = [];

    unsubs.push(
      subscribeToCardOrderSettings((cfg) => {
        setCardOrderSettings(cfg);
      }, activeUserCompanyId)
    );

    // Tasks: technicians only subscribe to their own + broadcast tasks (no composite index needed)
    const needsTasks =
      isTech ||
      perms.canDispatchTasks ||
      perms.canUseTaskBoard ||
      perms.canMonitorTasks ||
      perms.canViewFollowUp ||
      perms.canViewEvaluation ||
      perms.canViewArchive ||
      perms.canAccessWarehouse;

    if (needsTasks) {
      isInitialSnapshotRef.current = true;
      unsubs.push(
        subscribeToFirestoreTasks(
          (incomingTasks) => {
            setTasks(incomingTasks);
            setIsLoaded(true);

            const activeUser = currentUserRef.current;

            if (isInitialSnapshotRef.current) {
              incomingTasks.forEach((t) => {
                knownTaskIdsRef.current.add(t.id);
                if (t.lastBroadcastAt) {
                  knownBroadcastsRef.current.set(t.id, t.lastBroadcastAt);
                }
              });
              isInitialSnapshotRef.current = false;
            } else {
              const newDispatchedTasks = incomingTasks.filter((t) => {
                if (t.status === 'ready') return false;
                const isNewTask = !knownTaskIdsRef.current.has(t.id);
                const prevBroadcast = knownBroadcastsRef.current.get(t.id);
                const isResentBroadcast =
                  !!t.lastBroadcastAt && t.lastBroadcastAt !== prevBroadcast;
                return (isNewTask || isResentBroadcast) && (t.status === 'pending' || !t.acceptedAt);
              });

              if (newDispatchedTasks.length > 0) {
                newDispatchedTasks.forEach((task) => {
                  knownTaskIdsRef.current.add(task.id);
                  if (task.lastBroadcastAt) {
                    knownBroadcastsRef.current.set(task.id, task.lastBroadcastAt);
                  }

                  if (activeUser && activeUser.role === 'technician') {
                    const isForThisTech =
                      task.assignedToId === activeUser.id ||
                      task.assignedToId === 'all' ||
                      !task.assignedToId;

                    if (isForThisTech) {
                      sendDevicePushNotification(task, () => {
                        setCurrentPage('technician_queue');
                        const isBroadcastTask = task.assignedToId === 'all' || !task.assignedToId;
                        setTechSubPage(isBroadcastTask ? 'broadcast' : 'pending');
                      });
                      setActivePushToastTask(task);
                    }
                  } else if (
                    activeUser &&
                    (activeUser.role === 'manager' || activeUser.role === 'supervisor')
                  ) {
                    playNewTaskAlertSound();
                  }
                });
              }

              incomingTasks.forEach((t) => {
                knownTaskIdsRef.current.add(t.id);
                if (t.lastBroadcastAt) {
                  knownBroadcastsRef.current.set(t.id, t.lastBroadcastAt);
                }
              });
            }
          },
          undefined,
          isTech ? { scopeTechnicianId: activeUserId, allowAutoPurge: false } : undefined
        )
      );
    } else {
      setTasks([]);
      setIsLoaded(true);
    }

    // WhatsApp template (cached in localStorage) — needed by techs, dispatchers, and template editors
    if (isTech || perms.canDispatchTasks || perms.canMonitorTasks || perms.canEditWhatsAppTemplate) {
      unsubs.push(
        subscribeToWhatsAppTemplate((tmpl) => {
          setWhatsappTemplate(tmpl);
        })
      );
    }

    // Follow-Up WhatsApp template — only for Follow-Up viewers or template editors
    if (perms.canViewFollowUp || perms.canEditWhatsAppTemplate) {
      unsubs.push(
        subscribeToFollowUpWhatsAppTemplate((tmpl) => {
          setFollowUpWhatsAppTemplate(tmpl);
        })
      );
    }

    // Activations & Outlet Settlements — only for users with Activations permission
    if (perms.canViewActivations) {
      unsubs.push(
        subscribeToActivationSettings((cfg) => {
          setActivationSettings(cfg);
        })
      );
      unsubs.push(
        subscribeToActivations((list) => {
          setActivations(list);
        })
      );
      unsubs.push(
        subscribeToActivationOutletSettlements((list) => {
          setOutletSettlements(list);
        })
      );
    } else {
      setActivations([]);
      setOutletSettlements([]);
    }

    // Deductions settings & ledger — scoped to own userId for technicians
    if (isTech || perms.canManageDeductions || perms.canViewEvaluation) {
      unsubs.push(
        subscribeToDeductionSettings((cfg) => {
          setDeductionSettings(cfg);
        })
      );
    }
    if (isTech || perms.canManageDeductions) {
      unsubs.push(
        subscribeToDeductions(
          (records) => {
            setDeductionRecords(records);
          },
          isTech ? { scopeUserId: activeUserId } : undefined
        )
      );
    } else {
      setDeductionRecords([]);
    }

    // Warehouse catalog, custody & usages — scoped to own technicianId for technicians
    if (isTech || perms.canAccessWarehouse) {
      unsubs.push(
        subscribeToMaterials((items) => {
          setMaterials(items);
        })
      );
      unsubs.push(
        subscribeToTechnicianInventories(
          (stocks) => {
            setTechnicianStocks(stocks);
          },
          isTech ? { scopeTechnicianId: activeUserId } : undefined
        )
      );
      unsubs.push(
        subscribeToMaterialUsages(
          (usages) => {
            setMaterialUsages(usages);
          },
          isTech ? { scopeTechnicianId: activeUserId } : undefined
        )
      );
    } else {
      setTechnicianStocks([]);
      setMaterialUsages([]);
    }

    // Warehouse-only ledgers (transfers, collections, cycle resets) — never loaded on tech or follow-up phones
    if (perms.canAccessWarehouse) {
      unsubs.push(
        subscribeToMaterialTransfers((transfers) => {
          setMaterialTransfers(transfers);
        })
      );
      unsubs.push(
        subscribeToCollectionRecords((records) => {
          setCollectionRecords(records);
        })
      );
      unsubs.push(
        subscribeToCollectionCycleSettings((settings) => {
          setCollectionCycleSettings(settings);
        })
      );
      unsubs.push(
        subscribeToCollectionCycleResets((resets) => {
          setCollectionCycleResets(resets);
        })
      );
    } else {
      setMaterialTransfers([]);
      setCollectionRecords([]);
      setCollectionCycleResets([]);
    }

    // Material requests — technicians only see their own; staff see all
    if (isTech || isStaff || perms.canAccessWarehouse) {
      isInitialMatReqSnapshotRef.current = true;
      unsubs.push(
        subscribeToMaterialRequests(
          (reqs) => {
            setMaterialRequests(reqs);
            const activeUser = currentUserRef.current;

            if (isInitialMatReqSnapshotRef.current) {
              reqs.forEach((r) => knownMaterialReqStatusRef.current.set(r.id, r.status));
              isInitialMatReqSnapshotRef.current = false;
            } else {
              let shouldAlert = false;
              reqs.forEach((r) => {
                const prevStatus = knownMaterialReqStatusRef.current.get(r.id);
                if (prevStatus !== r.status) {
                  if (
                    activeUser?.role === 'supervisor' &&
                    getSupervisorType(activeUser) === 'maintenance' &&
                    r.status === 'pending_supervisor'
                  ) {
                    shouldAlert = true;
                  } else if (
                    activeUser?.role === 'supervisor' &&
                    getSupervisorType(activeUser) === 'accounts' &&
                    r.status === 'pending_manager'
                  ) {
                    shouldAlert = true;
                  } else if (
                    activeUser?.role === 'manager' &&
                    (r.status === 'pending_supervisor' || r.status === 'pending_manager')
                  ) {
                    shouldAlert = true;
                  }
                }
                knownMaterialReqStatusRef.current.set(r.id, r.status);
              });
              if (shouldAlert) {
                playNewTaskAlertSound();
              }
            }
          },
          isTech ? { scopeTechnicianId: activeUserId } : undefined
        )
      );
    } else {
      setMaterialRequests([]);
    }

    // Quiz attempts — technicians only load their own; staff see leaderboard
    if (isTech || isStaff) {
      unsubs.push(
        subscribeToQuizAttempts(
          (list) => {
            setQuizAttempts(list);
          },
          isTech ? { scopeTechnicianId: activeUserId } : undefined
        )
      );
    } else {
      setQuizAttempts([]);
    }

    // Weekly winners — needed only for evaluation viewers and technicians
    if (isTech || perms.canViewEvaluation) {
      unsubs.push(
        subscribeToWeeklyWinners(
          (list) => {
            setWeeklyWinners(list);
          },
          () => {
            setWeeklyWinnersLoaded(true);
          }
        )
      );
    } else {
      setWeeklyWinners([]);
      setWeeklyWinnersLoaded(false);
    }

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [
    activeUserId,
    activeUserRole,
    activeUserCompanyId,
    activeUserEnabled,
    activePermsKey,
    companySubscriptionAllowed,
    activeCompanyLoaded,
  ]);

  // Periodic tick to detect Sunday 00:00 week rollover even while the tab stays open
  useEffect(() => {
    const interval = setInterval(() => {
      setWeekCheckTick((prev) => prev + 1);
    }, 60 * 1000);
    return () => clearInterval(interval);
  }, []);

  // Automatically record the 1st-place technician winner for any completed evaluation week (staff only)
  useEffect(() => {
    const active = currentUserRef.current || currentUser;
    if (
      !isLoaded ||
      !active ||
      (active.role !== 'manager' && active.role !== 'supervisor') ||
      !weeklyWinnersLoaded
    ) {
      return;
    }

    const techList = users.filter((u) => u.role === 'technician');
    if (techList.length === 0 || tasks.length === 0) return;

    const existingWeekIds = new Set(weeklyWinners.map((w) => w.id));
    const completedWeeks = getCompletedWeeksFromTasks(tasks, new Date());

    for (const weekWin of completedWeeks) {
      const weekId = getEvaluationWeekId(weekWin.weekStart);
      if (existingWeekIds.has(weekId) || recordedWeekIdsRef.current.has(weekId)) {
        continue;
      }

      const weekEvaluations = evaluateAllTechnicians(
        techList,
        tasks,
        deductionSettings,
        weekWin.weekStart
      );
      const winner = weekEvaluations.find((e) => e.rank === 1 && e.completedCount > 0);
      if (!winner) continue;

      recordedWeekIdsRef.current.add(weekId);
      void recordWeeklyWinnerTransaction({
        weekId,
        weekStartIso: weekWin.weekStart.toISOString(),
        weekEndIso: weekWin.weekEndDisplay.toISOString(),
        weekLabel: weekWin.weekLabel,
        technicianId: winner.technicianId,
        technicianName: winner.technicianName,
        totalScore: winner.totalScore,
        stars: winner.stars,
        completedCount: winner.completedCount,
        avgCompletionFormatted: winner.avgCompletionFormatted,
      }).catch((err) => {
        console.error('Failed to record weekly winner:', weekId, err);
        recordedWeekIdsRef.current.delete(weekId);
      });
    }
  }, [isLoaded, currentUser, weeklyWinnersLoaded, weeklyWinners, users, tasks, deductionSettings, weekCheckTick]);

  // One-time idempotent backfill for existing tasks that have supervisor dispatchLocation or inferred board origin
  useEffect(() => {
    const active = currentUserRef.current || currentUser;
    if (
      !isLoaded ||
      !active ||
      (active.role !== 'manager' && active.role !== 'supervisor') ||
      users.length === 0 ||
      tasks.length === 0
    ) {
      return;
    }

    const pendingUpdates: Array<{ taskId: string; data: Partial<MaintenanceTask> }> = [];

    tasks.forEach((task) => {
      if (task.status === 'ready') return;
      if (backfilledTaskIdsRef.current.has(task.id)) return;

      const inferredFromBoard = inferTaskDispatchedFromBoard(task);
      const locActor = resolveLocationActorUser(task, users);
      const patch: Partial<MaintenanceTask> = {};

      if (inferredFromBoard && !task.dispatchedFromBoard) {
        patch.dispatchedFromBoard = true;
      }

      if (locActor && locActor.role === 'supervisor') {
        if (!task.dispatchedByRole) patch.dispatchedByRole = 'supervisor';
        if (!task.dispatchedById) patch.dispatchedById = locActor.id;
        if (!task.dispatchedBy?.trim()) patch.dispatchedBy = locActor.fullName;
      }

      backfilledTaskIdsRef.current.add(task.id);
      if (Object.keys(patch).length > 0) {
        pendingUpdates.push({ taskId: task.id, data: patch });
      }
    });

    if (pendingUpdates.length > 0) {
      void backfillTaskDispatchSourcesInFirebase(pendingUpdates).catch((err) => {
        console.warn('Historical task dispatch source backfill skipped:', err);
      });
    }
  }, [isLoaded, currentUser, users, tasks]);

  // Automatic 15-minute alert engine for Manager when a task remains unaccepted
  useEffect(() => {
    const checkOverdueTasks = () => {
      const activeUser = currentUserRef.current;
      if (!activeUser || activeUser.role !== 'manager') return;

      const now = Date.now();
      const overdueTasks = tasks.filter(
        (t) =>
          t.status !== 'ready' &&
          t.status !== 'rejected' &&
          t.status !== 'paused' &&
          t.status !== 'suspended' &&
          t.status !== 'completed' &&
          !t.rejectedAt &&
          (t.status === 'pending' || (!t.acceptedAt && !t.completedAt)) &&
          isTaskUnacceptedOverdue(t.createdAt, 15, now)
      );

      overdueTasks.forEach((task) => {
        if (!alertedOverdueTaskIdsRef.current.has(task.id)) {
          alertedOverdueTaskIdsRef.current.add(task.id);
          const mins = getElapsedMinutes(task.createdAt, now);
          // Play urgent 3-tone chime + device vibration + system push notification
          sendManagerOverdueNotification(task, mins, () => {
            setCurrentPage('monitoring');
          });
        }
      });
    };

    checkOverdueTasks();
    const interval = setInterval(checkOverdueTasks, 10000); // Check every 10 seconds
    return () => clearInterval(interval);
  }, [tasks]);

  // Automatic Employee Delay Deduction Engine (applies to primary task ONLY, exempts secondary tasks)
  useEffect(() => {
    if (!isLoaded || !currentUser || !deductionSettings.enabled) return;

    const evaluateDeductions = () => {
      const now = Date.now();
      const recordedIds = new Set(deductionRecords.map((r) => r.id));

      tasks.forEach((task) => {
        if (task.status === 'ready') return;
        if (!task.assignedToId || task.assignedToId === 'all') return;
        if (task.status === 'rejected' || !!task.rejectedAt) return;

        // Enforce: ONLY first active task is eligible; secondary tasks are exempt
        if (isTaskSecondaryOrExempt(task, tasks)) return;

        const tech = users.find((u) => u.id === task.assignedToId && u.role === 'technician');
        if (!tech) return;

        const taskRule = getDeductionRuleForTaskType(deductionSettings, task.taskType);

        // 1. Accept Delay Deduction Check
        if (
          !task.originallyBroadcast &&
          !task.acceptDeductionApplied &&
          !recordedIds.has(`${task.id}_accept`) &&
          taskRule.acceptDelayMinutes > 0 &&
          taskRule.acceptDelayDeduction > 0
        ) {
          const createdMs = new Date(task.createdAt).getTime();
          const acceptEndMs = task.acceptedAt
            ? new Date(task.acceptedAt).getTime()
            : task.completedAt
            ? new Date(task.completedAt).getTime()
            : now;

          if (!isNaN(createdMs) && !isNaN(acceptEndMs)) {
            const acceptElapsedMs = Math.max(0, acceptEndMs - createdMs);
            if (acceptElapsedMs >= taskRule.acceptDelayMinutes * 60 * 1000) {
              const lockKey = `${task.id}_accept`;
              if (!inFlightDeductionsRef.current.has(lockKey)) {
                inFlightDeductionsRef.current.add(lockKey);
                applyTaskDeductionTransaction({
                  taskId: task.id,
                  taskNumber: task.taskNumber,
                  userId: tech.id,
                  userName: tech.fullName,
                  reason: 'accept_delay',
                  delayMinutes: Math.floor(acceptElapsedMs / 60000),
                  allowedMinutes: taskRule.acceptDelayMinutes,
                  amount: taskRule.acceptDelayDeduction,
                  unitLabel: deductionSettings.unitLabel || 'د.ع',
                  note: `تجاوز مهلة قبول مهمة (${task.taskType}) — المسموح ${taskRule.acceptDelayMinutes} دقيقة`,
                }).finally(() => {
                  inFlightDeductionsRef.current.delete(lockKey);
                });
              }
            }
          }
        }

        // 2. Completion Delay Deduction Check (based on active working seconds excluding pauses/holds)
        if (
          task.acceptedAt &&
          !task.completionDeductionApplied &&
          !recordedIds.has(`${task.id}_complete`) &&
          taskRule.completionDelayMinutes > 0 &&
          taskRule.completionDelayDeduction > 0
        ) {
          const completionRefMs = task.completedAt ? new Date(task.completedAt).getTime() : now;
          const activeSecs = getActiveTaskWorkingSeconds(task, completionRefMs);
          if (activeSecs >= taskRule.completionDelayMinutes * 60) {
            const lockKey = `${task.id}_complete`;
            if (!inFlightDeductionsRef.current.has(lockKey)) {
              inFlightDeductionsRef.current.add(lockKey);
              applyTaskDeductionTransaction({
                taskId: task.id,
                taskNumber: task.taskNumber,
                userId: tech.id,
                userName: tech.fullName,
                reason: 'completion_delay',
                delayMinutes: Math.floor(activeSecs / 60),
                allowedMinutes: taskRule.completionDelayMinutes,
                amount: taskRule.completionDelayDeduction,
                unitLabel: deductionSettings.unitLabel || 'د.ع',
                note: `تجاوز مهلة إنجاز مهمة (${task.taskType}) — المسموح ${taskRule.completionDelayMinutes} دقيقة`,
              }).finally(() => {
                inFlightDeductionsRef.current.delete(lockKey);
              });
            }
          }
        }
      });
    };

    evaluateDeductions();
    const interval = setInterval(evaluateDeductions, 10000);
    return () => clearInterval(interval);
  }, [isLoaded, currentUser, tasks, users, deductionSettings, deductionRecords]);

  // Automatically enforce allowed page when supervisor permissions or company disabledPages change
  useEffect(() => {
    if (!currentUser || currentUser.role === 'owner') return;
    const disabledPages = activeCompany?.disabledPages;
    if (!canAccessPage(currentUser, currentPage, disabledPages)) {
      const fallback = getFirstAllowedPage(currentUser, disabledPages);
      if (fallback) {
        setCurrentPage(fallback);
      }
    }
  }, [currentUser, currentPage, activeCompany?.disabledPages]);

  // Capture tracked employee locations automatically on entry/login, foreground return, and every 10 minutes
  useEffect(() => {
    const userId = currentUser?.id;
    const isTracked = isAccountActive(currentUser) && isTrackedUser(currentUser);
    if (!userId || !isTracked) {
      return;
    }

    const activeUser = currentUserRef.current;
    if (activeUser && loggedSessionUserIdRef.current !== userId) {
      loggedSessionUserIdRef.current = userId;
      void recordTechnicianPresenceLocation(activeUser, 'login');
    }

    const TEN_MINUTES_MS = 10 * 60 * 1000;
    const REOPEN_DEBOUNCE_MS = 60 * 1000;

    const periodicTimer = window.setInterval(() => {
      const latestUser = currentUserRef.current;
      if (!latestUser || !isTrackedUser(latestUser)) return;
      void recordTechnicianPresenceLocation(latestUser, 'periodic');
    }, TEN_MINUTES_MS);

    const handleReturnToApp = () => {
      if (document.visibilityState !== 'visible') return;
      const latestUser = currentUserRef.current;
      if (!latestUser || !isTrackedUser(latestUser)) return;
      if (Date.now() - lastTechPresenceAtRef.current >= REOPEN_DEBOUNCE_MS) {
        void recordTechnicianPresenceLocation(latestUser, 'login');
      }
    };

    document.addEventListener('visibilitychange', handleReturnToApp);
    window.addEventListener('focus', handleReturnToApp);

    return () => {
      window.clearInterval(periodicTimer);
      document.removeEventListener('visibilitychange', handleReturnToApp);
      window.removeEventListener('focus', handleReturnToApp);
    };
  }, [currentUser?.id, currentUser?.role, currentUser?.locationTrackingEnabled, currentUser?.isActive]);

  const handleLogin = async (user: User): Promise<string | null> => {
    if (!isAccountActive(user)) {
      setShowDisabledNoticeAfterLogout(true);
      setShowCredentialsChangedNotice(false);
      setShowSessionRevokedNotice(false);
      return null;
    }
    const normalized =
      allUsers.find((u) => u.id === user.id) ?? user;

    let claimedSessionId: string | null = null;
    let effectiveUser: User = normalized;
    if (isSingleDeviceRestrictedRole(normalized.role)) {
      const deviceId = getDeviceId();
      const deviceLabel = getDeviceLabel();
      const candidateSessionId = createNewSessionId();
      try {
        const res = await claimDeviceSessionInFirebase({
          userId: normalized.id,
          role: normalized.role,
          deviceId,
          deviceLabel,
          sessionId: candidateSessionId,
        });
        if (!res.ok) {
          return `هذا الحساب مسجّل دخول بالفعل من جهاز آخر (${res.deviceLabel}). يجب تسجيل الخروج من الجهاز الأول أو فك ارتباط الجهاز من قِبل المدير.`;
        }
        claimedSessionId = res.sessionId;
        if (claimedSessionId) {
          setStoredActiveSessionId(claimedSessionId);
          bootstrappedSessionClaimRef.current.add(normalized.id);
          effectiveUser = {
            ...normalized,
            activeSessionId: claimedSessionId,
            activeDeviceId: deviceId,
            activeDeviceLabel: deviceLabel,
            activeSessionAt: new Date().toISOString(),
          };
        }
      } catch (err) {
        console.error('Device session check failed:', err);
        return 'تعذر التحقق من جلسة الجهاز، يرجى التأكد من الاتصال بالإنترنت والمحاولة مرة أخرى.';
      }
    } else {
      setStoredActiveSessionId(null);
    }

    setActiveCompanyId(effectiveUser.role === 'owner' ? null : effectiveUser.companyId ?? null);
    setShowDisabledNoticeAfterLogout(false);
    setShowCredentialsChangedNotice(false);
    setShowSessionRevokedNotice(false);
    loggedSessionUserIdRef.current = null;
    setLoggedUser(effectiveUser);
    setCurrentUser(effectiveUser);
    currentUserRef.current = effectiveUser;
    setTechSubPage('home');
    if (effectiveUser.role === 'owner') {
      setIsLoaded(true);
      return null;
    }
    const matchedCompany = companies.find((c) => c.id === (effectiveUser.companyId ?? '').trim());
    const firstPage = getFirstAllowedPage(effectiveUser, matchedCompany?.disabledPages);
    if (firstPage) {
      setCurrentPage(firstPage);
    }
    if (isTrackedUser(effectiveUser)) {
      loggedSessionUserIdRef.current = effectiveUser.id;
      void recordTechnicianPresenceLocation(effectiveUser, 'login');
    }
    return null;
  };

  const handleLogout = () => {
    const prevUser = currentUserRef.current || currentUser;
    const localSessionId = getStoredActiveSessionId();
    setStoredActiveSessionId(null);
    if (prevUser) {
      bootstrappedSessionClaimRef.current.delete(prevUser.id);
      if (isSingleDeviceRestrictedRole(prevUser.role)) {
        void releaseDeviceSessionInFirebase({
          userId: prevUser.id,
          deviceId: getDeviceId(),
          sessionId: localSessionId,
        });
      }
    }
    loggedSessionUserIdRef.current = null;
    lastTechPresenceAtRef.current = 0;
    currentUserRef.current = null;
    setActiveCompanyId(null);
    setActiveCompany(null);
    setActiveCompanyLoaded(false);
    setCompanies([]);
    setShowCredentialsChangedNotice(false);
    setShowSessionRevokedNotice(false);
    setTechSubPage('home');
    setLoggedUser(null);
    setCurrentUser(null);
  };

  // Add task to Firebase (supports uploading to Ready Tasks Board or immediate dispatch)
  const handleAddTask = async (taskData: {
    taskType: AllowedTaskType;
    subscriberName: string;
    phone: string;
    bg?: string;
    notes: string;
    assignedToId: string;
    assignedToName: string;
    collectionAmount?: number;
    saveToBoard?: boolean;
  }) => {
    if (!currentUser) return;
    const isBoard = !!taskData.saveToBoard;
    const dispatchPoint = isBoard
      ? null
      : await captureLocationIfRequired(
          {
            eventType: 'dispatch',
            subscriberName: taskData.subscriberName.trim(),
            actorId: currentUser.id,
            actorName: currentUser.fullName,
          },
          true
        );

    const isSpecificTech = !isBoard && taskData.assignedToId && taskData.assignedToId !== 'all';
    const hasEarlierActiveTask = isSpecificTech
      ? tasks.some(
          (t) =>
            t.assignedToId === taskData.assignedToId &&
            t.status !== 'ready' &&
            t.status !== 'completed' &&
            t.status !== 'rejected' &&
            !t.completedAt &&
            !t.rejectedAt
        )
      : false;

    await addTaskToFirebase({
      taskType: taskData.taskType,
      subscriberName: taskData.subscriberName,
      phone: taskData.phone,
      bg: taskData.bg,
      notes: taskData.notes,
      assignedToId: taskData.assignedToId,
      assignedToName: taskData.assignedToName,
      collectionAmount: taskData.collectionAmount,
      createdBy: (currentUserRef.current || currentUser).fullName,
      createdById: (currentUserRef.current || currentUser).id,
      createdByRole: (currentUserRef.current || currentUser).role,
      initialStatus: isBoard ? 'ready' : 'pending',
      deductionExempt: hasEarlierActiveTask,
      deductionExemptReason: hasEarlierActiveTask
        ? 'مهمة إضافية — يُطبق الخصم على المهمة الأولى فقط'
        : '',
      dispatchLocation: dispatchPoint,
    });

    if (isTrackedUser(currentUser) && dispatchPoint) {
      await updateUserLastLocationInFirebase(currentUser.id, dispatchPoint);
      lastTechPresenceAtRef.current = Date.now();
      lastPassiveLocSyncRef.current = Date.now();
    }

    playSuccessSound();
  };

  // Reopen an existing task that shares the same BG while preserving its full history & notes
  const handleReopenTaskByBg = async (
    task: MaintenanceTask,
    taskData: {
      taskType: AllowedTaskType;
      subscriberName: string;
      phone: string;
      bg: string;
      notes: string;
      assignedToId: string;
      assignedToName: string;
      collectionAmount?: number;
      saveToBoard?: boolean;
    }
  ) => {
    if (!currentUser) return;
    const isBoard = !!taskData.saveToBoard;
    const dispatchPoint = isBoard
      ? null
      : await captureLocationIfRequired(
          {
            eventType: 'dispatch',
            taskId: task.id,
            taskNumber: task.taskNumber,
            subscriberName: taskData.subscriberName.trim() || task.subscriberName,
            actorId: currentUser.id,
            actorName: currentUser.fullName,
          },
          true
        );

    const isSpecificTech = !isBoard && taskData.assignedToId && taskData.assignedToId !== 'all';
    const hasEarlierActiveTask = isSpecificTech
      ? tasks.some(
          (t) =>
            t.id !== task.id &&
            t.assignedToId === taskData.assignedToId &&
            t.status !== 'ready' &&
            t.status !== 'completed' &&
            t.status !== 'rejected' &&
            !t.completedAt &&
            !t.rejectedAt
        )
      : false;

    const activeActor = currentUserRef.current || currentUser;
    await reopenTaskByBgInFirebase(task, {
      taskType: taskData.taskType,
      subscriberName: taskData.subscriberName,
      phone: taskData.phone,
      bg: taskData.bg,
      notes: taskData.notes,
      assignedToId: taskData.assignedToId,
      assignedToName: taskData.assignedToName,
      collectionAmount: taskData.collectionAmount,
      reopenedById: activeActor.id,
      reopenedBy: activeActor.fullName,
      reopenedByRole: activeActor.role,
      initialStatus: isBoard ? 'ready' : 'pending',
      deductionExempt: hasEarlierActiveTask,
      deductionExemptReason: hasEarlierActiveTask
        ? 'مهمة إضافية — يُطبق الخصم على المهمة الأولى فقط'
        : '',
      dispatchLocation: dispatchPoint,
    });

    if (isTrackedUser(currentUser) && dispatchPoint) {
      await updateUserLastLocationInFirebase(currentUser.id, dispatchPoint);
      lastTechPresenceAtRef.current = Date.now();
      lastPassiveLocSyncRef.current = Date.now();
    }

    alertedOverdueTaskIdsRef.current.delete(task.id);
    playSuccessSound();
  };

  // Dispatch a staged task from the Ready Tasks Board to a selected technician (or all)
  const handleDispatchReadyTask = async (
    task: MaintenanceTask,
    assignedToId: string,
    assignedToName: string
  ) => {
    const dispatchPoint = await captureLocationIfRequired(
      {
        eventType: 'dispatch',
        taskId: task.id,
        taskNumber: task.taskNumber,
        subscriberName: task.subscriberName,
        actorId: currentUser?.id,
        actorName: currentUser?.fullName,
      },
      true
    );

    const isSpecificTech = assignedToId && assignedToId !== 'all';
    const hasEarlierActiveTask = isSpecificTech
      ? tasks.some(
          (t) =>
            t.id !== task.id &&
            t.assignedToId === assignedToId &&
            t.status !== 'ready' &&
            t.status !== 'completed' &&
            t.status !== 'rejected' &&
            !t.completedAt &&
            !t.rejectedAt
        )
      : false;

    const activeActor = currentUserRef.current || currentUser;
    await dispatchReadyTaskFromBoardInFirebase({
      taskId: task.id,
      assignedToId,
      assignedToName,
      dispatchedById: activeActor?.id,
      dispatchedBy: activeActor?.fullName || 'المدير',
      dispatchedByRole: activeActor?.role,
      deductionExempt: hasEarlierActiveTask,
      deductionExemptReason: hasEarlierActiveTask
        ? 'مهمة إضافية — يُطبق الخصم على المهمة الأولى فقط'
        : '',
      dispatchLocation: dispatchPoint,
    });

    if (currentUser && isTrackedUser(currentUser) && dispatchPoint) {
      await updateUserLastLocationInFirebase(currentUser.id, dispatchPoint);
      lastTechPresenceAtRef.current = Date.now();
      lastPassiveLocSyncRef.current = Date.now();
    }

    playSuccessSound();
  };

  // Technician accepts task (claims it for themselves if it was assigned to all)
  const handleAcceptTask = async (taskId: string) => {
    const targetTask = tasks.find((t) => t.id === taskId);
    const acceptPoint = await captureLocationIfRequired(
      {
        eventType: 'accept',
        taskId,
        taskNumber: targetTask?.taskNumber,
        subscriberName: targetTask?.subscriberName,
        actorId: currentUser?.id,
        actorName: currentUser?.fullName,
      },
      true
    );

    if (currentUser) {
      const wasBroadcast = !targetTask?.assignedToId || targetTask.assignedToId === 'all';
      const techAlreadyHasActiveTask = wasBroadcast
        ? tasks.some(
            (t) =>
              t.id !== taskId &&
              t.assignedToId === currentUser.id &&
              t.status !== 'ready' &&
              t.status !== 'completed' &&
              t.status !== 'rejected' &&
              !t.completedAt &&
              !t.rejectedAt
          )
        : false;

      await acceptTaskInFirebase(
        taskId,
        {
          id: currentUser.id,
          fullName: currentUser.fullName,
        },
        {
          ...(techAlreadyHasActiveTask
            ? {
                deductionExempt: true,
                deductionExemptReason: 'مهمة إضافية — يُطبق الخصم على المهمة الأولى فقط',
              }
            : {}),
          acceptLocation: acceptPoint,
        }
      );

      if (isTrackedUser(currentUser) && acceptPoint) {
        await updateUserLastLocationInFirebase(currentUser.id, acceptPoint);
        lastTechPresenceAtRef.current = Date.now();
        lastPassiveLocSyncRef.current = Date.now();
      }
    } else {
      await acceptTaskInFirebase(taskId, undefined, { acceptLocation: acceptPoint });
    }
    playSuccessSound();
  };

  // Technician pauses task temporarily
  const handlePauseTask = async (task: MaintenanceTask, pauseReason?: string) => {
    await pauseTaskInFirebase(task, pauseReason);
    playSuccessSound();
  };

  // Technician suspends (holds) task -> moves to "المهام المعلقة"
  const handleSuspendTask = async (task: MaintenanceTask, suspendReason?: string) => {
    await suspendTaskInFirebase(task, suspendReason);
    playSuccessSound();
  };

  // Technician resumes paused or suspended task
  const handleResumeTask = async (taskId: string) => {
    await resumeTaskInFirebase(taskId);
    playSuccessSound();
  };

  // Technician rejects and closes task with mandatory reason -> moves to "المهام المغلقة"
  const handleRejectTask = async (task: MaintenanceTask, rejectReason: string) => {
    if (!currentUser) return;
    await rejectTaskInFirebase(
      task,
      { id: currentUser.id, fullName: currentUser.fullName },
      rejectReason
    );
    playSuccessSound();
  };

  // Technician completes task
  const handleCompleteTask = async (
    task: MaintenanceTask,
    notes?: string,
    speedTest?: TaskSpeedTestRecord | null
  ) => {
    const completePoint = await captureLocationIfRequired(
      {
        eventType: 'complete',
        taskId: task.id,
        taskNumber: task.taskNumber,
        subscriberName: task.subscriberName,
        actorId: currentUser?.id,
        actorName: currentUser?.fullName,
      },
      true
    );

    await completeTaskInFirebase(task, notes, completePoint, speedTest);

    if (isTrackedUser(currentUser) && completePoint && currentUser) {
      await updateUserLastLocationInFirebase(currentUser.id, completePoint);
      lastTechPresenceAtRef.current = Date.now();
      lastPassiveLocSyncRef.current = Date.now();
    }
    playSuccessSound();
  };

  // Delete task
  const handleDeleteTask = async (taskId: string) => {
    await deleteTaskFromFirebase(taskId);
  };

  // Purge tasks older than 7 days
  const handlePurgeExpired = async (): Promise<number> => {
    return await purgeExpiredTasksFromFirebase(tasks);
  };

  const prepareAccountForCredentialTracking = (account: User) => {
    const normalizedUsername = account.username.trim().toLowerCase();
    const normalizedPassword = (account.password ?? '').trim();
    const isSelf = currentUserRef.current?.id === account.id;
    const prevAccount =
      allUsers.find((u) => u.id === account.id) ??
      (isSelf ? currentUserRef.current ?? undefined : undefined);

    const credentialsChanged = Boolean(
      prevAccount &&
        (prevAccount.username.trim().toLowerCase() !== normalizedUsername ||
          (prevAccount.password ?? '').trim() !== normalizedPassword)
    );

    const userToSave: User = credentialsChanged
      ? {
          ...account,
          username: normalizedUsername,
          password: normalizedPassword,
          credentialsUpdatedAt: new Date().toISOString(),
          activeSessionId: null,
          activeDeviceId: null,
          activeDeviceLabel: '',
          activeSessionAt: null,
        }
      : {
          ...account,
          username: normalizedUsername,
          password: normalizedPassword,
        };

    return { userToSave, credentialsChanged, isSelf };
  };

  // Unified Account Management (company employees scoped strictly to manager's company)
  const handleSaveAccount = async (account: User) => {
    const actor = currentUserRef.current || currentUser;
    const isNewAccount = !allUsers.some((u) => u.id === account.id);
    if (
      actor &&
      actor.role !== 'owner' &&
      isNewAccount &&
      account.role !== 'manager' &&
      account.role !== 'owner' &&
      isCompanyEmployeeLimitReached(activeCompany, companyEmployeesCount)
    ) {
      const maxEmp = getCompanyMaxEmployees(activeCompany);
      throw new Error(
        `تم الوصول إلى الحد الأقصى لعدد الموظفين المسموح به للشركة (${companyEmployeesCount}/${maxEmp}). يرجى التواصل مع مالك المنصة لزيادة العدد.`
      );
    }
    const scopedAccount: User =
      actor && actor.role !== 'owner' && actor.companyId
        ? {
            ...account,
            companyId: actor.companyId,
            companyName: activeCompany?.name || actor.companyName,
          }
        : account;
    const { userToSave, credentialsChanged, isSelf } =
      prepareAccountForCredentialTracking(scopedAccount);
    await saveUserToFirebase(userToSave);
    setAllUsers((prev) => {
      const next = prev.some((u) => u.id === userToSave.id)
        ? prev.map((u) => (u.id === userToSave.id ? userToSave : u))
        : [...prev, userToSave];
      saveUsersCache(next);
      return next;
    });
    if (isSelf) {
      if (credentialsChanged) {
        forceLogoutSession('credentials_changed');
        return;
      }
      if (currentUserRef.current?.id === userToSave.id) {
        setLoggedUser(userToSave);
        setCurrentUser(userToSave);
        currentUserRef.current = userToSave;
      }
    }
    playSuccessSound();
  };

  const handleDeleteAccount = async (accountId: string) => {
    if (currentUserRef.current?.id === accountId) return;
    await deleteUserFromFirebase(accountId);
    setAllUsers((prev) => {
      const next = prev.filter((u) => u.id !== accountId);
      saveUsersCache(next);
      return next;
    });
    playSuccessSound();
  };

  // Manager Self Account Update
  const handleSaveManager = async (updatedManager: User) => {
    const { userToSave, credentialsChanged, isSelf } =
      prepareAccountForCredentialTracking(updatedManager);
    await saveUserToFirebase(userToSave);
    setAllUsers((prev) => {
      const next = prev.some((u) => u.id === userToSave.id)
        ? prev.map((u) => (u.id === userToSave.id ? userToSave : u))
        : [userToSave, ...prev];
      saveUsersCache(next);
      return next;
    });
    if (isSelf && credentialsChanged) {
      forceLogoutSession('credentials_changed');
      return;
    }
    setLoggedUser(userToSave);
    setCurrentUser(userToSave);
    currentUserRef.current = userToSave;
    playSuccessSound();
  };

  const handleSaveCompanyName = async (newCompanyName: string) => {
    const actor = currentUserRef.current || currentUser;
    if (!actor || !actor.companyId) return;
    const cleanName = newCompanyName.trim();
    if (!cleanName) return;
    await updateCompanyNameInFirebase({
      companyId: actor.companyId,
      companyName: cleanName,
      managerId: actor.id,
      managerName: actor.fullName,
    });
    setActiveCompany((prev) => (prev ? { ...prev, name: cleanName } : prev));
    setAllUsers((prev) => {
      const next = prev.map((u) =>
        u.companyId === actor.companyId ? { ...u, companyName: cleanName } : u
      );
      saveUsersCache(next);
      return next;
    });
    const updatedActor = { ...actor, companyName: cleanName };
    setLoggedUser(updatedActor);
    setCurrentUser(updatedActor);
    currentUserRef.current = updatedActor;
  };

  // Owner Platform Management Handlers
  const handleCreateCompany = async (params: {
    companyName: string;
    managerFullName: string;
    managerUsername: string;
    managerPassword: string;
    managerPhone: string;
    subscriptionPlan: SubscriptionPlanId;
    maxEmployees: number | null;
  }) => {
    const owner = currentUserRef.current || currentUser;
    if (!owner || owner.role !== 'owner') return;
    await createCompanyWithManagerInFirebase({
      ...params,
      createdBy: owner.fullName,
    });
    playSuccessSound();
  };

  const handleUpdateCompanyDetails = async (params: {
    company: CompanyRecord;
    manager?: User;
    companyName: string;
    managerFullName: string;
    managerUsername: string;
    managerPassword: string;
    managerPhone: string;
    maxEmployees: number | null;
  }) => {
    const cleanCompanyName = params.companyName.trim();
    const cleanManagerName = params.managerFullName.trim();
    const cleanManagerUser = params.managerUsername.trim().toLowerCase();
    const cleanManagerPass = params.managerPassword.trim();
    const cleanManagerPhone = params.managerPhone.trim() || '—';

    if (
      cleanCompanyName !== params.company.name ||
      cleanManagerName !== params.company.managerName
    ) {
      await updateCompanyNameInFirebase({
        companyId: params.company.id,
        companyName: cleanCompanyName,
        managerId: params.manager?.id || params.company.managerId,
        managerName: cleanManagerName,
      });
    }

    const prevMax = getCompanyMaxEmployees(params.company);
    const nextMax =
      typeof params.maxEmployees === 'number' && params.maxEmployees > 0
        ? Math.floor(params.maxEmployees)
        : null;
    if (prevMax !== nextMax) {
      await updateCompanyMaxEmployeesInFirebase({
        companyId: params.company.id,
        maxEmployees: nextMax,
      });
    }

    if (params.manager) {
      const credentialsChanged =
        params.manager.username.trim().toLowerCase() !== cleanManagerUser ||
        (params.manager.password ?? '').trim() !== cleanManagerPass;
      const updatedManager: User = {
        ...params.manager,
        fullName: cleanManagerName,
        username: cleanManagerUser,
        password: cleanManagerPass,
        phone: cleanManagerPhone,
        companyId: params.company.id,
        companyName: cleanCompanyName,
        ...(credentialsChanged ? { credentialsUpdatedAt: new Date().toISOString() } : {}),
      };
      await saveUserToFirebase(updatedManager);
    }
    playSuccessSound();
  };

  const handleUpdateSubscription = async (params: {
    company: CompanyRecord;
    plan: SubscriptionPlanId;
    mode: 'extend' | 'reset';
  }) => {
    await updateCompanySubscriptionInFirebase(params);
    playSuccessSound();
  };

  const handleToggleCompanyActive = async (company: CompanyRecord, nextActive: boolean) => {
    const owner = currentUserRef.current || currentUser;
    if (!owner || owner.role !== 'owner') return;
    await updateCompanyActiveStatusInFirebase({
      companyId: company.id,
      managerId: company.managerId,
      isActive: nextActive,
      actorName: owner.fullName,
    });
    playSuccessSound();
  };

  const handleDeleteCompany = async (company: CompanyRecord) => {
    await deleteCompanyAndUsersInFirebase(company.id);
    playSuccessSound();
  };

  const handleAssignLegacyData = async (company: CompanyRecord) => {
    const res = await assignLegacyDataToCompanyInFirebase({
      companyId: company.id,
      companyName: company.name,
    });
    playSuccessSound();
    return res;
  };

  const handleSaveSubscriptionPrices = async (params: {
    prices: Partial<Record<SubscriptionPlanId, number | null>>;
    currency: string;
    contactPhone: string;
  }) => {
    const owner = currentUserRef.current || currentUser;
    if (!owner || owner.role !== 'owner') return;
    await saveSubscriptionPricesToFirebase({
      ...params,
      updatedBy: owner.fullName,
    });
    playSuccessSound();
  };

  const handleUpdateCompanyPages = async (company: CompanyRecord, disabledPages: PageView[]) => {
    await updateCompanyDisabledPagesInFirebase({
      companyId: company.id,
      disabledPages,
    });
    playSuccessSound();
  };

  const handleSaveUsernameExample = async (usernameExample: string) => {
    const actor = currentUserRef.current || currentUser;
    if (!actor || !actor.companyId) return;
    const saved = await updateCompanyUsernameExampleInFirebase({
      companyId: actor.companyId,
      usernameExample,
    });
    setActiveCompany((prev) => (prev ? { ...prev, usernameExample: saved } : prev));
    playSuccessSound();
  };

  const handleRegisterTrial = async (params: {
    companyName: string;
    fullName: string;
    username: string;
    password: string;
    phone: string;
  }): Promise<string | null> => {
    const cleanUsername = params.username.trim().toLowerCase();
    const dup = allUsers.find((u) => u.username.trim().toLowerCase() === cleanUsername);
    if (dup) {
      return `اسم المستخدم (${cleanUsername}) مستخدم مسبقاً. يرجى اختيار اسم آخر.`;
    }
    const { company, manager } = await createCompanyWithManagerInFirebase({
      companyName: params.companyName.trim(),
      managerFullName: params.fullName.trim(),
      managerUsername: cleanUsername,
      managerPassword: params.password.trim(),
      managerPhone: params.phone.trim(),
      subscriptionPlan: '1w',
      maxEmployees: 3,
      isTrial: true,
      createdBy: 'تسجيل تجريبي ذاتي',
    });
    setAllUsers((prev) => {
      const next = prev.some((u) => u.id === manager.id) ? prev : [...prev, manager];
      saveUsersCache(next);
      return next;
    });
    setActiveCompany(company);
    setActiveCompanyLoaded(true);
    playSuccessSound();
    return await handleLogin(manager);
  };

  const handleToggleUserLocationTracking = async (userId: string, enabled: boolean) => {
    await updateUserLocationTrackingInFirebase(userId, enabled);
    setAllUsers((prev) => {
      const next = prev.map((u) =>
        u.id === userId ? { ...u, locationTrackingEnabled: enabled } : u
      );
      saveUsersCache(next);
      return next;
    });
    if (currentUserRef.current?.id === userId) {
      const updated = { ...currentUserRef.current, locationTrackingEnabled: enabled };
      setLoggedUser(updated);
      setCurrentUser(updated);
      currentUserRef.current = updated;
    }
    playSuccessSound();
  };

  const handleToggleUserActive = async (targetUser: User, nextActive: boolean) => {
    const actor = currentUserRef.current || currentUser;
    if (
      !actor ||
      actor.role !== 'manager' ||
      targetUser.id === actor.id ||
      (actor.companyId && targetUser.companyId !== actor.companyId)
    ) {
      return;
    }
    await updateUserActiveStatusInFirebase(targetUser.id, nextActive, actor.fullName);
    const disabledAt = nextActive ? null : new Date().toISOString();
    const disabledBy = nextActive ? '' : actor.fullName || 'المدير';
    setAllUsers((prev) => {
      const next = prev.map((u) =>
        u.id === targetUser.id
          ? {
              ...u,
              isActive: nextActive,
              disabledAt,
              disabledBy,
              ...(!nextActive
                ? {
                    activeSessionId: null,
                    activeDeviceId: null,
                    activeDeviceLabel: '',
                    activeSessionAt: null,
                  }
                : {}),
            }
          : u
      );
      saveUsersCache(next);
      return next;
    });
    playSuccessSound();
  };

  const handleReleaseUserDevice = async (targetUser: User) => {
    const actor = currentUserRef.current || currentUser;
    if (
      !actor ||
      actor.role !== 'manager' ||
      targetUser.id === actor.id ||
      (actor.companyId && targetUser.companyId !== actor.companyId) ||
      !isSingleDeviceRestrictedRole(targetUser.role)
    ) {
      return;
    }
    await releaseDeviceSessionInFirebase({ userId: targetUser.id, force: true });
    setAllUsers((prev) => {
      const next = prev.map((u) =>
        u.id === targetUser.id
          ? {
              ...u,
              activeSessionId: null,
              activeDeviceId: null,
              activeDeviceLabel: '',
              activeSessionAt: null,
            }
          : u
      );
      saveUsersCache(next);
      return next;
    });
    playSuccessSound();
  };

  // Manager updates global WhatsApp templates
  const handleSaveWhatsAppTemplate = async (newTemplate: string) => {
    await saveWhatsAppTemplateToFirebase({
      template: newTemplate,
      updatedAt: new Date().toISOString(),
      updatedBy: currentUser?.fullName || 'المدير',
    });
    setWhatsappTemplate(newTemplate);
    playSuccessSound();
  };

  const handleSaveFollowUpWhatsAppTemplate = async (newTemplate: string) => {
    await saveFollowUpWhatsAppTemplateToFirebase({
      template: newTemplate,
      updatedAt: new Date().toISOString(),
      updatedBy: currentUser?.fullName || 'المدير',
    });
    setFollowUpWhatsAppTemplate(newTemplate);
    playSuccessSound();
  };

  const handleReviewTaskByFollowUp = async (params: {
    taskId: string;
    status: Exclude<FollowUpReviewStatus, 'pending_review'>;
    actionSnapshot: TaskStatus;
    note?: string;
  }) => {
    const active = currentUserRef.current || currentUser;
    if (!active) return;
    await reviewTaskByFollowUpInFirebase({
      taskId: params.taskId,
      status: params.status,
      actionSnapshot: params.actionSnapshot,
      reviewer: {
        id: active.id,
        fullName: active.fullName,
      },
      note: params.note,
    });
    playSuccessSound();
  };

  const handleMarkFollowUpWhatsAppSent = async (taskId: string) => {
    const active = currentUserRef.current || currentUser;
    await markFollowUpWhatsAppSentInFirebase(taskId, active?.fullName || 'قسم المتابعة');
  };

  // Manager or supervisor edits task info or switches assigned technician
  const handleUpdateTask = async (
    taskId: string,
    updates: Partial<MaintenanceTask>
  ) => {
    const activeActor = currentUserRef.current || currentUser;
    const existingTask = tasks.find((t) => t.id === taskId);
    const techReassigned =
      !!updates.assignedToId &&
      existingTask &&
      updates.assignedToId !== existingTask.assignedToId;
    const hasExplicitSource =
      updates.dispatchedByRole !== undefined ||
      updates.dispatchedById !== undefined ||
      updates.dispatchedBy !== undefined;

    const payload: Partial<MaintenanceTask> = {
      ...updates,
      ...(techReassigned && activeActor && !hasExplicitSource
        ? {
            dispatchedById: activeActor.id,
            dispatchedBy: activeActor.fullName,
            dispatchedByRole: activeActor.role,
            dispatchedAt: new Date().toISOString(),
          }
        : {}),
    };

    await updateTaskInFirebase(taskId, payload);
    playSuccessSound();
  };

  // Batch-attribute older unattributed board-converted tasks to a selected maintenance supervisor
  const handleAttributeLegacyBoardTasks = async (supervisorUser: User): Promise<number> => {
    const legacyTasks = getLegacyUnattributedBoardTasks(tasks, users);
    if (legacyTasks.length === 0) return 0;

    const updated = await backfillTaskDispatchSourcesInFirebase(
      legacyTasks.map((t) => ({
        taskId: t.id,
        data: {
          dispatchedFromBoard: true,
          dispatchedById: supervisorUser.id,
          dispatchedBy: supervisorUser.fullName,
          dispatchedByRole: supervisorUser.role,
        },
      }))
    );
    playSuccessSound();
    return updated;
  };

  // Manager resends an existing pending or paused task
  const handleResendExistingTask = async (
    task: MaintenanceTask,
    overrides: TaskEditPayload
  ) => {
    const dispatchPoint = await captureLocationIfRequired(
      {
        eventType: 'dispatch',
        taskId: task.id,
        taskNumber: task.taskNumber,
        subscriberName: overrides.subscriberName,
        actorId: currentUser?.id,
        actorName: currentUser?.fullName,
      },
      true
    );

    const isSpecificTech = overrides.assignedToId && overrides.assignedToId !== 'all';
    const hasEarlierActiveTask = isSpecificTech
      ? tasks.some(
          (t) =>
            t.id !== task.id &&
            t.assignedToId === overrides.assignedToId &&
            t.status !== 'ready' &&
            t.status !== 'completed' &&
            t.status !== 'rejected' &&
            !t.completedAt &&
            !t.rejectedAt
        )
      : false;

    const activeActor = currentUserRef.current || currentUser;
    await resendExistingTaskInFirebase(task, {
      ...overrides,
      dispatchedById: activeActor?.id,
      dispatchedBy: activeActor?.fullName || 'المدير',
      dispatchedByRole: activeActor?.role,
      deductionExempt: hasEarlierActiveTask,
      deductionExemptReason: hasEarlierActiveTask
        ? 'مهمة إضافية — يُطبق الخصم على المهمة الأولى فقط'
        : '',
      dispatchLocation: dispatchPoint,
    });

    if (currentUser && isTrackedUser(currentUser) && dispatchPoint) {
      await updateUserLastLocationInFirebase(currentUser.id, dispatchPoint);
      lastTechPresenceAtRef.current = Date.now();
      lastPassiveLocSyncRef.current = Date.now();
    }

    alertedOverdueTaskIdsRef.current.delete(task.id);
    playSuccessSound();
  };

  // Manager resends a completed task as a brand new pending task
  const handleResendCompletedTask = async (data: TaskEditPayload) => {
    const dispatchPoint = await captureLocationIfRequired(
      {
        eventType: 'dispatch',
        subscriberName: data.subscriberName,
        actorId: currentUser?.id,
        actorName: currentUser?.fullName,
      },
      true
    );

    const isSpecificTech = data.assignedToId && data.assignedToId !== 'all';
    const hasEarlierActiveTask = isSpecificTech
      ? tasks.some(
          (t) =>
            t.assignedToId === data.assignedToId &&
            t.status !== 'ready' &&
            t.status !== 'completed' &&
            t.status !== 'rejected' &&
            !t.completedAt &&
            !t.rejectedAt
        )
      : false;

    const activeActor = currentUserRef.current || currentUser;
    await addTaskToFirebase({
      ...data,
      createdBy: activeActor?.fullName || 'المدير',
      createdById: activeActor?.id,
      createdByRole: activeActor?.role,
      deductionExempt: hasEarlierActiveTask,
      deductionExemptReason: hasEarlierActiveTask
        ? 'مهمة إضافية — يُطبق الخصم على المهمة الأولى فقط'
        : '',
      dispatchLocation: dispatchPoint,
    });

    if (currentUser && isTrackedUser(currentUser) && dispatchPoint) {
      await updateUserLastLocationInFirebase(currentUser.id, dispatchPoint);
      lastTechPresenceAtRef.current = Date.now();
      lastPassiveLocSyncRef.current = Date.now();
    }

    playSuccessSound();
  };

  // Manager updates deduction rules settings
  const handleSaveDeductionSettings = async (settings: DeductionSettings) => {
    await saveDeductionSettingsToFirebase({
      ...settings,
      updatedAt: new Date().toISOString(),
      updatedBy: currentUser?.fullName || 'المدير',
    });
    setDeductionSettings(settings);
    playSuccessSound();
  };

  // Manager waives a specific deduction record
  const handleWaiveDeductionRecord = async (record: DeductionRecord) => {
    await waiveDeductionRecordInFirebase(record);
    playSuccessSound();
  };

  // Manager resets an employee's deduction balance to 0
  const handleResetEmployeeDeductionBalance = async (
    userId: string,
    records: DeductionRecord[]
  ) => {
    await resetEmployeeDeductionBalanceInFirebase(userId, records);
    playSuccessSound();
  };

  // Reassign unaccepted / overdue task to ALL technicians immediately
  const handleReassignToAll = async (taskId: string) => {
    await reassignTaskToAllInFirebase(taskId);
    playSuccessSound();
    setDismissedOverdueTaskIds((prev) => new Set([...prev, taskId]));
  };

  // Warehouse & Material Custody Handlers
  const handleSaveMaterial = async (params: {
    id?: string;
    name: string;
    unit: string;
    stockQuantity: number;
    unitPrice: number;
    notes?: string;
    existingCreatedAt?: string;
  }) => {
    await saveMaterialToFirebase(params);
    playSuccessSound();
  };

  const handleDeleteMaterial = async (materialId: string) => {
    await deleteMaterialFromFirebase(materialId);
    playSuccessSound();
  };

  const handleIssueMaterial = async (params: {
    materialId: string;
    technicianId: string;
    technicianName: string;
    quantity: number;
    performedBy: string;
    note?: string;
  }) => {
    await issueMaterialToTechnicianTransaction(params);
    playSuccessSound();
  };

  const handleReturnMaterial = async (params: {
    stockId: string;
    materialId: string;
    technicianId: string;
    technicianName: string;
    quantity: number;
    performedBy: string;
    note?: string;
  }) => {
    await returnMaterialFromTechnicianTransaction(params);
    playSuccessSound();
  };

  const handleConsumeMaterialOnTask = async (params: {
    task: MaintenanceTask;
    materialId: string;
    quantity: number;
    billingType: MaterialBillingType;
    totalAmountIqd: number;
    note?: string;
  }) => {
    if (!currentUser) return;
    await consumeMaterialOnTaskTransaction({
      ...params,
      technician: {
        id: currentUser.id,
        fullName: currentUser.fullName,
      },
    });
    playSuccessSound();
  };

  const handleReturnUnusedMaterialUsage = async (params: {
    usageId: string;
    returnQuantity: number;
    performedBy: string;
    note?: string;
  }) => {
    const res = await returnUnusedMaterialUsageTransaction(params);
    playSuccessSound();
    return res;
  };

  const handleSettleTechnicianDebt = async (params: {
    technicianId: string;
    technicianName: string;
    unsettledUsageIds: string[];
    returns?: MaterialDebtReturnInput[];
    performedBy: string;
    note?: string;
  }): Promise<SettleDebtResult> => {
    const result = await settleTechnicianMaterialDebtTransaction(params);
    playSuccessSound();
    return result;
  };

  const handleSettleSingleUsage = async (params: {
    usageId: string;
    performedBy: string;
  }) => {
    await settleSingleMaterialUsageTransaction(params);
    playSuccessSound();
  };

  const handleSettleTaskCollection = async (taskId: string): Promise<number> => {
    const cleared = await settleTaskCollectionInFirebase({
      taskId,
      performedBy: currentUser?.fullName || 'المدير',
    });
    playSuccessSound();
    return cleared;
  };

  const handleSettleTechnicianCollections = async (params: {
    technicianId: string;
    technicianName: string;
    taskIds: string[];
    performedBy: string;
    note?: string;
  }): Promise<number> => {
    const cleared = await settleTechnicianCollectionsTransaction(params);
    playSuccessSound();
    return cleared;
  };

  const handleResetCollectionCycle = async (params: {
    category: CollectionCategory;
    totalAmount: number;
    recordsCount: number;
    periodStartAt?: string;
    note?: string;
  }) => {
    await resetCollectionCycleInFirebase({
      category: params.category,
      totalAmount: params.totalAmount,
      recordsCount: params.recordsCount,
      periodStartAt: params.periodStartAt,
      resetBy: currentUser?.fullName || 'المدير',
      note: params.note,
    });
    playSuccessSound();
  };

  // Warehouse Material Request Workflow Handlers (Technician -> Supervisor -> Manager -> Technician Debt)
  const handleCreateMaterialRequest = async (params: {
    task: MaintenanceTask;
    items: MaterialRequestItem[];
    note?: string;
  }) => {
    const active = currentUserRef.current || currentUser;
    if (!active) return;
    await createMaterialRequestInFirebase({
      task: params.task,
      items: params.items,
      note: params.note,
      technician: {
        id: active.id,
        fullName: active.fullName,
      },
    });
    playSuccessSound();
  };

  const handleSupervisorReviewMaterialRequest = async (params: {
    requestId: string;
    approve: boolean;
    note?: string;
  }) => {
    const active = currentUserRef.current || currentUser;
    const isMaintSup = active?.role === 'supervisor' && getSupervisorType(active) === 'maintenance';
    const isMgr = active?.role === 'manager';
    if (!active || (!isMaintSup && !isMgr)) return;
    await reviewMaterialRequestBySupervisorInFirebase({
      requestId: params.requestId,
      approve: params.approve,
      note: params.note,
      supervisor: {
        id: active.id,
        fullName: active.fullName,
      },
    });
    playSuccessSound();
  };

  const handleManagerApproveMaterialRequest = async (params: {
    requestId: string;
    note?: string;
  }) => {
    const active = currentUserRef.current || currentUser;
    const isAccSup = active?.role === 'supervisor' && getSupervisorType(active) === 'accounts';
    const isMgr = active?.role === 'manager';
    if (!active || (!isAccSup && !isMgr)) return;
    await approveMaterialRequestByManagerTransaction({
      requestId: params.requestId,
      note: params.note,
      allowFromPendingSupervisor: isMgr,
      manager: {
        id: active.id,
        fullName: active.fullName,
      },
    });
    playSuccessSound();
  };

  const handleReconcileTaskMaterials = async (params: {
    task: MaintenanceTask;
    requestItemUsages: TaskRequestItemUsageInput[];
    extraStockActions?: TaskExtraStockActionInput[];
    note?: string;
  }): Promise<ReconcileTaskMaterialsResult> => {
    const active = currentUserRef.current || currentUser;
    if (!active) throw new Error('يرجى تسجيل الدخول أولاً.');
    const result = await reconcileTaskMaterialsTransaction({
      ...params,
      technician: {
        id: active.id,
        fullName: active.fullName,
      },
    });
    playSuccessSound();
    return result;
  };

  const handleConfirmReturnPendingRequest = async (params: {
    requestId: string;
    note?: string;
  }): Promise<{ returnedItemsCount: number; totalReturnedQty: number; alreadyReturnedCount: number }> => {
    const active = currentUserRef.current || currentUser;
    const perms = active ? getEffectivePermissions(active) : null;
    const canConfirm =
      !!active &&
      (active.role === 'manager' ||
        (active.role === 'supervisor' && getSupervisorType(active) === 'accounts') ||
        !!perms?.canSettleDebts);
    if (!active || !canConfirm) {
      throw new Error('ليست لديك صلاحية استلام المرتجعات وتصفير الذمة.');
    }
    const result = await confirmReturnPendingRequestTransaction({
      requestId: params.requestId,
      performedBy: active.fullName,
      note: params.note,
    });
    playSuccessSound();
    return result;
  };

  const handleManagerRejectMaterialRequest = async (params: {
    requestId: string;
    note?: string;
  }) => {
    const active = currentUserRef.current || currentUser;
    const isAccSup = active?.role === 'supervisor' && getSupervisorType(active) === 'accounts';
    const isMgr = active?.role === 'manager';
    if (!active || (!isAccSup && !isMgr)) return;
    await rejectMaterialRequestByManagerInFirebase({
      requestId: params.requestId,
      note: params.note,
      manager: {
        id: active.id,
        fullName: active.fullName,
      },
    });
    playSuccessSound();
  };

  const handleSubmitQuizAttempt = async (payload: {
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
  }): Promise<QuizAttempt> => {
    const saved = await saveQuizAttemptToFirebase(payload);
    playSuccessSound();
    return saved;
  };

  const handleDeleteQuizAttempt = async (attemptId: string): Promise<void> => {
    const active = currentUserRef.current || currentUser;
    if (!active || active.role !== 'manager') return;
    await deleteQuizAttemptFromFirebase(attemptId);
    playSuccessSound();
  };

  const handleDeleteWeeklyWinner = async (weekId: string): Promise<void> => {
    const active = currentUserRef.current || currentUser;
    if (!active || active.role !== 'manager') return;
    recordedWeekIdsRef.current.add(weekId);
    await deleteWeeklyWinnerFromFirebase(weekId);
    playSuccessSound();
  };

  if (!isLoaded) {
    return (
      <LocationRequiredGate
        enabled={!!currentUser && isAccountActive(currentUser) && isTrackedUser(currentUser)}
        onLocationVerified={handleLocationVerified}
      >
        <OfflineAlertCard />
        <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center text-slate-700 dark:text-slate-300 font-sans transition-colors duration-200" dir="rtl">
          <div className="w-12 h-12 border-4 border-blue-500/20 border-t-blue-500 rounded-full animate-spin mb-4" />
          <div className="text-sm font-semibold">جاري الاتصال بقاعدة بيانات فايبر بيس (Firebase Firestore)...</div>
          <div className="text-xs text-slate-500 mt-1">تجهيز منظومة الصيانة وتحديث السجلات</div>
        </div>
      </LocationRequiredGate>
    );
  }

  if (!currentUser) {
    return (
      <>
        <OfflineAlertCard />
        <LoginScreen
          users={allUsers}
          onLogin={handleLogin}
          onRegisterTrial={handleRegisterTrial}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          initialShowDisabled={showDisabledNoticeAfterLogout}
          onClearDisabledNotice={() => setShowDisabledNoticeAfterLogout(false)}
          credentialsChangedNotice={showCredentialsChangedNotice}
          onClearCredentialsNotice={() => setShowCredentialsChangedNotice(false)}
          sessionRevokedNotice={showSessionRevokedNotice}
          onClearSessionRevokedNotice={() => setShowSessionRevokedNotice(false)}
          subscriptionPricing={subscriptionPricing}
        />
      </>
    );
  }

  if (!isAccountActive(currentUser)) {
    return (
      <>
        <OfflineAlertCard />
        <DisabledAccountCard
          user={currentUser}
          onLogout={handleLogout}
          theme={theme}
          onToggleTheme={handleToggleTheme}
        />
      </>
    );
  }

  if (currentUser.role === 'owner') {
    return (
      <>
        <OfflineAlertCard />
        <OwnerDashboard
          owner={currentUser}
          companies={companies}
          users={allUsers}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          onLogout={handleLogout}
          onCreateCompany={handleCreateCompany}
          onUpdateCompanyDetails={handleUpdateCompanyDetails}
          onUpdateSubscription={handleUpdateSubscription}
          onToggleCompanyActive={handleToggleCompanyActive}
          onDeleteCompany={handleDeleteCompany}
          onSaveOwnerAccount={handleSaveManager}
          onAssignLegacyData={handleAssignLegacyData}
          subscriptionPricing={subscriptionPricing}
          onSaveSubscriptionPrices={handleSaveSubscriptionPrices}
          onUpdateCompanyPages={handleUpdateCompanyPages}
        />
      </>
    );
  }

  if (!activeUserCompanyId) {
    return (
      <div
        className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col items-center justify-center px-4"
        dir="rtl"
      >
        <OfflineAlertCard />
        <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-500/35 rounded-2xl p-6 text-center space-y-4 shadow-xl">
          <ShieldAlert className="w-10 h-10 text-amber-500 mx-auto" />
          <h2 className="text-lg font-black text-slate-900 dark:text-white">
            الحساب غير مرتبط بشركة حالياً
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            يرجى التواصل مع مالك منصة SnapTask لربط هذا الحساب بشركة مفعّلة.
          </p>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-bold cursor-pointer"
          >
            تسجيل الخروج
          </button>
        </div>
      </div>
    );
  }

  if (companyDisabled) {
    return (
      <>
        <OfflineAlertCard />
        <DisabledAccountCard
          user={currentUser}
          onLogout={handleLogout}
          theme={theme}
          onToggleTheme={handleToggleTheme}
        />
      </>
    );
  }

  if (companyExpired) {
    return (
      <>
        <OfflineAlertCard />
        <SubscriptionExpiredCard
          user={currentUser}
          company={activeCompany}
          onLogout={handleLogout}
          theme={theme}
          onToggleTheme={handleToggleTheme}
        />
      </>
    );
  }

  const technicians = users.filter((u) => u.role === 'technician');
  const activeTechnicians = technicians.filter((u) => isAccountActive(u));
  const supervisors = users.filter((u) => u.role === 'supervisor');
  const effectivePerms = getEffectivePermissions(currentUser);
  const disabledPages = activeCompany?.disabledPages;
  const followUpPendingCount =
    effectivePerms.canViewFollowUp && !isPageDisabledForCompany(activeCompany, 'follow_up')
      ? getFollowUpPendingCount(tasks)
      : 0;
  const readyTasksCount = tasks.filter((t) => t.status === 'ready').length;
  const pendingCount = tasks.filter(
    (t) =>
      t.status !== 'ready' &&
      t.status !== 'rejected' &&
      !t.rejectedAt &&
      (t.status === 'pending' || (!t.acceptedAt && !t.completedAt && t.status !== 'paused' && t.status !== 'suspended'))
  ).length;
  const inProgressCount = tasks.filter(
    (t) =>
      t.status !== 'ready' &&
      t.status !== 'rejected' &&
      !t.rejectedAt &&
      (t.status === 'in_progress' || (!!t.acceptedAt && !t.completedAt && t.status !== 'paused' && t.status !== 'suspended'))
  ).length;

  // Active unaccepted tasks overdue by >= 15 minutes that haven't been dismissed by the manager
  const managerOverdueTasks = currentUser.role === 'manager'
    ? tasks.filter(
        (t) =>
          t.status === 'pending' &&
          !t.acceptedAt &&
          !t.completedAt &&
          !t.rejectedAt &&
          isTaskUnacceptedOverdue(t.createdAt, 15) &&
          !dismissedOverdueTaskIds.has(t.id)
      )
    : [];

  const firstAllowedPage = getFirstAllowedPage(currentUser, disabledPages);
  const canSeeWarehousePage =
    effectivePerms.canAccessWarehouse && !isPageDisabledForCompany(activeCompany, 'warehouse');
  const canSeeMaterialRequestsPage = !isPageDisabledForCompany(activeCompany, 'material_requests');
  const actionableMaterialRequestsCount =
    canSeeWarehousePage || canSeeMaterialRequestsPage
      ? currentUser.role === 'supervisor' && getSupervisorType(currentUser) === 'maintenance'
        ? materialRequests.filter((r) => r.status === 'pending_supervisor').length
        : currentUser.role === 'supervisor' && getSupervisorType(currentUser) === 'accounts'
          ? materialRequests.filter((r) => r.status === 'pending_manager').length
          : currentUser.role === 'manager'
            ? materialRequests.filter(
                (r) => r.status === 'pending_supervisor' || r.status === 'pending_manager'
              ).length
            : 0
      : 0;

  const techBroadcastCount =
    currentUser.role === 'technician'
      ? tasks.filter(
          (t) =>
            t.status !== 'ready' &&
            t.status !== 'rejected' &&
            !t.rejectedAt &&
            (t.assignedToId === 'all' || !t.assignedToId) &&
            (t.status === 'pending' ||
              (!t.acceptedAt && !t.completedAt && t.status !== 'paused' && t.status !== 'suspended'))
        ).length
      : 0;

  const techDeductionBalance =
    currentUser.role === 'technician' && typeof currentUser.deductionBalance === 'number'
      ? currentUser.deductionBalance
      : 0;

  const handleOpenMaterialRequestsQueue = () => {
    if (canSeeWarehousePage) {
      setCurrentPage('warehouse');
      setOpenWarehouseRequestsSignal((n) => n + 1);
    } else if (canSeeMaterialRequestsPage) {
      setCurrentPage('material_requests');
    }
  };

  return (
    <LocationRequiredGate
      enabled={isTrackedUser(currentUser)}
      onLocationVerified={handleLocationVerified}
    >
      <div className="min-h-screen w-full max-w-full overflow-x-clip bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans selection:bg-blue-600 selection:text-white transition-colors duration-200" dir="rtl">
        <OfflineAlertCard />
      {/* Navbar with Page Switcher & Role-Gated Management */}
      <Navbar
        currentUser={currentUser}
        currentPage={currentPage}
        disabledPages={disabledPages}
        onPageChange={(page) => {
          if (canAccessPage(currentUser, page, disabledPages)) {
            setCurrentPage(page);
          }
        }}
        onLogout={handleLogout}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        readyTasksCount={readyTasksCount}
        pendingCount={pendingCount}
        inProgressCount={inProgressCount}
        followUpPendingCount={followUpPendingCount}
        pendingMaterialRequestsCount={actionableMaterialRequestsCount}
        techSubPage={techSubPage}
        onTechSubPageChange={setTechSubPage}
        techBroadcastCount={techBroadcastCount}
        techDeductionBalance={techDeductionBalance}
        techDeductionUnitLabel={deductionSettings.unitLabel}
        onOpenAccountsManagement={
          currentUser.role === 'manager' || effectivePerms.canManageTechnicians
            ? () => setShowAccountsModal(true)
            : undefined
        }
        accountsCount={
          currentUser.role === 'manager' ? users.length : technicians.length
        }
        onOpenManagerAccount={
          currentUser.role === 'manager'
            ? () => setShowManagerAccountModal(true)
            : undefined
        }
        onOpenWhatsAppTemplate={
          effectivePerms.canEditWhatsAppTemplate
            ? () => {
                setWhatsAppTemplateInitialTab('technician');
                setShowWhatsAppTemplateModal(true);
              }
            : undefined
        }
        onOpenDeductions={
          effectivePerms.canManageDeductions
            ? () => setShowDeductionsModal(true)
            : undefined
        }
        navOrder={cardOrderSettings.navOrder}
        onOpenCardOrder={
          currentUser.role === 'manager'
            ? () => setShowCardOrderModal(true)
            : undefined
        }
        companyName={activeCompany?.name || currentUser.companyName}
        subscriptionRemainingDays={
          currentUser.role === 'manager' && activeCompany
            ? getRemainingDays(activeCompany.subscriptionExpiresAt)
            : null
        }
      />

      {/* Main Pages View */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 overflow-x-clip">
        {currentUser.role === 'technician' ? (
          <TechnicianView
            technician={currentUser}
            allTechnicians={technicians}
            tasks={tasks}
            whatsappTemplate={whatsappTemplate}
            deductionSettings={deductionSettings}
            deductionRecords={deductionRecords}
            technicianStocks={technicianStocks}
            materialUsages={materialUsages}
            materials={materials}
            materialRequests={materialRequests}
            onAcceptTask={handleAcceptTask}
            onPauseTask={handlePauseTask}
            onSuspendTask={handleSuspendTask}
            onResumeTask={handleResumeTask}
            onRejectTask={handleRejectTask}
            onCompleteTask={handleCompleteTask}
            onConsumeMaterialOnTask={handleConsumeMaterialOnTask}
            onCreateMaterialRequest={handleCreateMaterialRequest}
            onReconcileTaskMaterials={handleReconcileTaskMaterials}
            onRefreshLocation={handleRefreshTechnicianLocation}
            quizAttempts={quizAttempts}
            onSubmitQuizAttempt={handleSubmitQuizAttempt}
            activeSubPage={techSubPage}
            onSubPageChange={setTechSubPage}
            weeklyWinners={weeklyWinners}
            techCardsOrder={cardOrderSettings.techCardsOrder}
          />
        ) : !firstAllowedPage ? (
          <div className="max-w-lg mx-auto mt-10 bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-500/30 rounded-2xl p-8 text-center space-y-3 shadow-sm">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              لا توجد صلاحيات صفحات مفعّلة لهذا الحساب حالياً
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              يرجى التواصل مع المدير لتفعيل الصلاحيات المطلوبة لهذا الحساب من قائمة الإعدادات ← الحسابات والصلاحيات.
            </p>
          </div>
        ) : (
          <>
            {actionableMaterialRequestsCount > 0 && currentPage !== 'material_requests' && (
              <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-500/35 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-amber-900 dark:text-amber-200">
                  <PackagePlus className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>
                    {currentUser.role === 'supervisor' &&
                    getSupervisorType(currentUser) === 'maintenance'
                      ? `يوجد (${actionableMaterialRequestsCount}) طلب غرض من المخزن بانتظار موافقة مسؤول الصيانات`
                      : currentUser.role === 'supervisor' &&
                          getSupervisorType(currentUser) === 'accounts'
                        ? `يوجد (${actionableMaterialRequestsCount}) طلب غرض من المخزن وافق عليه مسؤول الصيانات وبانتظار موافقة مسؤول الحسابات`
                        : `يوجد (${actionableMaterialRequestsCount}) طلب غرض من المخزن بانتظار المراجعة أو الموافقة (بصلاحية المدير)`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleOpenMaterialRequestsQueue}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold transition-colors cursor-pointer shrink-0"
                >
                  مراجعة الطلبات الآن
                </button>
              </div>
            )}

            {currentPage === 'dispatch' && canAccessPage(currentUser, 'dispatch', disabledPages) && (
              <DispatchPage
                manager={currentUser}
                technicians={activeTechnicians}
                tasks={tasks}
                onAddTask={handleAddTask}
                onReopenTaskByBg={handleReopenTaskByBg}
                usernameExample={activeCompany?.usernameExample}
                onOpenWhatsAppTemplate={
                  effectivePerms.canEditWhatsAppTemplate
                    ? () => setShowWhatsAppTemplateModal(true)
                    : undefined
                }
              />
            )}

            {currentPage === 'task_board' && canAccessPage(currentUser, 'task_board', disabledPages) && (
              <TaskBoardPage
                tasks={tasks}
                technicians={activeTechnicians}
                allUsers={users}
                whatsappTemplate={whatsappTemplate}
                onOpenWhatsAppTemplate={
                  effectivePerms.canEditWhatsAppTemplate
                    ? () => setShowWhatsAppTemplateModal(true)
                    : undefined
                }
                onDispatchReadyTask={handleDispatchReadyTask}
                onUpdateTask={handleUpdateTask}
                onDeleteTask={handleDeleteTask}
                onGoToDispatch={
                  canAccessPage(currentUser, 'dispatch', disabledPages)
                    ? () => setCurrentPage('dispatch')
                    : undefined
                }
              />
            )}

            {currentPage === 'monitoring' && canAccessPage(currentUser, 'monitoring', disabledPages) && (
              <MonitoringPage
                tasks={tasks}
                technicians={technicians}
                allUsers={users}
                materialUsages={materialUsages}
                whatsappTemplate={whatsappTemplate}
                onOpenWhatsAppTemplate={
                  effectivePerms.canEditWhatsAppTemplate
                    ? () => setShowWhatsAppTemplateModal(true)
                    : undefined
                }
                onDeleteTask={handleDeleteTask}
                onUpdateTask={handleUpdateTask}
                onResendExistingTask={handleResendExistingTask}
                onCompleteTask={handleCompleteTask}
                onReassignToAll={handleReassignToAll}
                onAttributeLegacyBoardTasks={
                  supervisors.length > 0 ? handleAttributeLegacyBoardTasks : undefined
                }
              />
            )}

            {currentPage === 'follow_up' && canAccessPage(currentUser, 'follow_up', disabledPages) && (
              <FollowUpPage
                currentUser={currentUser}
                tasks={tasks}
                technicians={technicians}
                allUsers={users}
                followUpWhatsAppTemplate={followUpWhatsAppTemplate}
                onReviewTask={handleReviewTaskByFollowUp}
                onMarkWhatsAppSent={handleMarkFollowUpWhatsAppSent}
                onOpenFollowUpTemplate={
                  effectivePerms.canEditWhatsAppTemplate
                    ? () => {
                        setWhatsAppTemplateInitialTab('follow_up');
                        setShowWhatsAppTemplateModal(true);
                      }
                    : undefined
                }
              />
            )}

            {currentPage === 'activations' && canAccessPage(currentUser, 'activations', disabledPages) && (
              <ActivationsPage
                currentUser={currentUser}
                technicians={technicians}
                allUsers={users}
                activations={activations}
                outletSettlements={outletSettlements}
                activationSettings={activationSettings}
                usernameExample={activeCompany?.usernameExample}
                onAddActivation={async (params) => {
                  return await addActivationToFirebase({
                    ...params,
                    createdById: currentUser.id,
                    createdByName: currentUser.fullName,
                    existingTasks: tasks,
                  });
                }}
                onUpdateActivation={async (params) => {
                  await updateActivationInFirebase({
                    ...params,
                    updatedBy: currentUser.fullName,
                  });
                }}
                onMarkWhatsAppSent={async (id) => {
                  await markActivationWhatsAppSentInFirebase(id);
                }}
                onCollectOutletToTechnician={async (params) => {
                  return await collectOutletActivationsToTechnicianBatch({
                    ...params,
                    collectedBy: currentUser.fullName,
                    collectedById: currentUser.id,
                    collectedByRole: currentUser.role,
                  });
                }}
                onSettleTechnicianOutletDebt={async (params) => {
                  return await settleTechnicianOutletDebtBatch({
                    ...params,
                    settledBy: currentUser.fullName,
                  });
                }}
                onResetCollectedToday={async (params) => {
                  await resetActivationCollectedTotalsInFirebase({
                    ...params,
                    resetById: currentUser.id,
                    resetByName: currentUser.fullName,
                    existingHistory: activationSettings.collectedResetHistory,
                  });
                  playSuccessSound();
                }}
                onOpenWhatsAppSettings={
                  effectivePerms.canEditWhatsAppTemplate
                    ? () => {
                        setWhatsAppTemplateInitialTab('activations');
                        setShowWhatsAppTemplateModal(true);
                      }
                    : undefined
                }
              />
            )}

            {currentPage === 'evaluation' && canAccessPage(currentUser, 'evaluation', disabledPages) && (
              <EvaluationPage
                tasks={tasks}
                technicians={technicians}
                deductionSettings={deductionSettings}
                weeklyWinners={weeklyWinners}
                isManager={currentUser.role === 'manager'}
                onDeleteWeeklyWinner={
                  currentUser.role === 'manager' ? handleDeleteWeeklyWinner : undefined
                }
              />
            )}

            {currentPage === 'quiz_results' &&
              canAccessPage(currentUser, 'quiz_results', disabledPages) && (
                <QuizLeaderboardPage
                  currentUser={currentUser}
                  technicians={technicians}
                  attempts={quizAttempts}
                  onDeleteAttempt={
                    currentUser.role === 'manager' ? handleDeleteQuizAttempt : undefined
                  }
                />
              )}

            {currentPage === 'warehouse' && canAccessPage(currentUser, 'warehouse', disabledPages) && (
              <WarehousePage
                manager={currentUser}
                technicians={technicians}
                allUsers={users}
                tasks={tasks}
                materials={materials}
                technicianStocks={technicianStocks}
                materialUsages={materialUsages}
                materialTransfers={materialTransfers}
                collectionRecords={collectionRecords}
                collectionCycleSettings={collectionCycleSettings}
                collectionCycleResets={collectionCycleResets}
                onResetCollectionCycle={handleResetCollectionCycle}
                onSaveMaterial={handleSaveMaterial}
                onDeleteMaterial={handleDeleteMaterial}
                onIssueMaterial={handleIssueMaterial}
                onReturnMaterial={handleReturnMaterial}
                onReturnUnusedUsage={handleReturnUnusedMaterialUsage}
                onSettleTechnicianDebt={handleSettleTechnicianDebt}
                onSettleSingleUsage={handleSettleSingleUsage}
                onSettleTaskCollection={handleSettleTaskCollection}
                onSettleTechnicianCollections={handleSettleTechnicianCollections}
                canSettleDebts={effectivePerms.canSettleDebts}
                materialRequests={materialRequests}
                onSupervisorReviewMaterialRequest={handleSupervisorReviewMaterialRequest}
                onManagerApproveMaterialRequest={handleManagerApproveMaterialRequest}
                onManagerRejectMaterialRequest={handleManagerRejectMaterialRequest}
                onConfirmReturnPendingRequest={handleConfirmReturnPendingRequest}
                openRequestsSignal={openWarehouseRequestsSignal}
              />
            )}

            {currentPage === 'material_requests' &&
              canAccessPage(currentUser, 'material_requests', disabledPages) && (
                <MaterialRequestsPanel
                  standalone
                  currentUser={currentUser}
                  allUsers={users}
                  materialRequests={materialRequests}
                  materials={materials}
                  onSupervisorReview={handleSupervisorReviewMaterialRequest}
                  onManagerApprove={handleManagerApproveMaterialRequest}
                  onManagerReject={handleManagerRejectMaterialRequest}
                  onConfirmReturnPendingRequest={handleConfirmReturnPendingRequest}
                />
              )}

            {currentPage === 'technician_locations' &&
              canAccessPage(currentUser, 'technician_locations', disabledPages) && (
                <TechnicianLocationsPage
                  technicians={technicians}
                  supervisors={supervisors}
                  allUsers={users}
                  currentUser={currentUser}
                  canManageLocationSettings={currentUser.role === 'manager'}
                  onToggleUserLocationTracking={handleToggleUserLocationTracking}
                />
              )}

            {currentPage === 'archive' && canAccessPage(currentUser, 'archive', disabledPages) && (
              <ArchivePage
                tasks={tasks}
                technicians={technicians}
                allUsers={users}
                materialUsages={materialUsages}
                whatsappTemplate={whatsappTemplate}
                onOpenWhatsAppTemplate={
                  effectivePerms.canEditWhatsAppTemplate
                    ? () => setShowWhatsAppTemplateModal(true)
                    : undefined
                }
                onDeleteTask={handleDeleteTask}
                onUpdateTask={handleUpdateTask}
                onResendExistingTask={handleResendExistingTask}
                onResendCompletedTask={handleResendCompletedTask}
                onSettleTaskCollection={
                  effectivePerms.canSettleDebts
                    ? async (taskId) => {
                        await handleSettleTaskCollection(taskId);
                      }
                    : undefined
                }
                onPurgeExpired={handlePurgeExpired}
                onAttributeLegacyBoardTasks={
                  supervisors.length > 0 ? handleAttributeLegacyBoardTasks : undefined
                }
              />
            )}
          </>
        )}
      </main>

      {/* Real-time Push Notification Toast for Technicians */}
      {activePushToastTask && currentUser && currentUser.role === 'technician' && (
        <PushNotificationToast
          task={activePushToastTask}
          onAccept={(taskId) => {
            void handleAcceptTask(taskId).catch(() => {});
            setActivePushToastTask(null);
          }}
          onDismiss={() => setActivePushToastTask(null)}
        />
      )}

      {/* 15-Minute Unaccepted Task Alert Modal for Manager */}
      {managerOverdueTasks.length > 0 && currentUser.role === 'manager' && (
        <ManagerOverdueModal
          overdueTasks={managerOverdueTasks}
          onReassignToAll={handleReassignToAll}
          onOpenWhatsApp={(task) => setWhatsAppModalTask(task)}
          onDismiss={() => {
            const currentOverdueIds = managerOverdueTasks.map((t) => t.id);
            setDismissedOverdueTaskIds((prev) => new Set([...prev, ...currentOverdueIds]));
          }}
        />
      )}

      {/* WhatsApp Preview Modal from Push Toast or Overdue Alert */}
      {whatsAppModalTask && currentUser && (
        <WhatsAppPreviewModal
          task={whatsAppModalTask}
          technicianName={currentUser.fullName}
          customTemplate={whatsappTemplate}
          onEditGlobalTemplate={
            effectivePerms.canEditWhatsAppTemplate
              ? () => setShowWhatsAppTemplateModal(true)
              : undefined
          }
          onClose={() => setWhatsAppModalTask(null)}
        />
      )}

      {/* Unified Accounts & Permissions Management Modal */}
      {showAccountsModal &&
        (currentUser.role === 'manager' || effectivePerms.canManageTechnicians) && (
          <AccountsManagementModal
            currentUser={currentUser}
            users={users}
            allUsersForUniqueness={allUsers}
            company={activeCompany}
            tasks={tasks}
            deductionSettings={deductionSettings}
            deductionUnitLabel={deductionSettings.unitLabel}
            onOpenDeductions={
              effectivePerms.canManageDeductions
                ? () => setShowDeductionsModal(true)
                : undefined
            }
            onSaveUser={handleSaveAccount}
            onDeleteUser={handleDeleteAccount}
            onToggleUserActive={
              currentUser.role === 'manager' ? handleToggleUserActive : undefined
            }
            onReleaseUserDevice={
              currentUser.role === 'manager' ? handleReleaseUserDevice : undefined
            }
            onClose={() => setShowAccountsModal(false)}
          />
        )}

      {/* Manager Self Account Management Modal (includes Company Name & Deduction Settings) */}
      {showManagerAccountModal && currentUser.role === 'manager' && (
        <ManagerAccountModal
          manager={currentUser}
          allUsers={allUsers}
          company={activeCompany}
          currentEmployeesCount={companyEmployeesCount}
          deductionSettings={deductionSettings}
          onSave={handleSaveManager}
          onSaveCompanyName={handleSaveCompanyName}
          onSaveUsernameExample={handleSaveUsernameExample}
          onSaveDeductionSettings={handleSaveDeductionSettings}
          onOpenDeductionBalances={() => setShowDeductionsModal(true)}
          onClose={() => setShowManagerAccountModal(false)}
        />
      )}

      {/* WhatsApp Message Template Editor Modal (Technician + Follow-Up + Activations) */}
      {showWhatsAppTemplateModal && effectivePerms.canEditWhatsAppTemplate && (
        <WhatsAppTemplateModal
          currentTemplate={whatsappTemplate}
          currentFollowUpTemplate={followUpWhatsAppTemplate}
          currentActivationPhone={activationSettings.whatsappPhone}
          currentActivationTemplate={activationSettings.whatsappTemplate}
          currentOutletPhones={activationSettings.outletPhones}
          initialTab={whatsAppTemplateInitialTab}
          managerName={currentUser.fullName}
          onSave={handleSaveWhatsAppTemplate}
          onSaveFollowUp={handleSaveFollowUpWhatsAppTemplate}
          onSaveActivationSettings={async ({ whatsappPhone, whatsappTemplate: tpl, outletPhones }) => {
            await saveActivationSettingsToFirebase({
              whatsappPhone,
              whatsappTemplate: tpl,
              outletPhones,
              updatedAt: new Date().toISOString(),
              updatedBy: currentUser.fullName,
            });
          }}
          onClose={() => setShowWhatsAppTemplateModal(false)}
        />
      )}

      {/* Employee Deduction Balances & Settings Modal */}
      {showDeductionsModal && effectivePerms.canManageDeductions && (
        <DeductionsModal
          technicians={technicians}
          deductionSettings={deductionSettings}
          deductionRecords={deductionRecords}
          onSaveSettings={handleSaveDeductionSettings}
          onWaiveRecord={handleWaiveDeductionRecord}
          onResetEmployeeBalance={handleResetEmployeeDeductionBalance}
          onClose={() => setShowDeductionsModal(false)}
        />
      )}

      {/* Card & Top Navigation Order Settings Modal (Manager Only) */}
      {showCardOrderModal && currentUser.role === 'manager' && (
        <CardOrderModal
          currentOrder={cardOrderSettings}
          onSave={async (next) => {
            await saveCardOrderSettingsToFirebase({
              ...next,
              updatedAt: new Date().toISOString(),
              updatedBy: currentUser.fullName,
            });
          }}
          onClose={() => setShowCardOrderModal(false)}
        />
      )}

      {/* Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-900 bg-white/80 dark:bg-slate-950/80 py-4 text-center text-xs text-slate-600 dark:text-slate-500 transition-colors">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>
            SnapTask{activeCompany?.name ? ` · ${activeCompany.name}` : ''} — إدارة المهام الميدانية والشركات
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            قاعدة بيانات سحابية معزولة لكل شركة · إشعارات فورية وتنبيهات حية
          </span>
        </div>
      </footer>
      </div>
    </LocationRequiredGate>
  );
}
