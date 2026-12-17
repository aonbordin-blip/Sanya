import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Bell,
  Calendar,
  FilePlus2,
  FileText,
  HelpCircle,
  Home,
  Info,
  KeyRound,
  LogOut,
  MoreHorizontal,
  Phone,
  Receipt,
  Search,
  ShieldCheck,
  Upload,
  User as UserIcon,
  X,
} from 'lucide-react';
import {
  markAllNotificationsRead,
  markNotificationRead,
} from '../../lib/firestoreService';
import { canBorrowerSubmitLoanRequest } from '../../lib/thaiLegal';
import type {
  AppNotification,
  LenderPaymentChannel,
  LoanContract,
  LoanInstallment,
  LoanPayment,
  LoanRequest,
  UserPrivatePII,
  UserPublicProfile,
} from '../../types/loan';
import { AboutUsView } from '../AboutUsView';
import { ActionFeedbackPopup, type ActionFeedbackPopupData } from '../ActionFeedbackPopup';
import { BorrowerLoanRequestView } from '../BorrowerLoanRequestView';
import { ContactUsView } from '../ContactUsView';
import { ContractDetailView } from '../ContractDetailView';
import { ContractNotificationPopup } from '../ContractNotificationPopup';
import { FaqView } from '../FaqView';
import { InviteVerifyView } from '../InviteVerifyView';
import { MascotEmblem } from '../MascotEmblem';
import { MessagesView } from '../MessagesView';
import { NotificationSettingsView } from '../NotificationSettingsView';
import { ProfileAndPdpaView } from '../ProfileAndPdpaView';
import { ProfileHubView, type ProfileSubRoute } from '../ProfileHubView';
import { RoyalWaveBackdrop, TitleBarBubbles } from '../RoyalWaveBanner';
import { BorrowerContractsView } from './BorrowerContractsView';
import { BorrowerDashboardView } from './BorrowerDashboardView';
import { MarqueeText } from '../MarqueeText';
import { BorrowerPaymentHistoryView } from './BorrowerPaymentHistoryView';
import { BorrowerPaymentSubmitView } from './BorrowerPaymentSubmitView';
import { BorrowerScheduleView } from './BorrowerScheduleView';

export type BorrowerMenuRoute =
  | 'dashboard'
  | 'loan-request'
  | 'contracts'
  | 'schedule'
  | 'submit-payment'
  | 'payment-history'
  | 'notifications'
  | 'profile'
  | 'contract'
  | 'invite'
  | 'personal-info'
  | 'notification-settings'
  | 'faq'
  | 'about'
  | 'contact';

interface BorrowerLayoutProps {
  user: User;
  profile: UserPublicProfile | null;
  pii: UserPrivatePII | null;
  contracts: LoanContract[];
  myLoanRequests: LoanRequest[];
  paymentChannels?: LenderPaymentChannel[];
  primaryLenderUid?: string | null;
  installmentsMap: Record<string, LoanInstallment[]>;
  paymentsMap: Record<string, LoanPayment[]>;
  notifications: AppNotification[];
  loadingContracts: boolean;
  initialInviteToken?: string | null;
  initialContractId?: string | null;
  onClearInitialInvite?: () => void;
  onRefreshProfile: () => Promise<void>;
  onSignOut: () => void;
}

function extractInviteToken(raw: string): string {
  let cleanToken = raw.trim();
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
    // Keep raw token string
  }
  return cleanToken;
}

