import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock,
  Download,
  FileText,
  KeyRound,
  PenTool,
  PlusCircle,
  QrCode,
  Receipt,
  Upload,
  UserCircle2,
  Wallet,
} from 'lucide-react';
import { cancelLoanRequest } from '../../lib/firestoreService';
import { downloadContractPdf } from '../../lib/pdfClient';
import {
  calculateContractCollectionFees,
  CONTRACT_STATUS_LABELS,
  DETAILED_CONTRACT_STATUS_LABELS,
  formatCurrencyTHB,
  formatThaiDate,
  generateBorrowerCode,
  getDetailedContractStatus,
  isInstallmentOverdue,
  OVERDUE_ALERT_THRESHOLD_DAYS,
  PAYMENT_STATUS_LABELS,
  round2,
} from '../../lib/thaiLegal';
import type {
  AppNotification,
  LenderPaymentChannel,
  LoanContract,
  LoanInstallment,
  LoanPayment,
  LoanRequest,
} from '../../types/loan';
import { MarqueeText } from '../MarqueeText';
import { BrandHeroShieldCard } from '../RoyalWaveBanner';
import { PaymentChannelsModal } from './PaymentChannelsModal';

interface BorrowerDashboardViewProps {
  uid: string;
  displayName: string;
  photoURL?: string | null;
  contracts: LoanContract[];
  myLoanRequests: LoanRequest[];
  paymentChannels?: LenderPaymentChannel[];
  canRequestLoan?: boolean;
  installmentsMap: Record<string, LoanInstallment[]>;
  paymentsMap: Record<string, LoanPayment[]>;
  notifications?: AppNotification[];
  onOpenContract: (contractId: string) => void;
  onGoLoanRequest: () => void;
  onGoContracts: () => void;
  onGoSchedule: () => void;
  onGoSubmitPayment: (contractId?: string, installmentId?: string) => void;
  onGoPaymentHistory: () => void;
  onGoNotifications?: () => void;
  onOpenInviteToken: (rawInput: string) => void;
}

