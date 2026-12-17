import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calculator,
  CheckCircle2,
  FileCheck2,
  ShieldCheck,
} from 'lucide-react';
import { formatFirestoreErrorMessage } from '../../lib/firebase';
import { closeLoanContractEarly } from '../../lib/firestoreService';
import {
  calculateContractCollectionFees,
  calculateEarlyPayoff,
  formatCurrencyTHB,
  formatThaiDate,
} from '../../lib/thaiLegal';
import type { LoanContract, LoanInstallment, LoanPayment } from '../../types/loan';

interface AccountClosureViewProps {
  lenderUid: string;
  lenderName: string;
  contracts: LoanContract[];
  installmentsMap: Record<string, LoanInstallment[]>;
  paymentsMap: Record<string, LoanPayment[]>;
  onSelectContract: (contractId: string) => void;
}

export const AccountClosureView: React.FC<AccountClosureViewProps> = ({
  lenderUid,
  lenderName,
  contracts,
  installmentsMap,
  paymentsMap,
  onSelectContract,
}) => {
  const activeContracts = useMemo(
    () => contracts.filter((c) => c.status === 'active'),
    [contracts]
  );
  const completedContracts = useMemo(
    () =>
      contracts
        .filter((c) => c.status === 'completed')
        .sort((a, b) =>
          String(b.closedAt || b.updatedAt || '').localeCompare(
            String(a.closedAt || a.updatedAt || '')
          )
        ),
    [contracts]
  );

  const [selectedContractId, setSelectedContractId] = useState<string>(
    activeContracts[0]?.id || ''
  );
  const [payoffDate, setPayoffDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [closureType, setClosureType] = useState<'early_settlement' | 'scheduled_completion'>(
    'early_settlement'
  );
  const [paymentMethod, setPaymentMethod] = useState<
    'bank_transfer' | 'promptpay' | 'cash' | 'other'
  >('bank_transfer');
  const [referenceNo, setReferenceNo] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resultMsg, setResultMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!selectedContractId || !activeContracts.some((c) => c.id === selectedContractId)) {
      setSelectedContractId(activeContracts[0]?.id || '');
    }
  }, [activeContracts, selectedContractId]);

  const selectedContract = useMemo(
    () => activeContracts.find((c) => c.id === selectedContractId) || null,
    [activeContracts, selectedContractId]
  );

  const payoffSummary = useMemo(() => {
    if (!selectedContract) return null;
    return calculateEarlyPayoff({
      contract: selectedContract,
      installments: installmentsMap[selectedContract.id] || [],
      payoffDate,
    });
  }, [selectedContract, installmentsMap, payoffDate]);

  const feeSummary = useMemo(() => {
    if (!selectedContract) return null;
    return calculateContractCollectionFees(
      selectedContract,
      installmentsMap[selectedContract.id] || [],
      payoffDate
    );
  }, [selectedContract, installmentsMap, payoffDate]);

  const handleCloseAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedContract) return;
    setSubmitting(true);
    setResultMsg(null);
    try {
      const res = await closeLoanContractEarly({
        contract: selectedContract,
        installments: installmentsMap[selectedContract.id] || [],
        payments: paymentsMap[selectedContract.id] || [],
        lenderUid,
        lenderName,
        payoffDate,
        paymentMethod,
        referenceNo,
        note,
        closureType,
      });
      setResultMsg({
        type: 'ok',
        text: `ปิดบัญชีสัญญา ${selectedContract.contractNumber} สำเร็จ! ยอดปิดบัญชี ${formatCurrencyTHB(
          res.settledTotal
        )} บาท (ประหยัดดอกเบี้ย ${formatCurrencyTHB(res.interestSaved)} บาท) · เลขที่ใบเสร็จ ${
          res.receiptNumber
        }`,
      });
      setReferenceNo('');
      setNote('');
    } catch (err) {
      setResultMsg({
        type: 'err',
        text: `ปิดบัญชีไม่สำเร็จ: ${formatFirestoreErrorMessage(err)}`,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="royal-wave-header rounded-3xl p-5 text-white flex items-center gap-3">
        <div className="w-11 h-11 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
          <FileCheck2 className="w-5 h-5 text-[#E8B94F]" />
        </div>
        <div>
          <h2 className="text-lg sm:text-xl font-bold">การปิดบัญชีและปิดยอดล่วงหน้า</h2>
          <p className="text-xs text-sky-100">
            คำนวณยอดปิดบัญชีแบบลดต้นลดดอกตามจำนวนวันใช้งานจริง ไม่มีค่าปรับ และบันทึกปิดสัญญาพร้อมออกเลขที่ใบเสร็จ
          </p>
        </div>
      </div>

      {resultMsg && (
        <div
          className={`p-4 rounded-2xl border text-xs flex items-start gap-2.5 ${
            resultMsg.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {resultMsg.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{resultMsg.text}</span>
        </div>
      )}

      {/* Settlement Calculator & Action Form */}
      <div className="bg-white rounded-3xl p-5 border border-slate-200 space-y-4">
        <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100 text-[#062B59]">
          <Calculator className="w-4 h-4 text-[#0866D8]" />
          <h3 className="text-sm font-bold">ดำเนินการปิดบัญชีสัญญาที่กำลังผ่อนชำระ</h3>
        </div>

        {activeContracts.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500">
            ขณะนี้ไม่มีสัญญาที่อยู่ในสถานะ Active สำหรับปิดบัญชี
          </p>
        ) : (
          <form onSubmit={handleCloseAccount} className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-6 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  เลือกสัญญาที่ต้องการปิดบัญชี
                </label>
                <select
                  value={selectedContractId}
                  onChange={(e) => setSelectedContractId(e.target.value)}
                  className="glass-input text-xs font-semibold"
                >
                  {activeContracts.map((c) => {
                    const remP = Math.max(
                      0,
                      (c.principalAmount || 0) - (c.verifiedPaidPrincipal || 0)
                    );
                    return (
                      <option key={c.id} value={c.id}>
                        {c.contractNumber} · {c.borrowerSnapshot.fullName} (ต้นคงเหลือ{' '}
                        {formatCurrencyTHB(remP)} ฿)
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    วันที่ปิดบัญชี
                  </label>
                  <input
                    type="date"
                    required
                    value={payoffDate}
                    onChange={(e) => setPayoffDate(e.target.value)}
                    className="glass-input text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    ประเภทการปิดบัญชี
                  </label>
                  <select
                    value={closureType}
                    onChange={(e) =>
                      setClosureType(
                        e.target.value as 'early_settlement' | 'scheduled_completion'
                      )
                    }
                    className="glass-input text-xs font-semibold"
                  >
                    <option value="early_settlement">ปิดบัญชีก่อนกำหนด (ลดต้นลดดอก)</option>
                    <option value="scheduled_completion">ชำระปิดยอดครบกำหนด</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    ช่องทางรับชำระปิดยอด
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) =>
                      setPaymentMethod(
                        e.target.value as 'bank_transfer' | 'promptpay' | 'cash' | 'other'
                      )
                    }
                    className="glass-input text-xs font-semibold"
                  >
                    <option value="bank_transfer">โอนเงินผ่านบัญชีธนาคาร</option>
                    <option value="promptpay">พร้อมเพย์ (PromptPay)</option>
                    <option value="cash">เงินสด</option>
                    <option value="other">ช่องทางอื่น</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    เลขอ้างอิงการรับเงิน (ถ้ามี)
                  </label>
                  <input
                    type="text"
                    value={referenceNo}
                    onChange={(e) => setReferenceNo(e.target.value)}
                    placeholder="เช่น REF-20261216"
                    className="glass-input text-xs font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  บันทึกเพิ่มเติม
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="ระบุหมายเหตุการปิดบัญชี..."
                  className="glass-input text-xs"
                />
              </div>
            </div>

            <div className="lg:col-span-6 bg-[#F5F8FC] rounded-2xl p-4 sm:p-5 border border-slate-200 flex flex-col justify-between gap-4">
              {payoffSummary && selectedContract ? (
                <>
                  <div className="space-y-2.5 text-xs">
                    <div className="flex items-center justify-between text-[#062B59] font-bold pb-2 border-b border-slate-200">
                      <span>สรุปยอดปิดบัญชี ({selectedContract.contractNumber})</span>
                      <span className="font-mono text-[#0866D8]">
                        {selectedContract.annualInterestRate}% ต่อปี
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">เงินต้นคงเหลือสุทธิ</span>
                      <span className="font-mono font-bold text-[#062B59] tabular-nums">
                        {formatCurrencyTHB(payoffSummary.remainingPrincipal)} ฿
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">
                        ดอกเบี้ยคงค้าง ({payoffSummary.elapsedDays} วัน นับจาก{' '}
                        {formatThaiDate(payoffSummary.interestStartDate)})
                      </span>
                      <span className="font-mono font-bold text-[#062B59] tabular-nums">
                        {formatCurrencyTHB(payoffSummary.accruedInterest)} ฿
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">ส่วนลดดอกเบี้ยเมื่อปิดก่อนกำหนด</span>
                      <span className="font-mono font-bold text-emerald-700 tabular-nums">
                        -{formatCurrencyTHB(payoffSummary.interestSaved)} ฿
                      </span>
                    </div>
                    {payoffSummary.collectionFee > 0 && (
                      <div className="flex justify-between gap-2 text-red-700">
                        <span>
                          ค่าติดตามทวงถามค้างชำระ ({feeSummary?.feeBreakdownLabel || '50/100/ลงพื้นที่ 400'})
                        </span>
                        <span className="font-mono font-bold tabular-nums shrink-0">
                          +{formatCurrencyTHB(payoffSummary.collectionFee)} ฿
                        </span>
                      </div>
                    )}
                    <div className="pt-2 border-t border-slate-200 flex justify-between items-baseline">
                      <span className="font-bold text-[#062B59]">ยอดปิดบัญชีสุทธิที่ต้องรับ</span>
                      <span className="text-2xl font-extrabold font-mono text-[#0866D8] tabular-nums">
                        {formatCurrencyTHB(payoffSummary.earlyPayoffTotal)} ฿
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-start gap-2 text-[11px] text-slate-500">
                      <ShieldCheck className="w-4 h-4 text-[#0866D8] shrink-0 mt-0.5" />
                      <span>
                        ระบบจะบันทึกใบเสร็จปิดบัญชี ปรับสถานะทุกงวดที่เหลือเป็นชำระแล้ว และเปลี่ยนสถานะสัญญาเป็นชำระครบถ้วน (Completed) ทันที
                      </span>
                    </div>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full min-h-[46px] royal-btn rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {submitting ? 'กำลังบันทึกปิดบัญชี...' : 'ยืนยันรับเงินและปิดบัญชีสัญญา'}
                    </button>
                  </div>
                </>
              ) : null}
            </div>
          </form>
        )}
      </div>

      {/* Completed / Closed Contracts Archive */}
      <div className="bg-white rounded-3xl p-5 border border-slate-200 space-y-3">
        <h3 className="text-sm font-bold text-[#062B59]">
          ประวัติสัญญาที่ปิดบัญชีแล้ว ({completedContracts.length})
        </h3>
        {completedContracts.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">ยังไม่มีสัญญาที่ปิดบัญชีแล้ว</p>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden space-y-2.5">
              {completedContracts.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onSelectContract(c.id)}
                  className="w-full text-left rounded-2xl border border-slate-200 bg-[#F8FAFD] p-3.5 space-y-2 text-xs cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-mono font-bold text-[#0866D8]">{c.contractNumber}</div>
                      <div className="font-bold text-[#062B59] mt-0.5">
                        {c.borrowerSnapshot.fullName}
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold whitespace-nowrap">
                      {c.closureType === 'early_settlement'
                        ? 'ปิดก่อนกำหนด'
                        : 'ครบตามกำหนด'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] pt-2 border-t border-slate-200/70">
                    <span className="text-slate-500">
                      ปิดเมื่อ {formatThaiDate(c.closedAt || c.maturityDate)}
                    </span>
                    <span className="font-mono font-bold text-emerald-700 tabular-nums">
                      รับรวม {formatCurrencyTHB(c.verifiedPaidTotal)} ฿
                    </span>
                  </div>
                </button>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[700px] text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 font-semibold whitespace-nowrap">
                    <th className="py-3 px-3">เลขที่สัญญา</th>
                    <th className="py-3 px-3">ผู้กู้</th>
                    <th className="py-3 px-3">ประเภทการปิดบัญชี</th>
                    <th className="py-3 px-3">วันที่ปิดบัญชี</th>
                    <th className="py-3 px-3 text-right">เงินต้น</th>
                    <th className="py-3 px-3 text-right">ยอดรับชำระรวม</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {completedContracts.map((c) => (
                    <tr
                      key={c.id}
                      onClick={() => onSelectContract(c.id)}
                      className="hover:bg-[#F5F8FC] cursor-pointer"
                    >
                      <td className="py-3 px-3 font-mono font-bold text-[#0866D8] whitespace-nowrap">
                        {c.contractNumber}
                      </td>
                      <td className="py-3 px-3 font-semibold text-[#062B59]">
                        {c.borrowerSnapshot.fullName}
                      </td>
                      <td className="py-3 px-3 text-slate-600 whitespace-nowrap">
                        {c.closureType === 'early_settlement'
                          ? 'ปิดบัญชีก่อนกำหนด'
                          : 'ชำระครบตามกำหนด'}
                      </td>
                      <td className="py-3 px-3 text-slate-600 whitespace-nowrap">
                        {formatThaiDate(c.closedAt || c.maturityDate)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatCurrencyTHB(c.principalAmount)} ฿
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-emerald-700 tabular-nums whitespace-nowrap">
                        {formatCurrencyTHB(c.verifiedPaidTotal)} ฿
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
