import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Download,
  FileText,
  KeyRound,
  Search,
  Upload,
} from 'lucide-react';
import { downloadContractPdf } from '../../lib/pdfClient';
import {
  CONTRACT_STATUS_LABELS,
  DETAILED_CONTRACT_STATUS_LABELS,
  formatCurrencyTHB,
  formatThaiDate,
  getDetailedContractStatus,
} from '../../lib/thaiLegal';
import type { LoanContract, LoanInstallment } from '../../types/loan';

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

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-extrabold text-[#062B59]">สัญญาของฉัน</h1>
          <p className="text-xs text-slate-600">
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
        className="bg-white rounded-2xl border border-slate-200 p-3.5 flex flex-col sm:flex-row gap-2.5"
      >
        <div className="flex items-center gap-2 text-xs font-bold text-[#062B59] shrink-0">
          <KeyRound className="w-4 h-4 text-[#0866D8]" />
          <span>ยืนยันคำเชิญใหม่</span>
        </div>
        <input
          type="text"
          value={inviteTokenInput}
          onChange={(e) => setInviteTokenInput(e.target.value)}
          placeholder="วางลิงก์หรือรหัสคำเชิญจากผู้ให้กู้"
          className="flex-1 min-h-[42px] px-3 rounded-xl border border-slate-200 text-xs text-[#062B59] focus:outline-none focus:border-[#0866D8]"
        />
        <button
          type="submit"
          disabled={!inviteTokenInput.trim()}
          className="min-h-[42px] px-4 bg-[#062B59] hover:bg-[#083874] disabled:opacity-50 text-white rounded-xl text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
        >
          ยืนยันคำเชิญ
        </button>
      </form>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          {(
            [
              { id: 'all', label: 'ทั้งหมด' },
              { id: 'active', label: 'กำลังผ่อนชำระ' },
              { id: 'pending', label: 'รอลงนาม' },
              { id: 'completed', label: 'ปิดบัญชีแล้ว' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-[#0866D8] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative sm:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ค้นหาเลขที่สัญญา / ผู้ให้กู้"
            className="w-full min-h-[40px] pl-9 pr-3 rounded-xl border border-slate-200 text-xs text-[#062B59] focus:outline-none focus:border-[#0866D8]"
          />
        </div>
      </div>

      {pdfError && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
          {pdfError}
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-500">
          กำลังโหลดรายการสัญญาของคุณ...
        </div>
      ) : filteredContracts.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
          <FileText className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-[#062B59]">ไม่พบสัญญาที่ตรงตามเงื่อนไข</p>
          <p className="text-xs text-slate-500">
            ลองเปลี่ยนตัวกรองสถานะ หรือยืนยันลิงก์คำเชิญจากผู้ให้กู้ด้านบน
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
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

            return (
              <article
                key={contract.id}
                className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold text-[#062B59] tabular-nums">
                        {contract.contractNumber}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-lg bg-[#EAF4FF] text-[#0866D8] text-[11px] font-bold">
                        {statusText}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">
                      ผู้ให้กู้: <strong className="text-[#062B59]">{contract.lenderSnapshot?.fullName || '-'}</strong> · วันที่ทำสัญญา{' '}
                      {formatThaiDate(contract.contractDate)}
                    </p>
                  </div>

                  <div className="text-left sm:text-right">
                    <div className="text-[11px] text-slate-500">เงินต้นคงเหลือ</div>
                    <div className="text-lg font-extrabold text-[#062B59] tabular-nums">
                      {formatCurrencyTHB(remPrincipal)} บาท
                    </div>
                  </div>
                </div>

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
