import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  ShieldCheck,
} from 'lucide-react';
import { formatFirestoreErrorMessage } from '../lib/firebase';
import {
  claimInviteWithVerification,
  fetchInviteByToken,
} from '../lib/firestoreService';
import {
  formatCurrencyTHB,
  formatThaiDate,
  normalizeThaiIdInput,
  validateThaiNationalId,
} from '../lib/thaiLegal';
import type { LoanInvite } from '../types/loan';

interface InviteVerifyViewProps {
  inviteToken: string;
  currentUid: string;
  currentUserName: string;
  onSuccess: (contractId: string) => void;
  onBack: () => void;
}

export const InviteVerifyView: React.FC<InviteVerifyViewProps> = ({
  inviteToken,
  currentUid,
  currentUserName,
  onSuccess,
  onBack,
}) => {
  const [invite, setInvite] = useState<LoanInvite | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [nationalId, setNationalId] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetchInviteByToken(inviteToken);
        if (!active) return;
        if (!res) {
          setErrorMsg('ไม่พบลิงก์เชิญนี้ในระบบ หรือลิงก์อาจไม่ถูกต้อง');
        } else {
          setInvite(res);
        }
      } catch (err: any) {
        if (!active) return;
        setErrorMsg(`ไม่สามารถตรวจสอบลิงก์เชิญได้: ${formatFirestoreErrorMessage(err)}`);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [inviteToken]);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invite) return;
    setErrorMsg(null);

    if (!validateThaiNationalId(nationalId)) {
      setErrorMsg('กรุณากรอกเลขประจำตัวประชาชน 13 หลักให้ถูกต้อง');
      return;
    }
    if (!/^\d{6}$/.test(pinCode.trim())) {
      setErrorMsg('กรุณากรอกรหัสยืนยันตัวเลข 6 หลักให้ครบถ้วน');
      return;
    }

    setSubmitting(true);
    try {
      await claimInviteWithVerification({
        invite,
        borrowerUid: currentUid,
        borrowerDisplayName: currentUserName,
        rawNationalId: nationalId,
        verificationPin: pinCode.trim(),
      });
      onSuccess(invite.contractId);
    } catch (err: any) {
      setErrorMsg(formatFirestoreErrorMessage(err) || 'การยืนยันตัวตนไม่สำเร็จ กรุณาตรวจสอบข้อมูลอีกครั้ง');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-lg mx-auto glass-panel rounded-3xl p-8 text-center">
        <div className="w-8 h-8 border-2 border-[#0284C7] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p className="text-sm text-slate-600">กำลังตรวจสอบความถูกต้องของลิงก์เชิญ...</p>
      </div>
    );
  }

  if (!invite) {
    return (
      <div className="max-w-lg mx-auto glass-panel rounded-3xl p-6 sm:p-8">
        <div className="flex items-center gap-2.5 text-red-700 mb-3">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <h2 className="text-lg font-bold">ไม่พบลิงก์เชิญ</h2>
        </div>
        <p className="text-sm text-slate-600 mb-6">{errorMsg}</p>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 px-4 min-h-[44px] glass-btn-ghost rounded-2xl text-sm font-medium cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          กลับหน้าหลัก
        </button>
      </div>
    );
  }

  const isExpired = new Date(invite.expiresAt).getTime() < Date.now();
  const isSelfLender = invite.lenderId === currentUid;
  const alreadyClaimedByMe = invite.claimedByUid === currentUid;

  if (alreadyClaimedByMe) {
    return (
      <div className="max-w-lg mx-auto glass-panel rounded-3xl p-6 sm:p-8">
        <div className="flex items-center gap-2.5 text-emerald-700 mb-3">
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <h2 className="text-lg font-bold">ยืนยันตัวตนเรียบร้อยแล้ว</h2>
        </div>
        <p className="text-sm text-slate-600 mb-6">
          ท่านได้ยืนยันสิทธิ์ในสัญญาเลขที่{' '}
          <span className="font-mono font-semibold text-[#0F2547]">{invite.contractNumber}</span>{' '}
          แล้ว สามารถเปิดอ่านรายละเอียดสัญญาฉบับเต็มและลงนามได้ทันที
        </p>
        <button
          type="button"
          onClick={() => onSuccess(invite.contractId)}
          className="w-full sm:w-auto px-5 min-h-[46px] glass-btn-primary text-sm font-semibold rounded-2xl transition-all cursor-pointer"
        >
          เปิดอ่านสัญญากู้ยืมเงิน
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto glass-panel rounded-3xl p-5 sm:p-8 space-y-6">
      <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200/60">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl glass-inset flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5 text-[#0284C7]" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-bold text-[#0F2547]">
              ยืนยันตัวตนผู้กู้ก่อนเปิดอ่านสัญญา
            </h2>
            <p className="text-xs text-slate-500">
              ขั้นตอนความปลอดภัยตาม พ.ร.บ.ธุรกรรมทางอิเล็กทรอนิกส์ และ PDPA
            </p>
          </div>
        </div>
      </div>

      <div className="p-4 rounded-2xl glass-inset space-y-2.5 text-xs">
        <div className="flex flex-wrap justify-between gap-2">
          <span className="text-slate-500">เลขที่สัญญา</span>
          <span className="font-mono font-semibold text-[#0F2547]">{invite.contractNumber}</span>
        </div>
        <div className="flex flex-wrap justify-between gap-2">
          <span className="text-slate-500">ผู้ให้กู้</span>
          <span className="font-medium text-slate-800">{invite.lenderDisplayName}</span>
        </div>
        <div className="flex flex-wrap justify-between gap-2">
          <span className="text-slate-500">ผู้รับเชิญ (ผู้กู้)</span>
          <span className="font-medium text-slate-800">{invite.borrowerDisplayName}</span>
        </div>
        <div className="flex flex-wrap justify-between gap-2">
          <span className="text-slate-500">วงเงินกู้และดอกเบี้ย</span>
          <span className="font-mono font-semibold text-[#0F2547] tabular-nums">
            {formatCurrencyTHB(invite.principalAmount)} บาท · {invite.annualInterestRate}%/ปี
          </span>
        </div>
        <div className="flex flex-wrap justify-between gap-2">
          <span className="text-slate-500">ลิงก์หมดอายุวันที่</span>
          <span className="font-mono text-slate-700">
            {formatThaiDate(invite.expiresAt.slice(0, 10))}
          </span>
        </div>
      </div>

      {isSelfLender ? (
        <div className="p-4 rounded-2xl border border-amber-200 bg-amber-50/90 text-amber-900 text-xs leading-relaxed">
          บัญชีนี้เป็นผู้สร้างสัญญา (ผู้ให้กู้) จึงไม่สามารถยืนยันรับสิทธิ์ในฐานะผู้กู้ด้วยบัญชีเดียวกันได้ กรุณาส่งลิงก์นี้ให้ผู้กู้เปิดด้วยบัญชีของผู้กู้เอง
        </div>
      ) : invite.status !== 'active' || isExpired ? (
        <div className="p-4 rounded-2xl border border-red-200 bg-red-50/90 text-red-900 text-xs leading-relaxed">
          {isExpired
            ? 'ลิงก์เชิญนี้หมดอายุแล้ว กรุณาติดต่อผู้ให้กู้เพื่อสร้างลิงก์เชิญใหม่'
            : 'ลิงก์เชิญนี้ถูกใช้งานแล้วหรือถูกเพิกถอนโดยผู้ให้กู้'}
        </div>
      ) : (
        <form onSubmit={handleVerify} className="space-y-4">
          {errorMsg && (
            <div className="p-3.5 rounded-2xl border border-red-200 bg-red-50/90 text-red-800 text-xs flex items-start gap-2 overflow-hidden">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="min-w-0 flex-1 break-words">{errorMsg}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              เลขประจำตัวประชาชน 13 หลักของท่าน *
            </label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={13}
              required
              value={nationalId}
              onChange={(e) => setNationalId(normalizeThaiIdInput(e.target.value))}
              placeholder="กรอกเลขบัตรประชาชน 13 หลัก"
              className="glass-input font-mono tabular-nums"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              รหัสยืนยัน 6 หลัก (ได้รับจากผู้ให้กู้) *
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5 pointer-events-none" />
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={pinCode}
                onChange={(e) => setPinCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                className="glass-input !pl-10 font-mono tracking-widest tabular-nums"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[48px] px-4 glass-btn-primary text-sm font-semibold rounded-2xl transition-all disabled:opacity-50 cursor-pointer"
          >
            {submitting ? 'กำลังตรวจสอบและผูกสิทธิ์...' : 'ยืนยันตัวตนเพื่อเปิดอ่านสัญญาฉบับเต็ม'}
          </button>
        </form>
      )}

      <div className="pt-2 border-t border-slate-200/60">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 min-h-[40px] text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          กลับหน้าหลัก
        </button>
      </div>
    </div>
  );
};