export const BorrowerLayout: React.FC<BorrowerLayoutProps> = ({
  user,
  profile,
  pii,
  contracts,
  myLoanRequests,
  paymentChannels = [],
  primaryLenderUid,
  installmentsMap,
  paymentsMap,
  notifications,
  loadingContracts,
  initialInviteToken,
  initialContractId,
  onClearInitialInvite,
  onRefreshProfile,
  onSignOut,
}) => {
  const [route, setRoute] = useState<BorrowerMenuRoute>(() => {
    if (initialInviteToken) return 'invite';
    if (initialContractId) return 'contract';
    return 'dashboard';
  });
  const [selectedContractId, setSelectedContractId] = useState<string | null>(
    initialContractId || null
  );
  const [inviteToken, setInviteToken] = useState<string>(initialInviteToken || '');
  const [scheduleContractFilter, setScheduleContractFilter] = useState<string | undefined>(
    undefined
  );
  const [payPrefillContractId, setPayPrefillContractId] = useState<string | undefined>(
    undefined
  );
  const [payPrefillInstallmentId, setPayPrefillInstallmentId] = useState<string | undefined>(
    undefined
  );
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const [notifPopupOpen, setNotifPopupOpen] = useState(false);
  const [actionPopup, setActionPopup] = useState<ActionFeedbackPopupData | null>(null);

  useEffect(() => {
    if (initialInviteToken) {
      setInviteToken(initialInviteToken);
      setRoute('invite');
    }
  }, [initialInviteToken]);

  const borrowerName =
    pii?.fullName ||
    profile?.displayName ||
    user.displayName ||
    user.email?.split('@')[0] ||
    'ผู้กู้';

  const ownContracts = useMemo(
    () => contracts.filter((c) => c.borrowerId === user.uid),
    [contracts, user.uid]
  );

  const canRequestLoan = useMemo(
    () =>
      canBorrowerSubmitLoanRequest({
        borrowerUid: user.uid,
        contracts: ownContracts,
        myLoanRequests,
      }),
    [user.uid, ownContracts, myLoanRequests]
  );

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  const navigate = (next: BorrowerMenuRoute) => {
    setMoreSheetOpen(false);
    setRoute(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenContract = (contractId: string) => {
    setMoreSheetOpen(false);
    setSelectedContractId(contractId);
    setRoute('contract');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleGoSubmitPayment = (contractId?: string, installmentId?: string) => {
    setMoreSheetOpen(false);
    setPayPrefillContractId(contractId);
    setPayPrefillInstallmentId(installmentId);
    setRoute('submit-payment');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleGoSchedule = (contractId?: string) => {
    setMoreSheetOpen(false);
    setScheduleContractFilter(contractId);
    setRoute('schedule');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenInviteToken = (rawInput: string) => {
    const clean = extractInviteToken(rawInput);
    if (!clean) return;
    setMoreSheetOpen(false);
    setInviteToken(clean);
    setRoute('invite');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleProfileSubNavigate = (sub: ProfileSubRoute) => {
    if (sub === 'history') navigate('contracts');
    else if (sub === 'schedule') handleGoSchedule();
    else if (sub === 'notifications') navigate('notification-settings');
    else if (sub === 'personal-info') navigate('personal-info');
    else if (sub === 'faq') navigate('faq');
    else if (sub === 'about') navigate('about');
    else if (sub === 'contact') navigate('contact');
  };

  // Exact 7 primary Borrower menus
  const desktopTabs: Array<{
    id: BorrowerMenuRoute;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'dashboard', label: 'หน้าหลัก', icon: Home },
    { id: 'contracts', label: 'สัญญาของฉัน', icon: FileText },
    { id: 'schedule', label: 'ตารางชำระเงิน', icon: Calendar },
    { id: 'submit-payment', label: 'ส่งหลักฐานการชำระ', icon: Upload },
    { id: 'payment-history', label: 'ประวัติการชำระ', icon: Receipt },
    { id: 'notifications', label: 'การแจ้งเตือน', icon: Bell, badge: unreadCount },
    { id: 'profile', label: 'โปรไฟล์', icon: UserIcon },
  ];

  // Mobile 5-Tab Thumb-Zone Bottom Bar
  const mobileBottomTabs = [
    {
      id: 'dashboard' as const,
      label: 'หน้าหลัก',
      icon: Home,
      isActive: route === 'dashboard',
      onClick: () => navigate('dashboard'),
    },
    {
      id: 'contracts' as const,
      label: 'สัญญา',
      icon: FileText,
      isActive: route === 'contracts' || route === 'contract' || route === 'invite',
      onClick: () => navigate('contracts'),
    },
    {
      id: 'submit-payment' as const,
      label: 'ส่งหลักฐาน',
      icon: Upload,
      isActive: route === 'submit-payment',
      onClick: () => handleGoSubmitPayment(),
    },
    {
      id: 'schedule' as const,
      label: 'ตารางชำระ',
      icon: Calendar,
      isActive: route === 'schedule',
      onClick: () => handleGoSchedule(),
    },
    {
      id: 'more' as const,
      label: 'เพิ่มเติม',
      icon: MoreHorizontal,
      badge: unreadCount,
      isActive:
        moreSheetOpen ||
        route === 'payment-history' ||
        route === 'notifications' ||
        route === 'profile' ||
        route === 'personal-info' ||
        route === 'notification-settings' ||
        route === 'faq' ||
        route === 'about' ||
        route === 'contact',
      onClick: () => setMoreSheetOpen(true),
    },
  ];

  return (
    <div className="min-h-dvh flex flex-col bg-transparent">
      {/* Real-Time Popup Notification Center */}
      <ContractNotificationPopup
        uid={user.uid}
        role="borrower"
        notifications={notifications}
        externalOpen={notifPopupOpen}
        onCloseExternal={() => setNotifPopupOpen(false)}
        onOpenContract={handleOpenContract}
        onOpenAllMessages={() => navigate('notifications')}
        onMarkRead={(notifId) => void markNotificationRead(user.uid, notifId)}
        onMarkAllRead={() => {
          const unreadIds = notifications.filter((n) => !n.isRead).map((n) => n.id);
          if (unreadIds.length > 0) void markAllNotificationsRead(user.uid, unreadIds);
        }}
      />

      {/* Mobile Royal Blue & Gold Wave App Bar */}
      <header className="no-print lg:hidden relative overflow-hidden pt-3 pb-7 px-4 text-white shrink-0">
        <RoyalWaveBackdrop curvedBottom={true} />
        <div className="relative z-10 flex items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => navigate('dashboard')}
            className="flex items-center gap-2.5 min-w-0 cursor-pointer text-left"
          >
            <MascotEmblem size="header" />
            <div className="min-w-0 flex-1">
              <span className="font-extrabold text-sm tracking-tight block leading-none">
                อุ่นใจ <span className="text-[#F5C758]">ให้ยืม</span>
              </span>
              <span className="text-[10px] text-sky-100/95 font-medium block mt-0.5 truncate">
                สัญญาชัดเจน อุ่นใจทุกการยืม
              </span>
            </div>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => navigate('contracts')}
              aria-label="ค้นหาสัญญา"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md border border-white/25 text-white cursor-pointer"
            >
              <Search className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setNotifPopupOpen(true)}
              aria-label="เปิดศูนย์แจ้งเตือน"
              className="relative min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md border border-white/25 text-white cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-extrabold flex items-center justify-center tabular-nums border border-white">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Desktop Compact Sticky Top Header */}
      <header className="no-print hidden lg:flex overflow-hidden sticky top-0 z-30 h-14 bg-[#062B59]/95 backdrop-blur-xl text-white border-b border-white/15 px-6 items-center justify-between gap-3 shrink-0">
        <TitleBarBubbles />
        <div className="relative z-10 flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => navigate('dashboard')}
            className="flex items-center gap-2.5 min-w-0 cursor-pointer text-left"
          >
            <MascotEmblem size="desktop-header" />
            <div className="min-w-0 flex-1">
              <span className="font-extrabold text-sm tracking-tight block leading-none">
                อุ่นใจ <span className="text-[#F5C758]">ให้ยืม</span>
              </span>
              <span className="text-[10px] text-teal-200 font-semibold block mt-0.5 min-w-0">
                <MarqueeText text={`สัญญาชัดเจน อุ่นใจทุกการยืม · ${borrowerName}`} />
              </span>
            </div>
          </button>
        </div>

        <div className="relative z-10 flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setNotifPopupOpen(true)}
            aria-label="การแจ้งเตือน"
            className="relative min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-red-600 text-white text-[10px] font-extrabold flex items-center justify-center tabular-nums">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => void onSignOut()}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-bold text-white cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>ออกจากระบบ</span>
          </button>
        </div>
      </header>

      {/* Desktop Navigation Strip (7 Borrower Menus Only) */}
      <nav
        aria-label="เมนูหลักผู้กู้"
        className="no-print hidden lg:block glass-header sticky top-14 z-20"
      >
        <div className="max-w-5xl mx-auto px-4 flex items-center gap-1 overflow-x-auto">
          {desktopTabs.map((tab) => {
            const Icon = tab.icon;
            const active =
              route === tab.id ||
              (tab.id === 'contracts' && (route === 'contract' || route === 'invite')) ||
              (tab.id === 'profile' &&
                (route === 'personal-info' ||
                  route === 'notification-settings' ||
                  route === 'faq' ||
                  route === 'about' ||
                  route === 'contact'));
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() =>
                  tab.id === 'submit-payment'
                    ? handleGoSubmitPayment()
                    : tab.id === 'schedule'
                      ? handleGoSchedule()
                      : navigate(tab.id)
                }
                className={`min-h-[46px] px-3.5 flex items-center gap-2 text-xs font-bold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'border-[#0866D8] text-[#0866D8]'
                    : 'border-transparent text-slate-600 hover:text-[#062B59]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
                {typeof tab.badge === 'number' && tab.badge > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-[#E8B94F] text-[#062B59] text-[10px] font-extrabold tabular-nums">
                    {tab.badge > 99 ? '99+' : tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-3.5 pt-1 pb-24 sm:p-6 lg:pb-10">
        {route === 'dashboard' && (
          <BorrowerDashboardView
            uid={user.uid}
            displayName={borrowerName}
            userEmail={user.email}
            photoURL={user.photoURL}
            profile={profile}
            pii={pii}
            contracts={ownContracts}
            myLoanRequests={myLoanRequests}
            paymentChannels={paymentChannels}
            canRequestLoan={canRequestLoan}
            installmentsMap={installmentsMap}
            paymentsMap={paymentsMap}
            notifications={notifications}
            onOpenContract={handleOpenContract}
            onGoLoanRequest={() => navigate('loan-request')}
            onGoContracts={() => navigate('contracts')}
            onGoSchedule={() => handleGoSchedule()}
            onGoSubmitPayment={handleGoSubmitPayment}
            onGoPaymentHistory={() => navigate('payment-history')}
            onGoNotifications={() => navigate('notifications')}
            onGoPersonalInfo={() => navigate('personal-info')}
            onOpenInviteToken={handleOpenInviteToken}
          />
        )}

        {route === 'loan-request' && (
          canRequestLoan ? (
            <BorrowerLoanRequestView
              borrowerUid={user.uid}
              userEmail={user.email || ''}
              displayName={borrowerName}
              userPii={pii}
              preferredLenderUid={primaryLenderUid}
              onSubmitted={() => {
                navigate('dashboard');
                setActionPopup({
                  variant: 'next_step',
                  badgeText: 'ส่งคำขอสำเร็จ',
                  title: 'ส่งคำขอกู้เงินให้ผู้ให้กู้เรียบร้อยแล้ว',
                  message: 'ระบบได้ส่งข้อมูลและเอกสารยืนยันตัวตนของท่านไปยังผู้ให้กู้เพื่อพิจารณาแล้ว',
                  nextStepTitle: 'สถานะถัดไป: รอผู้ให้กู้พิจารณาคำขอ',
                  nextStepText:
                    'เมื่อผู้ให้กู้ตรวจสอบเอกสารและอนุมัติคำขอ ท่านจะได้รับแจ้งเตือนเพื่อเข้ามาอ่านรายละเอียดและลงลายมือชื่อในสัญญาอิเล็กทรอนิกส์',
                  dismissLabel: 'เข้าใจแล้ว',
                });
              }}
              onCancel={() => navigate('dashboard')}
            />
          ) : (
            <div className="max-w-lg mx-auto glass-panel rounded-3xl p-6 sm:p-8 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-[#EAF4FF] text-[#0866D8] flex items-center justify-center mx-auto">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-base sm:text-lg font-extrabold text-[#062B59]">
                  ท่านได้ยื่นคำขอกู้เงินในระบบแล้ว
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  เพื่อความเป็นระเบียบของรายการคำขอ ปุ่มยื่นคำขอกู้จะถูกซ่อนไว้หลังจากยื่นคำขอแล้ว หากท่านต้องการยื่นขอกู้เพิ่มเติม กรุณาติดต่อผู้ให้กู้เพื่อกดเปิดสิทธิ์ &ldquo;ยื่นกู้เพิ่ม&rdquo; ภายในสัญญาของท่าน
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('dashboard')}
                className="min-h-[44px] px-6 rounded-xl bg-[#0866D8] hover:bg-[#0756B8] text-white text-xs font-bold cursor-pointer"
              >
                กลับหน้าหลัก
              </button>
            </div>
          )
        )}

        {route === 'contracts' && (
          <BorrowerContractsView
            uid={user.uid}
            contracts={ownContracts}
            installmentsMap={installmentsMap}
            loading={loadingContracts}
            onOpenContract={handleOpenContract}
            onGoSchedule={handleGoSchedule}
            onGoSubmitPayment={handleGoSubmitPayment}
            onOpenInviteToken={handleOpenInviteToken}
          />
        )}

        {route === 'schedule' && (
          <BorrowerScheduleView
            uid={user.uid}
            contracts={ownContracts}
            installmentsMap={installmentsMap}
            initialContractId={scheduleContractFilter}
            onGoSubmitPayment={handleGoSubmitPayment}
          />
        )}

        {route === 'submit-payment' && (
          <BorrowerPaymentSubmitView
            uid={user.uid}
            displayName={borrowerName}
            contracts={ownContracts}
            installmentsMap={installmentsMap}
            paymentChannels={paymentChannels}
            preselectedContractId={payPrefillContractId}
            preselectedInstallmentId={payPrefillInstallmentId}
            onSubmitted={() => navigate('payment-history')}
          />
        )}

        {route === 'payment-history' && (
          <BorrowerPaymentHistoryView
            uid={user.uid}
            contracts={ownContracts}
            paymentsMap={paymentsMap}
            onGoSubmitPayment={handleGoSubmitPayment}
          />
        )}

        {route === 'notifications' && (
          <MessagesView
            uid={user.uid}
            workspaceMode="borrower"
            singleRoleMode={true}
            contracts={ownContracts}
            notifications={notifications}
            onSelectContract={handleOpenContract}
            onMarkRead={(notifId) => void markNotificationRead(user.uid, notifId)}
            onMarkAllRead={() =>
              void markAllNotificationsRead(
                user.uid,
                notifications.filter((n) => !n.isRead).map((n) => n.id)
              )
            }
          />
        )}

        {route === 'profile' && (
          <ProfileHubView
            uid={user.uid}
            role="borrower"
            displayName={borrowerName}
            userEmail={user.email || ''}
            photoURL={user.photoURL}
            profile={profile}
            pii={pii}
            onBack={() => navigate('dashboard')}
            onNavigateSub={handleProfileSubNavigate}
            onSignOut={onSignOut}
          />
        )}

        {route === 'personal-info' && (
          <ProfileAndPdpaView
            uid={user.uid}
            userEmail={user.email || ''}
            authoritativeRole="borrower"
            profile={profile}
            pii={pii}
            contracts={ownContracts}
            onRefreshProfile={onRefreshProfile}
            onBack={() => navigate('profile')}
          />
        )}

        {route === 'notification-settings' && (
          <NotificationSettingsView
            uid={user.uid}
            userEmail={user.email || ''}
            authoritativeRole="borrower"
            profile={profile}
            onBack={() => navigate('profile')}
            onRefreshProfile={onRefreshProfile}
          />
        )}

        {route === 'contact' && (
          <ContactUsView
            uid={user.uid}
            role="borrower"
            displayName={borrowerName}
            userEmail={user.email || ''}
            pii={pii}
            onBack={() => navigate('profile')}
          />
        )}

        {route === 'faq' && (
          <FaqView
            onBack={() => navigate('profile')}
            onGoContact={() => navigate('contact')}
          />
        )}

        {route === 'about' && <AboutUsView onBack={() => navigate('profile')} />}

        {route === 'contract' && selectedContractId && (
          <ContractDetailView
            contractId={selectedContractId}
            currentUid={user.uid}
            currentUserName={borrowerName}
            onBack={() => navigate('contracts')}
          />
        )}

        {route === 'invite' && inviteToken && (
          <InviteVerifyView
            inviteToken={inviteToken}
            currentUid={user.uid}
            currentUserName={borrowerName}
            onSuccess={(contractId) => {
              onClearInitialInvite?.();
              handleOpenContract(contractId);
              setActionPopup({
                variant: 'next_step',
                badgeText: 'ยืนยันคำเชิญสำเร็จ',
                title: 'ยืนยันตัวตนและเชื่อมโยงสัญญาแล้ว',
                message: 'ระบบเชื่อมโยงสัญญากู้ยืมเงินเข้ากับบัญชีของท่านเรียบร้อยแล้ว',
                nextStepTitle: 'สถานะถัดไป: อ่านสัญญาและลงลายมือชื่อ',
                nextStepText:
                  'กรุณาตรวจสอบรายละเอียดวงเงิน อัตราดอกเบี้ย และข้อตกลงสัญญา จากนั้นยืนยันตัวตนและลงลายมือชื่ออิเล็กทรอนิกส์เพื่อให้ผู้ให้กู้ลงนามล็อกเอกสาร',
                dismissLabel: 'อ่านสัญญาเลย',
              });
            }}
            onBack={() => {
              onClearInitialInvite?.();
              navigate('dashboard');
            }}
          />
        )}
      </main>

      <ActionFeedbackPopup
        popup={actionPopup}
        onClose={() => setActionPopup(null)}
      />

      {/* Mobile "เพิ่มเติม" Bottom Sheet Drawer */}
      {moreSheetOpen && (
        <div
          className="no-print fixed inset-0 z-50 lg:hidden bg-slate-900/50 backdrop-blur-xs flex items-end"
          onClick={() => setMoreSheetOpen(false)}
        >
          <div
            className="w-full glass-panel rounded-t-3xl p-5 pb-8 space-y-4 max-h-[82vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div>
                <div className="text-sm font-extrabold text-[#062B59]">เมนูเพิ่มเติม</div>
                <div className="text-[11px] text-slate-500">{borrowerName}</div>
              </div>
              <button
                type="button"
                onClick={() => setMoreSheetOpen(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="ปิดเมนูเพิ่มเติม"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-1.5">
              {[
                ...(canRequestLoan
                  ? [
                      {
                        label: 'ยื่นคำขอกู้เงินใหม่',
                        icon: FilePlus2,
                        onClick: () => navigate('loan-request'),
                      },
                    ]
                  : []),
                {
                  label: 'ประวัติการชำระ',
                  icon: Receipt,
                  onClick: () => navigate('payment-history'),
                },
                {
                  label: 'การแจ้งเตือน',
                  icon: Bell,
                  badge: unreadCount,
                  onClick: () => navigate('notifications'),
                },
                {
                  label: 'โปรไฟล์ผู้กู้',
                  icon: UserIcon,
                  onClick: () => navigate('profile'),
                },
                {
                  label: 'ยืนยันรหัสคำเชิญสัญญา',
                  icon: KeyRound,
                  onClick: () => navigate('contracts'),
                },
                {
                  label: 'ข้อมูลส่วนตัวและ PDPA',
                  icon: ShieldCheck,
                  onClick: () => navigate('personal-info'),
                },
                {
                  label: 'คำถามที่พบบ่อย',
                  icon: HelpCircle,
                  onClick: () => navigate('faq'),
                },
                {
                  label: 'ติดต่อเรา',
                  icon: Phone,
                  onClick: () => navigate('contact'),
                },
                {
                  label: 'เกี่ยวกับเรา',
                  icon: Info,
                  onClick: () => navigate('about'),
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.label}
                    type="button"
                    onClick={item.onClick}
                    className="w-full min-h-[46px] px-3.5 rounded-xl hover:bg-slate-50 flex items-center justify-between text-xs font-bold text-[#062B59] cursor-pointer"
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="w-4 h-4 text-[#0866D8]" />
                      <span>{item.label}</span>
                    </span>
                    {typeof item.badge === 'number' && item.badge > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-[#E8B94F] text-[#062B59] text-[10px] font-extrabold tabular-nums">
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => void onSignOut()}
              className="w-full min-h-[46px] px-4 rounded-xl bg-red-50 text-red-700 hover:bg-red-100 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>ออกจากระบบ</span>
            </button>
          </div>
        </div>
      )}

      {/* Mobile 5-Tab Bottom Navigation Bar */}
      <nav
        aria-label="เมนูหลักผู้กู้บนมือถือ"
        className="no-print lg:hidden fixed bottom-0 inset-x-0 z-40 glass-tabbar pb-safe"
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
                    ? 'text-[#0866D8] bg-[#0866D8]/10'
                    : 'text-slate-500 hover:text-[#062B59]'
                }`}
              >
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
    </div>
  );
};
