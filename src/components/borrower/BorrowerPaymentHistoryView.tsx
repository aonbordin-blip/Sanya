import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  Receipt,
  Upload,
  X,
} from 'lucide-react';
import { downloadReceiptPdf } from '../../lib/pdfClient';
import {
  formatCurrencyTHB,
  formatThaiDate,
  PAYMENT_STATUS_LABELS,
} from '../../lib/thaiLegal';
import type { LoanContract, LoanPayment } from '../../types/loan';

const PAYMENT_METHOD_LABELS: Record<LoanPayment['paymentMethod'], string> = {
  bank_transfer: 'โอนเงินผ่านบัญชีธนาคาร',
  promptpay: 'พร้อมเพย์ (PromptPay)',
  cash: 'เงินสด',
  other: 'ช่องทางอื่น',
};

interface BorrowerPaymentHistoryViewProps {
  uid: string;
  contracts: LoanContract[];
  paymentsMap: Record<string, LoanPayment[]>;
  onGoSubmitPayment: (contractId: string, installmentId?: string) => void;
}

export const BorrowerPaymentHistoryView: React.FC<BorrowerPaymentHistoryViewProps> = ({
  uid,
  contracts,
  paymentsMap,
  onGoSubmitPayment,
}) => {
  const ownContracts = useMemo(
    () => contracts.filter((c) => c.borrowerId === uid),
    [contracts, uid]
  );

  const [statusFilter, setStatusFilter] = useState<
    'all' | 'pending_verification' | 'approved' | 'rejected'
  >('all');
  const [contractFilter, setContractFilter] = useState<string>('all');
  const [previewSlipUrl, setPreviewSlipUrl] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const statusCounts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    let total = 0;
    for (const c of ownContracts) {
      if (contractFilter !== 'all' && c.id !== contractFilter) continue;
      for (const p of paymentsMap[c.id] || []) {
        total += 1;
        if (p.status === 'pending_verification') pending += 1;
        else if (p.status === 'approved') approved += 1;
        else if (p.status === 'rejected') rejected += 1;
      }
    }
    return { all: total, pending_verification: pending, approved, rejected };
  }, [ownContracts, paymentsMap, contractFilter]);

  const rows = useMemo(() => {
    const list: Array<{ payment: LoanPayment; contract: LoanContract }> = [];
    for (const c of ownContracts) {
      if (contractFilter !== 'all' && c.id !== contractFilter) continue;
      for (const p of paymentsMap[c.id] || []) {
        if (statusFilter !== 'all' && p.status !== statusFilter) continue;
        list.push({ payment: p, contract: c });
      }
    }
    return list.sort((a, b) =>
      String(b.payment.createdAt || '').localeCompare(String(a.payment.createdAt || ''))
    );
  }, [ownContracts, paymentsMap, statusFilter, contractFilter]);

  const handleDownloadReceipt = async (contract: LoanContract, payment: LoanPayment) => {
    setDownloadingId(payment.id);
    setPdfError(null);
    try {
      const remainingTotal = Math.max(
        0,
        (Number(contract.totalRepayable) || 0) - (Number(contract.verifiedPaidTotal) || 0)
      );
      await downloadReceiptPdf({
        contract,
        payment,
        remainingTotal,
      });
    } catch (err: any) {
      setPdfError(err?.message || 'ไม่สามารถสร้างไฟล์ PDF ใบรับเงินได้');
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg sm:text-xl font-extrabold text-[#062B59]">ประวัติการชำระ</h1>
        <p className="text-xs text-slate-600">
          ตรวจสอบสถานะการยืนยันสลิป ใบรับเงิน และเหตุผลกรณีต้องส่งหลักฐานใหม่
        </p>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          {(
            [
              { id: 'all', label: `ทั้งหมด (${statusCounts.all})` },
              { id: 'pending_verification', label: `รอตรวจสอบ (${statusCounts.pending_verification})` },
              { id: 'approved', label: `ยืนยันแล้ว (${statusCounts.approved})` },
              { id: 'rejected', label: `ถูกปฏิเสธ (${statusCounts.rejected})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                statusFilter === tab.id
                  ? 'bg-[#0866D8] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <select
          value={contractFilter}
          onChange={(e) => setContractFilter(e.target.value)}
          className="min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs font-semibold text-[#062B59]"
        >
          <option value="all">ทุกสัญญา</option>
          {ownContracts.map((c) => (
            <option key={c.id} value={c.id}>
              {c.contractNumber}
            </option>
          ))}
        </select>
      </div>

      {pdfError && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
          {pdfError}
        </div>
      )}

      {rows.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
          <Receipt className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-[#062B59]">ไม่พบประวัติการชำระเงิน</p>
          <p className="text-xs text-slate-500">
            รายการชำระเงินที่คุณส่งหลักฐานจะปรากฏที่นี่
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {rows.map(({ payment, contract }) => {
            const isApproved = payment.status === 'approved';
            const isRejected = payment.status === 'rejected';
            return (
              <article
                key={payment.id}
                className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-extrabold text-[#062B59] tabular-nums">
                        {contract.contractNumber} · งวดที่ {payment.installmentNumber}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold ${
                          isApproved
                            ? 'bg-emerald-50 text-emerald-700'
                            : isRejected
                              ? 'bg-red-50 text-red-700'
                              : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {isApproved ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : isRejected ? (
                          <AlertCircle className="w-3 h-3" />
                        ) : (
                          <Clock className="w-3 h-3" />
                        )}
                        <span>{PAYMENT_STATUS_LABELS[payment.status]}</span>
                      </span>
                    </div>
                    <div className="text-xs text-slate-600">
                      วันที่โอน: {formatThaiDate(payment.paymentDate)} ·{' '}
                      {PAYMENT_METHOD_LABELS[payment.paymentMethod]}
                      {payment.referenceNo ? ` · อ้างอิง ${payment.referenceNo}` : ''}
                    </div>
                  </div>

                  <div className="text-left sm:text-right">
                    <div className="text-base font-extrabold text-[#062B59] tabular-nums">
                      {formatCurrencyTHB(payment.amount)} บาท
                    </div>
                    {payment.receiptNumber && (
                      <div className="text-[11px] font-semibold text-emerald-700 tabular-nums">
                        เลขที่ใบรับเงิน: {payment.receiptNumber}
                      </div>
                    )}
                  </div>
                </div>

                {payment.status === 'pending_verification' && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                    <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <strong>สถานะ: รอผู้ให้กู้ตรวจสอบสลิป</strong> — ระบบส่งหลักฐานให้ผู้ให้กู้แล้ว เมื่อผู้ให้กู้ยืนยันยอดหนี้คงเหลือและใบรับเงิน PDF จะอัปเดตอัตโนมัติ
                    </div>
                  </div>
                )}

                {isRejected && payment.reviewerNote && (
                  <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
                    <strong>เหตุผลจากผู้ให้กู้:</strong> {payment.reviewerNote}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {payment.slipDataUrl && (
                    <button
                      type="button"
                      onClick={() => setPreviewSlipUrl(payment.slipDataUrl || null)}
                      className="min-h-[40px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#062B59] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>ดูรูปสลิป</span>
                    </button>
                  )}

                  {isApproved && (
                    <button
                      type="button"
                      disabled={downloadingId === payment.id}
                      onClick={() => void handleDownloadReceipt(contract, payment)}
                      className="min-h-[40px] px-3.5 rounded-xl bg-[#062B59] hover:bg-[#083874] disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>
                        {downloadingId === payment.id ? 'กำลังสร้าง...' : 'ใบรับเงิน PDF'}
                      </span>
                    </button>
                  )}

                  {isRejected && contract.status === 'active' && (
                    <button
                      type="button"
                      onClick={() =>
                        onGoSubmitPayment(contract.id, payment.installmentId)
                      }
                      className="min-h-[40px] px-3.5 rounded-xl bg-[#0866D8] hover:bg-[#0756B8] text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>ส่งหลักฐานใหม่</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Slip Lightbox Modal */}
      {previewSlipUrl && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewSlipUrl(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full p-3 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-extrabold text-[#062B59]">
                หลักฐานการชำระเงิน (สลิป)
              </span>
              <button
                type="button"
                onClick={() => setPreviewSlipUrl(null)}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                aria-label="ปิดหน้าต่าง"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={previewSlipUrl}
              alt="หลักฐานการโอนเงิน"
              className="w-full max-h-[70vh] object-contain rounded-xl bg-slate-50"
            />
          </div>
        </div>
      )}
    </div>
  );
};
