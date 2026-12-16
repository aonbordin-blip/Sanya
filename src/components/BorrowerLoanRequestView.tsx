import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Banknote,
  Briefcase,
  Calculator,
  Calendar,
  CreditCard,
  FileText,
  Landmark,
  Mail,
  MapPin,
  Phone,
  Send,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import applyHandshakeImg from '../assets/images/apply_handshake_card_1797419211586.jpg';
import { formatFirestoreErrorMessage } from '../lib/firebase';
import { submitLoanRequest } from '../lib/firestoreService';
import {
  addMonthsIso,
  calculateLoanSchedule,
  DISBURSEMENT_METHOD_LABELS,
  displayPartyNationalId,
  formatCurrencyTHB,
  formatThaiDate,
  MONTHLY_TERM_PRESETS,
  normalizeThaiIdInput,
  round2,
  validateThaiNationalId,
} from '../lib/thaiLegal';
import type {
  DisbursementMethod,
  LoanRequest,
  UserPrivatePII,
} from '../types/loan';
import { RtdbPermissionGuide } from './RtdbPermissionGuide';

interface BorrowerLoanRequestViewProps {
  borrowerUid: string;
  userEmail: string;
  displayName: string;
  userPii: UserPrivatePII | null;
  preferredLenderUid?: string | null;
  initialPrincipal?: number;
  initialMonths?: number;
  onSubmitted: (request: LoanRequest) => void;
  onCancel: () => void;
}

const LOAN_REASON_OPTIONS = [
  'ค่าใช้จ่ายจำเป็นในครัวเรือน',
  'ค่ารักษาพยาบาล / สุขภาพ',
  'ลงทุนค้าขาย / หมุนเวียนธุรกิจ',
  'ซ่อมแซมที่อยู่อาศัย / ยานพาหนะ',
  'การศึกษา / อบรมทักษะ',
  'ชำระหนี้สินหรือปรับโครงสร้างรายจ่าย',
  'อื่นๆ (ระบุเพิ่มเติม)',
];

