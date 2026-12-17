import React, { useMemo, useState } from 'react';
import { AlertTriangle, Calendar, Search } from 'lucide-react';
import {
  calculateContractCollectionFees,
  computeInstallmentsWithRemainingPrincipal,
  formatCurrencyTHB,
  formatThaiDate,
  getOverdueDays,
  INSTALLMENT_STATUS_LABELS,
  isInstallmentNearDue,
  isInstallmentOverdue,
  OVERDUE_ALERT_THRESHOLD_DAYS,
} from '../../lib/thaiLegal';
import type { LoanContract, LoanInstallment } from '../../types/loan';

interface LenderSchedulesViewProps {
  contracts: LoanContract[];
  installmentsMap: Record<string, LoanInstallment[]>;
  onSelectContract: (contractId: string) => void;
}

export const LenderSchedulesView: React.FC<LenderSchedulesViewProps> = ({
  contracts,
  installmentsMap,
  onSelectContract,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<
    'all' | 'overdue' | 'near_due' | 'pending_verification' | 'unpaid' | 'paid'
  >('all');

  const todayIso = new Date().toISOString().slice(0, 10);

  const overdueFeeContracts = useMemo(() => {
    return contracts
      .filter((c) => c.status === 'active')
      .map((c) => ({
        contract: c,
        fees: calculateContractCollectionFees(c, installmentsMap[c.id] || [], todayIso),
      }))
      .filter((item) => item.fees.totalCollectionFee > 0 || item.fees.overdueOver7DaysCount > 0);
  }, [contracts, installmentsMap, todayIso]);

  const scheduleRows = useMemo(() => {
    const rows: Array<{
      contract: LoanContract;
      installment: LoanInstallment;
      remainingPrincipalAfter: number;
      overdue: boolean;
      overdueDays: number;
      nearDue: boolean;
    }> = [];

    for (const c of contracts) {
      if (c.status === 'draft' || c.status === 'cancelled') continue;
      const enriched = computeInstallmentsWithRemainingPrincipal(
        c.principalAmount || 0,
        installmentsMap[c.id] || []
      );
      for (const inst of enriched) {
        const overdue = c.status === 'active' && isInstallmentOverdue(inst, todayIso);
        const overdueDays = overdue ? getOverdueDays(inst.dueDate, todayIso) : 0;
        const nearDue =
          c.status === 'active' && !overdue && isInstallmentNearDue(inst, 7, todayIso);
        rows.push({
          contract: c,
          installment: inst,
          remainingPrincipalAfter: inst.remainingPrincipalAfter,
          overdue,
          overdueDays,
          nearDue,
        });
      }
    }

    return rows.sort((a, b) => a.installment.dueDate.localeCompare(b.installment.dueDate));
  }, [contracts, installmentsMap, todayIso]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scheduleRows.filter((row) => {
      if (filterMode === 'overdue' && !row.overdue) return false;
      if (filterMode === 'near_due' && !row.nearDue) return false;
      if (
        filterMode === 'pending_verification' &&
        row.installment.status !== 'pending_verification'
      ) {
        return false;
      }
      if (
        filterMode === 'unpaid' &&
        row.installment.status !== 'unpaid' &&
        row.installment.status !== 'partial'
      ) {
        return false;
      }
      if (filterMode === 'paid' && row.installment.status !== 'paid') return false;

      if (!q) return true;
      return (
        row.contract.contractNumber.toLowerCase().includes(q) ||
        row.contract.borrowerSnapshot.fullName.toLowerCase().includes(q)
      );
    });
  }, [scheduleRows, filterMode, searchQuery]);

  return (
    <div className="space-y-5">
      <div className="royal-wave-header rounded-3xl p-5 text-white flex items-center gap-3">
        <div className="w-11 h-11 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
          <Calendar className="w-5 h-5 text-[#E8B94F]" />
        </div>
        <div>
          <h2 className="text-lg sm:text-xl font-bold">ตารางการชำระเงินทุกสัญญา</h2>
          <p className="text-xs text-sky-100">
            ติดตามกำหนดครบชำระ เงินต้น/ดอกเบี้ยรายงวด เงินต้นคงเหลือหลังหักงวด และแจ้งเตือนงวดเกินกำหนด
          </p>
        </div>
      </div>

      {overdueFeeContracts.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-3xl p-4 sm:p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-red-900 text-sm font-bold">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            <span>
              สัญญาค้างชำระและค่าติดตามทวงถาม ({overdueFeeContracts.length} สัญญา)
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            {overdueFeeContracts.map(({ contract, fees }) => (
              <button
                key={contract.id}
                type="button"
                onClick={() => onSelectContract(contract.id)}
                className="text-left p-3 rounded-2xl bg-white border border-red-200/80 hover:border-red-400 transition-colors cursor-pointer flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-bold text-[#062B59] truncate">
                    {contract.borrowerSnapshot.fullName} · {contract.contractNumber}
                  </div>
                  <div className="text-[11px] text-red-700">
                    {fees.feeBreakdownLabel}
                    {fees.overdueOver7DaysCount > 0
                      ? ` · เกิน ${OVERDUE_ALERT_THRESHOLD_DAYS} วัน (แจ้งเตือนแล้ว)`
                      : ''}
                  </div>
                </div>
                <span className="font-mono font-extrabold text-red-700 whitespace-nowrap shrink-0">
                  +{formatCurrencyTHB(fees.totalCollectionFee)} ฿
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="bg-white rounded-3xl p-5 border border-slate-200 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหาชื่อผู้กู้ หรือเลขที่สัญญา..."
              className="glass-input !pl-10"
            />
          </div>
          <select
            value={filterMode}
            onChange={(e) => setFilterMode(e.target.value as typeof filterMode)}
            aria-label="กรองสถานะงวด"
            className="glass-input !w-auto text-xs font-semibold"
          >
            <option value="all">ทุกงวด ({scheduleRows.length})</option>
            <option value="overdue">เกินกำหนดชำระ</option>
            <option value="near_due">ครบกำหนดภายใน 7 วัน</option>
            <option value="pending_verification">รอตรวจสอบสลิป</option>
            <option value="unpaid">ยังไม่ชำระ</option>
            <option value="paid">ชำระแล้ว</option>
          </select>
        </div>

        {filteredRows.length === 0 ? (
          <p className="py-10 text-center text-xs text-slate-500">ไม่พบรายการงวดชำระตามเงื่อนไข</p>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden space-y-3">
              {filteredRows.map(({ contract, installment, remainingPrincipalAfter, overdue, overdueDays, nearDue }) => {
                const statusText = overdue
                  ? overdueDays > 0
                    ? `เกินกำหนด ${overdueDays} วัน${overdueDays > OVERDUE_ALERT_THRESHOLD_DAYS ? '!' : ''}`
                    : 'เกินกำหนดชำระ'
                  : nearDue
                    ? 'ใกล้ครบกำหนด'
                    : INSTALLMENT_STATUS_LABELS[installment.status];
                const statusCls = overdue
                  ? 'text-red-700 bg-red-50 border-red-200'
                  : nearDue
                    ? 'text-amber-700 bg-amber-50 border-amber-200'
                    : installment.status === 'paid'
                      ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                      : installment.status === 'pending_verification'
                        ? 'text-amber-700 bg-amber-50 border-amber-200'
                        : 'text-slate-600 bg-white border-slate-200';
                return (
                  <button
                    key={`${contract.id}-${installment.id}`}
                    type="button"
                    onClick={() => onSelectContract(contract.id)}
                    className={`w-full text-left rounded-2xl border p-3.5 space-y-2 cursor-pointer transition-colors ${
                      overdue
                        ? 'border-red-200 bg-red-50/40'
                        : nearDue
                          ? 'border-amber-200 bg-amber-50/40'
                          : 'border-slate-200 bg-[#F8FAFD]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#062B59] break-words">
                          {contract.borrowerSnapshot.fullName}
                        </div>
                        <div className="font-mono text-[11px] text-[#0866D8]">
                          {contract.contractNumber} · งวดที่ {installment.installmentNumber}
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-lg border text-[11px] font-bold whitespace-nowrap shrink-0 ${statusCls}`}
                      >
                        {statusText}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[11px] pt-2 border-t border-slate-200/70">
                      <div>
                        <span className="text-slate-500 block">วันครบกำหนด</span>
                        <span className="font-semibold text-[#062B59]">
                          {formatThaiDate(installment.dueDate)}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-slate-500 block">ยอดชำระงวดนี้</span>
                        <span className="font-mono font-extrabold text-[#062B59] tabular-nums">
                          {formatCurrencyTHB(installment.totalDue)} ฿
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">ต้น / ดอกเบี้ย</span>
                        <span className="font-mono text-slate-700 tabular-nums">
                          {formatCurrencyTHB(installment.principalDue)} / {formatCurrencyTHB(installment.interestDue)}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-slate-500 block">เงินต้นคงเหลือ</span>
                        <span className="font-mono text-slate-700 tabular-nums">
                          {formatCurrencyTHB(remainingPrincipalAfter)} ฿
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[780px] text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 font-semibold whitespace-nowrap">
                    <th className="py-3 px-3">ครบกำหนด</th>
                    <th className="py-3 px-3">ผู้กู้ / สัญญา</th>
                    <th className="py-3 px-3">งวดที่</th>
                    <th className="py-3 px-3 text-right">เงินต้น</th>
                    <th className="py-3 px-3 text-right">ดอกเบี้ย</th>
                    <th className="py-3 px-3 text-right">ยอดชำระ</th>
                    <th className="py-3 px-3 text-right">เงินต้นคงเหลือ</th>
                    <th className="py-3 px-3">สถานะ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRows.map(({ contract, installment, remainingPrincipalAfter, overdue, overdueDays, nearDue }) => (
                    <tr
                      key={`${contract.id}-${installment.id}`}
                      onClick={() => onSelectContract(contract.id)}
                      className={`cursor-pointer transition-colors ${
                        overdue
                          ? 'bg-red-50/40 hover:bg-red-50/70'
                          : nearDue
                            ? 'bg-amber-50/40 hover:bg-amber-50/70'
                            : 'hover:bg-[#F5F8FC]'
                      }`}
                    >
                      <td className="py-3 px-3 whitespace-nowrap font-medium text-[#062B59]">
                        {formatThaiDate(installment.dueDate)}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-bold text-[#062B59]">
                          {contract.borrowerSnapshot.fullName}
                        </div>
                        <div className="font-mono text-[11px] text-[#0866D8] whitespace-nowrap">
                          {contract.contractNumber}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono whitespace-nowrap">
                        {installment.installmentNumber}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatCurrencyTHB(installment.principalDue)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatCurrencyTHB(installment.interestDue)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-[#062B59] tabular-nums whitespace-nowrap">
                        {formatCurrencyTHB(installment.totalDue)} ฿
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-slate-600 tabular-nums whitespace-nowrap">
                        {formatCurrencyTHB(remainingPrincipalAfter)} ฿
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap font-semibold">
                        {overdue ? (
                          <span className="text-red-700">
                            {overdueDays > 0
                              ? `เกินกำหนด ${overdueDays} วัน${
                                  overdueDays > OVERDUE_ALERT_THRESHOLD_DAYS ? ' (แจ้งเตือนแล้ว)' : ''
                                }`
                              : 'เกินกำหนดชำระ'}
                          </span>
                        ) : nearDue ? (
                          <span className="text-amber-700">ใกล้ครบกำหนด</span>
                        ) : (
                          <span
                            className={
                              installment.status === 'paid'
                                ? 'text-emerald-700'
                                : installment.status === 'pending_verification'
                                  ? 'text-amber-700'
                                  : 'text-slate-600'
                            }
                          >
                            {INSTALLMENT_STATUS_LABELS[installment.status]}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
