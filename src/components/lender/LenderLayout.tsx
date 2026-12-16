import React, { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  BarChart3,
  Bell,
  Calculator,
  ClipboardList,
  FileCheck2,
  FilePlus2,
  FileText,
  History,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  Receipt,
  Settings,
  ShieldCheck,
  UserCircle,
  Users,
  X,
} from 'lucide-react';
import {
  deleteDraftContract,
  markAllNotificationsRead,
  markNotificationRead,
} from '../../lib/firestoreService';
import type {
  AppNotification,
  BorrowerRegistryRecord,
  LoanContract,
  LoanInstallment,
  LoanPayment,
  LoanRequest,
  PersonDirectoryEntry,
  UserContractRecord,
  UserPrivatePII,
  UserPublicProfile,
} from '../../types/loan';
import { AboutUsView } from '../AboutUsView';
import { ContactUsView } from '../ContactUsView';
import { ContractDetailView } from '../ContractDetailView';
import { ContractWizard } from '../ContractWizard';
import { DashboardView } from '../DashboardView';
import { FaqView } from '../FaqView';
import { LoanCalculatorView } from '../LoanCalculatorView';
import { MessagesView } from '../MessagesView';
import { NotificationSettingsView } from '../NotificationSettingsView';
import { ProfileAndPdpaView } from '../ProfileAndPdpaView';
import { ProfileHubView, type ProfileSubRoute } from '../ProfileHubView';
import { MarqueeText } from '../MarqueeText';
import { AccountClosureView } from './AccountClosureView';
import { BorrowerManagementView } from './BorrowerManagementView';
import { FinancialReportsView } from './FinancialReportsView';
import { LenderAuditLogsView } from './LenderAuditLogsView';
import { LenderDashboardView } from './LenderDashboardView';
import { LenderLoanRequestsPanel } from './LenderLoanRequestsPanel';
import { LenderPaymentsView } from './LenderPaymentsView';
import { LenderSchedulesView } from './LenderSchedulesView';
import { LenderSystemSettingsView } from './LenderSystemSettingsView';

export type LenderMenuRoute =
  | 'dashboard'
  | 'borrowers'
  | 'requests'
  | 'create'
  | 'contracts'
  | 'payments'
  | 'schedules'
  | 'closure'
  | 'reports'
  | 'notifications'
  | 'audit'
  | 'settings'
  | 'profile'
  | 'contract'
  | 'calculator'
  | 'personal-info'
  | 'notification-settings'
  | 'faq'
  | 'about'
  | 'contact';

interface LenderLayoutProps {
  user: User;
  profile: UserPublicProfile | null;
  pii: UserPrivatePII | null;
  contracts: LoanContract[];
  contractRecords: UserContractRecord[];
  people: PersonDirectoryEntry[];
  borrowers: BorrowerRegistryRecord[];
  loanRequests: LoanRequest[];
  installmentsMap: Record<string, LoanInstallment[]>;
  paymentsMap: Record<string, LoanPayment[]>;
  notifications: AppNotification[];
  loadingContracts: boolean;
  onRefreshProfile: () => Promise<void>;
  onSignOut: () => void;
}

