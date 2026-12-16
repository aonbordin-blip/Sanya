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
  Headphones,
  Home,
  LogOut,
  Menu,
  User as UserIcon,
  X,
} from 'lucide-react';
import { AboutUsView } from './components/AboutUsView';
import { AuthScreen, PENDING_SIGNUP_STORAGE_KEY } from './components/AuthScreen';
import { BorrowerLoanRequestView } from './components/BorrowerLoanRequestView';
import { ContactUsView } from './components/ContactUsView';
import { ContractDetailView } from './components/ContractDetailView';
import { ContractWizard } from './components/ContractWizard';
import { DashboardView } from './components/DashboardView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FaqView } from './components/FaqView';
import { HomeDashboardView } from './components/HomeDashboardView';
import { InviteVerifyView } from './components/InviteVerifyView';
import { LoanCalculatorView } from './components/LoanCalculatorView';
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
  fetchContractDetailBundle,
  loadUserPrivatePII,
  loadUserProfile,
  markAllNotificationsRead,
  markNotificationRead,
  saveUserPrivatePII,
  saveUserProfile,
  subscribeIncomingLoanRequests,
  subscribePersonDirectory,
  subscribeUserContractRecords,
  subscribeUserContracts,
  subscribeUserNotifications,
  syncBorrowerApprovedContractToUserCategories,
} from './lib/firestoreService';
import { resolveRoleForEmail } from './lib/thaiLegal';
import type {
  AppNotification,
  LoanContract,
  LoanRequest,
  PersonDirectoryEntry,
  UserContractRecord,
  UserPrivatePII,
  UserPublicProfile,
  UserRole,
} from './types/loan';

