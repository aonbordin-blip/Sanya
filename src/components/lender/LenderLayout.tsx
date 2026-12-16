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
  Home,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Receipt,
  Search,
  Settings,
  UserCircle,
  Users,
  X,
} from 'lucide-react';
import {
  cancelContractByLender,
  deleteContractByLender,
  deleteDraftContract,
  markAllNotificationsRead,
  markNotificationRead,
} from '../../lib/firestoreService';
import { unifyBorrowers } from '../../lib/borrowerDirectory';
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
import { ContractNotificationPopup } from '../ContractNotificationPopup';
import { ContractWizard } from '../ContractWizard';
import { DashboardView } from '../DashboardView';
import { FaqView } from '../FaqView';
import { LoanCalculatorView } from '../LoanCalculatorView';
import { MarqueeText } from '../MarqueeText';
import { MessagesView } from '../MessagesView';
import { NotificationSettingsView } from '../NotificationSettingsView';
import { ProfileAndPdpaView } from '../ProfileAndPdpaView';
import { ProfileHubView, type ProfileSubRoute } from '../ProfileHubView';
import { RoyalWaveBackdrop } from '../RoyalWaveBanner';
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
  const [focusRequestId, setFocusRequestId] = useState<string | null>(null);
  const [notifPopupOpen, setNotifPopupOpen] = useState(false);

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

  const distinctBorrowersCount = useMemo(
    () =>
      unifyBorrowers({
        lenderUid: user.uid,
        borrowers,
        people,
        contracts,
        loanRequests,
        installmentsMap,
        paymentsMap,
      }).length,
    [user.uid, borrowers, people, contracts, loanRequests, installmentsMap, paymentsMap]
  );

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
          <img
            src="/app-icon.png?v=3"
            alt="SanyaTrust"
            className="w-9 h-9 rounded-xl object-cover border border-white/25 bg-black shrink-0"
          />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-extrabold tracking-tight">
              <MarqueeText text="SanyaTrust" />
            </div>
            <div className="text-[11px] text-[#E8B94F] font-semibold">
              <MarqueeText text="Lender Admin Portal" />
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
              <span className="flex items-center gap-2.5 min-w-0 flex-1">
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#E8B94F]' : 'text-sky-200'}`} />
                <span className="min-w-0 flex-1 text-left">
                  <MarqueeText text={item.label} />
                </span>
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

  const totalUnreadAlerts = unreadNotificationsCount + pendingLoanRequestsCount;

  const mobileBottomTabs = [
    {
      id: 'dashboard' as const,
      label: 'หน้าหลัก',
      icon: Home,
      isActive: route === 'dashboard',
      onClick: () => handleNavigate('dashboard'),
    },
    {
      id: 'contracts' as const,
      label: 'สัญญา',
      icon: FileText,
      isActive: route === 'contracts' || route === 'contract' || route === 'create',
      onClick: () => handleNavigate('contracts'),
    },
    {
      id: 'payments' as const,
      label: 'การชำระเงิน',
      icon: Receipt,
      badge: pendingPaymentsCount,
      isActive: route === 'payments' || route === 'schedules' || route === 'closure',
      onClick: () => handleNavigate('payments'),
    },
    {
      id: 'notifications' as const,
      label: 'ข้อความ',
      icon: MessageSquare,
      badge: totalUnreadAlerts,
      isActive: route === 'notifications' || route === 'requests',
      onClick: () => handleNavigate('notifications'),
    },
    {
      id: 'profile' as const,
      label: 'โปรไฟล์',
      icon: UserCircle,
      isActive:
        route === 'profile' ||
        route === 'borrowers' ||
        route === 'reports' ||
        route === 'audit' ||
        route === 'settings' ||
        ['personal-info', 'notification-settings', 'faq', 'about', 'contact'].includes(route),
      onClick: () => handleNavigate('profile'),
    },
  ];

  return (
    <div className="min-h-screen bg-[#F4F7FC] flex">
      {/* Real-time Popup Notification Center */}
      <ContractNotificationPopup
        uid={user.uid}
        role="lender"
        notifications={notifications}
        loanRequests={loanRequests}
        externalOpen={notifPopupOpen}
        onCloseExternal={() => setNotifPopupOpen(false)}
        onOpenContract={openContract}
        onOpenLoanRequest={(reqId) => {
          setFocusRequestId(reqId);
          handleNavigate('requests');
        }}
        onOpenPayments={() => handleNavigate('payments')}
        onOpenAllMessages={() => handleNavigate('notifications')}
        onMarkRead={(notifId) => void markNotificationRead(user.uid, notifId)}
        onMarkAllRead={() => {
          const unreadIds = notifications.filter((n) => !n.isRead).map((n) => n.id);
          if (unreadIds.length > 0) void markAllNotificationsRead(user.uid, unreadIds);
        }}
      />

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
        {/* Mobile Royal Blue & Gold Wave App Bar */}
        <header className="no-print lg:hidden relative overflow-hidden pt-3 pb-7 px-4 text-white shrink-0">
          <RoyalWaveBackdrop curvedBottom={true} />
          <div className="relative z-10 flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="เปิดเมนูผู้ดูแลระบบ"
                className="min-w-[40px] min-h-[40px] rounded-full bg-white/15 hover:bg-white/25 border border-white/20 flex items-center justify-center text-white cursor-pointer shrink-0"
              >
                <Menu className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => handleNavigate('dashboard')}
                className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
              >
                <img
                  src="/app-icon.png?v=3"
                  alt="SanyaTrust"
                  className="w-8 h-8 rounded-xl object-cover border border-white/25 bg-black shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-sm font-extrabold tracking-tight leading-none">
                    Sanya<span className="text-[#F5C758]">Trust</span>
                  </div>
                  <div className="text-[10px] text-sky-100/95 font-medium mt-0.5 truncate">
                    เชื่อมั่นได้...ในทุกการเงิน
                  </div>
                </div>
              </button>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => handleNavigate('contracts')}
                aria-label="ค้นหาสัญญา"
                className="min-w-[40px] min-h-[40px] rounded-full bg-white/15 hover:bg-white/25 border border-white/20 flex items-center justify-center text-white cursor-pointer"
              >
                <Search className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setNotifPopupOpen(true)}
                aria-label="เปิดศูนย์แจ้งเตือน"
                className="relative min-w-[40px] min-h-[40px] rounded-full bg-white/15 hover:bg-white/25 border border-white/20 flex items-center justify-center text-white cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {totalUnreadAlerts > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-extrabold flex items-center justify-center font-mono border border-white">
                    {totalUnreadAlerts > 9 ? '9+' : totalUnreadAlerts}
                  </span>
                )}
              </button>
            </div>
          </div>
        </header>

        {/* Desktop Compact Top Bar */}
        <header className="no-print hidden lg:flex sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200 px-6 items-center justify-between gap-3">
          <div className="text-sm font-bold text-[#062B59] min-w-0 flex-1">
            <MarqueeText
              text={`พอร์ตผู้ให้กู้ (Lender Admin) · ${
                navItems.find((i) => i.id === route)?.label || 'รายละเอียด'
              }`}
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setNotifPopupOpen(true)}
              aria-label="การแจ้งเตือน"
              className="relative min-w-[40px] min-h-[40px] rounded-full hover:bg-slate-100 flex items-center justify-center text-[#062B59] cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {totalUnreadAlerts > 0 && (
                <span className="absolute top-1 right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center font-mono">
                  {totalUnreadAlerts > 9 ? '9+' : totalUnreadAlerts}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('create')}
              className="inline-flex items-center gap-1.5 px-4 min-h-[38px] rounded-full royal-btn text-xs font-bold whitespace-nowrap cursor-pointer"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>สร้างสัญญา</span>
            </button>
          </div>
        </header>

        <main className="flex-1 px-3.5 pb-24 pt-1 sm:p-6 lg:pb-8 max-w-7xl w-full mx-auto">
          {route === 'dashboard' && (
            <LenderDashboardView
              lenderUid={user.uid}
              lenderName={lenderName}
              photoURL={user.photoURL}
              contracts={contracts}
              borrowersCount={distinctBorrowersCount}
              pendingRequestsCount={pendingLoanRequestsCount}
              loanRequests={loanRequests}
              borrowers={borrowers}
              installmentsMap={installmentsMap}
              paymentsMap={paymentsMap}
              notifications={notifications}
              loading={loadingContracts}
              onNavigate={(target) => handleNavigate(target)}
              onOpenLoanRequest={(reqId) => {
                setFocusRequestId(reqId);
                handleNavigate('requests');
              }}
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
              focusRequestId={focusRequestId}
              onClearFocusRequest={() => setFocusRequestId(null)}
              onApprovedContract={openContract}
            />
          )}

          {route === 'borrowers' && (
            <BorrowerManagementView
              lenderUid={user.uid}
              borrowers={borrowers}
              people={people}
              contracts={contracts}
              loanRequests={loanRequests}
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
              onEditContract={openEditDraft}
              onDeleteDraft={async (cid) => {
                await deleteDraftContract(cid, user.uid);
              }}
              onCancelContract={async (c, reason) => {
                await cancelContractByLender({
                  contract: c,
                  lenderUid: user.uid,
                  lenderName,
                  reason,
                });
              }}
              onDeleteContract={async (c) => {
                await deleteContractByLender(c.id, user.uid, c);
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
              onEditContract={openEditDraft}
              onDeleted={() => handleNavigate('contracts')}
              onBack={() => handleNavigate('contracts')}
            />
          )}
        </main>
      </div>

      {/* Mobile 5-Tab Bottom Navigation Bar matching Mockup */}
      <nav
        aria-label="เมนูหลักผู้ให้กู้บนมือถือ"
        className="no-print lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200/80 pb-safe shadow-[0_-6px_24px_rgba(6,43,89,0.06)]"
      >
        <div className="grid grid-cols-5 max-w-lg mx-auto px-1.5 pt-1.5 pb-1">
          {mobileBottomTabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={tab.onClick}
                className={`relative flex flex-col items-center justify-center min-h-[50px] py-1 rounded-2xl transition-colors cursor-pointer ${
                  tab.isActive
                    ? 'text-[#0866D8]'
                    : 'text-slate-500 hover:text-[#062B59]'
                }`}
              >
                <div className="relative">
                  <Icon className="w-5 h-5 mb-0.5" />
                  {typeof tab.badge === 'number' && tab.badge > 0 && (
                    <span className="absolute -top-1 -right-2 min-w-[16px] h-[16px] px-1 rounded-full bg-red-600 text-white text-[9px] font-extrabold flex items-center justify-center tabular-nums">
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
    </div>
  );
};