export const BorrowerDashboardView: React.FC<BorrowerDashboardViewProps> = ({
  uid,
  displayName,
  photoURL,
  contracts,
  myLoanRequests,
  paymentChannels = [],
  canRequestLoan = true,
  installmentsMap,
  paymentsMap,
  notifications = [],
  onOpenContract,
  onGoLoanRequest,
  onGoContracts,
  onGoSchedule,
  onGoSubmitPayment,
  onGoPaymentHistory,
  onGoNotifications,
  onOpenInviteToken,
}) => {
  const [inviteInput, setInviteInput] = useState('');
  const [downloadingContractId, setDownloadingContractId] = useState<string | null>(null);
  const [cancellingReqId, setCancellingReqId] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [paymentChannelsOpen, setPaymentChannelsOpen] = useState(false);

  const borrowerCode = useMemo(() => generateBorrowerCode(uid), [uid]);

  const ownContracts = useMemo(
    () => contracts.filter((c) => c.borrowerId === uid),
    [contracts, uid]
  );

  const activeContracts = useMemo(
    () => ownContracts.filter((c) => c.status === 'active'),
    [ownContracts]
  );

  const pendingSignatureContracts = useMemo(
    () =>
      ownContracts.filter(
        (c) => c.status === 'pending_borrower' || c.status === 'pending_lender'
      ),
    [ownContracts]
  );

  const remainingPrincipal = useMemo(() => {
    return activeContracts.reduce((sum, c) => {
      const rem = Math.max(
        0,
        (Number(c.principalAmount) || 0) - (Number(c.verifiedPaidPrincipal) || 0)
      );
      return sum + rem;
    }, 0);
  }, [activeContracts]);

  const nextInstallment = useMemo(() => {
    const candidates: Array<{
      contract: LoanContract;
      inst: LoanInstallment;
      remainingDue: number;
      overdue: boolean;
    }> = [];
    const todayIso = new Date().toISOString().slice(0, 10);

    for (const c of activeContracts) {
      const insts = installmentsMap[c.id] || [];
      for (const inst of insts) {
        if (
          inst.status === 'unpaid' ||
          inst.status === 'partial' ||
          inst.status === 'overdue'
        ) {
          const remainingDue = Math.max(
            0,
            (Number(inst.totalDue) || 0) - (Number(inst.paidAmount) || 0)
          );
          candidates.push({
            contract: c,
            inst,
            remainingDue,
            overdue: isInstallmentOverdue(inst, todayIso),
          });
        }
      }
    }

    candidates.sort((a, b) =>
      String(a.inst.dueDate || '').localeCompare(String(b.inst.dueDate || ''))
    );
    return candidates[0] || null;
  }, [activeContracts, installmentsMap]);

  const allPayments = useMemo(() => {
    const list: Array<{ payment: LoanPayment; contract: LoanContract }> = [];
    for (const c of ownContracts) {
      const payments = paymentsMap[c.id] || [];
      for (const p of payments) {
        list.push({ payment: p, contract: c });
      }
    }
    return list.sort((a, b) =>
      String(b.payment.createdAt || '').localeCompare(String(a.payment.createdAt || ''))
    );
  }, [ownContracts, paymentsMap]);

  const pendingVerificationStats = useMemo(() => {
    const pending = allPayments.filter(
      (item) => item.payment.status === 'pending_verification'
    );
    const total = pending.reduce((sum, item) => sum + (Number(item.payment.amount) || 0), 0);
    return { count: pending.length, total };
  }, [allPayments]);

  const primaryActionContract = activeContracts[0] || ownContracts[0] || null;

  const handleDownloadPrimaryPdf = async () => {
    if (!primaryActionContract) return;
    setDownloadingContractId(primaryActionContract.id);
    setPdfError(null);
    try {
      await downloadContractPdf({
        contract: primaryActionContract,
        installments: installmentsMap[primaryActionContract.id] || [],
        verifyUrl: `${window.location.origin}/?contract=${primaryActionContract.id}`,
      });
    } catch (err: any) {
      setPdfError(err?.message || 'ไม่สามารถดาวน์โหลดไฟล์ PDF สัญญาได้');
    } finally {
      setDownloadingContractId(null);
    }
  };

  const handleClaimInvite = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteInput.trim()) return;
    onOpenInviteToken(inviteInput.trim());
    setInviteInput('');
  };

  const totalBorrowedPrincipal = useMemo(() => {
    return ownContracts
      .filter((c) => c.status !== 'draft' && c.status !== 'cancelled')
      .reduce((sum, c) => sum + (Number(c.principalAmount) || 0), 0);
  }, [ownContracts]);

  const totalVerifiedPaid = useMemo(() => {
    return ownContracts.reduce((sum, c) => sum + (Number(c.verifiedPaidTotal) || 0), 0);
  }, [ownContracts]);

  const totalContractInterest = useMemo(() => {
    return round2(
      ownContracts
        .filter((c) => c.status !== 'draft' && c.status !== 'cancelled')
        .reduce((sum, c) => sum + (Number(c.totalInterest) || 0), 0)
    );
  }, [ownContracts]);

  const remainingInterest = useMemo(() => {
    return round2(
      activeContracts.reduce(
        (sum, c) =>
          sum + Math.max(0, (Number(c.totalInterest) || 0) - (Number(c.verifiedPaidInterest) || 0)),
        0
      )
    );
  }, [activeContracts]);

  const totalVerifiedPaidInterest = useMemo(() => {
    return round2(
      ownContracts.reduce((sum, c) => sum + (Number(c.verifiedPaidInterest) || 0), 0)
    );
  }, [ownContracts]);

  const borrowerOverdueFeeSummary = useMemo(() => {
    let totalCollectionFee = 0;
    let overdueOver7DaysCount = 0;
    let hasIntentionalDefault = false;
    for (const c of activeContracts) {
      const fee = calculateContractCollectionFees(c, installmentsMap[c.id] || []);
      totalCollectionFee = round2(totalCollectionFee + fee.totalCollectionFee);
      overdueOver7DaysCount += fee.overdueOver7DaysCount;
      if (fee.isIntentionalDefault) hasIntentionalDefault = true;
    }
    return {
      totalCollectionFee,
      overdueOver7DaysCount,
      hasIntentionalDefault,
    };
  }, [activeContracts, installmentsMap]);

  const recentActivities = useMemo(() => {
    if (notifications.length > 0) {
      return [...notifications]
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
        .slice(0, 4)
        .map((n) => ({
          id: n.id,
          type: n.type,
          title: n.title,
          subtitle: n.message,
          dateLabel: formatThaiDate(n.createdAt?.slice(0, 10) || ''),
          contractId: n.contractId,
        }));
    }
    return allPayments.slice(0, 4).map(({ payment, contract }) => ({
      id: payment.id,
      type: 'payment_reviewed' as const,
      title: `ส่งสลิปงวดที่ ${payment.installmentNumber}`,
      subtitle: `${contract.contractNumber} · ${formatCurrencyTHB(payment.amount)} บาท`,
      dateLabel: formatThaiDate(payment.paymentDate),
      contractId: contract.id,
    }));
  }, [notifications, allPayments]);

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Profile Greeting Row matching Mockup Screen 1 */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
        className="flex items-center justify-between gap-3 pt-1"
      >
        <div className="flex items-center gap-3.5 min-w-0 flex-1">
          <div className="w-14 h-14 rounded-full p-0.5 bg-gradient-to-br from-[#0866D8] to-[#F5C758] shadow-md shrink-0">
            {photoURL ? (
              <img
                src={photoURL}
                alt={displayName}
                className="w-full h-full rounded-full object-cover bg-white"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="w-full h-full rounded-full bg-gradient-to-br from-[#EAF4FF] to-white flex items-center justify-center text-[#0866D8]">
                <UserCircle2 className="w-8 h-8" />
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="text-xs font-medium text-slate-500">สวัสดี</div>
            <h1 className="text-base sm:text-xl font-extrabold text-[#062B59] tracking-tight">
              <MarqueeText text={`คุณ ${displayName}`} />
            </h1>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#DCEEFF] text-[#0866D8] text-[11px] font-bold font-mono">
              ผู้กู้ · {borrowerCode}
            </span>
          </div>
        </div>

        {nextInstallment && (
          <button
            type="button"
            onClick={() =>
              onGoSubmitPayment(nextInstallment.contract.id, nextInstallment.inst.id)
            }
            className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-full royal-btn text-white text-xs font-bold whitespace-nowrap cursor-pointer shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>ส่งสลิปงวดนี้</span>
          </button>
        )}
      </motion.div>

      {/* Hero Shield Banner matching Mockup Screen 1 */}
      <BrandHeroShieldCard
        title={'จัดการสัญญากู้ยืม\nอย่างมั่นใจ ปลอดภัย'}
        subtitle="ตรวจสอบสัญญาอิเล็กทรอนิกส์ ตารางค่างวด และส่งหลักฐานการชำระเงินถึงผู้ให้กู้โดยตรง"
      />

      {/* Overdue > 7 Days & Collection Fee Alert Banner */}
      {(borrowerOverdueFeeSummary.totalCollectionFee > 0 ||
        borrowerOverdueFeeSummary.overdueOver7DaysCount > 0) && (
        <section className="bg-red-50 border border-red-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <div className="text-xs text-red-950 space-y-0.5">
              <div className="font-bold">
                แจ้งเตือนค้างชำระและค่าติดตามทวงถาม ({formatCurrencyTHB(borrowerOverdueFeeSummary.totalCollectionFee)} บาท)
              </div>
              <p className="text-red-800 leading-relaxed">
                {borrowerOverdueFeeSummary.overdueOver7DaysCount > 0
                  ? `มีงวดค้างชำระเกินกำหนด ${OVERDUE_ALERT_THRESHOLD_DAYS} วัน จำนวน ${borrowerOverdueFeeSummary.overdueOver7DaysCount} งวด ระบบบันทึกการแจ้งเตือนแล้ว`
                  : 'มีงวดค้างชำระที่มีค่าติดตามทวงถาม (ค้าง 1 งวด 50 ฿ / 2+ งวด 100 ฿ / ลงพื้นที่ 400 ฿)'}
                {borrowerOverdueFeeSummary.hasIntentionalDefault
                  ? ' — โปรดชำระโดยเร็ว เนื่องจากค้างชำระตั้งแต่ 2 งวดขึ้นไปหรือเกิน 2 เดือน'
                  : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onGoSchedule}
            className="min-h-[42px] px-4 bg-red-700 hover:bg-red-800 text-white rounded-full text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>ตรวจสอบตารางชำระ</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </section>
      )}

      {/* Pending Signature Banner */}
      {pendingSignatureContracts.length > 0 && (
        <section className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-950 space-y-0.5">
              <div className="font-bold">
                มี {pendingSignatureContracts.length} สัญญาที่รอการดำเนินการลงนาม
              </div>
              <p className="text-amber-800 leading-relaxed">
                {pendingSignatureContracts[0].status === 'pending_borrower'
                  ? `สัญญา ${pendingSignatureContracts[0].contractNumber} รอคุณอ่านเงื่อนไขและลงลายมือชื่ออิเล็กทรอนิกส์`
                  : `สัญญา ${pendingSignatureContracts[0].contractNumber} คุณลงนามแล้ว กำลังรอผู้ให้กู้ลงนามล็อกเอกสาร`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOpenContract(pendingSignatureContracts[0].id)}
            className="min-h-[42px] px-4 bg-[#062B59] hover:bg-[#083874] text-white rounded-full text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>
              {pendingSignatureContracts[0].status === 'pending_borrower'
                ? 'อ่านและลงนามสัญญา'
                : 'ดูสถานะสัญญา'}
            </span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </section>
      )}

      {/* 4-Tile Compact Icon KPI Strip matching Mockup Screen 1 */}
      <section className="grid grid-cols-4 gap-2 sm:gap-3.5">
        {[
          {
            label: 'สัญญาที่มีผล',
            value: `${activeContracts.length} สัญญา`,
            icon: FileText,
            iconBg: 'bg-[#0866D8] text-white',
            onClick: onGoContracts,
          },
          {
            label: 'รอลงนาม',
            value: `${pendingSignatureContracts.length} สัญญา`,
            icon: PenTool,
            iconBg: 'bg-[#1D74E8] text-white',
            onClick: onGoContracts,
          },
          {
            label: 'งวดถัดไป',
            value: nextInstallment ? formatThaiDate(nextInstallment.inst.dueDate) : 'ไม่มีค้าง',
            icon: Calendar,
            iconBg: nextInstallment?.overdue ? 'bg-red-600 text-white' : 'bg-[#0EA5E9] text-white',
            onClick: onGoSchedule,
          },
          {
            label: 'รอตรวจสลิป',
            value: `${pendingVerificationStats.count} รายการ`,
            icon: Clock,
            iconBg: 'bg-[#F59E0B] text-white',
            onClick: onGoPaymentHistory,
          },
        ].map((tile, idx) => {
          const Icon = tile.icon;
          return (
            <motion.button
              key={tile.label}
              type="button"
              onClick={tile.onClick}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.97 }}
              transition={{ duration: 0.24, delay: idx * 0.04 }}
              className="glass-card sanya-card-interactive rounded-2xl p-2.5 sm:p-4 flex flex-col items-center text-center gap-1.5 min-w-0 cursor-pointer hover:border-[#0866D8]/40"
            >
              <div
                className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center shadow-xs shrink-0 ${tile.iconBg}`}
              >
                <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div className="text-[10px] sm:text-xs font-semibold text-slate-500 w-full min-w-0">
                <MarqueeText text={tile.label} />
              </div>
              <div className="text-[11px] sm:text-sm font-extrabold text-[#062B59] tabular-nums w-full truncate">
                {tile.value}
              </div>
            </motion.button>
          );
        })}
      </section>

      {/* Financial Overview 3-Column Card */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, delay: 0.08 }}
        className="glass-panel rounded-3xl p-4 sm:p-5 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm sm:text-base font-extrabold text-[#062B59]">ภาพรวมทางการเงิน</h2>
          <button
            type="button"
            onClick={onGoSchedule}
            className="inline-flex items-center gap-0.5 text-xs font-bold text-[#0866D8] hover:underline cursor-pointer whitespace-nowrap"
          >
            <span>ดูตารางชำระ</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 divide-x divide-slate-100 pt-1">
          <div className="pr-2 sm:pr-4 text-center space-y-1 min-w-0">
            <div className="text-[10px] sm:text-xs text-slate-500 font-medium truncate">
              ยอดกู้ตามสัญญา
            </div>
            <div className="text-sm sm:text-xl font-extrabold text-[#062B59] font-mono tabular-nums truncate">
              {formatCurrencyTHB(totalBorrowedPrincipal)}
            </div>
            <div className="text-[10px] sm:text-xs text-slate-500">บาท</div>
          </div>

          <div className="px-2 sm:px-4 text-center space-y-1 min-w-0">
            <div className="text-[10px] sm:text-xs text-slate-500 font-medium truncate">
              เงินต้นคงเหลือ
            </div>
            <div className="text-sm sm:text-xl font-extrabold text-[#0866D8] font-mono tabular-nums truncate">
              {formatCurrencyTHB(remainingPrincipal)}
            </div>
            <div className="text-[10px] sm:text-xs text-slate-500">บาท</div>
          </div>

          <div className="pl-2 sm:pl-4 text-center space-y-1 min-w-0">
            <div className="text-[10px] sm:text-xs text-slate-500 font-medium truncate">
              ชำระแล้วทั้งหมด
            </div>
            <div className="text-sm sm:text-xl font-extrabold text-emerald-700 font-mono tabular-nums truncate">
              {formatCurrencyTHB(totalVerifiedPaid)}
            </div>
            <div className="text-[10px] sm:text-xs text-slate-500">บาท</div>
          </div>
        </div>

        <div className="grid grid-cols-3 divide-x divide-slate-100 pt-3 border-t border-slate-100">
          <div className="pr-2 sm:pr-4 text-center space-y-1 min-w-0">
            <div className="text-[10px] sm:text-xs text-slate-500 font-medium truncate">
              ดอกเบี้ยตามสัญญา
            </div>
            <div className="text-sm sm:text-lg font-extrabold text-[#062B59] font-mono tabular-nums truncate">
              {formatCurrencyTHB(totalContractInterest)}
            </div>
            <div className="text-[10px] sm:text-xs text-slate-500">บาท</div>
          </div>

          <div className="px-2 sm:px-4 text-center space-y-1 min-w-0">
            <div className="text-[10px] sm:text-xs text-slate-500 font-medium truncate">
              ดอกเบี้ยคงเหลือ
            </div>
            <div className="text-sm sm:text-lg font-extrabold text-amber-600 font-mono tabular-nums truncate">
              {formatCurrencyTHB(remainingInterest)}
            </div>
            <div className="text-[10px] sm:text-xs text-slate-500">บาท</div>
          </div>

          <div className="pl-2 sm:pl-4 text-center space-y-1 min-w-0">
            <div className="text-[10px] sm:text-xs text-slate-500 font-medium truncate">
              ชำระดอกเบี้ยแล้ว
            </div>
            <div className="text-sm sm:text-lg font-extrabold text-emerald-700 font-mono tabular-nums truncate">
              {formatCurrencyTHB(totalVerifiedPaidInterest)}
            </div>
            <div className="text-[10px] sm:text-xs text-slate-500">บาท</div>
          </div>
        </div>

        {borrowerOverdueFeeSummary.totalCollectionFee > 0 && (
          <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs text-red-700 font-semibold">
            <span>ค่าติดตามทวงถามค้างชำระสะสม (50 / 100 / ลงพื้นที่ 400 ฿)</span>
            <span className="font-mono font-extrabold tabular-nums">
              +{formatCurrencyTHB(borrowerOverdueFeeSummary.totalCollectionFee)} ฿
            </span>
          </div>
        )}
      </motion.section>

      {/* Primary Pill CTA matching Mockup Screen 1 (hidden after borrower submits loan request until lender allows) */}
      {canRequestLoan && (
        <button
          type="button"
          onClick={onGoLoanRequest}
          className="w-full min-h-[52px] rounded-full royal-btn text-sm sm:text-base font-extrabold flex items-center justify-center gap-2 shadow-[0_14px_30px_-10px_rgba(8,102,216,0.55)] cursor-pointer transition-transform active:scale-[0.985]"
        >
          <PlusCircle className="w-5 h-5 shrink-0" />
          <span>ยื่นคำขอกู้เงินใหม่</span>
        </button>
      )}

      {/* Secondary Quick Actions */}
      <section className="glass-card rounded-3xl p-4 space-y-3">
        {pdfError && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
            {pdfError}
          </div>
        )}

        {/* Dedicated Payment Channels (Bank Account Copy + QR Download) Interactive Card Button */}
        <motion.button
          type="button"
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.985 }}
          onClick={() => setPaymentChannelsOpen(true)}
          className="sanya-balance-sheen w-full min-h-[64px] p-3.5 rounded-2xl bg-gradient-to-r from-[#EFF6FF] via-white to-[#F5F9FF] hover:from-[#E5F0FF] hover:to-[#ECF4FF] border border-[#0866D8]/25 hover:border-[#0866D8]/50 shadow-[0_6px_18px_-10px_rgba(8,102,216,0.28)] flex items-center justify-between gap-3 cursor-pointer text-left transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <span className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#0866D8] to-[#062B59] text-white flex items-center justify-center shrink-0 shadow-sm">
              <QrCode className="w-5 h-5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-extrabold text-[#062B59] leading-tight">
                ช่องทางโอนเงินคืนผู้ให้กู้
              </div>
              <div className="mt-1 text-[11px] font-medium text-slate-600 leading-snug flex flex-wrap items-center gap-x-1.5">
                <span>คัดลอกเลขบัญชี · โหลด QR Code</span>
                {paymentChannels.length > 0 && (
                  <span className="font-bold text-[#0866D8] tabular-nums">
                    ({paymentChannels.length} ช่องทาง)
                  </span>
                )}
              </div>
            </div>
          </div>

          <span className="inline-flex items-center gap-1 px-3 min-h-[34px] rounded-xl bg-[#0866D8] text-white text-[11px] font-bold shadow-xs shrink-0 whitespace-nowrap">
            <span>เปิดดู</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </span>
        </motion.button>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            disabled={!primaryActionContract}
            onClick={() => primaryActionContract && onOpenContract(primaryActionContract.id)}
            className="min-h-[44px] px-3 rounded-2xl bg-[#EAF4FF]/90 hover:bg-sky-100 disabled:opacity-50 text-[#062B59] text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer border border-white/80"
          >
            <FileText className="w-4 h-4 text-[#0866D8] shrink-0" />
            <span>ดูรายละเอียดสัญญา</span>
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={onGoSchedule}
            className="min-h-[44px] px-3 rounded-2xl glass-btn-ghost text-[#062B59] text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Calendar className="w-4 h-4 text-[#0D9488] shrink-0" />
            <span>ตารางค่างวด</span>
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={() =>
              onGoSubmitPayment(
                nextInstallment?.contract.id || primaryActionContract?.id,
                nextInstallment?.inst.id
              )
            }
            className="min-h-[44px] px-3 rounded-2xl royal-btn text-white text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-4 h-4 shrink-0" />
            <span>ส่งหลักฐานชำระ</span>
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            disabled={!primaryActionContract || downloadingContractId !== null}
            onClick={() => void handleDownloadPrimaryPdf()}
            className="min-h-[44px] px-3 rounded-2xl glass-btn-ghost disabled:opacity-50 text-[#062B59] text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4 text-[#062B59] shrink-0" />
            <span>{downloadingContractId ? 'กำลังสร้าง...' : 'PDF สัญญา'}</span>
          </motion.button>
        </div>
      </section>

      {/* Recent Activity Card */}
      <section className="glass-card rounded-3xl p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
          <h2 className="text-sm sm:text-base font-extrabold text-[#062B59]">กิจกรรมล่าสุด</h2>
          <button
            type="button"
            onClick={onGoNotifications || onGoPaymentHistory}
            className="inline-flex items-center gap-0.5 text-xs font-bold text-[#0866D8] hover:underline cursor-pointer whitespace-nowrap"
          >
            <span>ดูทั้งหมด</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {recentActivities.length === 0 ? (
          <div className="py-5 text-center text-xs text-slate-500">
            ยังไม่มีประวัติความเคลื่อนไหวของสัญญาในขณะนี้
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {recentActivities.map((act) => (
              <button
                key={act.id}
                type="button"
                onClick={() =>
                  act.contractId
                    ? onOpenContract(act.contractId)
                    : (onGoNotifications || onGoContracts)()
                }
                className="w-full py-2.5 px-1.5 rounded-xl hover:bg-[#F4F7FC] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="w-9 h-9 rounded-full bg-[#EAF4FF] text-[#0866D8] flex items-center justify-center shrink-0">
                    <Wallet className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="text-xs font-extrabold text-[#062B59]">
                      <MarqueeText text={act.title} />
                    </div>
                    <div className="text-[11px] text-slate-500">
                      <MarqueeText text={act.subtitle} />
                    </div>
                  </div>
                </div>
                <span className="text-[11px] text-slate-400 font-medium shrink-0 whitespace-nowrap">
                  {act.dateLabel}
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* My Loan Requests Tracker */}
      {myLoanRequests.length > 0 && (
        <section className="glass-card rounded-3xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[#062B59]">
              <ClipboardList className="w-4 h-4 text-[#0866D8]" />
              <h2 className="text-sm font-extrabold">สถานะคำขอกู้เงินของฉัน ({myLoanRequests.length})</h2>
            </div>
            {canRequestLoan && (
              <button
                type="button"
                onClick={onGoLoanRequest}
                className="text-xs font-bold text-[#0866D8] hover:underline whitespace-nowrap cursor-pointer"
              >
                + ยื่นคำขอใหม่
              </button>
            )}
          </div>
          <div className="space-y-2.5">
            {myLoanRequests.slice(0, 5).map((req) => {
              const badgeCls =
                req.status === 'approved'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : req.status === 'rejected'
                    ? 'bg-red-50 text-red-800 border-red-200'
                    : req.status === 'cancelled'
                      ? 'bg-slate-100 text-slate-600 border-slate-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200';
              const badgeText =
                req.status === 'approved'
                  ? 'อนุมัติแล้ว'
                  : req.status === 'rejected'
                    ? 'ไม่ผ่านการอนุมัติ'
                    : req.status === 'cancelled'
                      ? 'ยกเลิกคำขอแล้ว'
                      : 'รอผู้ให้กู้พิจารณา';
              return (
                <div
                  key={req.id}
                  className="p-3.5 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-[#0866D8]">
                        {req.requestNumber}
                      </span>
                      <span className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${badgeCls}`}>
                        {badgeText}
                      </span>
                    </div>
                    <div className="text-slate-600">
                      ยื่นเมื่อ {formatThaiDate(req.requestDate)} · ผ่อน {req.monthlyCount || 12} งวด
                      {req.reviewerNote ? ` · หมายเหตุ: ${req.reviewerNote}` : ''}
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    <div className="font-mono font-extrabold text-sm text-[#062B59] tabular-nums">
                      {formatCurrencyTHB(req.approvedAmount || req.principalAmount)} ฿
                    </div>
                    {req.status === 'pending_review' && (
                      <button
                        type="button"
                        disabled={cancellingReqId === req.id}
                        onClick={async () => {
                          setCancellingReqId(req.id);
                          try {
                            await cancelLoanRequest(req.id);
                          } finally {
                            setCancellingReqId(null);
                          }
                        }}
                        className="min-h-[34px] px-3 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {cancellingReqId === req.id ? 'กำลังยกเลิก...' : 'ยกเลิกคำขอ'}
                      </button>
                    )}
                    {req.status === 'approved' && req.contractId && (
                      <button
                        type="button"
                        onClick={() => onOpenContract(req.contractId!)}
                        className="min-h-[34px] px-3 rounded-lg bg-[#0866D8] hover:bg-[#0756B8] text-white font-bold cursor-pointer inline-flex items-center gap-1"
                      >
                        <span>เปิดสัญญา</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Claim Invite Link/Token Box */}
      <section className="glass-card rounded-3xl p-4 sm:p-5 space-y-3">
        <div className="flex items-start gap-2.5">
          <KeyRound className="w-4 h-4 text-[#0866D8] shrink-0 mt-0.5" />
          <div>
            <h2 className="text-sm font-extrabold text-[#062B59]">
              เปิดลิงก์คำเชิญเพื่อยืนยันสัญญาใหม่
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              หากได้รับลิงก์เชิญหรือรหัสคำเชิญจากผู้ให้กู้ กรุณาวางเพื่อยืนยันตัวตนด้วยเลขบัตรประชาชนและรหัส PIN 6 หลัก
            </p>
          </div>
        </div>
        <form onSubmit={handleClaimInvite} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={inviteInput}
            onChange={(e) => setInviteInput(e.target.value)}
            placeholder="วางลิงก์คำเชิญ (?invite=...) หรือรหัสคำเชิญ"
            className="glass-input flex-1 text-xs text-[#062B59]"
          />
          <button
            type="submit"
            disabled={!inviteInput.trim()}
            className="min-h-[44px] px-5 glass-btn-navy disabled:opacity-50 text-white rounded-xl text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            ตรวจสอบคำเชิญ
          </button>
        </form>
      </section>

      {/* Own Contracts Quick Summary + Recent Payments */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Recent Contracts */}
        <section className="glass-card rounded-3xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-extrabold text-[#062B59]">สัญญาล่าสุดของฉัน</h2>
            <button
              type="button"
              onClick={onGoContracts}
              className="text-xs font-bold text-[#0866D8] hover:underline whitespace-nowrap cursor-pointer"
            >
              ดูทั้งหมด
            </button>
          </div>

          {ownContracts.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 space-y-1">
              <p className="font-semibold text-slate-700">ยังไม่มีสัญญากู้ยืมในบัญชีของคุณ</p>
              <p>กรุณาเปิดลิงก์คำเชิญจากผู้ให้กู้ด้านบนเพื่อยืนยันตัวตนและผูกสัญญา</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {ownContracts.slice(0, 4).map((c) => {
                const detailed = getDetailedContractStatus(c);
                const statusLabel =
                  DETAILED_CONTRACT_STATUS_LABELS[detailed] ||
                  CONTRACT_STATUS_LABELS[c.status] ||
                  c.status;
                const remPrincipal = Math.max(
                  0,
                  (Number(c.principalAmount) || 0) - (Number(c.verifiedPaidPrincipal) || 0)
                );
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onOpenContract(c.id)}
                    className="w-full text-left p-3.5 rounded-xl border border-slate-200 hover:border-[#0866D8] hover:bg-[#F5F8FC] transition-colors cursor-pointer space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-[#062B59] tabular-nums">
                        {c.contractNumber}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-[11px] font-bold text-[#062B59]">
                        {statusLabel}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
                      <span className="min-w-0 flex-1">
                        <MarqueeText text={`ผู้ให้กู้: ${c.lenderSnapshot?.fullName || '-'}`} />
                      </span>
                      <span className="font-bold text-[#062B59] tabular-nums shrink-0">
                        คงเหลือ {formatCurrencyTHB(remPrincipal)} ฿
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Recent Payments */}
        <section className="glass-card rounded-3xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-extrabold text-[#062B59]">รายการส่งหลักฐานล่าสุด</h2>
            <button
              type="button"
              onClick={onGoPaymentHistory}
              className="text-xs font-bold text-[#0866D8] hover:underline whitespace-nowrap cursor-pointer"
            >
              ประวัติทั้งหมด
            </button>
          </div>

          {allPayments.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 space-y-1">
              <Receipt className="w-6 h-6 text-slate-300 mx-auto" />
              <p>ยังไม่มีประวัติการส่งหลักฐานการชำระเงิน</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {allPayments.slice(0, 5).map(({ payment, contract }) => {
                const isApproved = payment.status === 'approved';
                const isRejected = payment.status === 'rejected';
                return (
                  <div
                    key={payment.id}
                    className="p-3 rounded-xl border border-slate-200 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="text-xs font-bold text-[#062B59]">
                        <MarqueeText
                          text={`${contract.contractNumber} · งวดที่ ${payment.installmentNumber}`}
                        />
                      </div>
                      <div className="text-[11px] text-slate-500">
                        วันที่โอน {formatThaiDate(payment.paymentDate)}
                      </div>
                    </div>
                    <div className="text-right shrink-0 space-y-0.5">
                      <div className="text-xs font-extrabold text-[#062B59] tabular-nums">
                        {formatCurrencyTHB(payment.amount)} ฿
                      </div>
                      <div
                        className={`inline-flex items-center gap-1 text-[11px] font-bold ${
                          isApproved
                            ? 'text-emerald-700'
                            : isRejected
                              ? 'text-red-700'
                              : 'text-amber-700'
                        }`}
                      >
                        {isApproved && <CheckCircle2 className="w-3 h-3" />}
                        <span>{PAYMENT_STATUS_LABELS[payment.status]}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
      <PaymentChannelsModal
        open={paymentChannelsOpen}
        channels={paymentChannels}
        lenderName={primaryActionContract?.lenderSnapshot?.fullName}
        onClose={() => setPaymentChannelsOpen(false)}
      />
    </div>
  );
};
