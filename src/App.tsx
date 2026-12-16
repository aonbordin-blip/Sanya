import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bell,
  Calculator,
  Calendar,
  FilePlus2,
  FileText,
  HandCoins,
  Home,
  Landmark,
  LogOut,
  Menu,
  MessageSquare,
  User as UserIcon,
  X,
} from 'lucide-react';
import { AboutUsView } from './components/AboutUsView';
import {
  AuthScreen,
  PENDING_SIGNUP_STORAGE_KEY,
  WORKSPACE_MODE_STORAGE_KEY,
} from './components/AuthScreen';
import { ContactUsView } from './components/ContactUsView';
import { ContractDetailView } from './components/ContractDetailView';
import { ContractWizard } from './components/ContractWizard';
import { DashboardView } from './components/DashboardView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FaqView } from './components/FaqView';
import { HomeDashboardView } from './components/HomeDashboardView';
import { InviteVerifyView } from './components/InviteVerifyView';
import { LoanCalculatorView } from './components/LoanCalculatorView';
import { MessagesView } from './components/MessagesView';
import { NotificationSettingsView } from './components/NotificationSettingsView';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallBanner';
import { ProfileAndPdpaView } from './components/ProfileAndPdpaView';
import { ProfileHubView, type ProfileSubRoute } from './components/ProfileHubView';
import { RtdbPermissionGuide } from './components/RtdbPermissionGuide';
import { ScheduleHubView } from './components/ScheduleHubView';
import { clearAppCaches } from './main';
import { auth, formatFirestoreErrorMessage } from './lib/firebase';
import {
  deleteDraftContract,
  ensureUserAccountInRtdb,
  loadUserPrivatePII,
  loadUserProfile,
  markAllNotificationsRead,
  markNotificationRead,
  saveUserPrivatePII,
  saveUserProfile,
  subscribePersonDirectory,
  subscribeUserContractRecords,
  subscribeUserContracts,
  subscribeUserNotifications,
} from './lib/firestoreService';
import { resolveRoleForEmail } from './lib/thaiLegal';
import type {
  AppNotification,
  LoanContract,
  PersonDirectoryEntry,
  UserContractRecord,
  UserPrivatePII,
  UserPublicProfile,
  UserRole,
} from './types/loan';

type ActiveRoute =
  | { name: 'home' }
  | { name: 'history' }
  | { name: 'create'; draftId?: string }
  | { name: 'calculator' }
  | { name: 'schedule' }
  | { name: 'messages' }
  | { name: 'profile' }
  | { name: 'personal-info' }
  | { name: 'notifications' }
  | { name: 'contact' }
  | { name: 'faq' }
  | { name: 'about' }
  | {
      name: 'contract';
      contractId: string;
      initialTab?: 'document' | 'payments' | 'amendments' | 'audit';
    }
  | { name: 'invite'; inviteToken: string };

interface PendingSignupPayload {
  firstName?: string;
  lastName?: string;
  phone?: string;
  email?: string;
}

function MainApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authRefreshTick, setAuthRefreshTick] = useState(0);

  const [profile, setProfile] = useState<UserPublicProfile | null>(null);
  const [pii, setPii] = useState<UserPrivatePII | null>(null);
  const [contracts, setContracts] = useState<LoanContract[]>([]);
  const [contractRecords, setContractRecords] = useState<UserContractRecord[]>([]);
  const [people, setPeople] = useState<PersonDirectoryEntry[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [prefillBorrower, setPrefillBorrower] = useState<PersonDirectoryEntry | null>(null);
  const [calcPlanPrefill, setCalcPlanPrefill] = useState<{
    principal: number;
    months: number;
  } | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [legacyLinkNotice, setLegacyLinkNotice] = useState(false);

  const [pendingInviteToken, setPendingInviteToken] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('invite');
  });

  const [pendingLenderUid, setPendingLenderUid] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('lender');
  });

  const role: UserRole = resolveRoleForEmail(user?.email);

  const [workspaceMode, setWorkspaceMode] = useState<'lender' | 'borrower'>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('invite')) return 'borrower';
    try {
      const saved = window.localStorage.getItem(WORKSPACE_MODE_STORAGE_KEY);
      if (saved === 'borrower' || saved === 'lender') return saved;
    } catch {
      // Ignore storage access errors
    }
    return 'lender';
  });

  const hasManualModeRef = useRef<boolean>((() => {
    try {
      const saved = window.localStorage.getItem(WORKSPACE_MODE_STORAGE_KEY);
      return saved === 'borrower' || saved === 'lender';
    } catch {
      return false;
    }
  })());

  const handleChangeWorkspaceMode = useCallback((nextMode: 'lender' | 'borrower') => {
    hasManualModeRef.current = true;
    setWorkspaceMode(nextMode);
    try {
      window.localStorage.setItem(WORKSPACE_MODE_STORAGE_KEY, nextMode);
    } catch {
      // Ignore storage fallback
    }
  }, []);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifMenuOpen, setNotifMenuOpen] = useState(false);
  const [sessionWarning, setSessionWarning] = useState(false);
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState(false);

  const [route, setRoute] = useState<ActiveRoute>(() => {
    const params = new URLSearchParams(window.location.search);
    const inv = params.get('invite');
    if (inv) return { name: 'invite', inviteToken: inv };
    const cid = params.get('contract');
    if (cid) return { name: 'contract', contractId: cid };
    return { name: 'home' };
  });

  const handledLegacyLinkRef = useRef(false);

  // Subscribe to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const refreshProfileAndPii = useCallback(async () => {
    if (!user || !user.emailVerified) return;
    try {
      const [prof, priv] = await Promise.all([
        loadUserProfile(user.uid),
        loadUserPrivatePII(user.uid),
      ]);
      setProfile(prof);
      setPii(priv);
    } catch (err: unknown) {
      setSyncError(`ไม่สามารถโหลดข้อมูลโปรไฟล์ได้: ${formatFirestoreErrorMessage(err)}`);
    }
  }, [user]);

  const uid = user?.uid;
  const emailVerified = Boolean(user?.emailVerified);

  useEffect(() => {
    if (!authReady) return;
    if (!uid || !emailVerified || !user) {
      setProfile(null);
      setPii(null);
      setContracts([]);
      setContractRecords([]);
      setPeople([]);
      setNotifications([]);
      return;
    }

    setDataLoading(true);
    setSyncError(null);

    void (async () => {
      try {
        const resolvedRole = resolveRoleForEmail(user.email);
        const ensuredProfile = await ensureUserAccountInRtdb({
          uid,
          email: user.email || '',
          displayName: user.displayName || '',
          authProvider: user.providerData?.[0]?.providerId || 'password',
          preferredRole: resolvedRole,
        });

        let [loadedProf, loadedPii] = await Promise.all([
          ensuredProfile ? Promise.resolve(ensuredProfile) : loadUserProfile(uid),
          loadUserPrivatePII(uid),
        ]);

        // Hydrate registration fields saved during AuthScreen signup
        try {
          const pendingRaw = window.localStorage.getItem(PENDING_SIGNUP_STORAGE_KEY);
          if (pendingRaw) {
            const parsed = JSON.parse(pendingRaw) as PendingSignupPayload;
            const full =
              `${parsed.firstName || ''} ${parsed.lastName || ''}`.trim() ||
              user.displayName ||
              loadedProf?.displayName ||
              'ผู้ใช้งาน';
            const cleanPhone = (parsed.phone || '').trim();
            if (full || cleanPhone) {
              await saveUserProfile(
                uid,
                {
                  displayName: full,
                  rolePreference: resolvedRole,
                  pdpaAccepted: true,
                  pdpaAcceptedAt: new Date().toISOString(),
                  sessionTimeoutMinutes: loadedProf?.sessionTimeoutMinutes || 30,
                },
                !loadedProf
              );
              await saveUserPrivatePII(
                uid,
                {
                  fullName: full,
                  firstName: parsed.firstName || '',
                  lastName: parsed.lastName || '',
                  rawNationalId: '',
                  existingNationalId: loadedPii?.nationalId || '',
                  existingNationalIdMasked: loadedPii?.nationalIdMasked || '',
                  existingNationalIdHash: loadedPii?.nationalIdHash || '',
                  registeredAddress: loadedPii?.registeredAddress || '',
                  currentAddress: loadedPii?.currentAddress || '',
                  phone: cleanPhone || loadedPii?.phone || '',
                  email: parsed.email || user.email || loadedPii?.email || '',
                },
                !loadedPii
              );
              window.localStorage.removeItem(PENDING_SIGNUP_STORAGE_KEY);
              const [refreshedProf, refreshedPii] = await Promise.all([
                loadUserProfile(uid),
                loadUserPrivatePII(uid),
              ]);
              loadedProf = refreshedProf || loadedProf;
              loadedPii = refreshedPii || loadedPii;
            }
          }
        } catch {
          // Non-blocking signup hydration
        }

        setProfile(loadedProf);
        setPii(loadedPii);

        if (pendingLenderUid && !handledLegacyLinkRef.current) {
          handledLegacyLinkRef.current = true;
          setPendingLenderUid(null);
          setLegacyLinkNotice(true);
        }
      } catch (err: unknown) {
        setSyncError(`ไม่สามารถเชื่อมต่อข้อมูลบัญชีผู้ใช้ได้: ${formatFirestoreErrorMessage(err)}`);
      }
    })();

    const unsubContracts = subscribeUserContracts(
      uid,
      (list) => {
        setContracts(list);
        setDataLoading(false);
        if (!hasManualModeRef.current && !pendingInviteToken && list.length > 0) {
          const hasLender = list.some((c) => c.lenderId === uid);
          const hasBorrower = list.some((c) => c.borrowerId === uid);
          if (hasBorrower && !hasLender) {
            setWorkspaceMode('borrower');
          }
        }
      },
      (err: unknown) => {
        setDataLoading(false);
        setSyncError(`ไม่สามารถซิงค์รายการสัญญาได้: ${formatFirestoreErrorMessage(err)}`);
      }
    );

    const unsubRecords = subscribeUserContractRecords(
      uid,
      (recs) => {
        setContractRecords(recs);
      },
      () => {
        // Non-blocking
      }
    );

    const unsubPeople = subscribePersonDirectory(
      uid,
      (dir) => {
        setPeople(dir);
      },
      () => {
        // Non-blocking
      }
    );

    const unsubNotifs = subscribeUserNotifications(
      uid,
      (items) => {
        setNotifications(items);
      },
      (err: unknown) => {
        setSyncError(`ไม่สามารถซิงค์การแจ้งเตือนได้: ${formatFirestoreErrorMessage(err)}`);
      }
    );

    return () => {
      unsubContracts();
      unsubRecords();
      unsubPeople();
      unsubNotifs();
    };
  }, [authReady, uid, emailVerified, user, authRefreshTick, pendingInviteToken, pendingLenderUid]);

  const handleSignOut = useCallback(async () => {
    await clearAppCaches();
    await signOut(auth);
  }, []);

  // Session Inactivity Timeout (PDPA Security)
  const lastActivityRef = useRef<number>(Date.now());
  useEffect(() => {
    if (!user || !user.emailVerified) return;
    const timeoutMs = (profile?.sessionTimeoutMinutes || 30) * 60 * 1000;

    const resetActivity = () => {
      lastActivityRef.current = Date.now();
      setSessionWarning(false);
    };

    const events = ['mousedown', 'keydown', 'touchstart', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, resetActivity, { passive: true }));

    const timer = window.setInterval(() => {
      const idle = Date.now() - lastActivityRef.current;
      if (idle >= timeoutMs) {
        setSessionWarning(false);
        setSessionExpiredNotice(true);
        void handleSignOut();
      } else if (idle >= timeoutMs - 2 * 60 * 1000) {
        setSessionWarning(true);
      }
    }, 15000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, resetActivity));
      window.clearInterval(timer);
    };
  }, [user, profile?.sessionTimeoutMinutes, handleSignOut]);

  const navigate = (next: ActiveRoute, keepPrefill = false) => {
    if (!keepPrefill) {
      setPrefillBorrower(null);
    }
    if (next.name !== 'create' && next.name !== 'calculator') {
      setCalcPlanPrefill(null);
    }
    setRoute(next);
    setMobileMenuOpen(false);
    setNotifMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    const url = new URL(window.location.href);
    url.searchParams.delete('invite');
    url.searchParams.delete('contract');
    url.searchParams.delete('lender');
    if (next.name === 'invite') {
      url.searchParams.set('invite', next.inviteToken);
    } else if (next.name === 'contract') {
      url.searchParams.set('contract', next.contractId);
    }
    window.history.replaceState({}, '', url.toString());
  };

  const handleAcceptPdpaInitial = async () => {
    if (!user) return;
    setSyncError(null);
    try {
      await saveUserProfile(
        user.uid,
        {
          displayName: user.displayName || user.email?.split('@')[0] || 'ผู้ใช้งาน',
          rolePreference: role,
          pdpaAccepted: true,
          pdpaAcceptedAt: new Date().toISOString(),
          sessionTimeoutMinutes: 30,
        },
        !profile
      );
      await refreshProfileAndPii();
    } catch (err: unknown) {
      setSyncError(`ไม่สามารถบันทึกการยินยอม PDPA ได้: ${formatFirestoreErrorMessage(err)}`);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-dvh flex items-center justify-center p-4 bg-[#F5F8FC]">
        <div className="bg-white rounded-3xl px-8 py-7 text-center space-y-3 shadow-lg border border-slate-200/80">
          <div className="w-8 h-8 border-2 border-[#0866D8] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs font-medium text-slate-700">
            กำลังตรวจสอบสถานะการเข้าสู่ระบบ...
          </p>
        </div>
      </div>
    );
  }

  if (!user || !user.emailVerified) {
    return (
      <div>
        {sessionExpiredNotice && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 py-2.5 text-xs text-amber-950 text-center">
            เซสชันของคุณหมดอายุเนื่องจากไม่มีการใช้งานตามนโยบายความปลอดภัย กรุณาเข้าสู่ระบบใหม่อีกครั้ง
          </div>
        )}
        <AuthScreen
          pendingInviteToken={pendingInviteToken}
          pendingLenderUid={pendingLenderUid}
          unverifiedUser={user && !user.emailVerified ? user : null}
          onUserVerified={() => setAuthRefreshTick((t) => t + 1)}
        />
        <OfflineIndicator />
      </div>
    );
  }

  const lenderContractsCount = contracts.filter((c) => c.lenderId === user.uid).length;
  const borrowerContractsCount = contracts.filter((c) => c.borrowerId === user.uid).length;

  const activeLenderContractsCount = contracts.filter(
    (c) => c.lenderId === user.uid && c.status === 'active'
  ).length;

  const displayName =
    pii?.fullName || profile?.displayName || user.displayName || user.email || 'ผู้ใช้งาน';

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const breadcrumbLabel =
    route.name === 'home'
      ? workspaceMode === 'lender'
        ? 'หน้าหลัก · ฝั่งผู้ให้กู้'
        : 'หน้าหลัก · ฝั่งผู้กู้'
      : route.name === 'history'
        ? workspaceMode === 'lender'
          ? 'สัญญาที่ฉันให้กู้'
          : 'สัญญาที่ฉันกู้ยืม'
        : route.name === 'create'
          ? route.draftId
            ? 'แก้ไขแบบร่างสัญญา'
            : 'สร้างสัญญาใหม่ (ผู้ให้กู้)'
          : route.name === 'calculator'
            ? 'เครื่องคำนวณค่างวด'
            : route.name === 'schedule'
              ? workspaceMode === 'lender'
                ? 'ตรวจสลิป & รับชำระ (ผู้ให้กู้)'
                : 'ตารางผ่อน & แนบสลิป (ผู้กู้)'
              : route.name === 'messages'
                ? 'ข้อความและการแจ้งเตือน'
                : route.name === 'profile'
                  ? 'โปรไฟล์'
                  : route.name === 'personal-info'
                    ? 'ข้อมูลส่วนตัว'
                    : route.name === 'notifications'
                      ? 'การตั้งค่าการแจ้งเตือน'
                      : route.name === 'contact'
                        ? 'ติดต่อเรา'
                        : route.name === 'faq'
                          ? 'คำถามที่พบบ่อย'
                          : route.name === 'about'
                            ? 'เกี่ยวกับเรา'
                            : route.name === 'contract'
                              ? 'รายละเอียดสัญญา'
                              : 'ยืนยันคำเชิญทำสัญญา';

  const sidebarItems: Array<{
    id: ActiveRoute['name'];
    label: string;
    icon: React.FC<{ className?: string }>;
    badge?: number;
  }> =
    workspaceMode === 'lender'
      ? [
          { id: 'home', label: 'หน้าหลัก (ผู้ให้กู้)', icon: Home },
          { id: 'history', label: 'สัญญาที่ฉันให้กู้', icon: FileText },
          { id: 'create', label: 'สร้างสัญญาใหม่', icon: FilePlus2 },
          { id: 'schedule', label: 'ตรวจสลิป & รับชำระ', icon: Calendar },
          { id: 'messages', label: 'ข้อความ', icon: MessageSquare, badge: unreadCount },
          { id: 'calculator', label: 'เครื่องคำนวณค่างวด', icon: Calculator },
          { id: 'profile', label: 'โปรไฟล์', icon: UserIcon },
        ]
      : [
          { id: 'home', label: 'หน้าหลัก (ผู้กู้)', icon: Home },
          { id: 'history', label: 'สัญญาที่ฉันกู้ยืม', icon: FileText },
          { id: 'schedule', label: 'ตารางผ่อน & แนบสลิป', icon: Calendar },
          { id: 'messages', label: 'ข้อความ', icon: MessageSquare, badge: unreadCount },
          { id: 'calculator', label: 'เครื่องคำนวณค่างวด', icon: Calculator },
          { id: 'profile', label: 'โปรไฟล์', icon: UserIcon },
        ];

  // Phase 5: Exact 5-Tab Mobile Bottom Bar (1. หน้าหลัก, 2. สัญญา, 3. การชำระเงิน, 4. ข้อความ, 5. โปรไฟล์)
  const mobileBottomTabs = [
    {
      id: 'home' as const,
      label: 'หน้าหลัก',
      icon: Home,
      isActive: route.name === 'home' || route.name === 'calculator',
    },
    {
      id: 'history' as const,
      label: 'สัญญา',
      icon: FileText,
      isActive:
        route.name === 'history' || route.name === 'create' || route.name === 'contract',
    },
    {
      id: 'schedule' as const,
      label: 'การชำระเงิน',
      icon: Calendar,
      isActive: route.name === 'schedule',
    },
    {
      id: 'messages' as const,
      label: 'ข้อความ',
      icon: MessageSquare,
      badge: unreadCount,
      isActive: route.name === 'messages',
    },
    {
      id: 'profile' as const,
      label: 'โปรไฟล์',
      icon: UserIcon,
      isActive:
        route.name === 'profile' ||
        route.name === 'personal-info' ||
        route.name === 'notifications' ||
        route.name === 'contact' ||
        route.name === 'faq' ||
        route.name === 'about',
    },
  ];

  const handleNotificationClick = (notif: AppNotification) => {
    void markNotificationRead(user.uid, notif.id);
    setNotifMenuOpen(false);
    if (notif.contractId) {
      navigate({ name: 'contract', contractId: notif.contractId });
    } else {
      navigate({ name: 'messages' });
    }
  };

  const handleProfileSubNavigate = (sub: ProfileSubRoute) => {
    navigate({ name: sub });
  };

  return (
    <div className="min-h-dvh flex bg-[#F5F8FC]">
      {/* Desktop Sidebar (#062B59 Navy) */}
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 glass-dark text-white justify-between sticky top-0 h-dvh">
        <div>
          <div className="h-16 px-5 flex items-center gap-2.5 border-b border-white/10">
            <img
              src="/app-icon.png?v=2"
              alt="SanyaTrust"
              className="w-9 h-9 rounded-xl object-cover shrink-0 bg-white p-0.5"
            />
            <div className="min-w-0">
              <span className="font-display text-lg font-bold tracking-tight block leading-none">
                <span className="text-white">Sanya</span>
                <span className="text-[#E8B94F]">Trust</span>
              </span>
              <span className="text-[10px] text-sky-200 font-medium block mt-0.5 truncate">
                จัดการสัญญากู้ยืมอย่างมั่นใจ
              </span>
            </div>
          </div>

          {/* Desktop Workspace Mode Switcher */}
          <div className="px-4 pt-4">
            <div className="text-[10px] font-bold uppercase tracking-wider text-sky-200/80 mb-1.5 px-1">
              สลับพื้นที่ทำงานตามบทบาท
            </div>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-white/10 border border-white/15">
              <button
                type="button"
                onClick={() => handleChangeWorkspaceMode('lender')}
                className={`py-2 px-2 rounded-xl text-[11px] font-bold flex flex-col items-center gap-0.5 transition-all cursor-pointer ${
                  workspaceMode === 'lender'
                    ? 'bg-[#E8B94F] text-[#062B59] shadow-sm'
                    : 'text-slate-200 hover:bg-white/10'
                }`}
              >
                <Landmark className="w-3.5 h-3.5" />
                <span>ผู้ให้กู้ ({lenderContractsCount})</span>
              </button>
              <button
                type="button"
                onClick={() => handleChangeWorkspaceMode('borrower')}
                className={`py-2 px-2 rounded-xl text-[11px] font-bold flex flex-col items-center gap-0.5 transition-all cursor-pointer ${
                  workspaceMode === 'borrower'
                    ? 'bg-[#0D9488] text-white shadow-sm'
                    : 'text-slate-200 hover:bg-white/10'
                }`}
              >
                <HandCoins className="w-3.5 h-3.5" />
                <span>ผู้กู้ ({borrowerContractsCount})</span>
              </button>
            </div>
          </div>

          <nav className="p-4 space-y-1.5">
            {sidebarItems.map((item) => {
              const Icon = item.icon;
              const active =
                route.name === item.id ||
                (item.id === 'history' && route.name === 'contract') ||
                (item.id === 'profile' &&
                  (route.name === 'personal-info' ||
                    route.name === 'notifications' ||
                    route.name === 'contact' ||
                    route.name === 'faq' ||
                    route.name === 'about'));
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate({ name: item.id } as ActiveRoute)}
                  className={`w-full flex items-center justify-between gap-2 px-3.5 min-h-[44px] rounded-2xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    active
                      ? workspaceMode === 'lender'
                        ? 'bg-[#0866D8] text-white shadow-[0_8px_20px_-8px_rgba(8,102,216,0.85)] border border-white/20'
                        : 'bg-[#0D9488] text-white shadow-[0_8px_20px_-8px_rgba(13,148,136,0.85)] border border-white/20'
                      : 'text-slate-200 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-[#E8B94F] text-[#062B59] text-[10px] font-bold tabular-nums">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-white/10 space-y-3">
          <div className="px-2">
            <div className="text-xs font-semibold text-white truncate">{displayName}</div>
            <div className="text-[11px] text-slate-300 truncate">{user.email}</div>
            <div
              className={`text-[10px] font-semibold mt-0.5 ${
                workspaceMode === 'lender' ? 'text-[#E8B94F]' : 'text-teal-300'
              }`}
            >
              {workspaceMode === 'lender'
                ? 'กำลังดูพื้นที่: ฝั่งผู้ให้กู้ (เจ้าหนี้)'
                : 'กำลังดูพื้นที่: ฝั่งผู้กู้ (ลูกหนี้)'}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="w-full flex items-center gap-2.5 px-3.5 min-h-[44px] rounded-2xl text-xs font-medium text-slate-200 hover:bg-white/10 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>ออกจากระบบ</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="no-print fixed inset-0 z-50 lg:hidden bg-slate-900/50 backdrop-blur-xs flex"
            onClick={() => setMobileMenuOpen(false)}
          >
            <motion.aside
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ type: 'spring', damping: 28, stiffness: 320 }}
              className="w-72 max-w-[82vw] glass-dark text-white h-full flex flex-col justify-between p-5 pt-safe pb-safe"
              onClick={(e) => e.stopPropagation()}
            >
              <div>
                <div className="flex items-center justify-between pb-4 mb-4 border-b border-white/15">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src="/app-icon.png?v=2"
                      alt="SanyaTrust"
                      className="w-9 h-9 rounded-xl object-cover shrink-0 bg-white p-0.5"
                    />
                    <div className="min-w-0">
                      <span className="font-display text-lg font-bold block">SanyaTrust</span>
                      <span className="text-[11px] text-sky-200 truncate block max-w-[155px]">
                        {displayName}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-300 hover:text-white rounded-xl cursor-pointer"
                    aria-label="ปิดเมนู"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <div className="mb-3 grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-white/10 border border-white/15">
                  <button
                    type="button"
                    onClick={() => handleChangeWorkspaceMode('lender')}
                    className={`py-2 px-2 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer ${
                      workspaceMode === 'lender'
                        ? 'bg-[#E8B94F] text-[#062B59]'
                        : 'text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    <Landmark className="w-3.5 h-3.5" />
                    <span>ผู้ให้กู้ ({lenderContractsCount})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChangeWorkspaceMode('borrower')}
                    className={`py-2 px-2 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer ${
                      workspaceMode === 'borrower'
                        ? 'bg-[#0D9488] text-white'
                        : 'text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    <HandCoins className="w-3.5 h-3.5" />
                    <span>ผู้กู้ ({borrowerContractsCount})</span>
                  </button>
                </div>
                <nav className="space-y-1.5">
                  {sidebarItems.map((item) => {
                    const Icon = item.icon;
                    const active = route.name === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => navigate({ name: item.id } as ActiveRoute)}
                        className={`w-full flex items-center justify-between gap-2 px-3.5 min-h-[44px] rounded-2xl text-xs font-semibold cursor-pointer whitespace-nowrap ${
                          active
                            ? workspaceMode === 'lender'
                              ? 'bg-[#0866D8] text-white border border-white/20'
                              : 'bg-[#0D9488] text-white border border-white/20'
                            : 'text-slate-200 hover:bg-white/10'
                        }`}
                      >
                        <span className="flex items-center gap-3">
                          <Icon className="w-4 h-4 shrink-0" />
                          <span>{item.label}</span>
                        </span>
                        {typeof item.badge === 'number' && item.badge > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-[#E8B94F] text-[#062B59] text-[10px] font-bold">
                            {item.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </nav>
              </div>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="w-full flex items-center gap-2.5 px-3.5 min-h-[46px] rounded-2xl text-xs font-medium text-slate-200 hover:bg-white/10 cursor-pointer"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span>ออกจากระบบ</span>
              </button>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header — Color & Action reflect active Workspace Mode */}
        <header
          className={`no-print sticky top-0 z-30 h-16 pt-safe text-white px-3.5 sm:px-8 flex items-center justify-between gap-2 shrink-0 shadow-md transition-colors ${
            workspaceMode === 'lender'
              ? 'royal-wave-header'
              : 'bg-gradient-to-r from-[#0B4F6C] via-[#0866D8] to-[#0D9488]'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden min-w-[42px] min-h-[42px] -ml-1 flex items-center justify-center text-white hover:bg-white/15 rounded-xl cursor-pointer"
              aria-label="เปิดเมนู"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => navigate({ name: 'home' })}
              className="flex items-center gap-2.5 min-w-0 cursor-pointer text-left"
            >
              <img
                src="/app-icon.png?v=2"
                alt="SanyaTrust"
                className="w-8 h-8 rounded-xl object-cover shrink-0 bg-white p-0.5 lg:hidden"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm sm:text-base font-extrabold leading-tight">
                  <span className="lg:hidden">SanyaTrust</span>
                  <span className="hidden lg:inline">{breadcrumbLabel}</span>
                </div>
                <div className="text-[10px] sm:text-[11px] font-semibold truncate flex items-center gap-1.5">
                  <span
                    className={
                      workspaceMode === 'lender' ? 'text-[#E8B94F]' : 'text-teal-200'
                    }
                  >
                    {workspaceMode === 'lender'
                      ? 'โหมดผู้ให้กู้ (เจ้าหนี้)'
                      : 'โหมดผู้กู้ (ลูกหนี้)'}
                  </span>
                  <span className="hidden sm:inline text-white/75 font-normal">
                    · {route.name === 'home' ? 'จัดการสัญญากู้ยืมอย่างมั่นใจ' : breadcrumbLabel}
                  </span>
                </div>
              </div>
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0 relative">
            {/* Desktop Quick Role Toggle */}
            <div className="hidden md:flex items-center bg-black/20 p-1 rounded-xl border border-white/15">
              <button
                type="button"
                onClick={() => handleChangeWorkspaceMode('lender')}
                className={`px-2.5 min-h-[30px] rounded-lg text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer ${
                  workspaceMode === 'lender'
                    ? 'bg-[#E8B94F] text-[#062B59]'
                    : 'text-white/85 hover:text-white'
                }`}
              >
                <Landmark className="w-3 h-3" />
                <span>ผู้ให้กู้</span>
              </button>
              <button
                type="button"
                onClick={() => handleChangeWorkspaceMode('borrower')}
                className={`px-2.5 min-h-[30px] rounded-lg text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer ${
                  workspaceMode === 'borrower'
                    ? 'bg-[#0D9488] text-white'
                    : 'text-white/85 hover:text-white'
                }`}
              >
                <HandCoins className="w-3 h-3" />
                <span>ผู้กู้</span>
              </button>
            </div>

            <PWAInstallButton />

            {/* Notification Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifMenuOpen((prev) => !prev)}
                aria-label="การแจ้งเตือน"
                className="relative min-w-[42px] min-h-[42px] flex items-center justify-center rounded-xl bg-white/12 hover:bg-white/22 text-white border border-white/20 cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#E8B94F] text-[#062B59] text-[10px] font-extrabold flex items-center justify-center tabular-nums">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {notifMenuOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[90vw] bg-white text-[#062B59] rounded-2xl shadow-2xl border border-slate-200 p-3 z-50 space-y-2">
                  <div className="flex items-center justify-between px-1 pb-2 border-b border-slate-100">
                    <span className="text-xs font-bold text-[#062B59]">
                      การแจ้งเตือน ({unreadCount} ใหม่)
                    </span>
                    <button
                      type="button"
                      onClick={() => navigate({ name: 'messages' })}
                      className="text-[11px] font-semibold text-[#0866D8] hover:underline cursor-pointer"
                    >
                      ดูทั้งหมด
                    </button>
                  </div>
                  {notifications.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4 text-center">
                      ยังไม่มีการแจ้งเตือน
                    </p>
                  ) : (
                    <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                      {notifications.slice(0, 8).map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => handleNotificationClick(n)}
                          className={`w-full text-left p-2.5 rounded-xl transition-colors cursor-pointer space-y-0.5 ${
                            n.isRead ? 'hover:bg-slate-50 opacity-80' : 'bg-[#EAF4FF] hover:bg-sky-100/70'
                          }`}
                        >
                          <div className="text-xs font-bold text-[#062B59] line-clamp-1">
                            {n.title}
                          </div>
                          <div className="text-[11px] text-slate-600 line-clamp-2 leading-relaxed">
                            {n.message}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {workspaceMode === 'lender' ? (
              <button
                type="button"
                onClick={() => navigate({ name: 'create' })}
                className="hidden sm:inline-flex items-center gap-1.5 px-4 min-h-[40px] bg-[#E8B94F] text-[#062B59] hover:bg-[#dca93a] text-xs font-bold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>สร้างสัญญาใหม่</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigate({ name: 'schedule' })}
                className="hidden sm:inline-flex items-center gap-1.5 px-4 min-h-[40px] bg-white text-[#0B4F6C] hover:bg-teal-50 text-xs font-bold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
              >
                <Calendar className="w-3.5 h-3.5 text-[#0D9488]" />
                <span>ตารางผ่อน & แนบสลิป</span>
              </button>
            )}
          </div>
        </header>

        {/* Mobile / Tablet Prominent Role Switcher Bar */}
        <div className="no-print md:hidden bg-white border-b border-slate-200 px-3.5 py-2">
          <div className="max-w-lg mx-auto grid grid-cols-2 gap-1.5 p-1 bg-[#F5F8FC] rounded-2xl border border-slate-200/80">
            <button
              type="button"
              onClick={() => handleChangeWorkspaceMode('lender')}
              className={`min-h-[38px] px-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                workspaceMode === 'lender'
                  ? 'bg-[#062B59] text-white shadow-xs'
                  : 'text-slate-600'
              }`}
            >
              <Landmark
                className={`w-3.5 h-3.5 ${
                  workspaceMode === 'lender' ? 'text-[#E8B94F]' : 'text-slate-500'
                }`}
              />
              <span>ฝั่งผู้ให้กู้ ({lenderContractsCount})</span>
            </button>
            <button
              type="button"
              onClick={() => handleChangeWorkspaceMode('borrower')}
              className={`min-h-[38px] px-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                workspaceMode === 'borrower'
                  ? 'bg-[#0D9488] text-white shadow-xs'
                  : 'text-slate-600'
              }`}
            >
              <HandCoins
                className={`w-3.5 h-3.5 ${
                  workspaceMode === 'borrower' ? 'text-white' : 'text-slate-500'
                }`}
              />
              <span>ฝั่งผู้กู้ ({borrowerContractsCount})</span>
            </button>
          </div>
        </div>

        {sessionWarning && (
          <div className="no-print bg-amber-50 border-b border-amber-200 px-4 sm:px-6 py-2.5 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-3">
            <span>
              แจ้งเตือนความปลอดภัย: ระบบจะออกจากระบบอัตโนมัติภายใน 2 นาทีหากไม่มีการใช้งาน
            </span>
            <button
              type="button"
              onClick={() => {
                lastActivityRef.current = Date.now();
                setSessionWarning(false);
              }}
              className="px-3 min-h-[36px] bg-amber-700 text-white rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              ใช้งานต่อ
            </button>
          </div>
        )}

        {legacyLinkNotice && (
          <div className="no-print bg-[#EAF4FF] border-b border-[#0866D8]/25 px-4 sm:px-6 py-2.5 text-xs text-[#062B59] flex items-center justify-between gap-3">
            <span>
              SanyaTrust ใช้ระบบจัดทำสัญญาและส่งคำเชิญผู้กู้โดยตรง หากท่านเป็นผู้กู้ กรุณาขอรับลิงก์เชิญเฉพาะสัญญา (?invite=...) จากผู้ให้กู้ของท่าน
            </span>
            <button
              type="button"
              onClick={() => setLegacyLinkNotice(false)}
              aria-label="ปิดข้อความแจ้ง"
              className="p-1 text-[#062B59] hover:bg-white rounded-lg cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {syncError && (
          <div className="no-print bg-red-50 border-b border-red-200 px-4 sm:px-6 py-3 text-xs text-red-800 flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1 break-words leading-relaxed">
              <div>{syncError}</div>
              {(syncError.includes('Realtime Database') ||
                syncError.includes('database.rules.json')) && (
                <RtdbPermissionGuide
                  onRetry={() => {
                    setSyncError(null);
                    setAuthRefreshTick((t) => t + 1);
                  }}
                />
              )}
            </div>
            <button
              type="button"
              onClick={() => setSyncError(null)}
              aria-label="ปิดการแจ้งเตือน"
              className="p-1 text-red-600 hover:text-red-800 shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* PDPA Initial Consent Gate */}
        {!dataLoading && (!profile || !profile.pdpaAccepted) && (
          <div className="no-print px-3.5 sm:px-8 pt-4 max-w-6xl w-full mx-auto">
            <div className="bg-white rounded-2xl border border-[#0866D8]/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
              <div className="text-xs text-[#062B59] leading-relaxed">
                <strong>ประกาศความเป็นส่วนตัว (PDPA พ.ศ. 2562):</strong>{' '}
                ระบบจะจัดเก็บและประมวลผลข้อมูลส่วนบุคคลของท่านเฉพาะเพื่อการจัดทำสัญญากู้ยืมเงิน การยืนยันตัวตนลงนาม และการตรวจสอบหลักฐานชำระเงินระหว่างคู่สัญญาเท่านั้น
              </div>
              <button
                type="button"
                onClick={handleAcceptPdpaInitial}
                className="px-4 min-h-[42px] royal-btn text-xs font-bold rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
              >
                ยอมรับประกาศความเป็นส่วนตัว
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 p-3.5 sm:p-6 lg:p-8 pb-28 lg:pb-12 max-w-6xl w-full mx-auto">
          <AnimatePresence mode="wait">
            {route.name === 'home' && (
              <motion.div
                key={`route-home-${workspaceMode}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
              >
                <HomeDashboardView
                  uid={user.uid}
                  displayName={displayName}
                  workspaceMode={workspaceMode}
                  onChangeWorkspaceMode={handleChangeWorkspaceMode}
                  contracts={contracts}
                  onGoCreateContract={() => navigate({ name: 'create' })}
                  onGoContracts={() => navigate({ name: 'history' })}
                  onGoSchedule={() => navigate({ name: 'schedule' })}
                  onGoCalculator={() => navigate({ name: 'calculator' })}
                  onGoMessages={() => navigate({ name: 'messages' })}
                  onOpenInviteToken={(rawInput) => {
                    let cleanToken = rawInput.trim();
                    try {
                      if (cleanToken.includes('invite=')) {
                        const url = new URL(
                          cleanToken.startsWith('http')
                            ? cleanToken
                            : `${window.location.origin}/${cleanToken.replace(/^\/+/, '')}`
                        );
                        cleanToken = url.searchParams.get('invite') || cleanToken;
                      }
                    } catch {
                      // Use raw token string
                    }
                    if (cleanToken) {
                      navigate({ name: 'invite', inviteToken: cleanToken });
                    }
                  }}
                  onSelectContract={(id, initialTab) =>
                    navigate({ name: 'contract', contractId: id, initialTab })
                  }
                />
              </motion.div>
            )}

            {route.name === 'history' && (
              <motion.div
                key={`route-history-${workspaceMode}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
              >
                <DashboardView
                  uid={user.uid}
                  workspaceMode={workspaceMode}
                  onChangeWorkspaceMode={handleChangeWorkspaceMode}
                  contracts={contracts}
                  contractRecords={contractRecords}
                  people={people}
                  notifications={notifications}
                  loading={dataLoading}
                  onCreateNew={() => navigate({ name: 'create' })}
                  onCreateWithPerson={(person) => {
                    setPrefillBorrower(person);
                    navigate({ name: 'create' }, true);
                  }}
                  onEditDraft={(draftId) => navigate({ name: 'create', draftId })}
                  onDeleteDraft={(draftId) => deleteDraftContract(draftId, user.uid)}
                  onSelectContract={(id) => navigate({ name: 'contract', contractId: id })}
                  onMarkNotificationRead={(notifId) => void markNotificationRead(user.uid, notifId)}
                  onMarkAllNotificationsRead={() =>
                    void markAllNotificationsRead(
                      user.uid,
                      notifications.filter((n) => !n.isRead).map((n) => n.id)
                    )
                  }
                  onBack={() => navigate({ name: 'home' })}
                />
              </motion.div>
            )}

            {route.name === 'calculator' && (
              <motion.div
                key="route-calculator"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
              >
                <LoanCalculatorView
                  onBack={() => navigate({ name: 'home' })}
                  onApplyWithPlan={(principalAmount, monthsCount) => {
                    handleChangeWorkspaceMode('lender');
                    setCalcPlanPrefill({ principal: principalAmount, months: monthsCount });
                    navigate({ name: 'create' });
                  }}
                />
              </motion.div>
            )}

            {route.name === 'schedule' && (
              <motion.div
                key={`route-schedule-${workspaceMode}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
              >
                <ScheduleHubView
                  uid={user.uid}
                  role={role}
                  workspaceMode={workspaceMode}
                  onChangeWorkspaceMode={handleChangeWorkspaceMode}
                  contracts={contracts}
                  onBack={() => navigate({ name: 'home' })}
                  onSelectContract={(id, initialTab) =>
                    navigate({ name: 'contract', contractId: id, initialTab })
                  }
                  onGoApplyOrCreate={() => {
                    handleChangeWorkspaceMode('lender');
                    navigate({ name: 'create' });
                  }}
                  onGoHome={() => navigate({ name: 'home' })}
                />
              </motion.div>
            )}

            {route.name === 'messages' && (
              <motion.div
                key={`route-messages-${workspaceMode}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
              >
                <MessagesView
                  uid={user.uid}
                  workspaceMode={workspaceMode}
                  contracts={contracts}
                  notifications={notifications}
                  onSelectContract={(id) => navigate({ name: 'contract', contractId: id })}
                  onMarkRead={(notifId) => void markNotificationRead(user.uid, notifId)}
                  onMarkAllRead={() =>
                    void markAllNotificationsRead(
                      user.uid,
                      notifications.filter((n) => !n.isRead).map((n) => n.id)
                    )
                  }
                />
              </motion.div>
            )}

            {route.name === 'profile' && (
              <motion.div
                key="route-profile"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
              >
                <ProfileHubView
                  role={role}
                  displayName={displayName}
                  userEmail={user.email || ''}
                  photoURL={user.photoURL}
                  profile={profile}
                  pii={pii}
                  onBack={() => navigate({ name: 'home' })}
                  onNavigateSub={handleProfileSubNavigate}
                  onSignOut={() => void handleSignOut()}
                />
              </motion.div>
            )}

            {route.name === 'personal-info' && (
              <motion.div
                key="route-personal-info"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
              >
                <ProfileAndPdpaView
                  uid={user.uid}
                  userEmail={user.email || ''}
                  profile={profile}
                  pii={pii}
                  contracts={contracts}
                  onRefreshProfile={refreshProfileAndPii}
                  onBack={() => navigate({ name: 'profile' })}
                />
              </motion.div>
            )}

            {route.name === 'notifications' && (
              <motion.div
                key="route-notifications"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
              >
                <NotificationSettingsView
                  uid={user.uid}
                  userEmail={user.email || ''}
                  profile={profile}
                  onBack={() => navigate({ name: 'profile' })}
                  onRefreshProfile={refreshProfileAndPii}
                />
              </motion.div>
            )}

            {route.name === 'contact' && (
              <motion.div
                key="route-contact"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
              >
                <ContactUsView
                  uid={user.uid}
                  role={role}
                  displayName={displayName}
                  userEmail={user.email || ''}
                  pii={pii}
                  onBack={() => navigate({ name: 'profile' })}
                />
              </motion.div>
            )}

            {route.name === 'faq' && (
              <motion.div
                key="route-faq"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
              >
                <FaqView
                  onBack={() => navigate({ name: 'profile' })}
                  onGoContact={() => navigate({ name: 'contact' })}
                />
              </motion.div>
            )}

            {route.name === 'about' && (
              <motion.div
                key="route-about"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
              >
                <AboutUsView onBack={() => navigate({ name: 'profile' })} />
              </motion.div>
            )}

            {route.name === 'create' && (
              <motion.div
                key={`route-create-${route.draftId || prefillBorrower?.id || calcPlanPrefill?.principal || 'new'}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
              >
                <ContractWizard
                  lenderUid={user.uid}
                  userEmail={user.email || ''}
                  userPii={pii}
                  activeLenderContractsCount={activeLenderContractsCount}
                  draftContractId={route.draftId}
                  prefillBorrower={prefillBorrower}
                  initialPrincipal={calcPlanPrefill?.principal}
                  initialMonths={calcPlanPrefill?.months}
                  savedPeople={people}
                  onCancel={() => navigate({ name: 'history' })}
                  onCreated={(contractId) => {
                    navigate({ name: 'contract', contractId });
                  }}
                />
              </motion.div>
            )}

            {route.name === 'contract' && (
              <motion.div
                key={`route-contract-${route.contractId}-${route.initialTab || 'document'}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
              >
                <ContractDetailView
                  contractId={route.contractId}
                  currentUid={user.uid}
                  currentUserName={displayName}
                  initialTab={route.initialTab}
                  onEditDraft={(draftId) => navigate({ name: 'create', draftId })}
                  onBack={() => navigate({ name: 'history' })}
                />
              </motion.div>
            )}

            {route.name === 'invite' && (
              <motion.div
                key="route-invite"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
              >
                <InviteVerifyView
                  inviteToken={route.inviteToken}
                  currentUid={user.uid}
                  currentUserName={displayName}
                  onSuccess={(contractId) => {
                    setPendingInviteToken(null);
                    navigate({ name: 'contract', contractId });
                  }}
                  onBack={() => {
                    setPendingInviteToken(null);
                    navigate({ name: 'home' });
                  }}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </main>
      </div>

      {/* Phase 5: Exact 5-Tab Mobile Bottom Bar */}
      <nav
        aria-label="เมนูหลักบนมือถือ"
        className="no-print lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe shadow-[0_-8px_24px_-12px_rgba(6,43,89,0.16)]"
      >
        <div className="grid grid-cols-5 max-w-lg mx-auto px-1.5 pt-1.5 pb-1">
          {mobileBottomTabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => navigate({ name: tab.id })}
                className={`relative flex flex-col items-center justify-center min-h-[50px] py-1 rounded-2xl transition-colors cursor-pointer ${
                  tab.isActive ? 'text-[#0866D8]' : 'text-slate-500 hover:text-[#062B59]'
                }`}
              >
                {tab.isActive && (
                  <motion.div
                    layoutId="mobileBottomTabIndicator"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-x-1 top-0.5 bottom-0.5 bg-[#EAF4FF] rounded-2xl -z-10"
                  />
                )}
                <div className="relative">
                  <Icon className="w-5 h-5 mb-0.5" />
                  {typeof tab.badge === 'number' && tab.badge > 0 && (
                    <span className="absolute -top-1 -right-2 min-w-[16px] h-[16px] px-1 rounded-full bg-[#E8B94F] text-[#062B59] text-[9px] font-extrabold flex items-center justify-center tabular-nums">
                      {tab.badge > 9 ? '9+' : tab.badge}
                    </span>
                  )}
                </div>
                <span className="text-[10px] font-bold leading-tight whitespace-nowrap">
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
