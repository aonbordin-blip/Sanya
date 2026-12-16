import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Banknote,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileCheck2,
  FilePlus2,
  FileText,
  Landmark,
  Phone,
  PieChart,
  Receipt,
  ShieldCheck,
  Trash2,
  TrendingUp,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  computeFinancialPortfolioSummary,
  DETAILED_CONTRACT_STATUS_LABELS,
  formatCurrencyTHB,
  formatThaiDate,
  getDetailedContractStatus,
  isInstallmentOverdue,
  round2,
} from '../../lib/thaiLegal';
import type {
  BorrowerRegistryRecord,
  LoanContract,
  LoanInstallment,
  LoanPayment,
  LoanRequest,
} from '../../types/loan';
import { MarqueeText } from '../MarqueeText';
import { SystemWipeModal } from './SystemWipeModal';

interface LenderDashboardViewProps {
  lenderUid: string;
  lenderName: string;
  contracts: LoanContract[];
  borrowersCount: number;
  pendingRequestsCount?: number;
  loanRequests?: LoanRequest[];
  borrowers: BorrowerRegistryRecord[];
  installmentsMap: Record<string, LoanInstallment[]>;
  paymentsMap: Record<string, LoanPayment[]>;
  loading: boolean;
  onNavigate: (
    route:
      | 'borrowers'
      | 'requests'
      | 'create'
      | 'contracts'
      | 'payments'
      | 'schedules'
      | 'closure'
      | 'reports'
  ) => void;
  onOpenLoanRequest?: (requestId: string) => void;
  onSelectContract: (contractId: string) => void;
}

const THAI_MONTH_SHORT = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
];

function formatMonthKeyThai(yyyyMm: string): string {
  const [yStr, mStr] = yyyyMm.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m || m < 1 || m > 12) return yyyyMm;
  const beShort = String((y + 543) % 100).padStart(2, '0');
  return `${THAI_MONTH_SHORT[m - 1]} ${beShort}`;
}

