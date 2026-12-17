import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  Receipt,
  Search,
  X,
  XCircle,
} from 'lucide-react';
import { formatFirestoreErrorMessage } from '../../lib/firebase';
import { reviewPaymentSubmission } from '../../lib/firestoreService';
import { downloadReceiptPdf } from '../../lib/pdfClient';
import {
  formatCurrencyTHB,
  formatThaiDate,
  PAYMENT_STATUS_LABELS,
  validateRejectionReason,
} from '../../lib/thaiLegal';
import type { LoanContract, LoanInstallment, LoanPayment } from '../../types/loan';
import { ActionFeedbackPopup, type ActionFeedbackPopupData } from '../ActionFeedbackPopup';
import { MarqueeText } from '../MarqueeText';

interface LenderPaymentsViewProps {
  lenderUid: string;
  lenderName: string;
  contracts: LoanContract[];
  installmentsMap: Record<string, LoanInstallment[]>;
  paymentsMap: Record<string, LoanPayment[]>;
  onSelectContract: (contractId: string) => void;
}

export const LenderPaymentsView: React.FC<LenderPaymentsViewProps> = ({
  lenderUid,
  lenderName,
  contracts,
  installmentsMap,
  paymentsMap,
  onSelectContract,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending_verification' | 'approved' | 'rejected'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [noteByPaymentId, setNoteByPaymentId] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [slipModalUrl, setSlipModalUrl] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [actionPopup, setActionPopup] = useState<ActionFeedbackPopupData | null>(null);

  const allEntries = useMemo(() => {
    const cMap = new Map(contracts.map((c) => [c.id, c]));
    const rows: Array<{
      payment: LoanPayment;
      contract: LoanContract;
      installment?: LoanInstallment;
    }> = [];
    for (const [cid, list] of Object.entries(paymentsMap)) {
      const c = cMap.get(cid);
      if (!c) continue;
      const insts = installmentsMap[cid] || [];
      for (const p of list) {
        const inst =
          insts.find((i) => i.id === p.installmentId) ||
          insts.find((i) => i.installmentNumber === p.installmentNumber);
        rows.push({ payment: p, contract: c, installment: inst });
      }
    }
    return rows.sort((a, b) =>
      String(b.payment.createdAt || '').localeCompare(String(a.payment.createdAt || ''))
    );
  }, [contracts, installmentsMap, paymentsMap]);

  const pendingEntries = useMemo(
    () => allEntries.filter((r) => r.payment.status === 'pending_verification'),
    [allEntries]
  );

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allEntries.filter((r) => {
      if (statusFilter !== 'all' && r.payment.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.contract.contractNumber.toLowerCase().includes(q) ||
        r.contract.borrowerSnapshot.fullName.toLowerCase().includes(q) ||
        (r.payment.receiptNumber || '').toLowerCase().includes(q) ||
        (r.payment.referenceNo || '').toLowerCase().includes(q)
      );
    });
  }, [allEntries, statusFilter, searchQuery]);

  const handleReview = async (
    entry: { payment: LoanPayment; contract: LoanContract; installment?: LoanInstallment },
    decision: 'approved' | 'rejected'
  ) => {
    const note = noteByPaymentId[entry.payment.id] || '';
    if (decision === 'rejected') {
      const check = validateRejectionReason(note);
      if (!check.valid) {
        setFeedback({ type: 'err', text: check.error || 'กรุณาระบุเหตุผลการปฏิเสธอย่างน้อย 3 ตัวอักษร' });
        return;
      }
    }
    const inst = entry.installment || {
      id: entry.payment.installmentId,
      contractId: entry.contract.id,
      lenderId: entry.contract.lenderId,
      borrowerId: entry.contract.borrowerId,
      installmentNumber: entry.payment.installmentNumber,
      dueDate: entry.payment.paymentDate,
      principalDue: entry.payment.amount,
      interestDue: 0,
      totalDue: entry.payment.amount,
      paidAmount: 0,
      status: 'pending_verification' as const,
    };

    setBusyId(entry.payment.id);
    setFeedback(null);
    try {
      await reviewPaymentSubmission({
        contract: entry.contract,
        installment: inst,
        payment: entry.payment,
        allPayments: paymentsMap[entry.contract.id] || [],
        allInstallments: installmentsMap[entry.contract.id] || [inst],
        lenderUid,
        lenderName,
        decision,
        reviewerNote: note || (decision === 'approved' ? 'ผู้ให้กู้ตรวจสอบสลิปถูกต้องแล้ว' : ''),
      });
      setFeedback({
        type: 'ok',
        text:
          decision === 'approved'
            ? `อนุมัติรับชำระงวดที่ ${entry.payment.installmentNumber} (${entry.contract.contractNumber}) และออกใบรับเงินเรียบร้อย`
            : `ปฏิเสธหลักฐานงวดที่ ${entry.payment.installmentNumber} (${entry.contract.contractNumber}) เรียบร้อย`,
      });
      if (decision === 'approved') {
        setActionPopup({
          variant: 'celebration',
          badgeText: 'ยืนยันรับชำระแล้ว',
          title: `🎉 อนุมัติรับชำระงวดที่ ${entry.payment.installmentNumber} สำเร็จ`,
          message: `รับชำระเงินจำนวน ${formatCurrencyTHB(entry.payment.amount)} บาท จากคุณ ${entry.contract.borrowerSnapshot.fullName} เรียบร้อยแล้ว`,
          nextStepTitle: 'การอัปเดตและแจ้งเตือน',
          nextStepText: 'ระบบหักยอดหนี้คงเหลือ ออกใบรับเงินอิเล็กทรอนิกส์ (PDF) และส่งแจ้งเตือนแสดงความยินดีไปยังผู้กู้เรียบร้อยแล้ว',
          primaryActionLabel: 'เปิดหน้าสัญญา',
          onPrimaryAction: () => onSelectContract(entry.contract.id),
          dismissLabel: 'ปิด',
        });
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: `ดำเนินการไม่สำเร็จ: ${formatFirestoreErrorMessage(err)}`,
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDownloadReceipt = async (contract: LoanContract, payment: LoanPayment) => {
    setDownloadingId(payment.id);
    try {
      await downloadReceiptPdf({
        contract,
        payment,
        remainingTotal: Math.max(0, (contract.totalRepayable || 0) - (contract.verifiedPaidTotal || 0)),
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: `ไม่สามารถดาวน์โหลดใบรับเงิน PDF: ${formatFirestoreErrorMessage(err)}`,
      });
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="royal-wave-header rounded-3xl p-5 text-white flex items-center gap-3">
        <div className="w-11 h-11 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
          <Receipt className="w-5 h-5 text-[#E8B94F]" />
        </div>
        <div>
          <h2 className="text-lg sm:text-xl font-bold">ตรวจสอบหลักฐานและประวัติการชำระเงิน</h2>
          <p className="text-xs text-sky-100">
            อนุมัติ/ปฏิเสธสลิปโอนเงินของผู้กู้ ออกใบรับเงิน PDF อัตโนมัติ และตรวจสอบรายการรับชำระทั้งหมด
          </p>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-4 rounded-2xl text-xs flex items-start gap-2.5 border ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span className="flex-1">{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-0.5 cursor-pointer"
            aria-label="ปิดข้อความ"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Pending Verification Queue */}
      <div className="bg-white rounded-3xl p-5 border border-slate-200 space-y-4">
        <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
          <div className="flex items-center gap-2 text-[#062B59]">
            <Clock className="w-4 h-4 text-amber-600" />
            <h3 className="text-sm font-bold">
              คิวรอตรวจสอบสลิป ({pendingEntries.length} รายการ)
            </h3>
          </div>
        </div>

        {pendingEntries.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">
            ไม่มีหลักฐานการชำระเงินที่รอการตรวจสอบ
          </div>
        ) : (
          <div className="space-y-3">
            {pendingEntries.map((entry) => {
              const { payment, contract } = entry;
              const busy = busyId === payment.id;
              return (
                <div
                  key={payment.id}
                  className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="text-sm font-bold text-[#062B59]">
                        {contract.borrowerSnapshot.fullName} · งวดที่ {payment.installmentNumber}
                      </div>
                      <div className="text-xs text-slate-600 font-mono">
                        {contract.contractNumber} · โอนวันที่ {formatThaiDate(payment.paymentDate)}
                        {payment.referenceNo ? ` · อ้างอิง ${payment.referenceNo}` : ''}
                      </div>
                    </div>
                    <div className="text-left sm:text-right">
                      <div className="text-lg font-extrabold font-mono text-[#062B59] tabular-nums">
                        {formatCurrencyTHB(payment.amount)} ฿
                      </div>
                      <button
                        type="button"
                        onClick={() => onSelectContract(contract.id)}
                        className="text-[11px] font-semibold text-[#0866D8] hover:underline cursor-pointer"
                      >
                        เปิดหน้าสัญญา
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                    <div className="md:col-span-6">
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        หมายเหตุผู้ตรวจสอบ (บังคับระบุหากปฏิเสธ)
                      </label>
                      <input
                        type="text"
                        value={noteByPaymentId[payment.id] || ''}
                        onChange={(e) =>
                          setNoteByPaymentId((prev) => ({ ...prev, [payment.id]: e.target.value }))
                        }
                        placeholder="เช่น ยอดถูกต้อง / สลิปไม่ชัดกรุณาอัปโหลดใหม่"
                        className="glass-input text-xs"
                      />
                    </div>
                    <div className="md:col-span-6 grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center sm:justify-end gap-2">
                      {payment.slipDataUrl && (
                        <button
                          type="button"
                          onClick={() => setSlipModalUrl(payment.slipDataUrl || null)}
                          className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 min-h-[42px] rounded-xl bg-white border border-slate-200 text-xs font-semibold text-[#062B59] hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>ดูสลิป</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleReview(entry, 'rejected')}
                        className={`w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 min-h-[42px] rounded-xl bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs font-bold cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                          payment.slipDataUrl ? '' : 'col-span-1'
                        }`}
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>ปฏิเสธ</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleReview(entry, 'approved')}
                        className={`w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 min-h-[42px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                          payment.slipDataUrl ? 'col-span-2' : 'col-span-1'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{busy ? 'กำลังบันทึก...' : 'อนุมัติรับชำระ'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Complete Ledger */}
      <div className="bg-white rounded-3xl p-5 border border-slate-200 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-[#062B59]">
            ทะเบียนรายการแจ้งชำระเงินทั้งหมด ({filteredEntries.length})
          </h3>
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-56">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหาผู้กู้ เลขสัญญา เลขใบเสร็จ..."
                className="glass-input !pl-9 text-xs"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              aria-label="กรองสถานะการชำระ"
              className="glass-input sm:!w-auto text-xs font-semibold"
            >
              <option value="all">ทุกสถานะ</option>
              <option value="pending_verification">รอตรวจสอบ</option>
              <option value="approved">ยืนยันแล้ว</option>
              <option value="rejected">ปฏิเสธ</option>
            </select>
          </div>
        </div>

        {filteredEntries.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500">ไม่พบรายการชำระเงิน</p>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden space-y-3">
              {filteredEntries.map(({ payment, contract }) => (
                <div
                  key={payment.id}
                  className="rounded-2xl border border-slate-200 bg-[#F8FAFD] p-3.5 space-y-2.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-[#062B59] break-words">
                        {contract.borrowerSnapshot.fullName}
                      </div>
                      <button
                        type="button"
                        onClick={() => onSelectContract(contract.id)}
                        className="font-mono text-[11px] text-[#0866D8] hover:underline cursor-pointer"
                      >
                        {contract.contractNumber} · งวดที่ {payment.installmentNumber}
                      </button>
                    </div>
                    <span
                      className={`font-semibold text-[11px] whitespace-nowrap shrink-0 ${
                        payment.status === 'approved'
                          ? 'text-emerald-700'
                          : payment.status === 'rejected'
                            ? 'text-red-700'
                            : 'text-amber-700'
                      }`}
                    >
                      {PAYMENT_STATUS_LABELS[payment.status]}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70">
                    <div className="text-[11px] text-slate-600 space-y-0.5">
                      <div>โอนวันที่ {formatThaiDate(payment.paymentDate)}</div>
                      {payment.receiptNumber && (
                        <div className="font-mono font-semibold text-[#062B59]">
                          {payment.receiptNumber}
                        </div>
                      )}
                    </div>
                    <div className="font-mono font-extrabold text-sm text-[#062B59] tabular-nums shrink-0">
                      {formatCurrencyTHB(payment.amount)} ฿
                    </div>
                  </div>
                  {(payment.slipDataUrl || payment.status === 'approved') && (
                    <div className="flex items-center gap-2 pt-1">
                      {payment.slipDataUrl && (
                        <button
                          type="button"
                          onClick={() => setSlipModalUrl(payment.slipDataUrl || null)}
                          className="flex-1 min-h-[36px] rounded-xl border border-slate-200 bg-white text-slate-700 font-semibold cursor-pointer"
                        >
                          ดูสลิป
                        </button>
                      )}
                      {payment.status === 'approved' && (
                        <button
                          type="button"
                          disabled={downloadingId === payment.id}
                          onClick={() => handleDownloadReceipt(contract, payment)}
                          className="flex-1 inline-flex items-center justify-center gap-1 min-h-[36px] rounded-xl bg-[#EAF4FF] text-[#062B59] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>{downloadingId === payment.id ? '...' : 'ใบเสร็จ PDF'}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[760px] text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 font-semibold whitespace-nowrap">
                    <th className="py-3 px-3">วันที่โอน</th>
                    <th className="py-3 px-3">ผู้กู้ / สัญญา</th>
                    <th className="py-3 px-3">งวด</th>
                    <th className="py-3 px-3 text-right">จำนวนเงิน</th>
                    <th className="py-3 px-3">สถานะ</th>
                    <th className="py-3 px-3">เลขใบเสร็จ / หมายเหตุ</th>
                    <th className="py-3 px-3 text-right">เอกสาร</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredEntries.map(({ payment, contract }) => (
                    <tr key={payment.id} className="hover:bg-[#F5F8FC]">
                      <td className="py-3 px-3 whitespace-nowrap text-slate-700">
                        {formatThaiDate(payment.paymentDate)}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-bold text-[#062B59]">
                          {contract.borrowerSnapshot.fullName}
                        </div>
                        <button
                          type="button"
                          onClick={() => onSelectContract(contract.id)}
                          className="font-mono text-[11px] text-[#0866D8] hover:underline cursor-pointer"
                        >
                          {contract.contractNumber}
                        </button>
                      </td>
                      <td className="py-3 px-3 font-mono whitespace-nowrap">{payment.installmentNumber}</td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-[#062B59] tabular-nums whitespace-nowrap">
                        {formatCurrencyTHB(payment.amount)} ฿
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={`font-semibold ${
                            payment.status === 'approved'
                              ? 'text-emerald-700'
                              : payment.status === 'rejected'
                                ? 'text-red-700'
                                : 'text-amber-700'
                          }`}
                        >
                          {PAYMENT_STATUS_LABELS[payment.status]}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-slate-600 max-w-[200px]">
                        {payment.receiptNumber ? (
                          <span className="font-mono font-semibold text-[#062B59] block min-w-0">
                            <MarqueeText text={payment.receiptNumber} />
                          </span>
                        ) : (
                          <span className="block min-w-0">
                            <MarqueeText text={payment.reviewerNote || '-'} />
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {payment.slipDataUrl && (
                            <button
                              type="button"
                              onClick={() => setSlipModalUrl(payment.slipDataUrl || null)}
                              className="px-2.5 min-h-[34px] rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              สลิป
                            </button>
                          )}
                          {payment.status === 'approved' && (
                            <button
                              type="button"
                              disabled={downloadingId === payment.id}
                              onClick={() => handleDownloadReceipt(contract, payment)}
                              className="inline-flex items-center gap-1 px-2.5 min-h-[34px] rounded-lg bg-[#EAF4FF] text-[#062B59] font-semibold hover:bg-[#d8ebff] cursor-pointer disabled:opacity-50"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>{downloadingId === payment.id ? '...' : 'ใบเสร็จ'}</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Slip Lightbox Modal */}
      {slipModalUrl && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSlipModalUrl(null)}
        >
          <div
            className="bg-white rounded-3xl max-w-lg w-full p-4 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-[#062B59]">หลักฐานสลิปการโอนเงิน</h4>
              <button
                type="button"
                onClick={() => setSlipModalUrl(null)}
                className="min-w-[36px] min-h-[36px] rounded-xl hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                aria-label="ปิดหน้าต่าง"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={slipModalUrl}
              alt="หลักฐานการโอนเงิน"
              className="w-full max-h-[70vh] object-contain rounded-2xl border border-slate-200"
            />
          </div>
        </div>
      )}

      <ActionFeedbackPopup
        popup={actionPopup}
        onClose={() => setActionPopup(null)}
      />
    </div>
  );
};
