import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileImage,
  QrCode,
  Upload,
} from 'lucide-react';
import { formatFirestoreErrorMessage } from '../../lib/firebase';
import { submitPaymentWithSlip } from '../../lib/firestoreService';
import {
  formatCurrencyTHB,
  formatThaiDate,
  round2,
  validateImageUploadFile,
} from '../../lib/thaiLegal';
import type {
  LenderPaymentChannel,
  LoanContract,
  LoanInstallment,
  LoanPayment,
} from '../../types/loan';
import { ActionFeedbackPopup, type ActionFeedbackPopupData } from '../ActionFeedbackPopup';
import { PaymentChannelsModal } from './PaymentChannelsModal';

const PAYMENT_METHOD_OPTIONS: Array<{
  value: LoanPayment['paymentMethod'];
  label: string;
}> = [
  { value: 'promptpay', label: 'พร้อมเพย์ (PromptPay)' },
  { value: 'bank_transfer', label: 'โอนเงินผ่านบัญชีธนาคาร' },
  { value: 'cash', label: 'เงินสด' },
  { value: 'other', label: 'ช่องทางอื่น' },
];

interface BorrowerPaymentSubmitViewProps {
  uid: string;
  displayName: string;
  contracts: LoanContract[];
  installmentsMap: Record<string, LoanInstallment[]>;
  paymentChannels?: LenderPaymentChannel[];
  preselectedContractId?: string;
  preselectedInstallmentId?: string;
  onSubmitted: () => void;
}

async function compressSlipToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 1000;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('ไม่สามารถประมวลผลรูปภาพสลิปได้'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/jpeg', 0.72);
        resolve(compressed);
      };
      img.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('ไม่สามารถเปิดไฟล์รูปภาพได้'));
    reader.readAsDataURL(file);
  });
}

