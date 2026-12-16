import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Clock,
  FilePlus2,
  FileText,
  Landmark,
  Receipt,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  computeFinancialPortfolioSummary,
  DETAILED_CONTRACT_STATUS_LABELS,
  formatCurrencyTHB,
  formatThaiDate,
  getDetailedContractStatus,
} from '../../lib/thaiLegal';
import type {
  BorrowerRegistryRecord,
  LoanContract,
  LoanInstallment,
  LoanPayment,
} from '../../types/loan';

interface LenderDashboardViewProps {
  lenderName: string;
  contracts: LoanContract[];
  borrowersCount: number;
  borrowers: BorrowerRegistryRecord[];
  installmentsMap: Record<string, LoanInstallment[]>;
  paymentsMap: Record<string, LoanPayment[]>;
  loading: boolean;
  onNavigate: (
    route:
      | 'borrowers'
      | 'create'
      | 'contracts'
      | 'payments'
      | 'schedules'
      | 'closure'
      | 'reports'
  ) => void;
  onSelectContract: (contractId: string) => void;
}

export const LenderDashboardView: React.FC<LenderDashboardViewProps> = ({
  lenderName,
  contracts,
  borrowersCount,
  installmentsMap,
  paymentsMap,
  loading,
  onNavigate,
  onSelectContract,
}) => {
  const summary = useMemo(
    () => computeFinancialPortfolioSummary(contracts, installmentsMap, paymentsMap),
    [contracts, installmentsMap, paymentsMap]
  );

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

  return (
    <div className="space-y-6">
      {/* Executive Header */}
      <div className="royal-wave-header rounded-3xl p-5 sm:p-7 text-white flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#E8B94F]">
            <Landmark className="w-4 h-4 shrink-0" />
            <span>พอร์ตบริหารสัญญากู้ยืมส่วนบุคคล · ผู้ให้กู้หลัก</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight truncate">
            สวัสดีคุณ {lenderName}
          </h1>
          <p className="text-xs sm:text-sm text-sky-100 leading-relaxed">
            ภาพรวมลูกหนี้ สัญญากู้ยืม เงินต้นคงเหลือ ดอกเบี้ยรับจริง และคิวตรวจรับหลักฐานการชำระเงินจากฐานข้อมูลจริง
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('create')}
            className="inline-flex items-center justify-center gap-2 px-4 min-h-[44px] rounded-2xl bg-[#E8B94F] hover:bg-[#dca93a] text-[#062B59] text-xs font-bold whitespace-nowrap cursor-pointer shadow-sm"
          >
            <FilePlus2 className="w-4 h-4" />
            <span>สร้างสัญญาใหม่</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('borrowers')}
            className="inline-flex items-center justify-center gap-2 px-4 min-h-[44px] rounded-2xl bg-white/15 hover:bg-white/25 text-white border border-white/20 text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            <Users className="w-4 h-4" />
            <span>จัดการผู้กู้ ({borrowersCount})</span>
          </button>
        </div>
      </div>

      {/* Pending Verification Alert Banner */}
      {summary.pendingReviewPaymentsCount > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <Clock className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="text-sm font-bold text-amber-900">
                มีสลิปแจ้งชำระเงินรอผู้ให้กู้ตรวจสอบ {summary.pendingReviewPaymentsCount} รายการ
              </div>
              <p className="text-xs text-amber-800">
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
            className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>ไปที่คิวตรวจสลิป</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Portfolio Operational KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          {
            label: 'ผู้กู้ทั้งหมด',
            value: String(borrowersCount),
            sub: 'ทะเบียนผู้กู้ในระบบ',
            tone: 'text-[#062B59]',
          },
          {
            label: 'สัญญาทางการ',
            value: String(summary.totalContracts),
            sub: 'ไม่รวมฉบับร่าง',
            tone: 'text-[#062B59]',
          },
          {
            label: 'กำลังผ่อนชำระ',
            value: String(summary.activeContractsCount),
            sub: 'มีผลบังคับใช้',
            tone: 'text-[#0866D8]',
          },
          {
            label: 'รอลงนาม',
            value: String(summary.awaitingSignatureCount),
            sub: 'รอผู้กู้ / ผู้ให้กู้',
            tone: 'text-amber-700',
          },
          {
            label: 'ใกล้ครบกำหนด / เกินกำหนด',
            value: `${summary.nearDueInstallmentsCount} / ${summary.overdueInstallmentsCount}`,
            sub: 'งวดภายใน 7 วัน · เกินกำหนด',
            tone: summary.overdueInstallmentsCount > 0 ? 'text-red-700' : 'text-slate-800',
          },
          {
            label: 'รอตรวจสลิป',
            value: String(summary.pendingReviewPaymentsCount),
            sub: 'รายการชำระรออนุมัติ',
            tone: summary.pendingReviewPaymentsCount > 0 ? 'text-amber-700' : 'text-emerald-700',
          },
        ].map((card) => (
          <div
            key={card.label}
            className="bg-white rounded-2xl p-4 border border-slate-200 flex flex-col justify-between"
          >
            <div className="text-[11px] font-semibold text-slate-500">{card.label}</div>
            <div className={`text-2xl font-extrabold font-mono tabular-nums mt-1 ${card.tone}`}>
              {loading ? '...' : card.value}
            </div>
            <div className="text-[11px] text-slate-400 mt-1 truncate">{card.sub}</div>
          </div>
        ))}
      </div>

      {/* Separated Financial Ledger Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-2xl p-5 border border-slate-200 space-y-1">
          <div className="text-xs font-semibold text-slate-500">ยอดปล่อยกู้เงินต้นสะสม</div>
          <div className="text-xl sm:text-2xl font-extrabold font-mono tabular-nums text-[#062B59]">
            {formatCurrencyTHB(summary.disbursedPrincipalTotal)} ฿
          </div>
          <div className="text-[11px] text-slate-500">
            เฉพาะสัญญาที่มีผลบังคับใช้และปิดบัญชีแล้ว
          </div>
        </div>

        <div className="bg-[#EAF4FF] rounded-2xl p-5 border border-[#0866D8]/25 space-y-1">
          <div className="text-xs font-semibold text-[#062B59]">เงินต้นคงเหลือทั้งพอร์ต</div>
          <div className="text-xl sm:text-2xl font-extrabold font-mono tabular-nums text-[#0866D8]">
            {formatCurrencyTHB(summary.activeRemainingPrincipal)} ฿
          </div>
          <div className="text-[11px] text-[#062B59]/75">
            คำนวณจากเงินต้นสัญญา Active หักเงินต้นที่รับชำระแล้ว
          </div>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200 space-y-1">
          <div className="text-xs font-semibold text-slate-500">ยอดรับชำระยืนยันแล้วรวม</div>
          <div className="text-xl sm:text-2xl font-extrabold font-mono tabular-nums text-emerald-700">
            {formatCurrencyTHB(summary.verifiedPaidTotal)} ฿
          </div>
          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
            เงินต้น {formatCurrencyTHB(summary.verifiedPaidPrincipal)} ฿ · ดอกเบี้ย{' '}
            {formatCurrencyTHB(summary.verifiedPaidInterest)} ฿
          </div>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200 space-y-1">
          <div className="text-xs font-semibold text-slate-500">ดอกเบี้ยรับจริงสะสม</div>
          <div className="text-xl sm:text-2xl font-extrabold font-mono tabular-nums text-[#062B59]">
            {formatCurrencyTHB(summary.verifiedPaidInterest)} ฿
          </div>
          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
            จากดอกเบี้ยตามสัญญาทั้งหมด {formatCurrencyTHB(summary.scheduledInterestTotal)} ฿
          </div>
        </div>
      </div>

      {/* Quick Operations */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          {
            id: 'create' as const,
            label: 'สร้างสัญญากู้ยืม',
            desc: 'ออกสัญญาและคำเชิญ 6 หลัก',
            icon: FilePlus2,
          },
          {
            id: 'payments' as const,
            label: 'ตรวจสลิปและรับชำระ',
            desc: `${summary.pendingReviewPaymentsCount} รายการรออนุมัติ`,
            icon: Receipt,
          },
          {
            id: 'closure' as const,
            label: 'ปิดบัญชีล่วงหน้า',
            desc: 'คำนวณลดต้นลดดอกรายวัน',
            icon: CheckCircle2,
          },
          {
            id: 'reports' as const,
            label: 'รายงานทางการเงิน',
            desc: 'สรุปรายรับ-ค้างรับ & ส่งออก CSV',
            icon: BarChart3,
          },
        ].map((op) => {
          const Icon = op.icon;
          return (
            <button
              key={op.id}
              type="button"
              onClick={() => onNavigate(op.id)}
              className="bg-white hover:bg-[#F5F8FC] border border-slate-200 rounded-2xl p-4 text-left transition-colors cursor-pointer space-y-1.5 min-h-[84px]"
            >
              <Icon className="w-5 h-5 text-[#0866D8]" />
              <div className="text-xs font-bold text-[#062B59]">{op.label}</div>
              <div className="text-[11px] text-slate-500 truncate">{op.desc}</div>
            </button>
          );
        })}
      </div>

      {/* Two-Column Recent Activity & Pending Payments */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white rounded-3xl p-5 border border-slate-200 space-y-3">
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
                const remainingP = Math.max(0, (c.principalAmount || 0) - (c.verifiedPaidPrincipal || 0));
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onSelectContract(c.id)}
                    className="w-full py-3 px-2 rounded-xl hover:bg-[#F5F8FC] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-xs font-bold text-[#062B59] truncate">
                        {c.borrowerSnapshot.fullName || 'ไม่ระบุผู้กู้'} ·{' '}
                        <span className="font-mono text-[#0866D8]">{c.contractNumber}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {DETAILED_CONTRACT_STATUS_LABELS[detailed]} · ครบกำหนด{' '}
                        {formatThaiDate(c.maturityDate)}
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

        <div className="lg:col-span-5 bg-white rounded-3xl p-5 border border-slate-200 space-y-3">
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
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-xs font-bold text-[#062B59] truncate">
                      {contract.borrowerSnapshot.fullName} · งวดที่ {payment.installmentNumber}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono truncate">
                      {contract.contractNumber} · โอนวันที่ {formatThaiDate(payment.paymentDate)}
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