export const LenderLayout: React.FC<LenderLayoutProps> = ({
  user,
  profile,
  pii,
  contracts,
  contractRecords,
  people,
  borrowers,
  loanRequests,
  installmentsMap,
  paymentsMap,
  notifications,
  loadingContracts,
  onRefreshProfile,
  onSignOut,
}) => {
  const [route, setRoute] = useState<LenderMenuRoute>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedContractId, setSelectedContractId] = useState<string | null>(null);
  const [selectedBorrowerKey, setSelectedBorrowerKey] = useState<string | null>(null);
  const [editingDraftId, setEditingDraftId] = useState<string | undefined>(undefined);
  const [prefillBorrower, setPrefillBorrower] = useState<PersonDirectoryEntry | null>(null);
  const [wizardInitialPrincipal, setWizardInitialPrincipal] = useState<number | undefined>(
    undefined
  );
  const [wizardInitialMonths, setWizardInitialMonths] = useState<number | undefined>(undefined);

  const lenderName =
    pii?.fullName || profile?.displayName || user.displayName || user.email?.split('@')[0] || 'ผู้ให้กู้';

  const unreadNotificationsCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  const pendingPaymentsCount = useMemo(() => {
    let count = 0;
    for (const list of Object.values(paymentsMap)) {
      count += list.filter((p) => p.status === 'pending_verification').length;
    }
    return count;
  }, [paymentsMap]);

  const pendingLoanRequestsCount = useMemo(
    () => loanRequests.filter((r) => r.status === 'pending_review').length,
    [loanRequests]
  );

  const distinctBorrowersCount = useMemo(() => {
    const seenKeys = new Set<string>();
    const seenHashes = new Set<string>();

    const makeKey = (
      uid?: string,
      idHash?: string,
      fullName?: string,
      phone?: string
    ): string => {
      if (uid && uid.trim()) return `uid:${uid.trim()}`;
      if (idHash && idHash.trim()) return `hash:${idHash.trim()}`;
      return `name:${(fullName || '').trim().toLowerCase()}|${(phone || '').trim()}`;
    };

    for (const b of borrowers) {
      const k = makeKey(b.uid, b.nationalIdHash, b.fullName, b.phone);
      seenKeys.add(k);
      if (b.nationalIdHash) seenHashes.add(b.nationalIdHash);
    }

    for (const p of people) {
      if (p.roleTag !== 'borrower') continue;
      if (p.nationalIdHash && seenHashes.has(p.nationalIdHash)) continue;
      const k = makeKey(undefined, p.nationalIdHash, p.fullName, p.phone);
      seenKeys.add(k);
      if (p.nationalIdHash) seenHashes.add(p.nationalIdHash);
    }

    for (const c of contracts) {
      const snap = c.borrowerSnapshot;
      if (c.borrowerId && seenKeys.has(`uid:${c.borrowerId}`)) continue;
      if (snap.nationalIdHash && seenHashes.has(snap.nationalIdHash)) continue;
      const k = makeKey(c.borrowerId || undefined, snap.nationalIdHash, snap.fullName, snap.phone);
      seenKeys.add(k);
      if (snap.nationalIdHash) seenHashes.add(snap.nationalIdHash);
    }

    return seenKeys.size;
  }, [borrowers, people, contracts]);

  const activeLenderContractsCount = useMemo(
    () => contracts.filter((c) => c.lenderId === user.uid && c.status === 'active').length,
    [contracts, user.uid]
  );

  const navItems: Array<{
    id: LenderMenuRoute;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'borrowers', label: 'จัดการผู้กู้', icon: Users },
    { id: 'requests', label: 'คำขอกู้รออนุมัติ', icon: ClipboardList, badge: pendingLoanRequestsCount },
    { id: 'create', label: 'สร้างสัญญาใหม่', icon: FilePlus2 },
    { id: 'contracts', label: 'รายการสัญญาทั้งหมด', icon: FileText },
    { id: 'payments', label: 'การชำระเงิน', icon: Receipt, badge: pendingPaymentsCount },
    { id: 'schedules', label: 'ตารางการชำระ', icon: Landmark },
    { id: 'closure', label: 'การปิดบัญชี', icon: FileCheck2 },
    { id: 'reports', label: 'รายงานทางการเงิน', icon: BarChart3 },
    { id: 'notifications', label: 'การแจ้งเตือน', icon: Bell, badge: unreadNotificationsCount },
    { id: 'audit', label: 'ประวัติการดำเนินการ', icon: History },
    { id: 'settings', label: 'ตั้งค่าระบบ', icon: Settings },
    { id: 'profile', label: 'โปรไฟล์ผู้ให้กู้', icon: UserCircle },
  ];

  const handleNavigate = (target: LenderMenuRoute) => {
    setMobileMenuOpen(false);
    if (target === 'create') {
      setEditingDraftId(undefined);
      setPrefillBorrower(null);
      setWizardInitialPrincipal(undefined);
      setWizardInitialMonths(undefined);
    }
    if (target === 'borrowers') {
      setSelectedBorrowerKey(null);
    }
    setRoute(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openContract = (contractId: string) => {
    setSelectedContractId(contractId);
    setRoute('contract');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openEditDraft = (contractId: string) => {
    setEditingDraftId(contractId);
    setPrefillBorrower(null);
    setRoute('create');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCreateWithBorrower = (person: PersonDirectoryEntry) => {
    setEditingDraftId(undefined);
    setPrefillBorrower(person);
    setRoute('create');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleProfileSubNavigate = (sub: ProfileSubRoute) => {
    if (sub === 'history') handleNavigate('contracts');
    else if (sub === 'schedule') handleNavigate('schedules');
    else if (sub === 'notifications') handleNavigate('notification-settings');
    else if (sub === 'personal-info') handleNavigate('personal-info');
    else if (sub === 'faq') handleNavigate('faq');
    else if (sub === 'about') handleNavigate('about');
    else if (sub === 'contact') handleNavigate('contact');
  };

  const SidebarNavContent = () => (
    <div className="flex flex-col h-full bg-[#062B59] text-white">
      {/* Brand */}
      <div className="px-5 py-5 border-b border-white/10 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5 text-[#E8B94F]" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-extrabold tracking-tight truncate">SanyaTrust</div>
            <div className="text-[11px] text-[#E8B94F] font-semibold truncate">
              Lender Admin Portal
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden min-w-[36px] min-h-[36px] rounded-xl hover:bg-white/10 flex items-center justify-center cursor-pointer"
          aria-label="ปิดเมนู"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* 12 Admin Menus */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active =
            route === item.id ||
            (item.id === 'profile' &&
              ['personal-info', 'notification-settings', 'faq', 'about', 'contact'].includes(
                route
              ));
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavigate(item.id)}
              className={`w-full min-h-[44px] px-3.5 rounded-xl flex items-center justify-between gap-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[#0866D8] text-white shadow-sm'
                  : 'text-sky-100/90 hover:bg-white/10 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#E8B94F]' : 'text-sky-200'}`} />
                <span className="truncate">{item.label}</span>
              </span>
              {item.badge !== undefined && item.badge > 0 && (
                <span className="px-2 py-0.5 rounded-lg bg-[#E8B94F] text-[#062B59] text-[10px] font-extrabold font-mono tabular-nums">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}

        <div className="pt-2 mt-2 border-t border-white/10">
          <button
            type="button"
            onClick={() => handleNavigate('calculator')}
            className={`w-full min-h-[44px] px-3.5 rounded-xl flex items-center gap-2.5 text-xs font-semibold transition-colors cursor-pointer ${
              route === 'calculator'
                ? 'bg-[#0866D8] text-white'
                : 'text-sky-100/90 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Calculator className="w-4 h-4 shrink-0 text-sky-200" />
            <span>เครื่องมือคำนวณดอกเบี้ย</span>
          </button>
        </div>
      </nav>

      {/* Account Footer */}
      <div className="p-4 border-t border-white/10 space-y-2.5">
        <div className="min-w-0">
          <div className="text-xs font-bold">
            <MarqueeText text={lenderName} />
          </div>
          <div className="text-[11px] text-sky-200/80">
            <MarqueeText text={user.email || ''} />
          </div>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="w-full min-h-[42px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white flex items-center justify-center gap-2 cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>ออกจากระบบ</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F5F8FC] flex">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block w-[264px] shrink-0 sticky top-0 h-screen">
        <SidebarNavContent />
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-slate-900/50 backdrop-blur-xs flex"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-72 max-w-[85vw] h-full shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <SidebarNavContent />
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="เปิดเมนูผู้ดูแลระบบ"
              className="lg:hidden min-w-[42px] min-h-[42px] -ml-1 rounded-xl hover:bg-slate-100 flex items-center justify-center text-[#062B59] cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm font-bold text-[#062B59] truncate">
              พอร์ตผู้ให้กู้ (Lender Admin) ·{' '}
              <span className="text-slate-500 font-medium">
                {navItems.find((i) => i.id === route)?.label || 'รายละเอียด'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleNavigate('notifications')}
              aria-label="การแจ้งเตือน"
              className="relative min-w-[42px] min-h-[42px] rounded-xl hover:bg-slate-100 flex items-center justify-center text-[#062B59] cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {unreadNotificationsCount > 0 && (
                <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center font-mono">
                  {unreadNotificationsCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('create')}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 min-h-[38px] rounded-xl royal-btn text-xs font-bold whitespace-nowrap cursor-pointer"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>สร้างสัญญา</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          {route === 'dashboard' && (
            <LenderDashboardView
              lenderUid={user.uid}
              lenderName={lenderName}
              contracts={contracts}
              borrowersCount={distinctBorrowersCount}
              pendingRequestsCount={pendingLoanRequestsCount}
              borrowers={borrowers}
              installmentsMap={installmentsMap}
              paymentsMap={paymentsMap}
              loading={loadingContracts}
              onNavigate={(target) => handleNavigate(target)}
              onSelectContract={openContract}
            />
          )}

          {route === 'requests' && (
            <LenderLoanRequestsPanel
              lenderUid={user.uid}
              userEmail={user.email || ''}
              lenderName={lenderName}
              userPii={pii}
              requests={loanRequests}
              onApprovedContract={openContract}
            />
          )}

          {route === 'borrowers' && (
            <BorrowerManagementView
              lenderUid={user.uid}
              borrowers={borrowers}
              people={people}
              contracts={contracts}
              installmentsMap={installmentsMap}
              paymentsMap={paymentsMap}
              notifications={notifications}
              selectedBorrowerKey={selectedBorrowerKey}
              onSelectBorrowerKey={setSelectedBorrowerKey}
              onSelectContract={openContract}
              onCreateContractForBorrower={handleCreateWithBorrower}
              onNavigatePayments={() => handleNavigate('payments')}
            />
          )}

          {route === 'create' && (
            <ContractWizard
              lenderUid={user.uid}
              userEmail={user.email || ''}
              userPii={pii}
              activeLenderContractsCount={activeLenderContractsCount}
              draftContractId={editingDraftId}
              prefillBorrower={prefillBorrower}
              initialPrincipal={wizardInitialPrincipal}
              initialMonths={wizardInitialMonths}
              savedPeople={people}
              onCancel={() => handleNavigate('contracts')}
              onCreated={(contractId) => openContract(contractId)}
            />
          )}

          {route === 'contracts' && (
            <DashboardView
              uid={user.uid}
              workspaceMode="lender"
              singleRoleMode={true}
              contracts={contracts}
              contractRecords={contractRecords}
              people={people}
              notifications={notifications}
              loading={loadingContracts}
              onCreateNew={() => handleNavigate('create')}
              onCreateWithPerson={handleCreateWithBorrower}
              onEditDraft={openEditDraft}
              onDeleteDraft={async (cid) => {
                await deleteDraftContract(cid, user.uid);
              }}
              onSelectContract={openContract}
              onMarkNotificationRead={(notifId) => {
                void markNotificationRead(user.uid, notifId);
              }}
              onMarkAllNotificationsRead={() => {
                const unreadIds = notifications.filter((n) => !n.isRead).map((n) => n.id);
                if (unreadIds.length > 0) {
                  void markAllNotificationsRead(user.uid, unreadIds);
                }
              }}
            />
          )}

          {route === 'payments' && (
            <LenderPaymentsView
              lenderUid={user.uid}
              lenderName={lenderName}
              contracts={contracts}
              installmentsMap={installmentsMap}
              paymentsMap={paymentsMap}
              onSelectContract={openContract}
            />
          )}

          {route === 'schedules' && (
            <LenderSchedulesView
              contracts={contracts}
              installmentsMap={installmentsMap}
              onSelectContract={openContract}
            />
          )}

          {route === 'closure' && (
            <AccountClosureView
              lenderUid={user.uid}
              lenderName={lenderName}
              contracts={contracts}
              installmentsMap={installmentsMap}
              paymentsMap={paymentsMap}
              onSelectContract={openContract}
            />
          )}

          {route === 'reports' && (
            <FinancialReportsView
              contracts={contracts}
              installmentsMap={installmentsMap}
              paymentsMap={paymentsMap}
              onSelectContract={openContract}
            />
          )}

          {route === 'notifications' && (
            <MessagesView
              uid={user.uid}
              workspaceMode="lender"
              singleRoleMode={true}
              contracts={contracts}
              notifications={notifications}
              onSelectContract={openContract}
              onMarkRead={(notifId) => void markNotificationRead(user.uid, notifId)}
              onMarkAllRead={() => {
                const unreadIds = notifications.filter((n) => !n.isRead).map((n) => n.id);
                if (unreadIds.length > 0) void markAllNotificationsRead(user.uid, unreadIds);
              }}
            />
          )}

          {route === 'audit' && (
            <LenderAuditLogsView contracts={contracts} onSelectContract={openContract} />
          )}

          {route === 'settings' && (
            <LenderSystemSettingsView
              lenderUid={user.uid}
              userEmail={user.email || ''}
              lenderDisplayName={lenderName}
              contracts={contracts}
            />
          )}

          {route === 'profile' && (
            <ProfileHubView
              role="lender"
              displayName={lenderName}
              userEmail={user.email || ''}
              photoURL={user.photoURL}
              profile={profile}
              pii={pii}
              onNavigateSub={handleProfileSubNavigate}
              onSignOut={onSignOut}
            />
          )}

          {route === 'personal-info' && (
            <ProfileAndPdpaView
              uid={user.uid}
              userEmail={user.email || ''}
              authoritativeRole="lender"
              profile={profile}
              pii={pii}
              contracts={contracts}
              onRefreshProfile={onRefreshProfile}
              onBack={() => handleNavigate('profile')}
            />
          )}

          {route === 'notification-settings' && (
            <NotificationSettingsView
              uid={user.uid}
              userEmail={user.email || ''}
              authoritativeRole="lender"
              profile={profile}
              onBack={() => handleNavigate('profile')}
              onRefreshProfile={onRefreshProfile}
            />
          )}

          {route === 'calculator' && (
            <LoanCalculatorView
              onBack={() => handleNavigate('dashboard')}
              onApplyWithPlan={(p, m) => {
                setWizardInitialPrincipal(p);
                setWizardInitialMonths(m);
                setEditingDraftId(undefined);
                setPrefillBorrower(null);
                setRoute('create');
              }}
            />
          )}

          {route === 'faq' && (
            <FaqView
              onBack={() => handleNavigate('profile')}
              onGoContact={() => handleNavigate('contact')}
            />
          )}

          {route === 'about' && <AboutUsView onBack={() => handleNavigate('profile')} />}

          {route === 'contact' && (
            <ContactUsView
              uid={user.uid}
              role="lender"
              displayName={lenderName}
              userEmail={user.email || ''}
              pii={pii}
              onBack={() => handleNavigate('profile')}
            />
          )}

          {route === 'contract' && selectedContractId && (
            <ContractDetailView
              contractId={selectedContractId}
              currentUid={user.uid}
              currentUserName={lenderName}
              onEditDraft={openEditDraft}
              onBack={() => handleNavigate('contracts')}
            />
          )}
        </main>
      </div>
    </div>
  );
};