export const BorrowerPaymentSubmitView: React.FC<BorrowerPaymentSubmitViewProps> = ({
  uid,
  displayName,
  contracts,
  installmentsMap,
  paymentChannels = [],
  preselectedContractId,
  preselectedInstallmentId,
  onSubmitted,
}) => {
  const [paymentChannelsOpen, setPaymentChannelsOpen] = useState(false);
  const activeContracts = useMemo(
    () => contracts.filter((c) => c.borrowerId === uid && c.status === 'active'),
    [contracts, uid]
  );

  const [contractId, setContractId] = useState<string>(
    preselectedContractId || activeContracts[0]?.id || ''
  );

  useEffect(() => {
    if (preselectedContractId) {
      setContractId(preselectedContractId);
    } else if (!contractId && activeContracts.length > 0) {
      setContractId(activeContracts[0].id);
    }
  }, [preselectedContractId, activeContracts, contractId]);

  const selectedContract = useMemo(
    () => activeContracts.find((c) => c.id === contractId) || null,
    [activeContracts, contractId]
  );

  const availableInstallments = useMemo(() => {
    if (!selectedContract) return [];
    const insts = installmentsMap[selectedContract.id] || [];
    return insts.filter(
      (i) => i.status === 'unpaid' || i.status === 'partial' || i.status === 'overdue'
    );
  }, [selectedContract, installmentsMap]);

  const [installmentId, setInstallmentId] = useState<string>(preselectedInstallmentId || '');
  const [amount, setAmount] = useState<string>('');
  const [paymentDate, setPaymentDate] = useState<string>(
    new Date().toISOString().slice(0, 10)
  );
  const [paymentMethod, setPaymentMethod] =
    useState<LoanPayment['paymentMethod']>('promptpay');
  const [referenceNo, setReferenceNo] = useState<string>('');
  const [slipDataUrl, setSlipDataUrl] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [feedbackPopup, setFeedbackPopup] = useState<ActionFeedbackPopupData | null>(null);

  useEffect(() => {
    if (availableInstallments.length === 0) {
      setInstallmentId('');
      setAmount('');
      return;
    }
    const preferred =
      (preselectedInstallmentId &&
        availableInstallments.find((i) => i.id === preselectedInstallmentId)) ||
      availableInstallments.find((i) => i.id === installmentId) ||
      availableInstallments[0];
    if (preferred) {
      setInstallmentId(preferred.id);
      const rem = Math.max(
        0,
        round2((Number(preferred.totalDue) || 0) - (Number(preferred.paidAmount) || 0))
      );
      setAmount(String(rem));
    }
  }, [availableInstallments, preselectedInstallmentId]);

  const selectedInstallment = useMemo(
    () => availableInstallments.find((i) => i.id === installmentId) || null,
    [availableInstallments, installmentId]
  );

  const handleInstallmentChange = (nextId: string) => {
    setInstallmentId(nextId);
    const inst = availableInstallments.find((i) => i.id === nextId);
    if (inst) {
      const rem = Math.max(
        0,
        round2((Number(inst.totalDue) || 0) - (Number(inst.paidAmount) || 0))
      );
      setAmount(String(rem));
    }
  };

  const handleSlipFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    const check = validateImageUploadFile(file, 10 * 1024 * 1024);
    if (!check.valid) {
      setErrorMsg(check.error || 'ไฟล์รูปภาพไม่ถูกต้อง');
      return;
    }
    try {
      const compressed = await compressSlipToDataUrl(file);
      if (compressed.length > 350000) {
        setErrorMsg('รูปภาพสลิปมีขนาดใหญ่เกินไป กรุณาเลือกไฟล์ที่มีความละเอียดน้อยลง');
        return;
      }
      setSlipDataUrl(compressed);
    } catch (err: any) {
      setErrorMsg(err?.message || 'ไม่สามารถอ่านไฟล์สลิปได้');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!selectedContract) {
      setErrorMsg('กรุณาเลือกสัญญากู้ยืมที่ต้องการชำระ');
      return;
    }
    if (!selectedInstallment) {
      setErrorMsg('กรุณาเลือกงวดที่ต้องการส่งหลักฐานการชำระ');
      return;
    }
    const parsedAmount = round2(parseFloat(amount) || 0);
    if (parsedAmount <= 0) {
      setErrorMsg('ยอดที่โอนชำระต้องมากกว่า 0 บาท');
      return;
    }
    if (!paymentDate) {
      setErrorMsg('กรุณาระบุวันที่โอนชำระเงิน');
      return;
    }
    if (paymentMethod !== 'cash' && !slipDataUrl && !referenceNo.trim()) {
      setErrorMsg('กรุณาแนบสลิปโอนเงิน หรือระบุเลขอ้างอิงการทำรายการ');
      return;
    }

    setSubmitting(true);
    try {
      await submitPaymentWithSlip({
        contract: selectedContract,
        installment: selectedInstallment,
        actorUid: uid,
        actorRole: 'borrower',
        actorName: displayName,
        amount: parsedAmount,
        paymentDate,
        paymentMethod,
        referenceNo,
        slipDataUrl,
      });
      const instNo = selectedInstallment.installmentNumber;
      const contractNo = selectedContract.contractNumber;
      setSlipDataUrl('');
      setReferenceNo('');
      setSuccessMsg(
        `ส่งหลักฐานการชำระเงินงวดที่ ${instNo} จำนวน ${formatCurrencyTHB(
          parsedAmount
        )} บาท เรียบร้อยแล้ว กำลังรอผู้ให้กู้ตรวจสอบ`
      );
      setFeedbackPopup({
        variant: 'next_step',
        badgeText: 'ส่งสลิปสำเร็จ',
        title: `ส่งหลักฐานชำระงวดที่ ${instNo} เรียบร้อยแล้ว`,
        message: `รายการชำระสัญญา ${contractNo} จำนวน ${formatCurrencyTHB(parsedAmount)} บาท ถูกบันทึกเข้าสู่ระบบเรียบร้อยแล้ว`,
        nextStepTitle: 'สถานะถัดไป: รอผู้ให้กู้ตรวจสอบสลิป',
        nextStepText:
          'ผู้ให้กู้จะได้รับแจ้งเตือนเพื่อตรวจสอบสลิปโอนเงิน เมื่อผู้ให้กู้ยืนยันรับชำระแล้ว ยอดหนี้คงเหลือจะลดลงและระบบจะออกใบรับเงิน PDF ให้ท่านโดยอัตโนมัติ',
        primaryActionLabel: 'ดูประวัติการชำระ',
        onPrimaryAction: onSubmitted,
        dismissLabel: 'ส่งรายการอื่นต่อ',
      });
    } catch (err: unknown) {
      setErrorMsg(
        formatFirestoreErrorMessage(err) || 'ไม่สามารถส่งหลักฐานการชำระเงินได้'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-extrabold text-[#062B59]">
            ส่งหลักฐานการชำระเงิน
          </h1>
          <p className="text-xs text-slate-600">
            แนบสลิปโอนเงินเพื่อส่งให้ผู้ให้กู้ตรวจสอบและออกใบรับเงินอิเล็กทรอนิกส์
          </p>
        </div>

        <button
          type="button"
          onClick={() => setPaymentChannelsOpen(true)}
          className="inline-flex items-center justify-center gap-2 px-4 min-h-[42px] rounded-xl bg-[#062B59] hover:bg-[#093A77] text-white text-xs font-bold whitespace-nowrap cursor-pointer shadow-xs shrink-0"
        >
          <QrCode className="w-4 h-4 text-[#E8B94F]" />
          <span>ดูบัญชีโอน &amp; QR Code ผู้ให้กู้</span>
        </button>
      </div>

      {successMsg && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 space-y-3">
          <div className="flex items-start gap-2.5 text-xs text-emerald-900">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <div className="font-semibold leading-relaxed">{successMsg}</div>
          </div>
          <button
            type="button"
            onClick={onSubmitted}
            className="min-h-[42px] px-4 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold cursor-pointer"
          >
            ดูประวัติการชำระ
          </button>
        </div>
      )}

      {activeContracts.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
          <AlertCircle className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-[#062B59]">
            ยังไม่มีสัญญาที่มีผลบังคับใช้ในขณะนี้
          </p>
          <p className="text-xs text-slate-500">
            เมื่อสัญญาลงนามครบทั้งสองฝ่ายและมีสถานะกำลังผ่อนชำระ จึงจะสามารถส่งหลักฐานการชำระได้
          </p>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4"
        >
          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Select Contract */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-[#062B59]">
              เลือกสัญญากู้ยืม
            </label>
            <select
              value={contractId}
              onChange={(e) => setContractId(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-xs font-semibold text-[#062B59]"
            >
              {activeContracts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.contractNumber} — ผู้ให้กู้: {c.lenderSnapshot?.fullName || '-'}
                </option>
              ))}
            </select>
          </div>

          {/* Select Installment */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-[#062B59]">
              เลือกงวดที่ต้องการชำระ
            </label>
            {availableInstallments.length === 0 ? (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
                ไม่มีงวดที่ค้างชำระ หรือมีรายการที่ส่งหลักฐานรอผู้ให้กู้ตรวจสอบอยู่แล้ว
              </div>
            ) : (
              <select
                value={installmentId}
                onChange={(e) => handleInstallmentChange(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-xs font-semibold text-[#062B59]"
              >
                {availableInstallments.map((inst) => {
                  const rem = Math.max(
                    0,
                    (Number(inst.totalDue) || 0) - (Number(inst.paidAmount) || 0)
                  );
                  return (
                    <option key={inst.id} value={inst.id}>
                      งวดที่ {inst.installmentNumber} · ครบกำหนด {formatThaiDate(inst.dueDate)} · ยอด{' '}
                      {formatCurrencyTHB(rem)} บาท
                    </option>
                  );
                })}
              </select>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[#062B59]">
                จำนวนเงินที่ชำระ (บาท)
              </label>
              <input
                type="number"
                step="0.01"
                min="1"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-xs font-bold text-[#062B59] tabular-nums"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[#062B59]">
                วันที่โอนชำระเงิน
              </label>
              <input
                type="date"
                required
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-xs font-semibold text-[#062B59]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[#062B59]">
                ช่องทางการชำระเงิน
              </label>
              <select
                value={paymentMethod}
                onChange={(e) =>
                  setPaymentMethod(e.target.value as LoanPayment['paymentMethod'])
                }
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-xs font-semibold text-[#062B59]"
              >
                {PAYMENT_METHOD_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[#062B59]">
                เลขอ้างอิงสลิป / หมายเหตุ
              </label>
              <input
                type="text"
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
                placeholder="เช่น REF123456 หรือ โอนพร้อมเพย์"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-xs text-[#062B59]"
              />
            </div>
          </div>

          {/* Slip Upload */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-[#062B59]">
              แนบรูปสลิปการโอนเงิน (JPEG / PNG / WebP)
            </label>
            <label className="flex flex-col items-center justify-center gap-2 p-5 rounded-2xl border border-dashed border-slate-300 hover:border-[#0866D8] bg-[#F5F8FC] cursor-pointer text-center">
              <FileImage className="w-6 h-6 text-[#0866D8]" />
              <span className="text-xs font-bold text-[#062B59]">
                {slipDataUrl ? 'เปลี่ยนรูปสลิปโอนเงิน' : 'แตะเพื่อเลือกรูปสลิปโอนเงิน'}
              </span>
              <span className="text-[11px] text-slate-500">
                ระบบจะบีบอัดรูปอัตโนมัติและคำนวณแฮช SHA-256 เพื่อป้องกันการปลอมแปลง
              </span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => void handleSlipFileChange(e)}
                className="hidden"
              />
            </label>

            {slipDataUrl && (
              <div className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 bg-white">
                <img
                  src={slipDataUrl}
                  alt="ตัวอย่างสลิป"
                  className="w-16 h-16 rounded-lg object-cover border border-slate-200"
                />
                <div className="flex-1 text-xs text-slate-600">
                  <div className="font-bold text-emerald-700">แนบสลิปเรียบร้อยแล้ว</div>
                  <div>พร้อมส่งให้ผู้ให้กู้ตรวจสอบ</div>
                </div>
                <button
                  type="button"
                  onClick={() => setSlipDataUrl('')}
                  className="min-h-[36px] px-3 text-xs font-bold text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                >
                  ลบรูป
                </button>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting || availableInstallments.length === 0}
            className="w-full min-h-[48px] bg-[#0866D8] hover:bg-[#0756B8] disabled:opacity-50 text-white rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>
              {submitting ? 'กำลังส่งหลักฐาน...' : 'ส่งหลักฐานการชำระให้ผู้ให้กู้ตรวจสอบ'}
            </span>
          </button>
        </form>
      )}

      <ActionFeedbackPopup
        popup={feedbackPopup}
        onClose={() => setFeedbackPopup(null)}
      />

      <PaymentChannelsModal
        open={paymentChannelsOpen}
        channels={paymentChannels}
        lenderName={selectedContract?.lenderSnapshot?.fullName}
        onClose={() => setPaymentChannelsOpen(false)}
      />
    </div>
  );
};
