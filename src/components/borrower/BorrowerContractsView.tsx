import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  ChevronRight,
  Download,
  FileText,
  KeyRound,
  Search,
  Upload,
  User,
} from 'lucide-react';
import { downloadContractPdf } from '../../lib/pdfClient';
import {
  calculateContractCollectionFees,
  CONTRACT_STATUS_LABELS,
  DETAILED_CONTRACT_STATUS_LABELS,
  formatCurrencyTHB,
  formatThaiDate,
  getDetailedContractStatus,
  OVERDUE_ALERT_THRESHOLD_DAYS,
} from '../../lib/thaiLegal';
import type { LoanContract, LoanInstallment } from '../../types/loan';
import { MarqueeText } from '../MarqueeText';

interface BorrowerContractsViewProps {
  uid: string;
  contracts: LoanContract[];
  installmentsMap: Record<string, LoanInstallment[]>;
  loading: boolean;
  onOpenContract: (contractId: string) => void;
  onGoSchedule: (contractId?: string) => void;
  onGoSubmitPayment: (contractId: string, installmentId?: string) => void;
  onOpenInviteToken: (rawInput: string) => void;
}

export const BorrowerContractsView: React.FC<BorrowerContractsViewProps> = ({
  uid,
  contracts,
  installmentsMap,
  loading,
  onOpenContract,
  onGoSchedule,
  onGoSubmitPayment,
  onOpenInviteToken,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'pending' | 'completed'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [inviteTokenInput, setInviteTokenInput] = useState('');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const ownContracts = useMemo(
    () => contracts.filter((c) => c.borrowerId === uid),
    [contracts, uid]
  );

  const filteredContracts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ownContracts.filter((c) => {
      if (statusFilter === 'active' && c.status !== 'active') return false;
      if (
        statusFilter === 'pending' &&
        c.status !== 'pending_borrower' &&
        c.status !== 'pending_lender'
      ) {
        return false;
      }
      if (statusFilter === 'completed' && c.status !== 'completed') return false;

      if (!q) return true;
      return (
        c.contractNumber.toLowerCase().includes(q) ||
        (c.lenderSnapshot?.fullName || '').toLowerCase().includes(q)
      );
    });
  }, [ownContracts, statusFilter, searchQuery]);

  const handleDownloadPdf = async (contract: LoanContract) => {
    setDownloadingId(contract.id);
    setPdfError(null);
    try {
      await downloadContractPdf({
        contract,
        installments: installmentsMap[contract.id] || [],
        verifyUrl: `${window.location.origin}/?contract=${contract.id}`,
      });
    } catch (err: any) {
      setPdfError(err?.message || 'ไม่สามารถดาวน์โหลดไฟล์ PDF สัญญาได้');
    } finally {
      setDownloadingId(null);
    }
  };

  const filterCounts = useMemo(() => {
    return {
      all: ownContracts.length,
      active: ownContracts.filter((c) => c.status === 'active').length,
      pending: ownContracts.filter(
        (c) => c.status === 'pending_borrower' || c.status === 'pending_lender'
      ).length,
      completed: ownContracts.filter((c) => c.status === 'completed').length,
    };
  }, [ownContracts]);

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-[#062B59] tracking-tight">
            รายการสัญญาทั้งหมด
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            สัญญากู้ยืมทั้งหมดที่ผูกกับบัญชีผู้กู้ของคุณ ({ownContracts.length} สัญญา)
          </p>
        </div>
      </div>

      {/* Invite claim bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!inviteTokenInput.trim()) return;
          onOpenInviteToken(inviteTokenInput.trim());
          setInviteTokenInput('');
        }}
        className="bg-white rounded-3xl border border-slate-200/80 p-3.5 shadow-[0_6px_20px_-10px_rgba(6,43,89,0.08)] flex flex-col sm:flex-row gap-2.5"
      >
        <div className="flex items-center gap-2 text-xs font-bold text-[#062B59] shrink-0 px-1">
          <KeyRound className="w-4 h-4 text-[#0866D8]" />
          <span>ยืนยันคำเชิญใหม่</span>
        </div>
        <input
          type="text"
          value={inviteTokenInput}
          onChange={(e) => setInviteTokenInput(e.target.value)}
          placeholder="วางลิงก์หรือรหัสคำเชิญจากผู้ให้กู้"
          className="flex-1 min-h-[42px] px-4 rounded-full border border-slate-200 bg-[#F4F7FC] text-xs text-[#062B59] focus:outline-none focus:border-[#0866D8] focus:bg-white"
        />
        <button
          type="submit"
          disabled={!inviteTokenInput.trim()}
          className="min-h-[42px] px-5 bg-[#062B59] hover:bg-[#083874] disabled:opacity-50 text-white rounded-full text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
        >
          ยืนยันคำเชิญ
        </button>
      </form>

      {/* Pill Filter Tabs & Search matching Mockup Screen 2 */}
      <div className="space-y-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {(
            [
              { id: 'all', label: 'ทั้งหมด', count: filterCounts.all },
              { id: 'pending', label: 'รอลงนาม', count: filterCounts.pending },
              { id: 'active', label: 'กำลังชำระ', count: filterCounts.active },
              { id: 'completed', label: 'ชำระครบแล้ว', count: filterCounts.completed },
            ] as const
          ).map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`min-h-[40px] px-4 rounded-full text-xs font-bold whitespace-nowrap inline-flex items-center gap-2 transition-all cursor-pointer shrink-0 ${
                  active
                    ? 'bg-[#0866D8] text-white shadow-[0_8px_18px_-6px_rgba(8,102,216,0.5)]'
                    : 'bg-white text-slate-600 border border-slate-200/80 hover:border-[#0866D8]/40'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-mono tabular-nums ${
                    active ? 'bg-white/25 text-white' : 'bg-[#EEF4FB] text-[#062B59]'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ค้นหาสัญญา เลขที่สัญญา หรือชื่อผู้ให้กู้..."
            className="w-full min-h-[44px] pl-11 pr-4 rounded-full bg-white border border-slate-200/80 shadow-xs text-xs sm:text-sm text-[#062B59] focus:outline-none focus:border-[#0866D8]"
          />
        </div>
      </div>

      {pdfError && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
          {pdfError}
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center text-xs text-slate-500">
          กำลังโหลดรายการสัญญาของคุณ...
        </div>
      ) : filteredContracts.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center space-y-2">
          <FileText className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-[#062B59]">ไม่พบสัญญาที่ตรงตามเงื่อนไข</p>
          <p className="text-xs text-slate-500">
            ลองเปลี่ยนตัวกรองสถานะ หรือยืนยันลิงก์คำเชิญจากผู้ให้กู้ด้านบน
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredContracts.map((contract) => {
            const detailed = getDetailedContractStatus(contract);
            const statusText =
              DETAILED_CONTRACT_STATUS_LABELS[detailed] ||
              CONTRACT_STATUS_LABELS[contract.status] ||
              contract.status;
            const insts = installmentsMap[contract.id] || [];
            const nextUnpaid = insts.find(
              (i) => i.status === 'unpaid' || i.status === 'partial' || i.status === 'overdue'
            );
            const remPrincipal = Math.max(
              0,
              (Number(contract.principalAmount) || 0) -
                (Number(contract.verifiedPaidPrincipal) || 0)
            );
            const totalRepayable = Number(contract.totalRepayable) || 0;
            const paidTotal = Number(contract.verifiedPaidTotal) || 0;
            const pct =
              totalRepayable > 0 ? Math.min(100, Math.round((paidTotal / totalRepayable) * 100)) : 0;

            const isCompleted = contract.status === 'completed';
            const feeSummary = calculateContractCollectionFees(contract, insts);
            const isOverdue = feeSummary.overdueInstallmentCount > 0 || nextUnpaid?.status === 'overdue';
            const isPending =
              contract.status === 'pending_borrower' || contract.status === 'pending_lender';

            const iconWrapCls = isOverdue
              ? 'bg-red-50 text-red-600'
              : isCompleted
                ? 'bg-emerald-50 text-emerald-600'
                : 'bg-[#DCEEFF] text-[#0866D8]';

            const statusBadgeCls = isCompleted
              ? 'bg-emerald-50 text-emerald-700'
              : isOverdue
                ? 'bg-red-50 text-red-700'
                : isPending
                  ? 'bg-slate-100 text-slate-600'
                  : 'bg-[#DCEEFF] text-[#0866D8]';

            return (
              <article
                key={contract.id}
                className="bg-white rounded-3xl border border-slate-200/80 shadow-[0_8px_22px_-12px_rgba(6,43,89,0.12)] hover:border-[#0866D8]/40 p-4 sm:p-5 space-y-3.5 transition-all"
              >
                <div
                  onClick={() => onOpenContract(contract.id)}
                  className="flex items-start justify-between gap-3 cursor-pointer"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div
                      className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${iconWrapCls}`}
                    >
                      <FileText className="w-6 h-6" />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="text-sm font-extrabold text-[#062B59] tracking-tight">
                        <MarqueeText text={`สัญญาเลขที่ ${contract.contractNumber}`} />
                      </div>
                      <div className="text-xs text-slate-600 flex items-center gap-1.5 min-w-0">
                        <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="min-w-0 flex-1">
                          <MarqueeText text={contract.lenderSnapshot?.fullName || 'ผู้ให้กู้'} />
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>
                          {nextUnpaid
                            ? `ครบกำหนดงวดถัดไป ${formatThaiDate(nextUnpaid.dueDate)}`
                            : `ทำสัญญา ${formatThaiDate(contract.contractDate)}`}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-right space-y-1">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-lg text-[11px] font-bold whitespace-nowrap ${statusBadgeCls}`}
                      >
                        {statusText}
                      </span>
                      <div className="text-base sm:text-lg font-extrabold text-[#062B59] font-mono tabular-nums">
                        {formatCurrencyTHB(remPrincipal + feeSummary.totalCollectionFee)}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {feeSummary.totalCollectionFee > 0
                          ? `รวมค่าติดตาม +${formatCurrencyTHB(feeSummary.totalCollectionFee)} ฿`
                          : 'บาท'}
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#0866D8] shrink-0" />
                  </div>
                </div>

                {feeSummary.totalCollectionFee > 0 && (
                  <div className="p-3 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-900 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold">ค่าติดตามทวงถาม:</span> {feeSummary.feeBreakdownLabel}
                      {feeSummary.overdueOver7DaysCount > 0 &&
                        ` · ค้างเกิน ${OVERDUE_ALERT_THRESHOLD_DAYS} วัน (${feeSummary.maxOverdueDays} วัน)`}
                      {feeSummary.isIntentionalDefault &&
                        ' · เข้าเงื่อนไขผิดนัด ≥ 2 งวด หรือเกิน 2 เดือน (อาจถูกดำเนินคดี/ยึดทรัพย์ตามสัญญา)'}
                    </div>
                  </div>
                )}

                {/* Financial summary row */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 rounded-xl bg-[#F5F8FC] text-xs">
                  <div>
                    <div className="text-[11px] text-slate-500">เงินต้นตามสัญญา</div>
                    <div className="font-bold text-[#062B59] tabular-nums">
                      {formatCurrencyTHB(contract.principalAmount)} ฿
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">ดอกเบี้ยต่อปี</div>
                    <div className="font-bold text-[#062B59] tabular-nums">
                      {contract.annualInterestRate}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">จำนวนงวด</div>
                    <div className="font-bold text-[#062B59] tabular-nums">
                      {insts.length || 1} งวด
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">งวดถัดไป</div>
                    <div className="font-bold text-[#062B59] tabular-nums">
                      {nextUnpaid ? formatThaiDate(nextUnpaid.dueDate) : 'ครบถ้วน'}
                    </div>
                  </div>
                </div>

                {/* Progress bar */}
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] font-semibold text-slate-600">
                    <span>ความคืบหน้าการชำระ (ยืนยันแล้ว {formatCurrencyTHB(paidTotal)} ฿)</span>
                    <span className="tabular-nums">{pct}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-[#0D9488] rounded-full transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                {/* Action buttons */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onOpenContract(contract.id)}
                    className="min-h-[44px] px-4 rounded-xl bg-[#062B59] hover:bg-[#083874] text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>
                      {contract.status === 'pending_borrower'
                        ? 'อ่านและลงนามสัญญา'
                        : 'ดูรายละเอียดสัญญา'}
                    </span>
                  </button>

                  {contract.status === 'active' && (
                    <button
                      type="button"
                      onClick={() => onGoSubmitPayment(contract.id, nextUnpaid?.id)}
                      className="min-h-[44px] px-4 rounded-xl bg-[#0866D8] hover:bg-[#0756B8] text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>ส่งหลักฐานการชำระ</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onGoSchedule(contract.id)}
                    className="min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#062B59] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Calendar className="w-3.5 h-3.5 text-[#0D9488]" />
                    <span>ตารางชำระ</span>
                  </button>

                  <button
                    type="button"
                    disabled={downloadingId === contract.id}
                    onClick={() => void handleDownloadPdf(contract)}
                    className="min-h-[44px] px-4 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 text-[#062B59] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{downloadingId === contract.id ? 'กำลังสร้าง...' : 'PDF สัญญา'}</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