export const BorrowerLoanRequestView: React.FC<BorrowerLoanRequestViewProps> = ({
  borrowerUid,
  userEmail,
  displayName,
  userPii,
  preferredLenderUid,
  initialPrincipal,
  initialMonths,
  onSubmitted,
  onCancel,
}) => {
  const todayIso = new Date().toISOString().slice(0, 10);

  // Personal Info (Screen 5 icon-prefixed fields + unmasked 13-digit National ID + KYC)
  const [fullName, setFullName] = useState(userPii?.fullName || displayName || '');
  const [rawNationalId, setRawNationalId] = useState(() => {
    const digits = normalizeThaiIdInput(userPii?.nationalId || userPii?.nationalIdMasked || '');
    return digits.length === 13 ? digits : '';
  });
  const [phone, setPhone] = useState(userPii?.phone || '');
  const [email, setEmail] = useState(userPii?.email || userEmail || '');
  const [occupation, setOccupation] = useState(userPii?.occupation || '');
  const [monthlyIncomeInput, setMonthlyIncomeInput] = useState(
    userPii?.monthlyIncome ? String(userPii.monthlyIncome) : ''
  );
  const [loanReasonCategory, setLoanReasonCategory] = useState('');
  const [purposeDetail, setPurposeDetail] = useState('');

  const [registeredAddress, setRegisteredAddress] = useState(userPii?.registeredAddress || '');
  const [sameAddress, setSameAddress] = useState(
    !userPii?.currentAddress || userPii.currentAddress === userPii.registeredAddress
  );
  const [currentAddress, setCurrentAddress] = useState(userPii?.currentAddress || '');

  // Receiving Bank / PromptPay
  const [disbursementMethod, setDisbursementMethod] =
    useState<DisbursementMethod>('bank_transfer');
  const [receivingBankName, setReceivingBankName] = useState(userPii?.bankName || '');
  const [receivingAccountNo, setReceivingAccountNo] = useState(userPii?.bankAccountNo || '');
  const [receivingAccountName, setReceivingAccountName] = useState(
    userPii?.bankAccountName || userPii?.fullName || displayName || ''
  );

  // Loan Amount & Duration Only (No interest rate / repayment type fields for borrower)
  const [principalInput, setPrincipalInput] = useState(
    initialPrincipal && initialPrincipal > 0 ? String(initialPrincipal) : '50000'
  );
  const [monthlyCountInput, setMonthlyCountInput] = useState(
    initialMonths && initialMonths > 0 ? String(initialMonths) : '12'
  );
  const [repaymentStartDate, setRepaymentStartDate] = useState(addMonthsIso(todayIso, 1));
  const [preferredLenderEmail, setPreferredLenderEmail] = useState('');

  const [confirmTruth, setConfirmTruth] = useState(false);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!userPii) return;
    setFullName((prev) => prev || userPii.fullName || displayName || '');
    const digits = normalizeThaiIdInput(userPii.nationalId || userPii.nationalIdMasked || '');
    if (digits.length === 13) {
      setRawNationalId((prev) => prev || digits);
    }
    setRegisteredAddress((prev) => prev || userPii.registeredAddress || '');
    setCurrentAddress((prev) => prev || userPii.currentAddress || '');
    setPhone((prev) => prev || userPii.phone || '');
    setEmail((prev) => prev || userPii.email || userEmail || '');
    setOccupation((prev) => prev || userPii.occupation || '');
    if (userPii.monthlyIncome) {
      setMonthlyIncomeInput((prev) => prev || String(userPii.monthlyIncome));
    }
    setReceivingBankName((prev) => prev || userPii.bankName || '');
    setReceivingAccountNo((prev) => prev || userPii.bankAccountNo || '');
    setReceivingAccountName(
      (prev) => prev || userPii.bankAccountName || userPii.fullName || ''
    );
  }, [userPii, displayName, userEmail]);

  useEffect(() => {
    if (initialPrincipal && initialPrincipal > 0) {
      setPrincipalInput(String(initialPrincipal));
    }
    if (initialMonths && initialMonths > 0) {
      setMonthlyCountInput(String(initialMonths));
    }
  }, [initialPrincipal, initialMonths]);

  const monthlyCount = useMemo(() => {
    const parsed = parseInt(monthlyCountInput, 10);
    if (Number.isNaN(parsed) || parsed < 1) return 1;
    return Math.min(120, parsed);
  }, [monthlyCountInput]);

  const maturityDate = useMemo(
    () => addMonthsIso(repaymentStartDate, Math.max(0, monthlyCount - 1)),
    [repaymentStartDate, monthlyCount]
  );

  const calculation = useMemo(() => {
    return calculateLoanSchedule({
      principalAmount: parseFloat(principalInput) || 0,
      annualInterestRate: 0,
      disbursementDate: todayIso,
      repaymentStartDate,
      maturityDate,
      repaymentType: 'monthly',
      monthlyInstallmentCount: monthlyCount,
      customInstallments: [],
    });
  }, [principalInput, todayIso, repaymentStartDate, maturityDate, monthlyCount]);

  const avgPrincipalPerMonth = useMemo(() => {
    if (calculation.principalAmount <= 0 || monthlyCount <= 0) return 0;
    return round2(calculation.principalAmount / monthlyCount);
  }, [calculation.principalAmount, monthlyCount]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!fullName.trim() || !registeredAddress.trim() || phone.trim().length < 8) {
      setErrorMsg('กรุณากรอกชื่อ-นามสกุล ที่อยู่ตามทะเบียนบ้าน และเบอร์โทรศัพท์ให้ครบถ้วน');
      return;
    }

    const cleanId = normalizeThaiIdInput(rawNationalId);
    const hasSavedHash = /^[a-f0-9]{64}$/.test(userPii?.nationalIdHash || '');
    if (cleanId.length > 0 && !validateThaiNationalId(cleanId)) {
      setErrorMsg('เลขประจำตัวประชาชน 13 หลักไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง');
      return;
    }
    if (cleanId.length === 0 && !hasSavedHash) {
      setErrorMsg('กรุณากรอกเลขประจำตัวประชาชน 13 หลักของท่านเพื่อใช้ยืนยันตัวตนในการทำสัญญา');
      return;
    }

    if (!occupation.trim()) {
      setErrorMsg('กรุณากรอกอาชีพปัจจุบันของท่าน');
      return;
    }

    const parsedIncome = parseFloat(monthlyIncomeInput.replace(/,/g, ''));
    if (Number.isNaN(parsedIncome) || parsedIncome <= 0) {
      setErrorMsg('กรุณากรอกรายได้ต่อเดือนให้ถูกต้อง');
      return;
    }

    const combinedPurpose = [loanReasonCategory, purposeDetail.trim()]
      .filter(Boolean)
      .join(' — ');
    if (!combinedPurpose) {
      setErrorMsg('กรุณาเลือกเหตุผลในการกู้หรือระบุวัตถุประสงค์ในการขอกู้ยืมเงิน');
      return;
    }

    if (
      disbursementMethod !== 'cash' &&
      (!receivingBankName.trim() || !receivingAccountNo.trim() || !receivingAccountName.trim())
    ) {
      setErrorMsg('กรุณากรอกชื่อธนาคาร/พร้อมเพย์ เลขที่บัญชี และชื่อบัญชีสำหรับรับเงินโอน');
      return;
    }

    if (!calculation.legalPassed) {
      setErrorMsg(calculation.legalErrors[0] || 'ข้อมูลยอดกู้หรือระยะเวลาผ่อนไม่ถูกต้อง');
      return;
    }

    if (!confirmTruth) {
      setErrorMsg('กรุณาติ๊กยืนยันรับทราบและยอมรับนโยบายความเป็นส่วนตัว (PDPA)');
      return;
    }

    setSubmitting(true);
    try {
      const req = await submitLoanRequest({
        borrowerUid,
        borrowerInfo: {
          fullName: fullName.trim(),
          rawNationalId: cleanId,
          existingNationalIdMasked: userPii?.nationalId || userPii?.nationalIdMasked,
          existingNationalIdHash: userPii?.nationalIdHash,
          registeredAddress: registeredAddress.trim(),
          currentAddress: sameAddress
            ? registeredAddress.trim()
            : (currentAddress || registeredAddress).trim(),
          phone: phone.trim(),
          email: email.trim(),
        },
        receivingBankName: receivingBankName.trim(),
        receivingAccountNo: receivingAccountNo.trim(),
        receivingAccountName: receivingAccountName.trim(),
        principalAmount: calculation.principalAmount,
        repaymentType: 'monthly',
        monthlyCount,
        proposedInterestRate: 0,
        disbursementMethod,
        repaymentStartDate,
        maturityDate,
        purpose: combinedPurpose,
        loanReasonCategory: loanReasonCategory || undefined,
        occupation: occupation.trim(),
        monthlyIncome: round2(parsedIncome),
        preferredLenderUid: preferredLenderUid || undefined,
        preferredLenderEmail: preferredLenderEmail.trim() || undefined,
      });
      onSubmitted(req);
    } catch (err: unknown) {
      setErrorMsg(`ยื่นคำขอกู้ไม่สำเร็จ: ${formatFirestoreErrorMessage(err)}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {/* Screen 5 Royal Blue Curved Header */}
      <div className="royal-wave-header rounded-3xl px-5 py-4 text-white flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onCancel}
            className="min-w-[42px] min-h-[42px] -ml-1 flex items-center justify-center rounded-xl hover:bg-white/15 cursor-pointer shrink-0"
            aria-label="ย้อนกลับ"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold truncate">สมัครสินเชื่อ</h2>
            <p className="text-xs text-sky-100 truncate">
              กรอกข้อมูลผู้กู้ บัญชีรับเงิน วงเงินกู้ และระยะเวลาผ่อน
            </p>
          </div>
        </div>
        <ShieldCheck className="w-6 h-6 text-amber-300 shrink-0" />
      </div>

      {/* Screen 5 Handshake Split Banner */}
      <div className="bg-white rounded-3xl overflow-hidden shadow-[0_14px_34px_-16px_rgba(13,71,184,0.18)] border border-sky-100 grid grid-cols-1 sm:grid-cols-12 items-center">
        <div className="sm:col-span-5 h-40 sm:h-44 overflow-hidden bg-sky-50">
          <img
            src={applyHandshakeImg}
            alt="เงินกู้ระหว่างบุคคล ช่วยให้คุณมีเงินใช้จ่ายในยามจำเป็น"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
        <div className="sm:col-span-7 p-5 space-y-1.5">
          <div className="text-xs font-bold text-[#0D47B8]">SanyaTrust Personal Loan</div>
          <h3 className="text-base sm:text-lg font-extrabold text-[#0F2547] leading-snug">
            เงินกู้ระหว่างบุคคล
            <br />
            ช่วยให้คุณมีเงินใช้จ่ายในยามจำเป็น
          </h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            ยื่นคำขอได้ทันทีโดยระบุเพียงยอดเงินและระยะเวลาผ่อน เมื่อผู้ให้กู้อนุมัติ ระบบจะแจ้งเตือนให้ท่านตรวจสัญญาและลงนามออนไลน์
          </p>
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-2xl border border-red-200 bg-red-50/95 text-red-800 text-xs space-y-2">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="min-w-0 flex-1 break-words leading-relaxed">{errorMsg}</span>
          </div>
          {(errorMsg.includes('Realtime Database') ||
            errorMsg.includes('database.rules.json')) && <RtdbPermissionGuide />}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* 1. ข้อมูลผู้กู้ (Screen 5 Icon-Prefixed Inputs) */}
        <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-[0_12px_28px_-16px_rgba(13,71,184,0.16)] border border-sky-100 space-y-4">
          <h3 className="text-base font-bold text-[#0F2547] pb-2 border-b border-slate-100">
            ข้อมูลผู้กู้
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                ชื่อ-นามสกุล ตามบัตรประชาชน *
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-[#0D47B8] absolute left-3.5 top-3.5 pointer-events-none" />
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="ชื่อ-นามสกุล"
                  className="glass-input !pl-10"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                เลขประจำตัวประชาชน 13 หลัก{' '}
                {userPii?.nationalIdHash ? `(บันทึกไว้: ${displayPartyNationalId(userPii)})` : '*'}
              </label>
              <div className="relative">
                <CreditCard className="w-4 h-4 text-[#0D47B8] absolute left-3.5 top-3.5 pointer-events-none" />
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={13}
                  value={rawNationalId}
                  onChange={(e) => setRawNationalId(normalizeThaiIdInput(e.target.value))}
                  placeholder={
                    userPii?.nationalIdHash ? 'ใช้เลขเดิมได้ หรือกรอก 13 หลัก' : 'เลขบัตรประชาชน 13 หลัก'
                  }
                  className="glass-input !pl-10 font-mono tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                เบอร์โทรศัพท์ *
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-[#0D47B8] absolute left-3.5 top-3.5 pointer-events-none" />
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="08x-xxx-xxxx"
                  className="glass-input !pl-10 font-mono tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                อาชีพ *
              </label>
              <div className="relative">
                <Briefcase className="w-4 h-4 text-[#0D47B8] absolute left-3.5 top-3.5 pointer-events-none" />
                <input
                  type="text"
                  required
                  value={occupation}
                  onChange={(e) => setOccupation(e.target.value)}
                  placeholder="เช่น พนักงานบริษัท, ค้าขาย, ธุรกิจส่วนตัว"
                  className="glass-input !pl-10"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                รายได้ต่อเดือน (บาท) *
              </label>
              <div className="relative">
                <Banknote className="w-4 h-4 text-[#0D47B8] absolute left-3.5 top-3.5 pointer-events-none" />
                <input
                  type="number"
                  min={1000}
                  step="500"
                  required
                  value={monthlyIncomeInput}
                  onChange={(e) => setMonthlyIncomeInput(e.target.value)}
                  placeholder="เช่น 25000"
                  className="glass-input !pl-10 font-mono tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                เหตุผลในการกู้ *
              </label>
              <div className="relative">
                <FileText className="w-4 h-4 text-[#0D47B8] absolute left-3.5 top-3.5 pointer-events-none" />
                <select
                  value={loanReasonCategory}
                  onChange={(e) => setLoanReasonCategory(e.target.value)}
                  className="glass-input !pl-10"
                >
                  <option value="">เลือกเหตุผลในการกู้...</option>
                  {LOAN_REASON_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                รายละเอียดเพิ่มเติม (ถ้ามี)
              </label>
              <input
                type="text"
                value={purposeDetail}
                onChange={(e) => setPurposeDetail(e.target.value)}
                placeholder="เช่น ใช้หมุนเวียนร้านค้าหรือค่ารักษาพยาบาล"
                className="glass-input"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                อีเมลติดต่อ *
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#0D47B8] absolute left-3.5 top-3.5 pointer-events-none" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="glass-input !pl-10"
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                ที่อยู่ตามทะเบียนบ้าน *
              </label>
              <div className="relative">
                <MapPin className="w-4 h-4 text-[#0D47B8] absolute left-3.5 top-3.5 pointer-events-none" />
                <textarea
                  rows={2}
                  required
                  value={registeredAddress}
                  onChange={(e) => setRegisteredAddress(e.target.value)}
                  placeholder="บ้านเลขที่ หมู่ ซอย ถนน ตำบล/แขวง อำเภอ/เขต จังหวัด รหัสไปรษณีย์"
                  className="glass-input !pl-10 min-h-[76px]"
                />
              </div>
            </div>

            <div className="sm:col-span-2 space-y-2">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sameAddress}
                  onChange={(e) => setSameAddress(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-[#0D47B8]"
                />
                <span>ที่อยู่ปัจจุบันตรงกับที่อยู่ตามทะเบียนบ้าน</span>
              </label>
              {!sameAddress && (
                <textarea
                  rows={2}
                  required
                  value={currentAddress}
                  onChange={(e) => setCurrentAddress(e.target.value)}
                  placeholder="ระบุที่อยู่ปัจจุบันที่ติดต่อได้"
                  className="glass-input min-h-[76px]"
                />
              )}
            </div>
          </div>
        </div>

        {/* 2. บัญชีรับเงินโอน */}
        <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-[0_12px_28px_-16px_rgba(13,71,184,0.16)] border border-sky-100 space-y-4">
          <div className="flex items-center gap-2 text-[#0F2547] pb-2 border-b border-slate-100">
            <Landmark className="w-5 h-5 text-[#0D47B8]" />
            <h3 className="text-base font-bold">บัญชีสำหรับรับโอนเงินกู้</h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                วิธีรับเงินที่ต้องการ *
              </label>
              <select
                value={disbursementMethod}
                onChange={(e) => setDisbursementMethod(e.target.value as DisbursementMethod)}
                className="glass-input"
              >
                {Object.entries(DISBURSEMENT_METHOD_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                ธนาคาร / พร้อมเพย์ {disbursementMethod === 'cash' ? '(ถ้ามี)' : '*'}
              </label>
              <input
                type="text"
                value={receivingBankName}
                onChange={(e) => setReceivingBankName(e.target.value)}
                placeholder="เช่น ธนาคารกสิกรไทย หรือ พร้อมเพย์"
                className="glass-input"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                เลขที่บัญชี / เบอร์พร้อมเพย์ {disbursementMethod === 'cash' ? '(ถ้ามี)' : '*'}
              </label>
              <input
                type="text"
                value={receivingAccountNo}
                onChange={(e) => setReceivingAccountNo(e.target.value)}
                placeholder="xxx-x-xxxxx-x"
                className="glass-input font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                ชื่อบัญชีผู้รับเงิน {disbursementMethod === 'cash' ? '(ถ้ามี)' : '*'}
              </label>
              <input
                type="text"
                value={receivingAccountName}
                onChange={(e) => setReceivingAccountName(e.target.value)}
                placeholder="ชื่อ-นามสกุล เจ้าของบัญชี"
                className="glass-input"
              />
            </div>
          </div>
        </div>

        {/* 3. ยอดเงินกู้และระยะเวลาผ่อน (Only Principal & Duration) */}
        <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-[0_12px_28px_-16px_rgba(13,71,184,0.16)] border border-sky-100 space-y-4">
          <div className="flex items-center gap-2 text-[#0F2547] pb-2 border-b border-slate-100">
            <Calculator className="w-5 h-5 text-[#0D47B8]" />
            <h3 className="text-base font-bold">ยอดเงินกู้และระยะเวลาผ่อน</h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                ยอดเงินที่ต้องการกู้ (บาท) *
              </label>
              <input
                type="number"
                min={100}
                step="100"
                required
                value={principalInput}
                onChange={(e) => setPrincipalInput(e.target.value)}
                className="glass-input font-mono tabular-nums font-bold text-[#0D47B8]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                วันที่เริ่มผ่อนงวดแรก *
              </label>
              <div className="relative">
                <Calendar className="w-4 h-4 text-[#0D47B8] absolute left-3.5 top-3.5 pointer-events-none" />
                <input
                  type="date"
                  required
                  value={repaymentStartDate}
                  onChange={(e) => setRepaymentStartDate(e.target.value)}
                  className="glass-input !pl-10 font-mono"
                />
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600">
                ระยะเวลาผ่อน (เดือน) *
              </span>
              <div className="flex items-center gap-1.5 text-xs text-slate-600">
                <span>กำหนดเอง:</span>
                <input
                  type="number"
                  min={1}
                  max={120}
                  value={monthlyCountInput}
                  onChange={(e) => setMonthlyCountInput(e.target.value)}
                  aria-label="กำหนดจำนวนเดือนเอง"
                  className="w-16 text-center font-mono tabular-nums font-bold text-[#0F2547] bg-slate-50 border border-slate-200 rounded-lg py-1"
                />
                <span>เดือน</span>
              </div>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {MONTHLY_TERM_PRESETS.map((m) => {
                const selected = monthlyCount === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMonthlyCountInput(String(m))}
                    className={`min-h-[40px] rounded-2xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                      selected
                        ? 'royal-btn'
                        : 'bg-[#F1F6FF] text-[#0F2547] hover:bg-[#E1ECFF] border border-sky-100'
                    }`}
                  >
                    {m} เดือน
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              อีเมลผู้ให้กู้ที่ต้องการระบุถึงโดยตรง (ไม่บังคับ)
            </label>
            <input
              type="email"
              value={preferredLenderEmail}
              onChange={(e) => setPreferredLenderEmail(e.target.value)}
              placeholder="เว้นว่างได้ — คำขอจะส่งถึงผู้ให้กู้หลักในระบบอัตโนมัติ"
              className="glass-input"
            />
          </div>

          <div className="rounded-2xl bg-[#F4F8FF] border border-sky-200/70 p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <div className="text-slate-500">ยอดเงินที่ขอกู้</div>
              <div className="text-base font-extrabold font-mono tabular-nums text-[#0F2547] mt-0.5">
                {formatCurrencyTHB(calculation.principalAmount)} ฿
              </div>
            </div>
            <div>
              <div className="text-slate-500">ระยะเวลาผ่อน ({monthlyCount} เดือน)</div>
              <div className="text-base font-extrabold font-mono tabular-nums text-[#0D47B8] mt-0.5">
                เงินต้นเฉลี่ย {formatCurrencyTHB(avgPrincipalPerMonth)} ฿/ด.
              </div>
            </div>
            <div>
              <div className="text-slate-500">ครบกำหนดงวดสุดท้ายโดยประมาณ</div>
              <div className="text-sm font-bold text-[#0F2547] mt-0.5">
                {formatThaiDate(maturityDate)}
              </div>
            </div>
          </div>

          {!calculation.legalPassed && (
            <div className="p-3 rounded-2xl border border-red-200 bg-red-50 text-red-800 text-xs">
              {calculation.legalErrors.map((err) => (
                <div key={err}>• {err}</div>
              ))}
            </div>
          )}
        </div>

        {/* Consent & Submit (Screen 5 Bottom CTA) */}
        <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-[0_12px_28px_-16px_rgba(13,71,184,0.16)] border border-sky-100 space-y-4">
          <div className="flex items-start gap-3 text-xs text-slate-700 leading-relaxed">
            <input
              id="apply-pdpa-checkbox"
              type="checkbox"
              checked={confirmTruth}
              onChange={(e) => setConfirmTruth(e.target.checked)}
              className="mt-0.5 w-5 h-5 rounded border-slate-300 text-[#0D47B8] shrink-0 cursor-pointer"
            />
            <label htmlFor="apply-pdpa-checkbox" className="cursor-pointer">
              ข้าพเจ้ารับทราบและยอมรับ{' '}
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  setShowPrivacyModal(true);
                }}
                className="font-bold text-[#0D47B8] underline hover:text-[#0B3B9E] cursor-pointer"
              >
                นโยบายความเป็นส่วนตัว (PDPA)
              </button>{' '}
              และขอรับรองว่าข้อมูลที่กรอกทั้งหมดเป็นความจริง
            </label>
          </div>

          <button
            type="submit"
            disabled={submitting || !calculation.legalPassed}
            className="w-full min-h-[50px] royal-btn text-sm font-bold rounded-2xl flex items-center justify-center gap-2 cursor-pointer disabled:opacity-55"
          >
            <Send className="w-4 h-4" />
            <span>{submitting ? 'กำลังส่งคำขอสินเชื่อ...' : 'ส่งคำขอสินเชื่อ'}</span>
          </button>
        </div>
      </form>

      {/* PDPA Privacy Policy Modal */}
      {showPrivacyModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowPrivacyModal(false)}
        >
          <div
            className="bg-white rounded-3xl max-w-lg w-full max-h-[82dvh] overflow-y-auto p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2 text-[#0F2547] font-bold text-base">
                <ShieldCheck className="w-5 h-5 text-[#0D47B8]" />
                <span>นโยบายความเป็นส่วนตัว (PDPA พ.ศ. 2562)</span>
              </div>
              <button
                type="button"
                onClick={() => setShowPrivacyModal(false)}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs text-slate-700 leading-relaxed space-y-2.5">
              <p>
                <strong>1. ข้อมูลที่จัดเก็บ:</strong> ชื่อ-นามสกุล เลขประจำตัวประชาชน 13 หลัก อาชีพ รายได้ ที่อยู่ เบอร์โทรศัพท์ บัญชีรับเงิน ลายมือชื่ออิเล็กทรอนิกส์ และภาพสลิปโอนเงิน
              </p>
              <p>
                <strong>2. วัตถุประสงค์:</strong> เพื่อพิจารณาอนุมัติคำขอกู้ จัดทำสัญญากู้ยืมเงินระหว่างคู่สัญญา ยืนยันตัวตนด้วยรหัส SHA-256 และออกใบรับเงินตามกฎหมาย
              </p>
              <p>
                <strong>3. การรักษาความปลอดภัย:</strong> ข้อมูลถูกจัดเก็บในบัญชีที่ผ่านการยืนยันตัวตนเท่านั้น ท่านสามารถดู แก้ไข หรือขอสำรอง/ลบข้อมูลได้ตลอดเวลาในเมนู &quot;ข้อมูลส่วนตัว&quot;
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setConfirmTruth(true);
                setShowPrivacyModal(false);
              }}
              className="w-full min-h-[44px] royal-btn text-xs font-bold rounded-2xl cursor-pointer"
            >
              รับทราบและยอมรับนโยบาย
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
