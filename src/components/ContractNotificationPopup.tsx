import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  Bell,
  CheckCheck,
  CheckCircle2,
  ClipboardList,
  FileCheck2,
  PartyPopper,
  PenTool,
  Receipt,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import { formatCurrencyTHB, formatThaiDate } from '../lib/thaiLegal';
import type { AppNotification, AppNotificationType, LoanRequest, UserRole } from '../types/loan';
import { MarqueeText } from './MarqueeText';

interface ContractNotificationPopupProps {
  uid: string;
  role: UserRole;
  notifications: AppNotification[];
  loanRequests?: LoanRequest[];
  externalOpen?: boolean;
  onCloseExternal?: () => void;
  onOpenContract: (contractId: string) => void;
  onOpenLoanRequest?: (requestId: string) => void;
  onOpenPayments?: () => void;
  onOpenAllMessages?: () => void;
  onMarkRead: (notifId: string) => void;
  onMarkAllRead: () => void;
}

type CategoryKey = 'all' | 'requests' | 'signing' | 'payments' | 'other';

interface PopupItem {
  id: string;
  category: Exclude<CategoryKey, 'all'>;
  notif?: AppNotification;
  loanRequest?: LoanRequest;
  title: string;
  message: string;
  createdAt: string;
  amountLabel?: string;
  badgeText: string;
  badgeTone: 'blue' | 'amber' | 'emerald' | 'red';
  isCelebration?: boolean;
  ctaLabel: string;
  onAction: () => void;
}

function formatTimeShort(iso?: string): string {
  if (!iso) return '';
  const datePart = iso.slice(0, 10);
  const timePart = iso.length >= 16 ? iso.slice(11, 16) : '';
  const thaiDate = formatThaiDate(datePart);
  return timePart ? `${thaiDate} · ${timePart} น.` : thaiDate;
}

function getNotificationCategory(type: AppNotificationType): Exclude<CategoryKey, 'all'> {
  if (
    type === 'loan_request_submitted' ||
    type === 'loan_request_approved' ||
    type === 'loan_request_rejected'
  ) {
    return 'requests';
  }
  if (type === 'borrower_signed' || type === 'lender_signed') {
    return 'signing';
  }
  if (
    type === 'payment_submitted' ||
    type === 'payment_reviewed' ||
    type === 'disbursement_transferred' ||
    type === 'overdue_7_days'
  ) {
    return 'payments';
  }
  return 'other';
}

function getToneClasses(tone: PopupItem['badgeTone']): {
  badge: string;
  iconBg: string;
} {
  if (tone === 'amber') {
    return {
      badge: 'bg-amber-50 text-amber-800',
      iconBg: 'bg-amber-50 text-amber-700',
    };
  }
  if (tone === 'emerald') {
    return {
      badge: 'bg-emerald-50 text-emerald-700',
      iconBg: 'bg-emerald-50 text-emerald-700',
    };
  }
  if (tone === 'red') {
    return {
      badge: 'bg-red-50 text-red-700',
      iconBg: 'bg-red-50 text-red-700',
    };
  }
  return {
    badge: 'bg-[#EAF4FF] text-[#0866D8]',
    iconBg: 'bg-[#EAF4FF] text-[#0866D8]',
  };
}

function isCelebrationNotification(n?: AppNotification): boolean {
  if (!n) return false;
  if (
    n.type === 'loan_request_approved' ||
    n.type === 'lender_signed' ||
    n.type === 'disbursement_transferred' ||
    n.type === 'contract_closed'
  ) {
    return true;
  }
  if (n.type === 'payment_reviewed' && !n.title.includes('ไม่ผ่าน') && !n.title.includes('ปฏิเสธ')) {
    return true;
  }
  return n.title.includes('ยินดีด้วย');
}

