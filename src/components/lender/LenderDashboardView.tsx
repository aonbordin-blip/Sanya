import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock,
  FileCheck2,
  FilePlus2,
  FileText,
  PenTool,
  Phone,
  PieChart,
  PlusCircle,
  Receipt,
  ShieldCheck,
  Trash2,
  TrendingUp,
  UserCircle2,
  Users,
  Wallet,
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
  AppNotification,
  BorrowerRegistryRecord,
  LoanContract,
  LoanInstallment,
  LoanPayment,
  LoanRequest,
} from '../../types/loan';
import { MarqueeText } from '../MarqueeText';
import { BrandHeroShieldCard } from '../RoyalWaveBanner';
import { SystemWipeModal } from './SystemWipeModal';

interface LenderDashboardViewProps {
  lenderUid: string;
  lenderName: string;
  photoURL?: string | null;
  contracts: LoanContract[];
  borrowersCount: number;
  pendingRequestsCount?: number;
  loanRequests?: LoanRequest[];
  borrowers: BorrowerRegistryRecord[];
  installmentsMap: Record<string, LoanInstallment[]>;
  paymentsMap: Record<string, LoanPayment[]>;
  notifications?: AppNotification[];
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
      | 'notifications'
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
  photoURL,
  contracts,
  borrowersCount,
  pendingRequestsCount = 0,
  installmentsMap,
  paymentsMap,
  notifications = [],
  loading,
  onNavigate,
  onSelectContract,
}) => {
  const [wipeOpen, setWipeOpen] = useState(false);
  const [wipeBanner, setWipeBanner] = useState<string | null>(null);
  const [activeMonthIdx, setActiveMonthIdx] = useState<number>(5);

  const summary = useMemo(
    () => computeFinancialPortfolioSummary(contracts, installmentsMap, paymentsMap),
    [contracts, installmentsMap, paymentsMap]
  );

  const activeRemainingInterest = useMemo(() => {
    return round2(
      contracts
        .filter((c) => c.status === 'active')
        .reduce(
          (sum, c) =>
            sum + Math.max(0, (Number(c.totalInterest) || 0) - (Number(c.verifiedPaidInterest) || 0)),
          0
        )
    );
  }, [contracts]);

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
    return recentContracts.slice(0, 4).map((c) => ({
      id: c.id,
      type: 'lender_signed' as const,
      title: `สัญญา ${c.contractNumber}`,
      subtitle: `${c.borrowerSnapshot.fullName || 'ผู้กู้'} · ${
        DETAILED_CONTRACT_STATUS_LABELS[getDetailedContractStatus(c)]
      }`,
      dateLabel: formatThaiDate(c.contractDate),
      contractId: c.id,
    }));
  }, [notifications, recentContracts]);

  const focusedMonth = monthlyCashflow.months[activeMonthIdx] || monthlyCashflow.months[5];

  return (
    <div className="space-y-4 sm:space-y-5">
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

      {/* Profile Greeting Row matching Mockup Screen 1 */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1"
      >
        <div className="flex items-center gap-3.5 min-w-0 flex-1">
          <div className="w-14 h-14 rounded-full p-0.5 bg-gradient-to-br from-[#0866D8] to-[#F5C758] shadow-md shrink-0">
            {photoURL ? (
              <img
                src={photoURL}
                alt={lenderName}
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
              <MarqueeText text={`คุณ ${lenderName}`} />
            </h1>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#DCEEFF] text-[#0866D8] text-[11px] font-bold">
              ผู้ให้กู้
            </span>
          </div>
        </div>

        {/* Clean Utility Strip */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {pendingRequestsCount > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('requests')}
              className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-full bg-[#E8B94F]/20 hover:bg-[#E8B94F]/35 text-[#062B59] text-xs font-bold cursor-pointer transition-colors"
            >
              <ClipboardList className="w-3.5 h-3.5 text-[#0866D8]" />
              <span>คำขอกู้ ({pendingRequestsCount})</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('borrowers')}
            className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-full glass-btn-ghost text-[#062B59] text-xs font-bold cursor-pointer"
          >
            <Users className="w-3.5 h-3.5 text-[#0866D8]" />
            <span>ผู้กู้ ({borrowersCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setWipeOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-full bg-red-50/85 hover:bg-red-100/90 backdrop-blur-md border border-red-200/80 text-red-700 text-xs font-bold cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>ล้างข้อมูล</span>
          </button>
        </div>
      </motion.div>

      {/* Hero Shield Card matching Mockup Screen 1 */}
      <BrandHeroShieldCard
        title={'จัดการสัญญากู้ยืม\nอย่างมั่นใจ ปลอดภัย'}
        subtitle="ติดตามสถานะผู้กู้ สัญญาดิจิทัล SHA-256 และตารางรับชำระเงินครบวงจรแบบเรียลไทม์"
      />

      {/* 4-Tile Compact Icon KPI Strip matching Mockup Screen 1 */}
      <div className="grid grid-cols-4 gap-2 sm:gap-3.5">
        {[
          {
            label: 'ผู้กู้ทั้งหมด',
            value: `${borrowersCount} คน`,
            icon: Users,
            iconBg: 'bg-[#0866D8] text-white',
            route: 'borrowers' as const,
          },
          {
            label: 'สัญญาทั้งหมด',
            value: `${summary.totalContracts} สัญญา`,
            icon: FileText,
            iconBg: 'bg-[#1D74E8] text-white',
            route: 'contracts' as const,
          },
          {
            label: 'กำลังดำเนินการ',
            value: `${summary.activeContractsCount} สัญญา`,
            icon: Wallet,
            iconBg: 'bg-[#0EA5E9] text-white',
            route: 'schedules' as const,
          },
          {
            label: 'ใกล้ครบกำหนด',
            value: `${summary.nearDueInstallmentsCount} สัญญา`,
            icon: Clock,
            iconBg: 'bg-[#F59E0B] text-white',
            route: 'schedules' as const,
          },
        ].map((tile, idx) => {
          const Icon = tile.icon;
          return (
            <motion.button
              key={tile.label}
              type="button"
              onClick={() => onNavigate(tile.route)}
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
              <div className="text-xs sm:text-sm font-extrabold text-[#062B59] tabular-nums whitespace-nowrap">
                {loading ? '...' : tile.value}
              </div>
            </motion.button>
          );
        })}
      </div>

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
            onClick={() => onNavigate('reports')}
            className="inline-flex items-center gap-0.5 text-xs font-bold text-[#0866D8] hover:underline cursor-pointer whitespace-nowrap"
          >
            <span>ดูรายละเอียด</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 divide-x divide-slate-100 pt-1">
          <div className="pr-2 sm:pr-4 text-center space-y-1 min-w-0">
            <div className="text-[10px] sm:text-xs text-slate-500 font-medium truncate">
              ยอดเงินต้นที่ปล่อยกู้
            </div>
            <div className="text-sm sm:text-xl font-extrabold text-[#062B59] font-mono tabular-nums truncate">
              {loading ? '...' : formatCurrencyTHB(summary.disbursedPrincipalTotal)}
            </div>
            <div className="text-[10px] sm:text-xs text-slate-500">บาท</div>
          </div>

          <div className="px-2 sm:px-4 text-center space-y-1 min-w-0">
            <div className="text-[10px] sm:text-xs text-slate-500 font-medium truncate">
              ยอดคงเหลือ
            </div>
            <div className="text-sm sm:text-xl font-extrabold text-[#0866D8] font-mono tabular-nums truncate">
              {loading ? '...' : formatCurrencyTHB(summary.activeRemainingPrincipal)}
            </div>
            <div className="text-[10px] sm:text-xs text-slate-500">บาท</div>
          </div>

          <div className="pl-2 sm:pl-4 text-center space-y-1 min-w-0">
            <div className="text-[10px] sm:text-xs text-slate-500 font-medium truncate">
              ได้รับชำระแล้ว
            </div>
            <div className="text-sm sm:text-xl font-extrabold text-emerald-700 font-mono tabular-nums truncate">
              {loading ? '...' : formatCurrencyTHB(summary.verifiedPaidTotal)}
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
              {loading ? '...' : formatCurrencyTHB(summary.scheduledInterestTotal)}
            </div>
            <div className="text-[10px] sm:text-xs text-slate-500">บาท</div>
          </div>

          <div className="px-2 sm:px-4 text-center space-y-1 min-w-0">
            <div className="text-[10px] sm:text-xs text-slate-500 font-medium truncate">
              ดอกเบี้ยคงเหลือ
            </div>
            <div className="text-sm sm:text-lg font-extrabold text-amber-600 font-mono tabular-nums truncate">
              {loading ? '...' : formatCurrencyTHB(activeRemainingInterest)}
            </div>
            <div className="text-[10px] sm:text-xs text-slate-500">บาท</div>
          </div>

          <div className="pl-2 sm:pl-4 text-center space-y-1 min-w-0">
            <div className="text-[10px] sm:text-xs text-slate-500 font-medium truncate">
              ดอกเบี้ยที่ได้รับแล้ว
            </div>
            <div className="text-sm sm:text-lg font-extrabold text-emerald-700 font-mono tabular-nums truncate">
              {loading ? '...' : formatCurrencyTHB(summary.verifiedPaidInterest)}
            </div>
            <div className="text-[10px] sm:text-xs text-slate-500">บาท</div>
          </div>
        </div>
      </motion.section>

      {/* Primary Pill CTA matching Mockup Screen 1 */}
      <button
        type="button"
        onClick={() => onNavigate('create')}
        className="w-full min-h-[52px] rounded-full royal-btn text-sm sm:text-base font-extrabold flex items-center justify-center gap-2 shadow-[0_14px_30px_-10px_rgba(8,102,216,0.55)] cursor-pointer transition-transform active:scale-[0.985]"
      >
        <PlusCircle className="w-5 h-5 shrink-0" />
        <span>สร้างสัญญาใหม่</span>
      </button>

      {/* Pending Requests / Slips Inline Alerts (Compact) */}
      {(pendingRequestsCount > 0 || summary.pendingReviewPaymentsCount > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {pendingRequestsCount > 0 && (
            <div className="bg-[#EAF4FF] border border-[#0866D8]/25 rounded-2xl p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <ClipboardList className="w-5 h-5 text-[#0866D8] shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-[#062B59]">
                    คำขอกู้ใหม่รอพิจารณา {pendingRequestsCount} รายการ
                  </div>
                  <div className="text-[11px] text-slate-600 truncate">
                    ตรวจสอบเอกสาร KYC และอนุมัติสร้างสัญญา
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('requests')}
                className="px-3.5 min-h-[36px] rounded-full royal-btn text-[11px] font-bold whitespace-nowrap cursor-pointer shrink-0"
              >
                พิจารณา
              </button>
            </div>
          )}

          {summary.pendingReviewPaymentsCount > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Clock className="w-5 h-5 text-amber-700 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-amber-900">
                    สลิปชำระเงินรอตรวจ {summary.pendingReviewPaymentsCount} รายการ
                  </div>
                  <div className="text-[11px] text-amber-800 font-mono tabular-nums truncate">
                    รวม {formatCurrencyTHB(summary.pendingReviewAmount)} บาท
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('payments')}
                className="px-3.5 min-h-[36px] rounded-full bg-amber-700 hover:bg-amber-800 text-white text-[11px] font-bold whitespace-nowrap cursor-pointer shrink-0"
              >
                ตรวจสลิป
              </button>
            </div>
          )}
        </div>
      )}

      {/* Recent Activity Card */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.32, delay: 0.12 }}
        className="glass-card rounded-3xl p-4 sm:p-5 space-y-3"
      >
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
          <h2 className="text-sm sm:text-base font-extrabold text-[#062B59]">กิจกรรมล่าสุด</h2>
          <button
            type="button"
            onClick={() => onNavigate('notifications')}
            className="inline-flex items-center gap-0.5 text-xs font-bold text-[#0866D8] hover:underline cursor-pointer whitespace-nowrap"
          >
            <span>ดูทั้งหมด</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {recentActivities.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500">
            ยังไม่มีความเคลื่อนไหวของสัญญาในระบบ
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {recentActivities.map((act) => {
              const isApprovedOrPaid =
                act.type === 'payment_submitted' ||
                act.type === 'payment_reviewed' ||
                act.type === 'disbursement_transferred' ||
                act.type === 'contract_closed';
              return (
                <button
                  key={act.id}
                  type="button"
                  onClick={() =>
                    act.contractId ? onSelectContract(act.contractId) : onNavigate('notifications')
                  }
                  className="w-full py-2.5 px-1.5 rounded-xl hover:bg-[#F4F7FC] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                        isApprovedOrPaid
                          ? 'bg-emerald-50 text-emerald-600'
                          : 'bg-[#EAF4FF] text-[#0866D8]'
                      }`}
                    >
                      {isApprovedOrPaid ? (
                        <CheckCircle2 className="w-4 h-4" />
                      ) : (
                        <PenTool className="w-4 h-4" />
                      )}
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
              );
            })}
          </div>
        )}
      </motion.section>

      {/* Animated Analytics Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Monthly Cashflow Animated Bar Chart */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.1 }}
          className="lg:col-span-7 glass-card rounded-3xl p-5 flex flex-col justify-between gap-4 min-w-0"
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
            <div className="rounded-2xl bg-[#F5F8FC] border border-slate-200/80 p-3.5 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200/70">
                <span className="text-[11px] font-bold text-[#062B59]">
                  สรุปเดือน {focusedMonth.label}
                </span>
                <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                  รับรวม {formatCurrencyTHB(focusedMonth.paidTotal)} ฿
                </span>
              </div>
              <div className="grid grid-cols-3 divide-x divide-slate-200/80">
                <div className="pr-2 min-w-0">
                  <div className="text-[11px] text-slate-500 font-medium whitespace-nowrap truncate">
                    ครบกำหนด
                  </div>
                  <div className="font-mono font-bold text-[#062B59] tabular-nums mt-0.5 text-xs sm:text-sm truncate">
                    {formatCurrencyTHB(focusedMonth.scheduledDue)} ฿
                  </div>
                </div>
                <div className="px-2 min-w-0">
                  <div className="text-[11px] text-slate-500 font-medium whitespace-nowrap truncate">
                    เงินต้นรับจริง
                  </div>
                  <div className="font-mono font-bold text-[#0866D8] tabular-nums mt-0.5 text-xs sm:text-sm truncate">
                    {formatCurrencyTHB(focusedMonth.paidPrincipal)} ฿
                  </div>
                </div>
                <div className="pl-2 min-w-0">
                  <div className="text-[11px] text-slate-500 font-medium whitespace-nowrap truncate">
                    ดอกเบี้ยรับจริง
                  </div>
                  <div className="font-mono font-bold text-emerald-700 tabular-nums mt-0.5 text-xs sm:text-sm truncate">
                    {formatCurrencyTHB(focusedMonth.paidInterest)} ฿
                  </div>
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
          className="lg:col-span-5 glass-card rounded-3xl p-5 flex flex-col justify-between gap-4 min-w-0"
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
              className="group glass-card hover:border-[#0866D8]/40 rounded-2xl p-3.5 sm:p-4 text-left cursor-pointer space-y-2 min-w-0 sanya-card-interactive"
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
        <div className="lg:col-span-7 glass-card rounded-3xl p-5 space-y-3 min-w-0">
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

        <div className="lg:col-span-5 glass-card rounded-3xl p-5 space-y-3 min-w-0">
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
