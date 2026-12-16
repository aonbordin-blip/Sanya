import React, { useMemo } from 'react';
import { BarChart3, Download, FileSpreadsheet } from 'lucide-react';
import {
  computeFinancialPortfolioSummary,
  CONTRACT_STATUS_LABELS,
  formatCurrencyTHB,
  round2,
} from '../../lib/thaiLegal';
import type { LoanContract, LoanInstallment, LoanPayment } from '../../types/loan';

interface FinancialReportsViewProps {
  contracts: LoanContract[];
  installmentsMap: Record<string, LoanInstallment[]>;
  paymentsMap: Record<string, LoanPayment[]>;
  onSelectContract: (contractId: string) => void;
}

export const FinancialReportsView: React.FC<FinancialReportsViewProps> = ({
  contracts,
  installmentsMap,
  paymentsMap,
  onSelectContract,
}) => {
  const summary = useMemo(
    () => computeFinancialPortfolioSummary(contracts, installmentsMap, paymentsMap),
    [contracts, installmentsMap, paymentsMap]
  );

  const ledgerContracts = useMemo(
    () =>
      contracts
        .filter((c) => c.status !== 'draft' && c.status !== 'cancelled')
        .sort((a, b) => b.contractDate.localeCompare(a.contractDate)),
    [contracts]
  );

  const monthlyInflows = useMemo(() => {
    const map = new Map<string, { month: string; count: number; total: number }>();
    for (const list of Object.values(paymentsMap)) {
      for (const p of list) {
        if (p.status !== 'approved') continue;
        const ym = (p.paymentDate || '').slice(0, 7);
        if (!ym) continue;
        const cur = map.get(ym) || { month: ym, count: 0, total: 0 };
        cur.count += 1;
        cur.total = round2(cur.total + (Number(p.amount) || 0));
        map.set(ym, cur);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.month.localeCompare(a.month));
  }, [paymentsMap]);

  const handleExportCsv = () => {
    const headers = [
      'ContractNumber',
      'BorrowerName',
      'Status',
      'ContractDate',
      'MaturityDate',
      'PrincipalAmount',
      'AnnualInterestRate',
      'ScheduledInterest',
      'VerifiedPaidPrincipal',
      'VerifiedPaidInterest',
      'VerifiedPaidTotal',
      'RemainingPrincipal',
      'StampDuty',
    ];
    const rows = ledgerContracts.map((c) => {
      const remPrincipal = round2(
        Math.max(0, (c.principalAmount || 0) - (c.verifiedPaidPrincipal || 0))
      );
      return [
        c.contractNumber,
        `"${(c.borrowerSnapshot.fullName || '').replace(/"/g, '""')}"`,
        c.status,
        c.contractDate,
        c.maturityDate,
        c.principalAmount,
        c.annualInterestRate,
        c.totalInterest,
        c.verifiedPaidPrincipal,
        c.verifiedPaidInterest,
        c.verifiedPaidTotal,
        remPrincipal,
        c.stampDutyAmount,
      ].join(',');
    });
    const csv = `\uFEFF${[headers.join(','), ...rows].join('\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sanyatrust-financial-report-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportJson = () => {
    const payload = {
      generatedAt: new Date().toISOString(),
      summary,
      monthlyInflows,
      contracts: ledgerContracts.map((c) => ({
        contractNumber: c.contractNumber,
        borrowerName: c.borrowerSnapshot.fullName,
        status: c.status,
        principalAmount: c.principalAmount,
        totalInterest: c.totalInterest,
        verifiedPaidPrincipal: c.verifiedPaidPrincipal,
        verifiedPaidInterest: c.verifiedPaidInterest,
        verifiedPaidTotal: c.verifiedPaidTotal,
        remainingPrincipal: round2(
          Math.max(0, (c.principalAmount || 0) - (c.verifiedPaidPrincipal || 0))
        ),
        stampDutyAmount: c.stampDutyAmount,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sanyatrust-financial-report-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="royal-wave-header rounded-3xl p-5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
            <BarChart3 className="w-5 h-5 text-[#E8B94F]" />
          </div>
          <div>
            <h2 className="text-lg sm:text-xl font-bold">รายงานทางการเงิน</h2>
            <p className="text-xs text-sky-100">
              แยกยอดเงินต้นปล่อยกู้ เงินต้นรับคืน ดอกเบี้ยรับจริง ยอดคงเหลือ อากรแสตมป์ และยอดค้างเกินกำหนด
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 min-h-[42px] rounded-xl bg-white text-[#062B59] text-xs font-bold hover:bg-[#EAF4FF] cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4 text-[#0866D8]" />
            <span>ส่งออก CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 px-3.5 min-h-[42px] rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/20 text-xs font-bold cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>JSON</span>
          </button>
        </div>
      </div>

      {/* Separated Principal & Interest Ledger */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            label: 'เงินต้นปล่อยกู้สะสม',
            val: `${formatCurrencyTHB(summary.disbursedPrincipalTotal)} ฿`,
            tone: 'text-[#062B59]',
          },
          {
            label: 'เงินต้นคงเหลือสุทธิ',
            val: `${formatCurrencyTHB(summary.activeRemainingPrincipal)} ฿`,
            tone: 'text-[#0866D8]',
          },
          {
            label: 'เงินต้นที่รับคืนแล้ว',
            val: `${formatCurrencyTHB(summary.verifiedPaidPrincipal)} ฿`,
            tone: 'text-emerald-700',
          },
          {
            label: 'ดอกเบี้ยรับจริงแล้ว',
            val: `${formatCurrencyTHB(summary.verifiedPaidInterest)} ฿`,
            tone: 'text-emerald-700',
          },
          {
            label: 'ดอกเบี้ยตามสัญญาทั้งหมด',
            val: `${formatCurrencyTHB(summary.scheduledInterestTotal)} ฿`,
            tone: 'text-[#062B59]',
          },
          {
            label: 'ยอดรับชำระรวมสุทธิ',
            val: `${formatCurrencyTHB(summary.verifiedPaidTotal)} ฿`,
            tone: 'text-[#062B59]',
          },
          {
            label: 'ค่าอากรแสตมป์สะสม',
            val: `${formatCurrencyTHB(summary.totalStampDuty)} ฿`,
            tone: 'text-slate-700',
          },
          {
            label: 'ยอดค้างเกินกำหนด',
            val: `${formatCurrencyTHB(summary.overduePrincipalExposure)} ฿`,
            tone: summary.overduePrincipalExposure > 0 ? 'text-red-700' : 'text-slate-700',
          },
        ].map((card) => (
          <div key={card.label} className="bg-white rounded-2xl p-4 border border-slate-200">
            <div className="text-[11px] font-semibold text-slate-500">{card.label}</div>
            <div className={`text-lg sm:text-xl font-extrabold font-mono tabular-nums mt-1 ${card.tone}`}>
              {card.val}
            </div>
          </div>
        ))}
      </div>

      {/* Monthly Verified Collections */}
      <div className="bg-white rounded-3xl p-5 border border-slate-200 space-y-3">
        <h3 className="text-sm font-bold text-[#062B59]">
          ยอดรับชำระยืนยันแล้วรายเดือน ({monthlyInflows.length} เดือน)
        </h3>
        {monthlyInflows.length === 0 ? (
          <p className="py-5 text-center text-xs text-slate-500">
            ยังไม่มีรายการรับชำระที่ได้รับการอนุมัติในฐานข้อมูล
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {monthlyInflows.map((m) => (
              <div
                key={m.month}
                className="rounded-2xl p-3.5 bg-[#F5F8FC] border border-slate-200 flex items-center justify-between"
              >
                <div>
                  <div className="text-xs font-mono font-bold text-[#062B59]">{m.month}</div>
                  <div className="text-[11px] text-slate-500">{m.count} รายการ</div>
                </div>
                <div className="text-sm font-mono font-extrabold text-emerald-700 tabular-nums">
                  {formatCurrencyTHB(m.total)} ฿
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Contract-by-Contract Financial Breakdown */}
      <div className="bg-white rounded-3xl p-4 sm:p-5 border border-slate-200 space-y-3">
        <h3 className="text-sm font-bold text-[#062B59]">
          รายละเอียดบัญชีรายสัญญา ({ledgerContracts.length})
        </h3>
        {ledgerContracts.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500">ยังไม่มีข้อมูลสัญญาทางการ</p>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden space-y-3">
              {ledgerContracts.map((c) => {
                const remPrincipal = round2(
                  Math.max(0, (c.principalAmount || 0) - (c.verifiedPaidPrincipal || 0))
                );
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onSelectContract(c.id)}
                    className="w-full text-left rounded-2xl border border-slate-200 bg-[#F8FAFD] hover:border-[#0866D8]/40 p-3.5 space-y-2.5 cursor-pointer transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono text-xs font-extrabold text-[#0866D8]">
                          {c.contractNumber}
                        </div>
                        <div className="text-xs font-bold text-[#062B59] mt-0.5 break-words">
                          {c.borrowerSnapshot.fullName}
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-slate-700 whitespace-nowrap shrink-0">
                        {CONTRACT_STATUS_LABELS[c.status] || c.status}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[11px] pt-2 border-t border-slate-200/70">
                      <div>
                        <span className="text-slate-500 block">เงินต้น / ดอกเบี้ยสัญญา</span>
                        <span className="font-mono font-bold text-[#062B59] tabular-nums">
                          {formatCurrencyTHB(c.principalAmount)} / {formatCurrencyTHB(c.totalInterest)} ฿
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-slate-500 block">ต้นคงเหลือ</span>
                        <span className="font-mono font-extrabold text-[#0866D8] tabular-nums">
                          {formatCurrencyTHB(remPrincipal)} ฿
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">ต้นรับแล้ว</span>
                        <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                          {formatCurrencyTHB(c.verifiedPaidPrincipal)} ฿
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-slate-500 block">ดอกเบี้ยรับแล้ว</span>
                        <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                          {formatCurrencyTHB(c.verifiedPaidInterest)} ฿
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[760px] text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 font-semibold whitespace-nowrap">
                    <th className="py-3 px-3">เลขที่สัญญา / ผู้กู้</th>
                    <th className="py-3 px-3">สถานะ</th>
                    <th className="py-3 px-3 text-right">เงินต้น</th>
                    <th className="py-3 px-3 text-right">ดอกเบี้ยสัญญา</th>
                    <th className="py-3 px-3 text-right">ต้นรับแล้ว</th>
                    <th className="py-3 px-3 text-right">ดอกเบี้ยรับแล้ว</th>
                    <th className="py-3 px-3 text-right">ต้นคงเหลือ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ledgerContracts.map((c) => {
                    const remPrincipal = round2(
                      Math.max(0, (c.principalAmount || 0) - (c.verifiedPaidPrincipal || 0))
                    );
                    return (
                      <tr
                        key={c.id}
                        onClick={() => onSelectContract(c.id)}
                        className="hover:bg-[#F5F8FC] cursor-pointer"
                      >
                        <td className="py-3 px-3">
                          <div className="font-mono font-bold text-[#0866D8] whitespace-nowrap">
                            {c.contractNumber}
                          </div>
                          <div className="text-slate-600">{c.borrowerSnapshot.fullName}</div>
                        </td>
                        <td className="py-3 px-3 text-slate-700 whitespace-nowrap">
                          {CONTRACT_STATUS_LABELS[c.status] || c.status}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatCurrencyTHB(c.principalAmount)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatCurrencyTHB(c.totalInterest)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-emerald-700 tabular-nums whitespace-nowrap">
                          {formatCurrencyTHB(c.verifiedPaidPrincipal)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-emerald-700 tabular-nums whitespace-nowrap">
                          {formatCurrencyTHB(c.verifiedPaidInterest)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-[#062B59] tabular-nums whitespace-nowrap">
                          {formatCurrencyTHB(remPrincipal)} ฿
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
