import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Calculator,
  Calendar,
  CheckCircle2,
  Clock,
  Upload,
} from 'lucide-react';
import {
  calculateContractCollectionFees,
  calculateEarlyPayoff,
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

interface BorrowerScheduleViewProps {
  uid: string;
  contracts: LoanContract[];
  installmentsMap: Record<string, LoanInstallment[]>;
  initialContractId?: string;
  onGoSubmitPayment: (contractId: string, installmentId: string) => void;
}

export const BorrowerScheduleView: React.FC<BorrowerScheduleViewProps> = ({
  uid,
  contracts,
  installmentsMap,
  initialContractId,
  onGoSubmitPayment,
}) => {
  const ownContracts = useMemo(
    () =>
      contracts.filter(
        (c) =>
          c.borrowerId === uid &&
          (c.status === 'active' || c.status === 'completed' || c.status === 'pending_lender')
      ),
    [contracts, uid]
  );

  const [selectedContractId, setSelectedContractId] = useState<string>(
    initialContractId || 'all'
  );
  const [payoffDate, setPayoffDate] = useState<string>(
    new Date().toISOString().slice(0, 10)
  );

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const contractFeesSummary = useMemo(() => {
    const targetContracts =
      selectedContractId === 'all'
        ? ownContracts
        : ownContracts.filter((c) => c.id === selectedContractId);
    return targetContracts
      .filter((c) => c.status === 'active')
      .map((c) => ({
        contract: c,
        fees: calculateContractCollectionFees(c, installmentsMap[c.id] || [], todayIso),
      }))
      .filter((item) => item.fees.totalCollectionFee > 0 || item.fees.overdueOver7DaysCount > 0);
  }, [ownContracts, selectedContractId, installmentsMap, todayIso]);

  const rows = useMemo(() => {
    const result: Array<{
      contract: LoanContract;
      installment: LoanInstallment & { remainingPrincipalAfter: number };
      overdue: boolean;
      overdueDays: number;
      nearDue: boolean;
      remainingDue: number;
    }> = [];

    const targetContracts =
      selectedContractId === 'all'
        ? ownContracts
        : ownContracts.filter((c) => c.id === selectedContractId);

    for (const c of targetContracts) {
      const rawInsts = installmentsMap[c.id] || [];
      const enriched = computeInstallmentsWithRemainingPrincipal(
        c.principalAmount || 0,
        rawInsts
      );
      for (const inst of enriched) {
        const overdue = isInstallmentOverdue(inst, todayIso);
        result.push({
          contract: c,
          installment: inst,
          overdue,
          overdueDays: overdue ? getOverdueDays(inst.dueDate, todayIso) : 0,
          nearDue: isInstallmentNearDue(inst, 7, todayIso),
          remainingDue: Math.max(
            0,
            (Number(inst.totalDue) || 0) - (Number(inst.paidAmount) || 0)
          ),
        });
      }
    }

    return result.sort((a, b) =>
      String(a.installment.dueDate || '').localeCompare(String(b.installment.dueDate || ''))
    );
  }, [ownContracts, selectedContractId, installmentsMap, todayIso]);

  const activeContractForEstimate = useMemo(() => {
    if (selectedContractId !== 'all') {
      const found = ownContracts.find(
        (c) => c.id === selectedContractId && c.status === 'active'
      );
      if (found) return found;
    }
    return ownContracts.find((c) => c.status === 'active') || null;
  }, [ownContracts, selectedContractId]);

  const earlyPayoff = useMemo(() => {
    if (!activeContractForEstimate) return null;
    return calculateEarlyPayoff({
      contract: activeContractForEstimate,
      installments: installmentsMap[activeContractForEstimate.id] || [],
      payoffDate,
    });
  }, [activeContractForEstimate, installmentsMap, payoffDate]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-extrabold text-[#062B59]">ตารางชำระเงิน</h1>
          <p className="text-xs text-slate-600">
            ติดตามกำหนดชำระ เงินต้น ดอกเบี้ย และเงินต้นคงเหลือแต่ละงวด
          </p>
        </div>

        <select
          value={selectedContractId}
          onChange={(e) => setSelectedContractId(e.target.value)}
          className="min-h-[42px] px-3.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-[#062B59] focus:outline-none focus:border-[#0866D8]"
        >
          <option value="all">ทุกสัญญา ({ownContracts.length})</option>
          {ownContracts.map((c) => (
            <option key={c.id} value={c.id}>
              {c.contractNumber} — {formatCurrencyTHB(c.principalAmount)} ฿
            </option>
          ))}
        </select>
      </div>

      {/* Collection Fee & Overdue >7 Days Alert Banner */}
      {contractFeesSummary.length > 0 && (
        <section className="rounded-2xl bg-red-50 border border-red-200 p-4 space-y-2 text-xs text-red-900">
          <div className="flex items-center gap-2 font-bold">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            <span>แจ้งเตือนงวดค้างชำระและค่าติดตามทวงถาม (50 / 100 / ลงพื้นที่ 400 บาท)</span>
          </div>
          <div className="space-y-1.5">
            {contractFeesSummary.map(({ contract, fees }) => (
              <div
                key={contract.id}
                className="flex flex-wrap items-center justify-between gap-2 bg-white/80 rounded-xl px-3 py-2 border border-red-200/70"
              >
                <div>
                  <span className="font-bold text-[#062B59]">{contract.contractNumber}</span> ·{' '}
                  <span>{fees.feeBreakdownLabel}</span>
                  {fees.overdueOver7DaysCount > 0 && (
                    <span className="ml-1.5 font-semibold text-red-700">
                      (ค้างเกิน {OVERDUE_ALERT_THRESHOLD_DAYS} วันแล้ว)
                    </span>
                  )}
                  {fees.isIntentionalDefault && (
                    <span className="ml-1.5 font-bold text-red-900">
                      · เข้าเงื่อนไขผิดนัด ≥ 2 งวด/เกิน 2 เดือน
                    </span>
                  )}
                </div>
                <span className="font-mono font-extrabold text-red-700">
                  +{formatCurrencyTHB(fees.totalCollectionFee)} ฿
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Read-Only Early Payoff Estimator */}
      {activeContractForEstimate && earlyPayoff && (
        <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Calculator className="w-4 h-4 text-[#0D9488]" />
              <div>
                <h2 className="text-sm font-extrabold text-[#062B59]">
                  คำนวณยอดปิดบัญชีก่อนกำหนด (ลดต้นลดดอก)
                </h2>
                <p className="text-[11px] text-slate-500">
                  สัญญา {activeContractForEstimate.contractNumber} · ดอกเบี้ยคิดตามจริงรายวันจนถึงวันปิดบัญชี
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs font-semibold text-slate-600 whitespace-nowrap">
                วันที่คาดว่าจะปิดยอด:
              </label>
              <input
                type="date"
                value={payoffDate}
                onChange={(e) => setPayoffDate(e.target.value)}
                className="min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs font-bold text-[#062B59]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 p-3 rounded-xl bg-[#F5F8FC] text-xs">
            <div>
              <div className="text-[11px] text-slate-500">เงินต้นคงเหลือ</div>
              <div className="font-extrabold text-[#062B59] tabular-nums">
                {formatCurrencyTHB(earlyPayoff.remainingPrincipal)} ฿
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">
                ดอกเบี้ยคงค้าง ({earlyPayoff.elapsedDays} วัน)
              </div>
              <div className="font-extrabold text-[#062B59] tabular-nums">
                {formatCurrencyTHB(earlyPayoff.accruedInterest)} ฿
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">ค่าติดตามทวงถาม</div>
              <div
                className={`font-extrabold tabular-nums ${
                  earlyPayoff.collectionFee > 0 ? 'text-red-700' : 'text-[#062B59]'
                }`}
              >
                {formatCurrencyTHB(earlyPayoff.collectionFee)} ฿
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">ยอดปิดบัญชีสุทธิ</div>
              <div className="font-extrabold text-[#0866D8] tabular-nums">
                {formatCurrencyTHB(earlyPayoff.earlyPayoffTotal)} ฿
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">ประหยัดดอกเบี้ยได้</div>
              <div className="font-extrabold text-emerald-700 tabular-nums">
                {formatCurrencyTHB(earlyPayoff.interestSaved)} ฿
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Installment List */}
      {rows.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
          <Calendar className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-[#062B59]">ยังไม่มีตารางการชำระเงิน</p>
          <p className="text-xs text-slate-500">
            ตารางผ่อนชำระจะปรากฏเมื่อสัญญาได้รับการสร้างและยืนยันเรียบร้อยแล้ว
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {rows.map(({ contract, installment, overdue, overdueDays, nearDue, remainingDue }) => {
            const canSubmit =
              contract.status === 'active' &&
              (installment.status === 'unpaid' ||
                installment.status === 'partial' ||
                installment.status === 'overdue');

            return (
              <div
                key={`${contract.id}-${installment.id}`}
                className={`bg-white rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  overdue
                    ? 'border-red-300 bg-red-50/40'
                    : nearDue
                      ? 'border-amber-200 bg-amber-50/30'
                      : 'border-slate-200'
                }`}
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-extrabold text-[#062B59] tabular-nums">
                      {contract.contractNumber} · งวดที่ {installment.installmentNumber}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold ${
                        installment.status === 'paid'
                          ? 'bg-emerald-50 text-emerald-700'
                          : installment.status === 'pending_verification'
                            ? 'bg-amber-50 text-amber-700'
                            : overdue
                              ? 'bg-red-100 text-red-700'
                              : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {installment.status === 'paid' ? (
                        <CheckCircle2 className="w-3 h-3" />
                      ) : installment.status === 'pending_verification' ? (
                        <Clock className="w-3 h-3" />
                      ) : overdue ? (
                        <AlertCircle className="w-3 h-3" />
                      ) : null}
                      <span>
                        {installment.status === 'pending_verification'
                          ? `${INSTALLMENT_STATUS_LABELS.pending_verification}${
                              overdueDays > 0 ? ` (เกินกำหนด ${overdueDays} วัน)` : ''
                            }`
                          : overdue
                            ? overdueDays > 0
                              ? `เกินกำหนด ${overdueDays} วัน${
                                  overdueDays > OVERDUE_ALERT_THRESHOLD_DAYS ? ' (แจ้งเตือนแล้ว)' : ''
                                }`
                              : 'เกินกำหนดชำระ'
                            : INSTALLMENT_STATUS_LABELS[installment.status]}
                      </span>
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 tabular-nums">
                    <span>ครบกำหนด: {formatThaiDate(installment.dueDate)}</span>
                    <span>เงินต้น: {formatCurrencyTHB(installment.principalDue)} ฿</span>
                    <span>ดอกเบี้ย: {formatCurrencyTHB(installment.interestDue)} ฿</span>
                    <span>
                      เงินต้นคงเหลือหลังงวดนี้:{' '}
                      {formatCurrencyTHB(installment.remainingPrincipalAfter)} ฿
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                  <div className="text-left sm:text-right">
                    <div className="text-[11px] text-slate-500">
                      {installment.status === 'paid' ? 'ชำระแล้ว' : 'ยอดต้องชำระ'}
                    </div>
                    <div className="text-base font-extrabold text-[#062B59] tabular-nums">
                      {formatCurrencyTHB(
                        installment.status === 'paid' ? installment.paidAmount : remainingDue
                      )}{' '}
                      ฿
                    </div>
                  </div>

                  {canSubmit && (
                    <button
                      type="button"
                      onClick={() => onGoSubmitPayment(contract.id, installment.id)}
                      className="min-h-[44px] px-4 rounded-xl bg-[#0866D8] hover:bg-[#0756B8] text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>ส่งหลักฐานการชำระ</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
