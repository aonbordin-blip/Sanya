import React, { useMemo, useState } from 'react';
import { Calendar, Search } from 'lucide-react';
import {
  computeInstallmentsWithRemainingPrincipal,
  formatCurrencyTHB,
  formatThaiDate,
  INSTALLMENT_STATUS_LABELS,
  isInstallmentNearDue,
  isInstallmentOverdue,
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

  const scheduleRows = useMemo(() => {
    const rows: Array<{
      contract: LoanContract;
      installment: LoanInstallment;
      remainingPrincipalAfter: number;
      overdue: boolean;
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
        const nearDue =
          c.status === 'active' && !overdue && isInstallmentNearDue(inst, 7, todayIso);
        rows.push({
          contract: c,
          installment: inst,
          remainingPrincipalAfter: inst.remainingPrincipalAfter,
          overdue,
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
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-semibold">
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
                {filteredRows.map(({ contract, installment, remainingPrincipalAfter, overdue, nearDue }) => (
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
                      <div className="font-mono text-[11px] text-[#0866D8]">
                        {contract.contractNumber}
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono">{installment.installmentNumber}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      {formatCurrencyTHB(installment.principalDue)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      {formatCurrencyTHB(installment.interestDue)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-bold text-[#062B59] tabular-nums">
                      {formatCurrencyTHB(installment.totalDue)} ฿
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-slate-600 tabular-nums">
                      {formatCurrencyTHB(remainingPrincipalAfter)} ฿
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap font-semibold">
                      {overdue ? (
                        <span className="text-red-700">เกินกำหนดชำระ</span>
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
        )}
      </div>
    </div>
  );
};
