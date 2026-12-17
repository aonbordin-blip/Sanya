import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Eye,
  EyeOff,
  Lock,
  Trash2,
  X,
} from 'lucide-react';
import { formatFirestoreErrorMessage } from '../../lib/firebase';
import {
  clearAllSystemDataByLender,
  ensureLenderWipeCodeInFirestore,
} from '../../lib/firestoreService';
import type { LoanContract } from '../../types/loan';
import { RtdbPermissionGuide } from '../RtdbPermissionGuide';

interface SystemWipeModalProps {
  open: boolean;
  lenderUid: string;
  contracts: LoanContract[];
  onClose: () => void;
  onSuccess: (summary: {
    deletedContracts: number;
    deletedBorrowers: number;
    deletedInvites: number;
  }) => void;
}

export const SystemWipeModal: React.FC<SystemWipeModalProps> = ({
  open,
  lenderUid,
  contracts,
  onClose,
  onSuccess,
}) => {
  const [confirmationCode, setConfirmationCode] = useState('');
  const [showCode, setShowCode] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open && lenderUid) {
      void ensureLenderWipeCodeInFirestore(lenderUid);
    }
  }, [open, lenderUid]);

  if (!open) return null;

  const resetAndClose = () => {
    if (submitting) return;
    setConfirmationCode('');
    setShowCode(false);
    setAcknowledged(false);
    setError(null);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!acknowledged) {
      setError('กรุณาติ๊กถูกเพื่อยืนยันความเข้าใจก่อนล้างข้อมูลทั้งหมด');
      return;
    }
    if (!confirmationCode.trim()) {
      setError('กรุณากรอกรหัสยืนยันผู้ดูแลระบบ');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const result = await clearAllSystemDataByLender({
        lenderUid,
        confirmationCode: confirmationCode.trim(),
        contracts,
      });
      setConfirmationCode('');
      setAcknowledged(false);
      setShowCode(false);
      onSuccess(result);
    } catch (err) {
      setError(formatFirestoreErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={resetAndClose}
    >
      <div
        className="bg-white rounded-3xl border border-red-200 max-w-lg w-full p-5 sm:p-6 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-red-50 border border-red-200 flex items-center justify-center shrink-0">
              <Trash2 className="w-5 h-5 text-red-700" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <h3 className="text-base sm:text-lg font-extrabold text-red-900">
                ล้างข้อมูลทั้งหมดในระบบ
              </h3>
              <p className="text-xs text-slate-500">
                ตรวจสอบกับแฮชรหัสยืนยันใน Firestore users (ค่าเริ่มต้นคือ Aonbordin)
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={resetAndClose}
            aria-label="ปิดหน้าต่างล้างข้อมูล"
            className="min-w-[40px] min-h-[40px] rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 rounded-2xl bg-red-50/75 border border-red-200 text-xs text-red-900 space-y-2 leading-relaxed">
          <div className="flex items-center gap-2 font-bold text-red-900">
            <AlertTriangle className="w-4 h-4 shrink-0 text-red-700" />
            <span>รายการข้อมูลที่จะถูกล้างออกถาวร:</span>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-red-800">
            <li>สัญญากู้ยืมทั้งหมด แบบร่างสัญญา ตารางงวดผ่อนชำระ และบันทึก Audit</li>
            <li>ทะเบียนผู้กู้ รายชื่อผู้ติดต่อ สลิปชำระเงิน ลิงก์เชิญ คำขอกู้ และการแจ้งเตือน</li>
          </ul>
          <div className="pt-1 text-[11px] font-semibold text-emerald-800">
            * บัญชีผู้ให้กู้หลัก และข้อมูลโปรไฟล์ส่วนตัวของคุณจะถูกเก็บรักษาไว้ตามเดิม
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 space-y-2">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
            {(error.includes('Realtime Database') || error.includes('PERMISSION_DENIED')) && (
              <RtdbPermissionGuide />
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="flex items-center gap-1.5 text-xs font-bold text-[#062B59] mb-1.5">
              <Lock className="w-3.5 h-3.5 text-[#0866D8]" />
              <span>รหัสยืนยันผู้ดูแลระบบ *</span>
            </label>
            <div className="relative">
              <input
                type={showCode ? 'text' : 'password'}
                autoComplete="off"
                required
                value={confirmationCode}
                onChange={(e) => setConfirmationCode(e.target.value)}
                placeholder="กรอกรหัสยืนยันเพื่อปลดล็อกการล้างข้อมูล"
                className="glass-input !pr-11 text-sm font-mono"
              />
              <button
                type="button"
                onClick={() => setShowCode((s) => !s)}
                aria-label={showCode ? 'ซ่อนรหัสยืนยัน' : 'แสดงรหัสยืนยัน'}
                className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                {showCode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-2xl border border-slate-200 bg-[#F5F8FC] cursor-pointer text-xs">
            <input
              type="checkbox"
              checked={acknowledged}
              onChange={(e) => setAcknowledged(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-red-600 cursor-pointer"
            />
            <span className="text-slate-700 leading-relaxed">
              ฉันยืนยันว่าต้องการล้างข้อมูลสัญญา ผู้กู้ และรายการชำระเงินทั้งหมดในระบบออกอย่างถาวร (ไม่สามารถกู้คืนได้)
            </span>
          </label>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={submitting}
              onClick={resetAndClose}
              className="px-4 min-h-[44px] rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 min-h-[44px] rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {submitting ? 'กำลังล้างข้อมูล...' : 'ยืนยันล้างข้อมูลทั้งหมด'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