export const LenderDashboardView: React.FC<LenderDashboardViewProps> = ({
  lenderUid,
  lenderName,
  contracts,
  borrowersCount,
  pendingRequestsCount = 0,
  loanRequests = [],
  installmentsMap,
  paymentsMap,
  loading,
  onNavigate,
  onOpenLoanRequest,
  onSelectContract,
}) => {
  const [wipeOpen, setWipeOpen] = useState(false);
  const [wipeBanner, setWipeBanner] = useState<string | null>(null);
  const [activeMonthIdx, setActiveMonthIdx] = useState<number>(5);
  const [requestPopupOpen, setRequestPopupOpen] = useState(false);

  const pendingLoanRequests = useMemo(
    () =>
      loanRequests
        .filter((r) => r.status === 'pending_review')
        .sort((a, b) =>
          String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
        ),
    [loanRequests]
  );

  const pendingPopupSignature = useMemo(
    () => pendingLoanRequests.map((r) => r.id).join(','),
    [pendingLoanRequests]
  );

  useEffect(() => {
    if (!pendingPopupSignature) {
      setRequestPopupOpen(false);
      return;
    }
    try {
      const storageKey = `sanya_req_popup_dismissed_${lenderUid}`;
      const dismissed = sessionStorage.getItem(storageKey);
      if (dismissed !== pendingPopupSignature) {
        setRequestPopupOpen(true);
      }
    } catch {
      setRequestPopupOpen(true);
    }
  }, [lenderUid, pendingPopupSignature]);

  const dismissRequestPopup = () => {
    setRequestPopupOpen(false);
    try {
      if (pendingPopupSignature) {
        sessionStorage.setItem(
          `sanya_req_popup_dismissed_${lenderUid}`,
          pendingPopupSignature
        );
      }
    } catch {
      // Ignore storage failures
    }
  };

  const summary = useMemo(
    () => computeFinancialPortfolioSummary(contracts, installmentsMap, paymentsMap),
    [contracts, installmentsMap, paymentsMap]
  );

  // Build real 6-month cashflow dataset (rolling last 6 months including current month)
  const monthlyCashflow = useMemo(() => {
    const now = new Date();
    const months: Array<{
      key: string;
      label: string;
      scheduledDue: number;
      paidPrincipal: number;
      paidInterest: number;
      paidTotal: number;
    }> = [];

    const byKey = new Map<string, (typeof months)[number]>();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const bucket = {
        key,
        label: formatMonthKeyThai(key),
        scheduledDue: 0,
        paidPrincipal: 0,
        paidInterest: 0,
        paidTotal: 0,
      };
      months.push(bucket);
      byKey.set(key, bucket);
    }

    for (const c of contracts) {
      if (c.status === 'draft' || c.status === 'cancelled') continue;
      const insts = installmentsMap[c.id] || [];
      const instById = new Map<string, LoanInstallment>();
      const instByNum = new Map<number, LoanInstallment>();
      for (const inst of insts) {
        instById.set(inst.id, inst);
        instByNum.set(inst.installmentNumber, inst);
        const mKey = (inst.dueDate || '').slice(0, 7);
        const bucket = byKey.get(mKey);
        if (bucket) {
          bucket.scheduledDue = round2(bucket.scheduledDue + (Number(inst.totalDue) || 0));
        }
      }

      const pays = paymentsMap[c.id] || [];
      for (const p of pays) {
        if (p.status !== 'approved') continue;
        const mKey = (p.paymentDate || '').slice(0, 7);
        const bucket = byKey.get(mKey);
        if (bucket) {
          const totalAmt = Math.max(0, Number(p.amount) || 0);
          const matchedInst =
            instById.get(p.installmentId) || instByNum.get(p.installmentNumber);
          const iAmt = matchedInst
            ? Math.min(totalAmt, Math.max(0, Number(matchedInst.interestDue) || 0))
            : 0;
          const pAmt = round2(Math.max(0, totalAmt - iAmt));
          bucket.paidPrincipal = round2(bucket.paidPrincipal + pAmt);
          bucket.paidInterest = round2(bucket.paidInterest + iAmt);
          bucket.paidTotal = round2(bucket.paidTotal + totalAmt);
        }
      }
    }

    const maxVal = Math.max(
      1,
      ...months.map((m) => Math.max(m.scheduledDue, m.paidTotal))
    );

    return { months, maxVal };
  }, [contracts, installmentsMap, paymentsMap]);

  // Build real Portfolio Breakdown Donut segments
  const portfolioDonut = useMemo(() => {
    const todayIso = new Date().toISOString().slice(0, 10);
    let activeOnTrack = 0;
    let activeOverdue = 0;
    let awaitingSign = 0;
    let completed = 0;
    let cancelled = 0;

    for (const c of contracts) {
      if (c.status === 'draft') continue;
      if (c.status === 'completed') {
        completed += 1;
      } else if (c.status === 'cancelled') {
        cancelled += 1;
      } else if (c.status === 'pending_borrower' || c.status === 'pending_lender') {
        awaitingSign += 1;
      } else if (c.status === 'active') {
        const insts = installmentsMap[c.id] || [];
        const hasOverdue = insts.some((inst) => isInstallmentOverdue(inst, todayIso));
        if (hasOverdue) activeOverdue += 1;
        else activeOnTrack += 1;
      }
    }

    const totalOfficial =
      activeOnTrack + activeOverdue + awaitingSign + completed + cancelled;
    const radius = 54;
    const circumference = 2 * Math.PI * radius;

    const rawSegments = [
      { label: 'ผ่อนชำระปกติ', count: activeOnTrack, color: '#0866D8' },
      { label: 'ปิดบัญชีแล้ว', count: completed, color: '#10B981' },
      { label: 'รอลงนาม', count: awaitingSign, color: '#E8B94F' },
      { label: 'มีงวดค้าง / ยกเลิก', count: activeOverdue + cancelled, color: '#EF4444' },
    ];

    let cumulativeLength = 0;
    const segments = rawSegments.map((seg) => {
      const ratio = totalOfficial > 0 ? seg.count / totalOfficial : 0;
      const arcLength = ratio * circumference;
      const offset = -cumulativeLength;
      cumulativeLength += arcLength;
      return {
        ...seg,
        percent: totalOfficial > 0 ? Math.round(ratio * 100) : 0,
        arcLength,
        offset,
      };
    });

    const recoveryRate =
      summary.disbursedPrincipalTotal > 0
        ? Math.min(
            100,
            Math.round((summary.verifiedPaidPrincipal / summary.disbursedPrincipalTotal) * 100)
          )
        : 0;

    return {
      totalOfficial,
      radius,
      circumference,
      segments,
      recoveryRate,
    };
  }, [contracts, installmentsMap, summary.disbursedPrincipalTotal, summary.verifiedPaidPrincipal]);

  const recentContracts = useMemo(() => {
    return [...contracts]
      .sort((a, b) =>
        String(b.updatedAt || b.createdAt || '').localeCompare(
          String(a.updatedAt || a.createdAt || '')
        )
      )
      .slice(0, 8);
  }, [contracts]);

  const pendingPaymentsList = useMemo(() => {
    const contractById = new Map(contracts.map((c) => [c.id, c]));
    const items: Array<{ payment: LoanPayment; contract: LoanContract }> = [];
    for (const [cid, list] of Object.entries(paymentsMap)) {
      const c = contractById.get(cid);
      if (!c) continue;
      for (const p of list) {
        if (p.status === 'pending_verification') {
          items.push({ payment: p, contract: c });
        }
      }
    }
    return items
      .sort((a, b) =>
        String(b.payment.createdAt || '').localeCompare(String(a.payment.createdAt || ''))
      )
      .slice(0, 5);
  }, [contracts, paymentsMap]);

  const focusedMonth = monthlyCashflow.months[activeMonthIdx] || monthlyCashflow.months[5];

  return (
    <div className="space-y-6">
      <SystemWipeModal
        open={wipeOpen}
        lenderUid={lenderUid}
        contracts={contracts}
        onClose={() => setWipeOpen(false)}
        onSuccess={(res) => {
          setWipeOpen(false);
          setWipeBanner(
            `ล้างข้อมูลระบบทั้งหมดสำเร็จ: ลบสัญญา ${res.deletedContracts} รายการ, ผู้กู้ ${res.deletedBorrowers} ราย และคำเชิญ ${res.deletedInvites} รายการเรียบร้อยแล้ว`
          );
        }}
      />

      {/* Incoming Loan Request Popup Modal */}
      <AnimatePresence>
        {requestPopupOpen && pendingLoanRequests.length > 0 && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-sky-100 overflow-hidden"
            >
              <div className="royal-wave-header px-5 py-4 text-white flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
                    <ClipboardList className="w-5 h-5 text-[#E8B94F]" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm sm:text-base font-extrabold">
                      <MarqueeText
                        text={`มีคำขอกู้เงินใหม่รอพิจารณา (${pendingLoanRequests.length} รายการ)`}
                      />
                    </h3>
                    <div className="text-[11px] text-sky-100">
                      ผู้กู้ส่งคำขอพร้อมเอกสาร KYC เข้ามาในระบบแล้ว
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={dismissRequestPopup}
                  aria-label="ปิดหน้าต่างแจ้งเตือนคำขอกู้"
                  className="min-w-[38px] min-h-[38px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 sm:p-5 space-y-3 max-h-[60vh] overflow-y-auto">
                {pendingLoanRequests.slice(0, 3).map((req) => {
                  const docCount = req.borrowerDocuments
                    ? Object.values(req.borrowerDocuments).filter((d) => Boolean(d?.dataUrl))
                        .length
                    : 0;
                  return (
                    <div
                      key={req.id}
                      className="rounded-2xl border border-slate-200 bg-[#F8FAFD] p-3.5 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="text-[11px] font-mono font-bold text-[#0866D8]">
                            {req.requestNumber} · {formatThaiDate(req.requestDate)}
                          </div>
                          <div className="text-sm font-extrabold text-[#062B59]">
                            <MarqueeText
                              text={req.borrowerSnapshot?.fullName || 'ไม่ระบุชื่อผู้กู้'}
                            />
                          </div>
                          <div className="text-[11px] text-slate-600 flex items-center gap-1.5">
                            <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                            <span className="font-mono">{req.borrowerSnapshot?.phone || '-'}</span>
                            {req.occupation && (
                              <span className="min-w-0 flex-1">
                                <MarqueeText text={`· ${req.occupation}`} />
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-base font-extrabold font-mono text-[#062B59] tabular-nums">
                            {formatCurrencyTHB(req.principalAmount)} ฿
                          </div>
                          <div className="text-[11px] font-semibold text-[#0866D8]">
                            ผ่อน {req.monthlyCount || 12} งวด
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200/70 text-[11px] text-slate-600">
                        <div className="min-w-0 flex-1">
                          <MarqueeText text={`เหตุผล: ${req.purpose || '-'}`} />
                        </div>
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 shrink-0">
                          <FileCheck2 className="w-3.5 h-3.5" />
                          <span>แนบเอกสาร {docCount}/4</span>
                        </span>
                      </div>
                    </div>
                  );
                })}
                {pendingLoanRequests.length > 3 && (
                  <p className="text-center text-[11px] text-slate-500">
                    และอีก {pendingLoanRequests.length - 3} คำขอในคิวรอพิจารณา
                  </p>
                )}
              </div>

              <div className="p-4 sm:px-5 bg-slate-50 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={dismissRequestPopup}
                  className="min-h-[44px] px-4 rounded-2xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer order-2 sm:order-1"
                >
                  ไว้ตรวจสอบภายหลัง
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const topId = pendingLoanRequests[0]?.id;
                    dismissRequestPopup();
                    if (topId && onOpenLoanRequest) {
                      onOpenLoanRequest(topId);
                    } else {
                      onNavigate('requests');
                    }
                  }}
                  className="min-h-[44px] px-4 rounded-2xl royal-btn text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer order-1 sm:order-2"
                >
                  <span>เปิดตรวจสอบและอนุมัติคำขอ</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {wipeBanner && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <MarqueeText text={wipeBanner} />
          </div>
          <button
            type="button"
            onClick={() => setWipeBanner(null)}
            className="font-bold underline cursor-pointer shrink-0"
          >
            ปิด
          </button>
        </motion.div>
      )}

      {/* Executive Header */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.36, ease: [0.16, 1, 0.3, 1] }}
        className="royal-wave-header sanya-hero-shimmer rounded-3xl p-4 sm:p-6 text-white flex flex-col xl:flex-row xl:items-center justify-between gap-4"
      >
        <div className="space-y-1 min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[11px] sm:text-xs font-semibold text-[#E8B94F]">
            <Landmark className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span>พอร์ตบริหารสัญญากู้ยืมส่วนบุคคล · ผู้ให้กู้หลัก</span>
          </div>
          <h1 className="text-lg sm:text-2xl font-extrabold tracking-tight">
            <MarqueeText text={`สวัสดีคุณ ${lenderName}`} />
          </h1>
          <p className="text-xs sm:text-sm text-sky-100/95 leading-relaxed">
            ภาพรวมลูกหนี้ สัญญากู้ยืม เงินต้นคงเหลือ ดอกเบี้ยรับจริง กระแสเงินสดรายเดือน และคิวตรวจรับหลักฐานการชำระเงินจากฐานข้อมูลจริง
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('create')}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 sm:px-4 min-h-[42px] rounded-2xl bg-[#E8B94F] hover:bg-[#dca93a] active:scale-[0.98] text-[#062B59] text-xs font-bold whitespace-nowrap cursor-pointer shadow-sm transition-all"
          >
            <FilePlus2 className="w-4 h-4 shrink-0" />
            <span>สร้างสัญญาใหม่</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('borrowers')}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 sm:px-4 min-h-[42px] rounded-2xl bg-white/15 hover:bg-white/25 active:scale-[0.98] text-white border border-white/20 text-xs font-semibold whitespace-nowrap cursor-pointer transition-all"
          >
            <Users className="w-4 h-4 shrink-0" />
            <span>จัดการผู้กู้ ({borrowersCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setWipeOpen(true)}
            className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 px-3.5 sm:px-4 min-h-[42px] rounded-2xl bg-red-600/90 hover:bg-red-700 active:scale-[0.98] text-white border border-red-300/30 text-xs font-bold whitespace-nowrap cursor-pointer transition-all"
          >
            <Trash2 className="w-4 h-4 shrink-0" />
            <span>ล้างข้อมูลทั้งหมด</span>
          </button>
        </div>
      </motion.div>

      {/* Pending Loan Requests Alert Banner */}
      {pendingRequestsCount > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-[#EAF4FF] border border-[#0866D8]/30 rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <ClipboardList className="w-5 h-5 text-[#0866D8] shrink-0 mt-0.5" />
            <div className="space-y-0.5 min-w-0">
              <div className="text-xs sm:text-sm font-bold text-[#062B59]">
                มีคำขอกู้เงินใหม่จากผู้กู้รอพิจารณา {pendingRequestsCount} รายการ
              </div>
              <p className="text-[11px] sm:text-xs text-slate-600 leading-relaxed">
                ตรวจสอบเอกสาร KYC ที่แนบมา กำหนดเงื่อนไขดอกเบี้ยและอนุมัติสร้างสัญญาได้ทันที
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('requests')}
            className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[40px] rounded-xl royal-btn text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>พิจารณาคำขอกู้</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </motion.div>
      )}

      {/* Pending Verification Alert Banner */}
      {summary.pendingReviewPaymentsCount > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <Clock className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-0.5 min-w-0">
              <div className="text-xs sm:text-sm font-bold text-amber-900">
                มีสลิปแจ้งชำระเงินรอผู้ให้กู้ตรวจสอบ {summary.pendingReviewPaymentsCount} รายการ
              </div>
              <p className="text-[11px] sm:text-xs text-amber-800">
                ยอดเงินรวมที่รอการอนุมัติ{' '}
                <span className="font-mono font-bold tabular-nums">
                  {formatCurrencyTHB(summary.pendingReviewAmount)} ฿
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('payments')}
            className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[40px] rounded-xl bg-amber-700 hover:bg-amber-800 active:scale-[0.98] text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-all"
          >
            <span>ไปที่คิวตรวจสลิป</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </motion.div>
      )}

      {/* Separated Financial Ledger Metrics (Compact 2x2 / 4-col Primary KPI Deck) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
        {[
          {
            title: 'ปล่อยกู้สะสม',
            value: `${formatCurrencyTHB(summary.disbursedPrincipalTotal)} ฿`,
            sub: 'สัญญาที่มีผลและปิดบัญชีแล้ว',
            cardCls: 'bg-white border-slate-200 hover:border-[#0866D8]/35',
            valCls: 'text-[#062B59]',
            subCls: 'text-slate-500',
            iconWrap: 'bg-slate-100 text-[#062B59]',
            icon: Landmark,
            route: 'contracts' as const,
          },
          {
            title: 'เงินต้นคงเหลือ',
            value: `${formatCurrencyTHB(summary.activeRemainingPrincipal)} ฿`,
            sub: 'สัญญา Active หักยอดชำระแล้ว',
            cardCls: 'bg-gradient-to-br from-[#EAF4FF] to-[#F5F9FF] border-[#0866D8]/25 hover:border-[#0866D8]/50',
            valCls: 'text-[#0866D8]',
            subCls: 'text-[#062B59]/75',
            iconWrap: 'bg-[#0866D8] text-white',
            icon: Wallet,
            route: 'schedules' as const,
          },
          {
            title: 'รับชำระยืนยันแล้ว',
            value: `${formatCurrencyTHB(summary.verifiedPaidTotal)} ฿`,
            sub: `ต้น ${formatCurrencyTHB(summary.verifiedPaidPrincipal)} · ดอก ${formatCurrencyTHB(
              summary.verifiedPaidInterest
            )} ฿`,
            cardCls: 'bg-white border-slate-200 hover:border-emerald-300',
            valCls: 'text-emerald-700',
            subCls: 'text-slate-500 font-mono tabular-nums',
            iconWrap: 'bg-emerald-50 text-emerald-700',
            icon: CheckCircle2,
            route: 'payments' as const,
          },
          {
            title: 'ดอกเบี้ยรับจริง',
            value: `${formatCurrencyTHB(summary.verifiedPaidInterest)} ฿`,
            sub: `จากดอกเบี้ยตามสัญญา ${formatCurrencyTHB(summary.scheduledInterestTotal)} ฿`,
            cardCls: 'bg-white border-slate-200 hover:border-amber-300',
            valCls: 'text-[#062B59]',
            subCls: 'text-slate-500 font-mono tabular-nums',
            iconWrap: 'bg-amber-50 text-amber-700',
            icon: Banknote,
            route: 'reports' as const,
          },
        ].map((item, idx) => {
          const Icon = item.icon;
          return (
            <motion.button
              key={item.title}
              type="button"
              onClick={() => onNavigate(item.route)}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.985 }}
              transition={{ duration: 0.28, delay: idx * 0.04, ease: [0.16, 1, 0.3, 1] }}
              className={`group rounded-2xl p-3.5 sm:p-4 border text-left space-y-1.5 min-w-0 cursor-pointer sanya-card-interactive ${item.cardCls}`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[11px] sm:text-xs font-semibold text-slate-600 min-w-0 flex-1">
                  <MarqueeText text={item.title} />
                </span>
                <span
                  className={`w-6 h-6 sm:w-7 sm:h-7 rounded-lg flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:scale-105 ${item.iconWrap}`}
                >
                  <Icon className="w-3.5 h-3.5" />
                </span>
              </div>
              <div
                className={`text-base sm:text-xl font-extrabold font-mono tabular-nums ${item.valCls}`}
              >
                {loading ? '...' : item.value}
              </div>
              <div className={`text-[10px] sm:text-[11px] ${item.subCls}`}>
                <MarqueeText text={item.sub} />
              </div>
            </motion.button>
          );
        })}
      </div>

      {/* Portfolio Operational KPIs (Compact Interactive Strip) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3">
        {[
          {
            label: 'ผู้กู้ทั้งหมด',
            value: String(borrowersCount),
            sub: 'ทะเบียนผู้กู้ในระบบ',
            tone: 'text-[#062B59]',
            route: 'borrowers' as const,
          },
          {
            label: 'สัญญาทางการ',
            value: String(summary.totalContracts),
            sub: 'ไม่รวมฉบับร่าง',
            tone: 'text-[#062B59]',
            route: 'contracts' as const,
          },
          {
            label: 'กำลังผ่อนชำระ',
            value: String(summary.activeContractsCount),
            sub: 'มีผลบังคับใช้',
            tone: 'text-[#0866D8]',
            route: 'contracts' as const,
          },
          {
            label: 'รอลงนาม',
            value: String(summary.awaitingSignatureCount),
            sub: 'รอผู้กู้ / ผู้ให้กู้',
            tone: 'text-amber-700',
            route: 'contracts' as const,
          },
          {
            label: 'ใกล้ครบ / เกินกำหนด',
            value: `${summary.nearDueInstallmentsCount} / ${summary.overdueInstallmentsCount}`,
            sub: 'งวด 7 วัน · เกินกำหนด',
            tone: summary.overdueInstallmentsCount > 0 ? 'text-red-700' : 'text-slate-800',
            route: 'schedules' as const,
          },
          {
            label: 'รอตรวจสลิป',
            value: String(summary.pendingReviewPaymentsCount),
            sub: 'รายการชำระรออนุมัติ',
            tone: summary.pendingReviewPaymentsCount > 0 ? 'text-amber-700' : 'text-emerald-700',
            route: 'payments' as const,
          },
        ].map((card, idx) => (
          <motion.button
            key={card.label}
            type="button"
            onClick={() => onNavigate(card.route)}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.985 }}
            transition={{ duration: 0.25, delay: 0.08 + idx * 0.03, ease: [0.16, 1, 0.3, 1] }}
            className="bg-white hover:border-[#0866D8]/35 rounded-2xl p-3 sm:p-3.5 border border-slate-200 flex flex-col justify-between text-left min-w-0 cursor-pointer sanya-card-interactive"
          >
            <div className="text-[11px] font-semibold text-slate-500 min-w-0">
              <MarqueeText text={card.label} />
            </div>
            <div className={`text-xl sm:text-2xl font-extrabold font-mono tabular-nums mt-0.5 ${card.tone}`}>
              {loading ? '...' : card.value}
            </div>
            <div className="text-[10px] sm:text-[11px] text-slate-400 mt-0.5">
              <MarqueeText text={card.sub} />
            </div>
          </motion.button>
        ))}
      </div>

      {/* Animated Analytics Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Monthly Cashflow Animated Bar Chart */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.1 }}
          className="lg:col-span-7 bg-white rounded-3xl p-5 border border-slate-200 flex flex-col justify-between gap-4 min-w-0"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[#062B59]">
                <TrendingUp className="w-4 h-4 text-[#0866D8] shrink-0" />
                <h2 className="text-sm font-bold">กราฟกระแสเงินสดรายเดือน (6 เดือนล่าสุด)</h2>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                เปรียบเทียบยอดครบกำหนดตามแผน กับยอดรับจริง (เงินต้น + ดอกเบี้ย)
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-semibold text-slate-600 shrink-0">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-slate-300" />
                ครบกำหนด
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#0866D8]" />
                เงินต้นรับ
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" />
                ดอกเบี้ยรับ
              </span>
            </div>
          </div>

          {/* Interactive Selected Month Summary Strip */}
          {focusedMonth && (
            <div className="grid grid-cols-3 gap-2.5 p-3 rounded-2xl bg-[#F5F8FC] border border-slate-200 text-xs">
              <div>
                <div className="text-[11px] text-slate-500">เดือน {focusedMonth.label} · ครบกำหนด</div>
                <div className="font-mono font-bold text-[#062B59] tabular-nums mt-0.5">
                  {formatCurrencyTHB(focusedMonth.scheduledDue)} ฿
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">เงินต้นรับจริง</div>
                <div className="font-mono font-bold text-[#0866D8] tabular-nums mt-0.5">
                  {formatCurrencyTHB(focusedMonth.paidPrincipal)} ฿
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">ดอกเบี้ยรับจริง</div>
                <div className="font-mono font-bold text-emerald-700 tabular-nums mt-0.5">
                  {formatCurrencyTHB(focusedMonth.paidInterest)} ฿
                </div>
              </div>
            </div>
          )}

          {/* Animated Bars */}
          <div className="grid grid-cols-6 gap-2 sm:gap-4 items-end h-44 pt-2 px-1">
            {monthlyCashflow.months.map((m, idx) => {
              const dueH = Math.max(
                m.scheduledDue > 0 ? 8 : 2,
                Math.round((m.scheduledDue / monthlyCashflow.maxVal) * 100)
              );
              const totalPaidH = Math.max(
                m.paidTotal > 0 ? 8 : 2,
                Math.round((m.paidTotal / monthlyCashflow.maxVal) * 100)
              );
              const principalPctOfPaid =
                m.paidTotal > 0 ? Math.round((m.paidPrincipal / m.paidTotal) * 100) : 0;
              const interestPctOfPaid = m.paidTotal > 0 ? Math.max(0, 100 - principalPctOfPaid) : 0;
              const isSelected = activeMonthIdx === idx;

              return (
                <button
                  key={m.key}
                  type="button"
                  onMouseEnter={() => setActiveMonthIdx(idx)}
                  onClick={() => setActiveMonthIdx(idx)}
                  className={`h-full flex flex-col justify-end items-center gap-2 rounded-xl p-1.5 transition-colors cursor-pointer ${
                    isSelected ? 'bg-[#EAF4FF]/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="w-full flex-1 flex items-end justify-center gap-1.5">
                    {/* Scheduled Due Bar */}
                    <div className="w-3 sm:w-4 h-full flex items-end">
                      <motion.div
                        initial={{ height: 0 }}
                        animate={{ height: `${dueH}%` }}
                        transition={{ duration: 0.65, delay: idx * 0.06, ease: [0.16, 1, 0.3, 1] }}
                        className="w-full rounded-t-md bg-slate-300"
                      />
                    </div>
                    {/* Verified Paid Stacked Bar (Principal + Interest) */}
                    <div className="w-3 sm:w-4 h-full flex items-end">
                      <motion.div
                        initial={{ height: 0 }}
                        animate={{ height: `${totalPaidH}%` }}
                        transition={{
                          duration: 0.75,
                          delay: 0.08 + idx * 0.06,
                          ease: [0.16, 1, 0.3, 1],
                        }}
                        className="w-full rounded-t-md overflow-hidden flex flex-col justify-end bg-slate-200"
                      >
                        {m.paidTotal > 0 && (
                          <>
                            <div
                              style={{ height: `${interestPctOfPaid}%` }}
                              className="w-full bg-emerald-500"
                            />
                            <div
                              style={{ height: `${principalPctOfPaid}%` }}
                              className="w-full bg-[#0866D8]"
                            />
                          </>
                        )}
                      </motion.div>
                    </div>
                  </div>
                  <span
                    className={`text-[11px] font-semibold whitespace-nowrap ${
                      isSelected ? 'text-[#0866D8]' : 'text-slate-500'
                    }`}
                  >
                    {m.label}
                  </span>
                </button>
              );
            })}
          </div>
        </motion.div>

        {/* Portfolio Breakdown Animated Donut Chart */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.16 }}
          className="lg:col-span-5 bg-white rounded-3xl p-5 border border-slate-200 flex flex-col justify-between gap-4 min-w-0"
        >
          <div className="pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2 text-[#062B59]">
              <PieChart className="w-4 h-4 text-[#0866D8] shrink-0" />
              <h2 className="text-sm font-bold">สัดส่วนสถานะพอร์ตและอัตราเก็บคืน</h2>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
              วิเคราะห์ความสมบูรณ์ของสัญญากู้ยืมทั้งหมดในระบบแบบเรียลไทม์
            </p>
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center gap-5">
            {/* Animated SVG Ring */}
            <div className="relative w-36 h-36 shrink-0 flex items-center justify-center">
              <svg viewBox="0 0 136 136" className="w-full h-full -rotate-90">
                <circle
                  cx="68"
                  cy="68"
                  r={portfolioDonut.radius}
                  fill="none"
                  stroke="#EEF4FB"
                  strokeWidth="16"
                />
                {portfolioDonut.segments.map(
                  (seg, idx) =>
                    seg.count > 0 && (
                      <motion.circle
                        key={seg.label}
                        cx="68"
                        cy="68"
                        r={portfolioDonut.radius}
                        fill="none"
                        stroke={seg.color}
                        strokeWidth="16"
                        strokeLinecap="butt"
                        strokeDasharray={`${seg.arcLength} ${portfolioDonut.circumference}`}
                        initial={{ strokeDashoffset: portfolioDonut.circumference }}
                        animate={{ strokeDashoffset: seg.offset }}
                        transition={{
                          duration: 0.85,
                          delay: idx * 0.1,
                          ease: [0.16, 1, 0.3, 1],
                        }}
                      />
                    )
                )}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-xl font-extrabold font-mono text-[#062B59] tabular-nums">
                  {portfolioDonut.recoveryRate}%
                </span>
                <span className="text-[10px] font-semibold text-slate-500">เก็บเงินต้นคืน</span>
              </div>
            </div>

            {/* Legend */}
            <div className="flex-1 w-full space-y-2.5 text-xs">
              {portfolioDonut.segments.map((seg) => (
                <div key={seg.label} className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-slate-700 font-semibold min-w-0 flex-1">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: seg.color }}
                      />
                      <span className="min-w-0 flex-1">
                        <MarqueeText text={seg.label} />
                      </span>
                    </span>
                    <span className="font-mono font-bold text-[#062B59] tabular-nums shrink-0">
                      {seg.count} ({seg.percent}%)
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${seg.percent}%` }}
                      transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
                      className="h-full rounded-full"
                      style={{ backgroundColor: seg.color }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
            <span>สัญญาทางการทั้งหมดในพอร์ต</span>
            <span className="font-mono font-bold text-[#062B59] tabular-nums">
              {portfolioDonut.totalOfficial} สัญญา
            </span>
          </div>
        </motion.div>
      </div>

      {/* Quick Operations */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        {[
          {
            id: 'create' as const,
            label: 'สร้างสัญญากู้ยืม',
            desc: 'ออกสัญญาและคำเชิญ 6 หลักสำหรับผู้กู้',
            icon: FilePlus2,
            iconBg: 'bg-[#EAF4FF] text-[#0866D8]',
          },
          {
            id: 'payments' as const,
            label: 'ตรวจสลิปและรับชำระ',
            desc: `${summary.pendingReviewPaymentsCount} รายการรออนุมัติในคิว`,
            icon: Receipt,
            iconBg: 'bg-amber-50 text-amber-700',
          },
          {
            id: 'closure' as const,
            label: 'ปิดบัญชีล่วงหน้า',
            desc: 'คำนวณลดต้นลดดอกรายวันตามกฎหมาย',
            icon: CheckCircle2,
            iconBg: 'bg-emerald-50 text-emerald-700',
          },
          {
            id: 'reports' as const,
            label: 'รายงานทางการเงิน',
            desc: 'สรุปรายรับ-ค้างรับ & ส่งออกรายงาน CSV',
            icon: BarChart3,
            iconBg: 'bg-slate-100 text-[#062B59]',
          },
        ].map((op) => {
          const Icon = op.icon;
          return (
            <button
              key={op.id}
              type="button"
              onClick={() => onNavigate(op.id)}
              className="group bg-white hover:bg-[#F8FBFF] hover:border-[#0866D8]/40 border border-slate-200 rounded-2xl p-3.5 sm:p-4 text-left cursor-pointer space-y-2 min-w-0 sanya-card-interactive"
            >
              <div
                className={`w-8 h-8 rounded-xl flex items-center justify-center transition-transform duration-150 group-hover:scale-110 ${op.iconBg}`}
              >
                <Icon className="w-4 h-4" />
              </div>
              <div className="space-y-0.5 min-w-0">
                <div className="text-xs font-bold text-[#062B59]">
                  <MarqueeText text={op.label} />
                </div>
                <div className="text-[10px] sm:text-[11px] text-slate-500">
                  <MarqueeText text={op.desc} />
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Two-Column Recent Activity & Pending Payments */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white rounded-3xl p-5 border border-slate-200 space-y-3 min-w-0">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
            <div className="flex items-center gap-2 text-[#062B59]">
              <FileText className="w-4 h-4 text-[#0866D8]" />
              <h2 className="text-sm font-bold">รายการสัญญาล่าสุด</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('contracts')}
              className="text-xs font-semibold text-[#0866D8] hover:underline cursor-pointer whitespace-nowrap"
            >
              ดูทั้งหมด
            </button>
          </div>

          {recentContracts.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <p className="text-xs text-slate-500">ยังไม่มีสัญญากู้ยืมในระบบ</p>
              <button
                type="button"
                onClick={() => onNavigate('create')}
                className="inline-flex items-center gap-1.5 px-4 min-h-[40px] rounded-xl royal-btn text-xs font-bold cursor-pointer"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>สร้างสัญญาฉบับแรก</span>
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentContracts.map((c) => {
                const detailed = getDetailedContractStatus(c);
                const remainingP = Math.max(
                  0,
                  (c.principalAmount || 0) - (c.verifiedPaidPrincipal || 0)
                );
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onSelectContract(c.id)}
                    className="w-full py-3 px-2 rounded-xl hover:bg-[#F5F8FC] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="text-xs font-bold text-[#062B59]">
                        <MarqueeText
                          text={`${c.borrowerSnapshot.fullName || 'ไม่ระบุผู้กู้'} · ${
                            c.contractNumber
                          }`}
                        />
                      </div>
                      <div className="text-[11px] text-slate-500">
                        <MarqueeText
                          text={`${DETAILED_CONTRACT_STATUS_LABELS[detailed]} · ครบกำหนด ${formatThaiDate(
                            c.maturityDate
                          )}`}
                        />
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-mono font-bold text-[#062B59] tabular-nums">
                        {formatCurrencyTHB(c.principalAmount)} ฿
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                        ต้นคงเหลือ {formatCurrencyTHB(remainingP)} ฿
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white rounded-3xl p-5 border border-slate-200 space-y-3 min-w-0">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
            <div className="flex items-center gap-2 text-[#062B59]">
              <ShieldCheck className="w-4 h-4 text-[#0866D8]" />
              <h2 className="text-sm font-bold">รายการรอตรวจสอบ / เฝ้าระวัง</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('schedules')}
              className="text-xs font-semibold text-[#0866D8] hover:underline cursor-pointer whitespace-nowrap"
            >
              ตารางทั้งหมด
            </button>
          </div>

          {pendingPaymentsList.length === 0 ? (
            <div className="py-8 text-center space-y-2">
              <CheckCircle2 className="w-7 h-7 text-emerald-600 mx-auto" />
              <p className="text-xs text-slate-500">ไม่มีสลิปรอตรวจสอบในขณะนี้</p>
              {summary.overdueInstallmentsCount > 0 && (
                <div className="mt-3 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-center justify-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    มีงวดเกินกำหนด {summary.overdueInstallmentsCount} งวด (รวม{' '}
                    {formatCurrencyTHB(summary.overduePrincipalExposure)} ฿)
                  </span>
                </div>
              )}
              {summary.totalContracts === 0 && (
                <div className="mt-2 flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
                  <AlertCircle className="w-3.5 h-3.5" />
                  <span>พร้อมสร้างสัญญาใหม่ได้ทันที</span>
                </div>
              )}
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {pendingPaymentsList.map(({ payment, contract }) => (
                <button
                  key={payment.id}
                  type="button"
                  onClick={() => onNavigate('payments')}
                  className="w-full py-3 px-2 rounded-xl hover:bg-[#F5F8FC] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="text-xs font-bold text-[#062B59]">
                      <MarqueeText
                        text={`${contract.borrowerSnapshot.fullName} · งวดที่ ${payment.installmentNumber}`}
                      />
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      <MarqueeText
                        text={`${contract.contractNumber} · โอนวันที่ ${formatThaiDate(
                          payment.paymentDate
                        )}`}
                      />
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs font-mono font-bold text-amber-700 tabular-nums">
                      {formatCurrencyTHB(payment.amount)} ฿
                    </div>
                    <div className="text-[11px] font-semibold text-amber-600">รอตรวจสอบ</div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
