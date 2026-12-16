import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { AnimatePresence, motion } from 'motion/react';
import {
  BookOpen,
  FilePlus2,
  LayoutDashboard,
  LogOut,
  Menu,
  Shield,
  X,
} from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { ContractDetailView } from './components/ContractDetailView';
import { ContractWizard } from './components/ContractWizard';
import { DashboardView } from './components/DashboardView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { InviteVerifyView } from './components/InviteVerifyView';
import { LegalAndGuideView } from './components/LegalAndGuideView';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallBanner';
import { ProfileAndPdpaView } from './components/ProfileAndPdpaView';
import { clearAppCaches } from './main';
import { auth, formatFirestoreErrorMessage } from './lib/firebase';
import {
  deleteDraftContract,
  loadUserPrivatePII,
  loadUserProfile,
  saveUserProfile,
  subscribeUserContractRecords,
  subscribeUserContracts,
} from './lib/firestoreService';
import type {
  LoanContract,
  UserContractRecord,
  UserPrivatePII,
  UserPublicProfile,
  UserRole,
} from './types/loan';

type ActiveRoute =
  | { name: 'dashboard' }
  | { name: 'create'; draftId?: string }
  | { name: 'contract'; contractId: string }
  | { name: 'invite'; inviteToken: string }
  | { name: 'pdpa' }
  | { name: 'legal' };

function MainApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authRefreshTick, setAuthRefreshTick] = useState(0);

  const [profile, setProfile] = useState<UserPublicProfile | null>(null);
  const [pii, setPii] = useState<UserPrivatePII | null>(null);
  const [contracts, setContracts] = useState<LoanContract[]>([]);
  const [contractRecords, setContractRecords] = useState<UserContractRecord[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [role, setRole] = useState<UserRole>('lender');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sessionWarning, setSessionWarning] = useState(false);
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState(false);

  const [pendingInviteToken, setPendingInviteToken] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('invite');
  });

  const [route, setRoute] = useState<ActiveRoute>(() => {
    const params = new URLSearchParams(window.location.search);
    const inv = params.get('invite');
    if (inv) return { name: 'invite', inviteToken: inv };
    const cid = params.get('contract');
    if (cid) return { name: 'contract', contractId: cid };
    return { name: 'dashboard' };
  });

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
      if (prof?.rolePreference) {
        setRole(prof.rolePreference);
      }
    } catch (err: unknown) {
      setSyncError(`ไม่สามารถโหลดข้อมูลโปรไฟล์ได้: ${formatFirestoreErrorMessage(err)}`);
    }
  }, [user]);

  const uid = user?.uid;
  const emailVerified = Boolean(user?.emailVerified);

  useEffect(() => {
    if (!authReady) return;
    if (!uid || !emailVerified) {
      setProfile(null);
      setPii(null);
      setContracts([]);
      setContractRecords([]);
      return;
    }

    setDataLoading(true);
    setSyncError(null);
    void refreshProfileAndPii();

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
        // Non-blocking: contracts snapshot already feeds primary list
      }
    );

    return () => {
      unsubContracts();
      unsubRecords();
    };
  }, [authReady, uid, emailVerified, authRefreshTick, refreshProfileAndPii]);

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

  const navigate = (next: ActiveRoute) => {
    setRoute(next);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    const url = new URL(window.location.href);
    url.searchParams.delete('invite');
    url.searchParams.delete('contract');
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
          rolePreference: pendingInviteToken ? 'borrower' : 'lender',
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
        <div className="glass-panel rounded-3xl px-8 py-7 text-center space-y-3">
          <div className="w-8 h-8 border-2 border-[#0284C7] border-t-transparent rounded-full animate-spin mx-auto" />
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
          <div className="glass-header px-4 py-2.5 text-xs text-amber-950 bg-amber-50/90 text-center">
            เซสชันของคุณหมดอายุเนื่องจากไม่มีการใช้งานตามนโยบายความปลอดภัย กรุณาเข้าสู่ระบบใหม่อีกครั้ง
          </div>
        )}
        <AuthScreen
          pendingInviteToken={pendingInviteToken}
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

  const breadcrumbLabel =
    route.name === 'dashboard'
      ? 'หน้าหลัก'
      : route.name === 'create'
        ? route.draftId
          ? 'แก้ไขแบบร่าง'
          : 'สร้างสัญญา'
        : route.name === 'contract'
          ? 'รายละเอียดสัญญา'
          : route.name === 'invite'
            ? 'ยืนยันลิงก์เชิญ'
            : route.name === 'pdpa'
              ? 'โปรไฟล์และ PDPA'
              : 'คำนวณและกฎหมาย';

  const navItems = [
    { id: 'dashboard' as const, label: 'หน้าหลัก', desktopLabel: 'แดชบอร์ดสัญญา', icon: LayoutDashboard },
    { id: 'create' as const, label: 'สร้างสัญญา', desktopLabel: 'สร้างสัญญาใหม่', icon: FilePlus2 },
    { id: 'legal' as const, label: 'คำนวณ', desktopLabel: 'คำนวณและกฎหมายไทย', icon: BookOpen },
    { id: 'pdpa' as const, label: 'PDPA', desktopLabel: 'ข้อมูลส่วนตัวและ PDPA', icon: Shield },
  ];

  return (
    <div className="min-h-dvh flex">
      {/* Desktop Frosted Dark Sapphire Sidebar */}
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 glass-dark text-white justify-between sticky top-0 h-dvh">
        <div>
          <div className="h-16 px-6 flex items-center border-b border-white/10">
            <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap">
              SanyaTrust
            </span>
          </div>

          <nav className="p-4 space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active =
                route.name === item.id ||
                (item.id === 'dashboard' && route.name === 'contract');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate({ name: item.id })}
                  className={`w-full flex items-center gap-3 px-3.5 min-h-[44px] rounded-2xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#0284C7]/90 text-white shadow-[0_8px_20px_-8px_rgba(2,132,199,0.7)] border border-sky-300/30'
                      : 'text-slate-200 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.desktopLabel}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-white/10 space-y-3">
          <div className="px-2">
            <div className="text-xs font-semibold text-white truncate">{displayName}</div>
            <div className="text-[11px] text-slate-300 truncate">{user.email}</div>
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

      {/* Mobile Frosted Glass Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="no-print fixed inset-0 z-50 lg:hidden bg-slate-900/45 backdrop-blur-sm flex"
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
                  <div className="min-w-0">
                    <span className="font-display text-lg font-bold block">SanyaTrust</span>
                    <span className="text-[11px] text-sky-200 truncate block max-w-[180px]">
                      {displayName}
                    </span>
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
                  {navItems.map((item) => {
                    const Icon = item.icon;
                    const active =
                      route.name === item.id ||
                      (item.id === 'dashboard' && route.name === 'contract');
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => navigate({ name: item.id })}
                        className={`w-full flex items-center gap-3 px-3.5 min-h-[46px] rounded-2xl text-xs font-semibold cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-[#0284C7]/90 text-white border border-sky-300/30'
                            : 'text-slate-200 hover:bg-white/10'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{item.desktopLabel}</span>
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

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Compact Frosted Top Bar */}
        <header className="no-print sticky top-0 z-30 h-14 pt-safe glass-header px-3 sm:px-8 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden min-w-[44px] min-h-[44px] flex items-center justify-center -ml-1.5 text-slate-700 hover:text-[#0F2547] rounded-xl cursor-pointer"
              aria-label="เปิดเมนู"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-1.5 text-xs sm:text-sm min-w-0">
              <span className="font-bold text-[#0F2547] whitespace-nowrap">SanyaTrust</span>
              <span className="text-slate-400" aria-hidden="true">
                /
              </span>
              <span className="text-slate-600 truncate font-medium">{breadcrumbLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            <motion.button
              whileTap={{ scale: 0.96 }}
              type="button"
              onClick={() => navigate({ name: 'create' })}
              className="inline-flex items-center gap-1.5 px-3 sm:px-4 min-h-[40px] glass-btn-navy text-xs font-semibold rounded-xl transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">สร้างสัญญาใหม่</span>
              <span className="sm:hidden">สร้างสัญญา</span>
            </motion.button>
          </div>
        </header>

        {sessionWarning && (
          <div className="no-print bg-amber-50/90 backdrop-blur-md border-b border-amber-200 px-4 sm:px-6 py-2.5 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-3">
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
          <div className="no-print bg-red-50/90 backdrop-blur-md border-b border-red-200 px-4 sm:px-6 py-2.5 text-xs text-red-800 flex items-start justify-between gap-2">
            <span className="min-w-0 flex-1 break-words leading-relaxed">{syncError}</span>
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
          <div className="no-print px-3 sm:px-8 pt-4 max-w-7xl w-full mx-auto">
            <div className="glass-card rounded-2xl border-sky-200/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-sky-950 leading-relaxed">
                <strong>ประกาศความเป็นส่วนตัว (PDPA พ.ศ. 2562):</strong>{' '}
                ระบบจะจัดเก็บและประมวลผลข้อมูลส่วนบุคคลของท่านเฉพาะเพื่อการจัดทำสัญญากู้ยืมเงิน การยืนยันตัวตนลงนาม และการตรวจสอบหลักฐานชำระเงินระหว่างคู่สัญญาเท่านั้น
              </div>
              <button
                type="button"
                onClick={handleAcceptPdpaInitial}
                className="px-4 min-h-[42px] glass-btn-primary text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
              >
                ยอมรับประกาศความเป็นส่วนตัว
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 p-3.5 sm:p-6 lg:p-8 pb-24 lg:pb-10 max-w-7xl w-full mx-auto">
          <AnimatePresence mode="wait">
            {route.name === 'dashboard' && (
              <motion.div
                key="route-dashboard"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18 }}
              >
                <DashboardView
                  uid={user.uid}
                  role={role}
                  onRoleChange={setRole}
                  contracts={contracts}
                  contractRecords={contractRecords}
                  loading={dataLoading}
                  onCreateNew={() => navigate({ name: 'create' })}
                  onEditDraft={(draftId) => navigate({ name: 'create', draftId })}
                  onDeleteDraft={(draftId) => deleteDraftContract(draftId, user.uid)}
                  onSelectContract={(id) => navigate({ name: 'contract', contractId: id })}
                />
              </motion.div>
            )}

            {route.name === 'create' && (
              <motion.div
                key={`route-create-${route.draftId || 'new'}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18 }}
              >
                <ContractWizard
                  lenderUid={user.uid}
                  userEmail={user.email || ''}
                  userPii={pii}
                  activeLenderContractsCount={activeLenderContractsCount}
                  draftContractId={route.draftId}
                  onCancel={() => navigate({ name: 'dashboard' })}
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
                transition={{ duration: 0.18 }}
              >
                <ContractDetailView
                  contractId={route.contractId}
                  currentUid={user.uid}
                  currentUserName={displayName}
                  onEditDraft={(draftId) => navigate({ name: 'create', draftId })}
                  onBack={() => navigate({ name: 'dashboard' })}
                />
              </motion.div>
            )}

            {route.name === 'invite' && (
              <motion.div
                key="route-invite"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18 }}
              >
                <InviteVerifyView
                  inviteToken={route.inviteToken}
                  currentUid={user.uid}
                  currentUserName={displayName}
                  onSuccess={(contractId) => {
                    setPendingInviteToken(null);
                    setRole('borrower');
                    navigate({ name: 'contract', contractId });
                  }}
                  onBack={() => {
                    setPendingInviteToken(null);
                    navigate({ name: 'dashboard' });
                  }}
                />
              </motion.div>
            )}

            {route.name === 'pdpa' && (
              <motion.div
                key="route-pdpa"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18 }}
              >
                <ProfileAndPdpaView
                  uid={user.uid}
                  userEmail={user.email || ''}
                  profile={profile}
                  pii={pii}
                  contracts={contracts}
                  onRefreshProfile={refreshProfileAndPii}
                />
              </motion.div>
            )}

            {route.name === 'legal' && (
              <motion.div
                key="route-legal"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18 }}
              >
                <LegalAndGuideView />
              </motion.div>
            )}
          </AnimatePresence>
        </main>
      </div>

      {/* Native Mobile Thumb-Zone Frosted Glass Dock */}
      <nav
        aria-label="เมนูหลักบนมือถือ"
        className="no-print lg:hidden fixed bottom-0 inset-x-0 z-40 glass-tabbar pb-safe"
      >
        <div className="grid grid-cols-4 max-w-lg mx-auto px-2 pt-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              route.name === item.id ||
              (item.id === 'dashboard' && route.name === 'contract');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate({ name: item.id })}
                className={`relative flex flex-col items-center justify-center min-h-[48px] py-1 rounded-2xl transition-colors cursor-pointer ${
                  active ? 'text-[#0284C7]' : 'text-slate-600 hover:text-[#0F2547]'
                }`}
              >
                {active && (
                  <motion.div
                    layoutId="mobileBottomTabIndicator"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-x-1.5 top-0.5 bottom-0.5 bg-sky-500/12 border border-sky-400/25 rounded-2xl -z-10"
                  />
                )}
                <Icon className="w-5 h-5 mb-0.5" />
                <span className="text-[11px] font-semibold leading-tight whitespace-nowrap">
                  {item.label}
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