function renderItemIcon(
  category: PopupItem['category'],
  notifType?: AppNotificationType,
  isCelebration?: boolean
) {
  if (isCelebration) {
    return <PartyPopper className="w-4 h-4 shrink-0" />;
  }
  if (notifType === 'overdue_7_days') {
    return <AlertTriangle className="w-4 h-4 shrink-0" />;
  }
  if (notifType === 'loan_request_rejected' || notifType === 'contract_cancelled') {
    return <XCircle className="w-4 h-4 shrink-0" />;
  }
  if (notifType === 'disbursement_transferred') {
    return <Banknote className="w-4 h-4 shrink-0" />;
  }
  if (notifType === 'contract_closed') {
    return <CheckCircle2 className="w-4 h-4 shrink-0" />;
  }
  if (category === 'requests') {
    return <ClipboardList className="w-4 h-4 shrink-0" />;
  }
  if (category === 'signing') {
    return <PenTool className="w-4 h-4 shrink-0" />;
  }
  if (category === 'payments') {
    return <Receipt className="w-4 h-4 shrink-0" />;
  }
  return <FileCheck2 className="w-4 h-4 shrink-0" />;
}

export const ContractNotificationPopup: React.FC<ContractNotificationPopupProps> = ({
  uid,
  role,
  notifications,
  loanRequests = [],
  externalOpen = false,
  onCloseExternal,
  onOpenContract,
  onOpenLoanRequest,
  onOpenPayments,
  onOpenAllMessages,
  onMarkRead,
  onMarkAllRead,
}) => {
  const [autoOpen, setAutoOpen] = useState(false);
  const [activeCategory, setActiveCategory] = useState<CategoryKey>('all');

  const unreadNotifications = useMemo(
    () =>
      notifications
        .filter((n) => !n.isRead)
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))),
    [notifications]
  );

  const pendingLoanRequests = useMemo(
    () =>
      role === 'lender'
        ? loanRequests
            .filter((r) => r.status === 'pending_review')
            .sort((a, b) =>
              String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
            )
        : [],
    [loanRequests, role]
  );

  // Signature combining unread notification IDs + pending lender loan request IDs
  const alertSignature = useMemo(() => {
    const notifPart = unreadNotifications.map((n) => n.id).sort().join(',');
    const reqPart = pendingLoanRequests.map((r) => r.id).sort().join(',');
    if (!notifPart && !reqPart) return '';
    return `${notifPart}|${reqPart}`;
  }, [unreadNotifications, pendingLoanRequests]);

  useEffect(() => {
    if (!alertSignature) {
      setAutoOpen(false);
      return;
    }
    try {
      const ackKey = `sanya_notif_popup_ack_${uid}`;
      const acknowledged = sessionStorage.getItem(ackKey);
      if (acknowledged !== alertSignature) {
        setAutoOpen(true);
        setActiveCategory('all');
      }
    } catch {
      setAutoOpen(true);
    }
  }, [uid, alertSignature]);

  const isOpen = externalOpen || autoOpen;

  const dismissPopup = () => {
    setAutoOpen(false);
    if (alertSignature) {
      try {
        sessionStorage.setItem(`sanya_notif_popup_ack_${uid}`, alertSignature);
      } catch {
        // Ignore storage errors
      }
    }
    onCloseExternal?.();
  };

  // Build unified, deduplicated items
  const items = useMemo<PopupItem[]>(() => {
    const sourceNotifs =
      unreadNotifications.length > 0 ? unreadNotifications : notifications.slice(0, 6);

    const requestById = new Map(pendingLoanRequests.map((r) => [r.id, r]));
    const coveredRequestIds = new Set<string>();
    const list: PopupItem[] = [];

    for (const n of sourceNotifs) {
      const cat = getNotificationCategory(n.type);
      const linkedReq = n.requestId ? requestById.get(n.requestId) : undefined;
      if (linkedReq) {
        coveredRequestIds.add(linkedReq.id);
      }

      let badgeText = 'อัปเดตสัญญา';
      let badgeTone: PopupItem['badgeTone'] = 'blue';
      let ctaLabel = 'เปิดดูรายละเอียด';

      if (n.type === 'loan_request_submitted') {
        badgeText = 'คำขอกู้ใหม่';
        badgeTone = 'blue';
        ctaLabel = 'พิจารณาคำขอ';
      } else if (n.type === 'loan_request_approved') {
        badgeText = 'อนุมัติคำขอกู้';
        badgeTone = 'emerald';
        ctaLabel = 'เปิดลงนามสัญญา';
      } else if (n.type === 'loan_request_rejected') {
        badgeText = 'ไม่อนุมัติคำขอ';
        badgeTone = 'red';
        ctaLabel = 'ดูรายละเอียด';
      } else if (n.type === 'borrower_signed') {
        badgeText = 'รอผู้ให้กู้ลงนาม';
        badgeTone = 'amber';
        ctaLabel = 'ลงนามสัญญา';
      } else if (n.type === 'lender_signed') {
        badgeText = 'สัญญามีผลแล้ว';
        badgeTone = 'emerald';
        ctaLabel = 'เปิดสัญญา';
      } else if (n.type === 'disbursement_transferred') {
        badgeText = 'โอนเงินกู้แล้ว';
        badgeTone = 'emerald';
        ctaLabel = 'ดูสลิปโอนเงิน';
      } else if (n.type === 'payment_submitted') {
        badgeText = 'สลิปรอตรวจสอบ';
        badgeTone = 'amber';
        ctaLabel = 'ตรวจสลิปชำระ';
      } else if (n.type === 'payment_reviewed') {
        badgeText = 'ผลตรวจสลิป';
        badgeTone = n.title.includes('ปฏิเสธ') ? 'red' : 'emerald';
        ctaLabel = 'เปิดสัญญา';
      } else if (n.type === 'contract_closed') {
        badgeText = 'ปิดบัญชีครบถ้วน';
        badgeTone = 'emerald';
        ctaLabel = 'ดูสรุปสัญญา';
      } else if (n.type === 'contract_updated') {
        badgeText = 'แก้ไขข้อมูลสัญญา';
        badgeTone = 'blue';
        ctaLabel = 'ตรวจสอบสัญญา';
      } else if (n.type === 'contract_cancelled') {
        badgeText = 'ยกเลิกสัญญา';
        badgeTone = 'red';
        ctaLabel = 'ดูรายละเอียด';
      } else if (n.type === 'overdue_7_days') {
        badgeText = 'ค้างชำระเกิน 7 วัน';
        badgeTone = 'red';
        ctaLabel = 'ตรวจสอบสัญญา';
      }

      const celebratory = isCelebrationNotification(n);
      list.push({
        id: `notif-${n.id}`,
        category: cat,
        notif: n,
        loanRequest: linkedReq,
        title: n.title,
        message: n.message,
        createdAt: n.createdAt,
        amountLabel: linkedReq
          ? `${formatCurrencyTHB(linkedReq.principalAmount)} ฿`
          : undefined,
        badgeText,
        badgeTone,
        isCelebration: celebratory,
        ctaLabel,
        onAction: () => {
          if (!n.isRead) {
            onMarkRead(n.id);
          }
          dismissPopup();
          if (n.type === 'loan_request_submitted' && n.requestId && onOpenLoanRequest) {
            onOpenLoanRequest(n.requestId);
          } else if (n.type === 'payment_submitted' && role === 'lender' && onOpenPayments) {
            onOpenPayments();
          } else if (n.contractId) {
            onOpenContract(n.contractId);
          } else if (onOpenAllMessages) {
            onOpenAllMessages();
          }
        },
      });
    }

    // Also include pending loan requests that don't yet have an active unread notification
    if (role === 'lender') {
      for (const req of pendingLoanRequests) {
        if (coveredRequestIds.has(req.id)) continue;
        const docCount = req.borrowerDocuments
          ? Object.values(req.borrowerDocuments).filter((d) => Boolean(d?.dataUrl)).length
          : 0;
        list.unshift({
          id: `req-${req.id}`,
          category: 'requests',
          loanRequest: req,
          title: `คำขอกู้ใหม่ ${req.requestNumber} · ${req.borrowerSnapshot?.fullName || 'ผู้กู้'}`,
          message: `วงเงินที่ขอ ${formatCurrencyTHB(req.principalAmount)} บาท · ผ่อน ${
            req.monthlyCount || 12
          } งวด · เอกสาร KYC ${docCount}/4`,
          createdAt: req.createdAt || req.requestDate,
          amountLabel: `${formatCurrencyTHB(req.principalAmount)} ฿`,
          badgeText: 'รอพิจารณา',
          badgeTone: 'blue',
          ctaLabel: 'พิจารณาคำขอ',
          onAction: () => {
            dismissPopup();
            if (onOpenLoanRequest) {
              onOpenLoanRequest(req.id);
            }
          },
        });
      }
    }

    return list;
  }, [
    unreadNotifications,
    notifications,
    pendingLoanRequests,
    role,
    onMarkRead,
    onOpenContract,
    onOpenLoanRequest,
    onOpenPayments,
    onOpenAllMessages,
  ]);

  const counts = useMemo(() => {
    return {
      all: items.length,
      requests: items.filter((i) => i.category === 'requests').length,
      signing: items.filter((i) => i.category === 'signing').length,
      payments: items.filter((i) => i.category === 'payments').length,
      other: items.filter((i) => i.category === 'other').length,
    };
  }, [items]);

  const visibleItems = useMemo(() => {
    if (activeCategory === 'all') return items;
    return items.filter((i) => i.category === activeCategory);
  }, [items, activeCategory]);

  // Organized groups for Lender when viewing > 1 item in "all" tab
  const lenderSections = useMemo(() => {
    const groups: Array<{
      key: Exclude<CategoryKey, 'all'>;
      heading: string;
      items: PopupItem[];
    }> = [
      {
        key: 'requests',
        heading: 'คำขอกู้ใหม่รอพิจารณา',
        items: visibleItems.filter((i) => i.category === 'requests'),
      },
      {
        key: 'signing',
        heading: 'ขั้นตอนลงนามสัญญา',
        items: visibleItems.filter((i) => i.category === 'signing'),
      },
      {
        key: 'payments',
        heading: 'สลิปชำระเงินและการโอน',
        items: visibleItems.filter((i) => i.category === 'payments'),
      },
      {
        key: 'other',
        heading: 'อัปเดตสัญญาอื่น ๆ',
        items: visibleItems.filter((i) => i.category === 'other'),
      },
    ];
    return groups.filter((g) => g.items.length > 0);
  }, [visibleItems]);

  const handleMarkAllAndClose = () => {
    onMarkAllRead();
    dismissPopup();
  };

  const hasCelebration = useMemo(
    () => items.some((item) => item.isCelebration && item.notif && !item.notif.isRead),
    [items]
  );

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={dismissPopup}
        className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-3.5 sm:p-5"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.94, y: 14 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-xl bg-white rounded-3xl shadow-[0_24px_60px_-15px_rgba(3,29,78,0.4)] border border-sky-100 overflow-hidden flex flex-col max-h-[88dvh]"
        >
          {/* Royal Blue & Gold Wave Header */}
          <div className="relative royal-wave-header px-5 py-4 text-white flex items-center justify-between gap-3 shrink-0 overflow-hidden">
            {hasCelebration && (
              <div className="pointer-events-none absolute inset-0 overflow-hidden">
                {[
                  { left: '12%', top: '18%', delay: 0, color: 'bg-amber-300' },
                  { left: '28%', top: '65%', delay: 0.3, color: 'bg-emerald-300' },
                  { left: '54%', top: '22%', delay: 0.15, color: 'bg-yellow-200' },
                  { left: '72%', top: '70%', delay: 0.45, color: 'bg-amber-400' },
                  { left: '86%', top: '26%', delay: 0.25, color: 'bg-emerald-300' },
                ].map((dot, i) => (
                  <motion.span
                    key={i}
                    animate={{
                      y: [0, -8, 0],
                      opacity: [0.3, 0.95, 0.3],
                      scale: [0.8, 1.3, 0.8],
                    }}
                    transition={{
                      duration: 2.1,
                      delay: dot.delay,
                      repeat: Infinity,
                      ease: 'easeInOut',
                    }}
                    style={{ left: dot.left, top: dot.top }}
                    className={`absolute w-2 h-2 rounded-full ${dot.color}`}
                  />
                ))}
              </div>
            )}
            <div className="relative z-10 flex items-center gap-3 min-w-0">
              <motion.div
                animate={hasCelebration ? { rotate: [0, -8, 8, -4, 0], scale: [1, 1.08, 1] } : {}}
                transition={{ duration: 1.4, repeat: hasCelebration ? Infinity : 0, repeatDelay: 2 }}
                className={`w-10 h-10 rounded-2xl border flex items-center justify-center shrink-0 ${
                  hasCelebration
                    ? 'bg-emerald-400/20 border-amber-300/60'
                    : 'bg-white/15 border-white/25'
                }`}
              >
                {hasCelebration ? (
                  <PartyPopper className="w-5 h-5 text-[#F5C758]" />
                ) : (
                  <Bell className="w-5 h-5 text-[#F5C758]" />
                )}
              </motion.div>
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-extrabold tracking-tight">
                  <MarqueeText
                    text={
                      hasCelebration
                        ? `🎉 ยินดีด้วย! มีอัปเดตสำคัญ (${items.length} รายการ)`
                        : unreadNotifications.length > 0 || pendingLoanRequests.length > 0
                          ? `การแจ้งเตือนสัญญา (${items.length} รายการ)`
                          : 'ศูนย์แจ้งเตือนสถานะสัญญา'
                    }
                  />
                </h3>
                <p className="text-[11px] text-sky-100/95">
                  {role === 'lender'
                    ? 'จัดหมวดหมู่คำขอกู้ ลงนามสัญญา และตรวจสลิปให้จัดการง่าย'
                    : 'ติดตามความคืบหน้าคำขอกู้ การลงนาม และการตรวจสลิปแบบเรียลไทม์'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={dismissPopup}
              aria-label="ปิดหน้าต่างแจ้งเตือน"
              className="relative z-10 min-w-[40px] min-h-[40px] rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Lender Category Filter Tabs when > 1 item */}
          {role === 'lender' && items.length > 1 && (
            <div className="px-4 py-2.5 bg-[#F4F7FC] border-b border-slate-200/70 flex items-center gap-1.5 overflow-x-auto shrink-0">
              {(
                [
                  { key: 'all', label: 'ทั้งหมด', count: counts.all },
                  { key: 'requests', label: 'คำขอกู้', count: counts.requests },
                  { key: 'signing', label: 'รอลงนาม', count: counts.signing },
                  { key: 'payments', label: 'สลิปชำระ', count: counts.payments },
                ] as const
              )
                .filter((t) => t.key === 'all' || t.count > 0)
                .map((tab) => {
                  const active = activeCategory === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setActiveCategory(tab.key)}
                      className={`min-h-[34px] px-3 rounded-full text-[11px] font-bold whitespace-nowrap inline-flex items-center gap-1.5 transition-all cursor-pointer shrink-0 ${
                        active
                          ? 'bg-[#0866D8] text-white shadow-xs'
                          : 'bg-white text-slate-600 border border-slate-200/80 hover:border-[#0866D8]/40'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono tabular-nums ${
                          active ? 'bg-white/20 text-white' : 'bg-slate-100 text-[#062B59]'
                        }`}
                      >
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
            </div>
          )}

          {/* Body */}
          <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1 bg-white">
            {visibleItems.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <Sparkles className="w-8 h-8 text-[#0866D8] mx-auto opacity-75" />
                <p className="text-sm font-bold text-[#062B59]">ไม่มีการแจ้งเตือนค้างในขณะนี้</p>
                <p className="text-xs text-slate-500">
                  เมื่อคู่สัญญาทำรายการใหม่ ระบบจะแสดงหน้าต่างแจ้งเตือนให้ทราบทันที
                </p>
              </div>
            ) : role === 'lender' && activeCategory === 'all' && visibleItems.length > 1 ? (
              <div className="space-y-4">
                {lenderSections.map((section) => (
                  <div key={section.key} className="space-y-2">
                    <div className="flex items-center justify-between px-1">
                      <span className="text-[11px] font-extrabold text-[#062B59] uppercase tracking-wide">
                        {section.heading}
                      </span>
                      <span className="text-[11px] font-mono font-bold text-[#0866D8] tabular-nums">
                        {section.items.length} รายการ
                      </span>
                    </div>
                    <div className="space-y-2">
                      {section.items.map((item) => {
                        const tone = getToneClasses(item.badgeTone);
                        return (
                          <div
                            key={item.id}
                            className="rounded-2xl border border-slate-200/80 bg-[#F8FAFD] hover:border-[#0866D8]/40 p-3.5 transition-all space-y-2.5"
                          >
                            <div className="flex items-start gap-3">
                              <div
                                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${tone.iconBg}`}
                              >
                                {renderItemIcon(item.category, item.notif?.type)}
                              </div>
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex items-center justify-between gap-2">
                                  <span
                                    className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${tone.badge}`}
                                  >
                                    {item.badgeText}
                                  </span>
                                  {item.amountLabel && (
                                    <span className="text-xs font-extrabold font-mono text-[#062B59] tabular-nums shrink-0">
                                      {item.amountLabel}
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs sm:text-sm font-extrabold text-[#062B59]">
                                  <MarqueeText text={item.title} />
                                </div>
                                <p className="text-[11px] text-slate-600 leading-relaxed">
                                  {item.message}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/60">
                              <span className="text-[10px] text-slate-400 font-mono">
                                {formatTimeShort(item.createdAt)}
                              </span>
                              <button
                                type="button"
                                onClick={item.onAction}
                                className="inline-flex items-center gap-1 px-3.5 min-h-[34px] rounded-full bg-[#0866D8] hover:bg-[#0756B8] text-white text-[11px] font-bold cursor-pointer transition-transform active:scale-95 shrink-0"
                              >
                                <span>{item.ctaLabel}</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-2.5">
                {visibleItems.map((item, idx) => {
                  const tone = getToneClasses(item.badgeTone);
                  return (
                    <motion.div
                      key={item.id}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: idx * 0.04 }}
                      className={`rounded-2xl border p-3.5 transition-all space-y-2.5 ${
                        item.isCelebration
                          ? 'border-emerald-300 bg-gradient-to-br from-emerald-50/90 via-white to-amber-50/70 shadow-xs'
                          : 'border-slate-200/80 bg-[#F8FAFD] hover:border-[#0866D8]/40'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                            item.isCelebration
                              ? 'bg-emerald-100 text-emerald-700'
                              : tone.iconBg
                          }`}
                        >
                          {renderItemIcon(item.category, item.notif?.type, item.isCelebration)}
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${tone.badge}`}
                            >
                              {item.badgeText}
                            </span>
                            {item.notif && !item.notif.isRead && (
                              <span className="text-[10px] font-bold text-[#0866D8]">ใหม่</span>
                            )}
                          </div>
                          <div className="text-xs sm:text-sm font-extrabold text-[#062B59]">
                            <MarqueeText text={item.title} />
                          </div>
                          <p className="text-[11px] text-slate-600 leading-relaxed">
                            {item.message}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/60">
                        <span className="text-[10px] text-slate-400 font-mono">
                          {formatTimeShort(item.createdAt)}
                        </span>
                        <button
                          type="button"
                          onClick={item.onAction}
                          className={`inline-flex items-center gap-1 px-3.5 min-h-[34px] rounded-full text-white text-[11px] font-bold cursor-pointer transition-transform active:scale-95 shrink-0 ${
                            item.isCelebration
                              ? 'bg-emerald-700 hover:bg-emerald-800'
                              : 'bg-[#0866D8] hover:bg-[#0756B8]'
                          }`}
                        >
                          <span>{item.ctaLabel}</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="p-4 bg-[#F4F7FC] border-t border-slate-200/70 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 shrink-0">
            <button
              type="button"
              onClick={dismissPopup}
              className="min-h-[42px] px-4 rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
            >
              ซ่อนหน้าต่างนี้ไว้ก่อน
            </button>

            <div className="flex items-center gap-2">
              {onOpenAllMessages && (
                <button
                  type="button"
                  onClick={() => {
                    dismissPopup();
                    onOpenAllMessages();
                  }}
                  className="flex-1 sm:flex-initial min-h-[42px] px-4 rounded-full border border-[#0866D8]/25 bg-[#EAF4FF] hover:bg-sky-100 text-[#062B59] text-xs font-bold cursor-pointer"
                >
                  กล่องข้อความทั้งหมด
                </button>
              )}

              {unreadNotifications.length > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllAndClose}
                  className="flex-1 sm:flex-initial min-h-[42px] px-5 rounded-full royal-btn text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <CheckCheck className="w-4 h-4 shrink-0" />
                  <span>รับทราบทั้งหมด ({unreadNotifications.length})</span>
                </button>
              )}
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};