type ActiveRoute =
  | { name: 'home' }
  | { name: 'history' }
  | { name: 'apply' }
  | { name: 'create'; draftId?: string }
  | { name: 'calculator' }
  | { name: 'schedule' }
  | { name: 'profile' }
  | { name: 'personal-info' }
  | { name: 'notifications' }
  | { name: 'contact' }
  | { name: 'faq' }
  | { name: 'about' }
  | { name: 'contract'; contractId: string }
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
  const [loanRequests, setLoanRequests] = useState<LoanRequest[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [prefillBorrower, setPrefillBorrower] = useState<PersonDirectoryEntry | null>(null);
  const [calcPlanPrefill, setCalcPlanPrefill] = useState<{
    principal: number;
    months: number;
  } | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [pendingInviteToken, setPendingInviteToken] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('invite');
  });

  const [pendingLenderUid, setPendingLenderUid] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('lender');
  });

  const role: UserRole = resolveRoleForEmail(user?.email);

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

  const redirectedFromLenderLinkRef = useRef(false);
  const syncedBorrowerContractsRef = useRef<Set<string>>(new Set());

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
      setLoanRequests([]);
      setNotifications([]);
      syncedBorrowerContractsRef.current.clear();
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

        // Hydrate registration fields (firstName, lastName, phone) saved during AuthScreen signup
        try {
          const pendingRaw = window.localStorage.getItem(PENDING_SIGNUP_STORAGE_KEY);
          if (pendingRaw) {
            const parsed = JSON.parse(pendingRaw) as PendingSignupPayload;
            const full = `${parsed.firstName || ''} ${parsed.lastName || ''}`.trim() ||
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

        if (
          pendingLenderUid &&
          resolvedRole === 'borrower' &&
          !redirectedFromLenderLinkRef.current
        ) {
          redirectedFromLenderLinkRef.current = true;
          setRoute((prev) => (prev.name === 'home' ? { name: 'apply' } : prev));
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

    const unsubRequests = subscribeIncomingLoanRequests(
      (reqs) => {
        setLoanRequests(reqs);
      },
      (err: unknown) => {
        setSyncError(`ไม่สามารถซิงค์คำขอกู้ได้: ${formatFirestoreErrorMessage(err)}`);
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
      unsubRequests();
      unsubNotifs();
    };
  }, [authReady, uid, emailVerified, user, authRefreshTick, pendingInviteToken, pendingLenderUid]);

  // Automatically sync approved borrower contracts into borrower's RTDB categories
  useEffect(() => {
    if (!uid || !emailVerified || loanRequests.length === 0) return;

    const myApproved = loanRequests.filter(
      (r) =>
        r.borrowerUid === uid &&
        r.status === 'approved' &&
        Boolean(r.contractId) &&
        !syncedBorrowerContractsRef.current.has(r.contractId!)
    );

    if (myApproved.length === 0) return;

    for (const req of myApproved) {
      const cid = req.contractId!;
      syncedBorrowerContractsRef.current.add(cid);
      const localContract = contracts.find((c) => c.id === cid);
      if (localContract) {
        void syncBorrowerApprovedContractToUserCategories(uid, localContract);
      } else {
        void fetchContractDetailBundle(cid).then((bundle) => {
          if (bundle?.contract) {
            void syncBorrowerApprovedContractToUserCategories(uid, bundle.contract);
          } else {
            syncedBorrowerContractsRef.current.delete(cid);
          }
        });
      }
    }
  }, [uid, emailVerified, loanRequests, contracts]);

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
    if (next.name !== 'apply') {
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
      <div className="min-h-dvh flex items-center justify-center p-4">
        <div className="bg-white rounded-3xl px-8 py-7 text-center space-y-3 shadow-lg border border-sky-100">
          <div className="w-8 h-8 border-2 border-[#0D47B8] border-t-transparent rounded-full animate-spin mx-auto" />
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

  const activeLenderContractsCount = contracts.filter(
    (c) => c.lenderId === user.uid && c.status === 'active'
  ).length;

  const displayName =
    pii?.fullName || profile?.displayName || user.displayName || user.email || 'ผู้ใช้งาน';

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const breadcrumbLabel =
    route.name === 'home'
      ? 'หน้าหลัก'
      : route.name === 'history'
        ? 'ประวัติและสถานะ'
        : route.name === 'apply'
          ? 'สมัครสินเชื่อ'
          : route.name === 'create'
            ? route.draftId
              ? 'แก้ไขแบบร่าง'
              : 'สร้างสัญญา'
            : route.name === 'calculator'
              ? 'เครื่องคำนวณค่างวด'
              : route.name === 'schedule'
                ? 'ตารางการชำระเงิน'
                : route.name === 'profile'
                  ? 'โปรไฟล์ของฉัน'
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
                              : 'ยืนยันลิงก์เชิญ';

  const sidebarItems: Array<{
    id: ActiveRoute['name'];
    label: string;
    icon: React.FC<{ className?: string }>;
  }> = [
    { id: 'home', label: 'หน้าหลัก', icon: Home },
    role === 'borrower'
      ? { id: 'apply', label: 'สมัครสินเชื่อ', icon: HandCoins }
      : { id: 'create', label: 'สร้างสัญญาใหม่', icon: FilePlus2 },
    { id: 'calculator', label: 'เครื่องคำนวณค่างวด', icon: Calculator },
    { id: 'history', label: 'สถานะและประวัติ', icon: FileText },
    { id: 'schedule', label: 'ตารางการชำระเงิน', icon: Calendar },
    { id: 'profile', label: 'โปรไฟล์ของฉัน', icon: UserIcon },
    { id: 'contact', label: 'ติดต่อเรา', icon: Headphones },
  ];

  // Exact Screen 4 & Screen 8 4-Tab Mobile Bottom Bar
  const mobileBottomTabs = [
    {
      id: 'home' as const,
      label: 'หน้าหลัก',
      icon: Home,
      isActive:
        route.name === 'home' ||
        route.name === 'apply' ||
        route.name === 'create' ||
        route.name === 'calculator',
    },
    {
      id: 'history' as const,
      label: 'ประวัติ',
      icon: FileText,
      isActive: route.name === 'history' || route.name === 'contract',
    },
    {
      id: 'profile' as const,
      label: 'โปรไฟล์',
      icon: UserIcon,
      isActive:
        route.name === 'profile' ||
        route.name === 'personal-info' ||
        route.name === 'notifications' ||
        route.name === 'faq' ||
        route.name === 'about' ||
        route.name === 'schedule',
    },
    {
      id: 'contact' as const,
      label: 'ติดต่อ',
      icon: Headphones,
      isActive: route.name === 'contact',
    },
  ];

  const handleNotificationClick = (notif: AppNotification) => {
    void markNotificationRead(user.uid, notif.id);
    setNotifMenuOpen(false);
    if (notif.contractId) {
      navigate({ name: 'contract', contractId: notif.contractId });
    } else {
      navigate({ name: 'history' });
    }
  };

  const handleProfileSubNavigate = (sub: ProfileSubRoute) => {
    navigate({ name: sub });
  };

  return (
    <div className="min-h-dvh flex bg-[#F4F8FF]">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 glass-dark text-white justify-between sticky top-0 h-dvh">
        <div>
          <div className="h-16 px-5 flex items-center gap-2.5 border-b border-white/10">
            <img
              src="/app-icon.png?v=2"
              alt="SanyaTrust"
              className="w-9 h-9 rounded-xl object-cover shrink-0 bg-white/95 p-0.5"
            />
            <div className="min-w-0">
              <span className="font-display text-lg font-bold tracking-tight block leading-none">
                SanyaTrust
              </span>
              <span className="text-[10px] text-amber-300 font-medium block mt-0.5 truncate">
                เชื่อมั่นได้...ในทุกการเงิน
              </span>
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
                    route.name === 'faq' ||
                    route.name === 'about'));
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate({ name: item.id } as ActiveRoute)}
                  className={`w-full flex items-center gap-3 px-3.5 min-h-[44px] rounded-2xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#1B66EA] text-white shadow-[0_8px_20px_-8px_rgba(27,102,234,0.85)] border border-sky-300/35'
                      : 'text-slate-200 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-white/10 space-y-3">
          <div className="px-2">
            <div className="text-xs font-semibold text-white truncate">{displayName}</div>
            <div className="text-[11px] text-slate-300 truncate">{user.email}</div>
            <div className="text-[10px] text-amber-300 mt-0.5">
              {role === 'borrower' ? 'บัญชีผู้กู้' : 'ผู้ให้กู้หลัก (Lender)'}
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
                      className="w-9 h-9 rounded-xl object-cover shrink-0 bg-white/95 p-0.5"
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
                <nav className="space-y-1.5">
                  {sidebarItems.map((item) => {
                    const Icon = item.icon;
                    const active = route.name === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => navigate({ name: item.id } as ActiveRoute)}
                        className={`w-full flex items-center gap-3 px-3.5 min-h-[44px] rounded-2xl text-xs font-semibold cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-[#1B66EA] text-white border border-sky-300/35'
                            : 'text-slate-200 hover:bg-white/10'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{item.label}</span>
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
        {/* Royal Blue Branded Top Header (Matching Screen 4) */}
        <header className="no-print sticky top-0 z-30 h-16 pt-safe royal-wave-header text-white px-3.5 sm:px-8 flex items-center justify-between gap-2 shrink-0 shadow-md">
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
                <div className="flex items-center gap-1.5 text-sm sm:text-base font-extrabold leading-tight">
                  <span className="lg:hidden">SanyaTrust</span>
                  <span className="hidden lg:inline">{breadcrumbLabel}</span>
                </div>
                <div className="text-[10px] sm:text-[11px] text-amber-300 font-medium truncate">
                  {route.name === 'home' ? 'เชื่อมั่นได้...ในทุกการเงิน' : breadcrumbLabel}
                </div>
              </div>
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0 relative">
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
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {notifMenuOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[90vw] bg-white text-[#0F2547] rounded-2xl shadow-2xl border border-sky-100 p-3 z-50 space-y-2">
                  <div className="flex items-center justify-between px-1 pb-2 border-b border-slate-100">
                    <span className="text-xs font-bold text-[#0F2547]">
                      การแจ้งเตือน ({unreadCount} ใหม่)
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          void markAllNotificationsRead(
                            user.uid,
                            notifications.filter((n) => !n.isRead).map((n) => n.id)
                          )
                        }
                        className="text-[11px] font-semibold text-[#0D47B8] hover:underline cursor-pointer"
                      >
                        อ่านทั้งหมด
                      </button>
                    )}
                  </div>
                  {notifications.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4 text-center">
                      ยังไม่มีการแจ้งเตือน
                    </p>
                  ) : (
                    <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                      {notifications.slice(0, 12).map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => handleNotificationClick(n)}
                          className={`w-full text-left p-2.5 rounded-xl transition-colors cursor-pointer space-y-0.5 ${
                            n.isRead ? 'hover:bg-slate-50 opacity-80' : 'bg-sky-50 hover:bg-sky-100/70'
                          }`}
                        >
                          <div className="text-xs font-bold text-[#0F2547] line-clamp-1">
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

            <button
              type="button"
              onClick={() => navigate({ name: role === 'borrower' ? 'apply' : 'create' })}
              className="hidden sm:inline-flex items-center gap-1.5 px-4 min-h-[40px] bg-white text-[#0D47B8] hover:bg-sky-50 text-xs font-bold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
            >
              {role === 'borrower' ? (
                <>
                  <HandCoins className="w-3.5 h-3.5" />
                  <span>ขอสินเชื่อ</span>
                </>
              ) : (
                <>
                  <FilePlus2 className="w-3.5 h-3.5" />
                  <span>สร้างสัญญาใหม่</span>
                </>
              )}
            </button>
          </div>
        </header>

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

        {/* PDPA Initial Consent Gate if user hasn't accepted */}
        {!dataLoading && (!profile || !profile.pdpaAccepted) && (
          <div className="no-print px-3.5 sm:px-8 pt-4 max-w-6xl w-full mx-auto">
            <div className="bg-white rounded-2xl border border-sky-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
              <div className="text-xs text-sky-950 leading-relaxed">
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
                key="route-home"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
              >
                <HomeDashboardView
                  uid={user.uid}
                  role={role}
                  displayName={displayName}
                  contracts={contracts}
                  loanRequests={loanRequests}
                  onGoApply={() => navigate({ name: 'apply' })}
                  onGoCreateContract={() => navigate({ name: 'create' })}
                  onGoCalculator={() => navigate({ name: 'calculator' })}
                  onGoHistoryStatus={() => navigate({ name: 'history' })}
                  onGoSchedule={() => navigate({ name: 'schedule' })}
                  onGoContact={() => navigate({ name: 'contact' })}
                  onSelectContract={(id) => navigate({ name: 'contract', contractId: id })}
                />
              </motion.div>
            )}

            {route.name === 'history' && (
              <motion.div
                key="route-history"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
              >
                <DashboardView
                  uid={user.uid}
                  role={role}
                  userEmail={user.email || ''}
                  displayName={displayName}
                  userPii={pii}
                  contracts={contracts}
                  contractRecords={contractRecords}
                  people={people}
                  loanRequests={loanRequests}
                  notifications={notifications}
                  loading={dataLoading}
                  onCreateNew={() => navigate({ name: 'create' })}
                  onOpenLoanRequestForm={() => navigate({ name: 'apply' })}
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
                  onRequestApproved={(contractId) => navigate({ name: 'contract', contractId })}
                  onBack={() => navigate({ name: 'home' })}
                  onGoContact={() => navigate({ name: 'contact' })}
                />
              </motion.div>
            )}

            {route.name === 'apply' && (
              <motion.div
                key="route-apply"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
              >
                <BorrowerLoanRequestView
                  borrowerUid={user.uid}
                  userEmail={user.email || ''}
                  displayName={displayName}
                  userPii={pii}
                  preferredLenderUid={pendingLenderUid}
                  initialPrincipal={calcPlanPrefill?.principal}
                  initialMonths={calcPlanPrefill?.months}
                  onSubmitted={() => {
                    setPendingLenderUid(null);
                    setCalcPlanPrefill(null);
                    void refreshProfileAndPii();
                    navigate({ name: 'history' });
                  }}
                  onCancel={() => navigate({ name: 'home' })}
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
                    setCalcPlanPrefill({ principal: principalAmount, months: monthsCount });
                    navigate({ name: role === 'lender' ? 'create' : 'apply' });
                  }}
                />
              </motion.div>
            )}

            {route.name === 'schedule' && (
              <motion.div
                key="route-schedule"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
              >
                <ScheduleHubView
                  uid={user.uid}
                  role={role}
                  contracts={contracts}
                  onBack={() => navigate({ name: 'home' })}
                  onSelectContract={(id) => navigate({ name: 'contract', contractId: id })}
                  onGoApplyOrCreate={() =>
                    navigate({ name: role === 'borrower' ? 'apply' : 'create' })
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
                  onBack={() => navigate({ name: 'home' })}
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
                key={`route-create-${route.draftId || prefillBorrower?.id || 'new'}`}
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
                key={`route-contract-${route.contractId}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
              >
                <ContractDetailView
                  contractId={route.contractId}
                  currentUid={user.uid}
                  currentUserName={displayName}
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

      {/* Exact 4-Tab Mobile Bottom Bar (Screens 4 & 8: หน้าหลัก, ประวัติ, โปรไฟล์, ติดต่อ) */}
      <nav
        aria-label="เมนูหลักบนมือถือ"
        className="no-print lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-sky-100 pb-safe shadow-[0_-8px_24px_-12px_rgba(13,71,184,0.2)]"
      >
        <div className="grid grid-cols-4 max-w-lg mx-auto px-2 pt-1.5 pb-1">
          {mobileBottomTabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => navigate({ name: tab.id })}
                className={`relative flex flex-col items-center justify-center min-h-[48px] py-1 rounded-2xl transition-colors cursor-pointer ${
                  tab.isActive ? 'text-[#0D47B8]' : 'text-slate-500 hover:text-[#0F2547]'
                }`}
              >
                {tab.isActive && (
                  <motion.div
                    layoutId="mobileBottomTabIndicator"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-x-2 top-0.5 bottom-0.5 bg-[#EEF5FF] rounded-2xl -z-10"
                  />
                )}
                <Icon className="w-5 h-5 mb-0.5" />
                <span className="text-[11px] font-bold leading-tight whitespace-nowrap">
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
