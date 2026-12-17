import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Banknote,
  Briefcase,
  Calculator,
  Calendar,
  Camera,
  CheckCircle2,
  CreditCard,
  Eye,
  FileCheck2,
  FileText,
  Landmark,
  Mail,
  MapPin,
  PenTool,
  Phone,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import applyHandshakeImg from '../assets/images/apply_handshake_card_1797419211586.jpg';
import { formatFirestoreErrorMessage } from '../lib/firebase';
import { submitLoanRequest } from '../lib/firestoreService';
import { compressImageFileToAttachment } from '../lib/imageCompression';
import {
  addMonthsIso,
  calculateLoanSchedule,
  DISBURSEMENT_METHOD_LABELS,
  displayPartyNationalId,
  formatCurrencyTHB,
  formatThaiDate,
  MONTHLY_TERM_PRESETS,
  normalizeThaiIdInput,
  numberToThaiBahtText,
  round2,
  validateThaiNationalId,
} from '../lib/thaiLegal';
import type {
  BorrowerKycAttachment,
  BorrowerKycDocuments,
  DisbursementMethod,
  LoanRequest,
  UserPrivatePII,
} from '../types/loan';
import { MarqueeText } from './MarqueeText';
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
  const [showWritingSampleModal, setShowWritingSampleModal] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<BorrowerKycAttachment | null>(null);
  const [borrowerDocs, setBorrowerDocs] = useState<BorrowerKycDocuments>({});
  const [uploadingDocKey, setUploadingDocKey] = useState<keyof BorrowerKycDocuments | null>(null);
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

    const avgPrincipalPerMonthValue = avgPrincipalPerMonth;
    void avgPrincipalPerMonthValue;

    if (!calculation.legalPassed) {
      setErrorMsg(calculation.legalErrors[0] || 'ข้อมูลยอดกู้หรือระยะเวลาผ่อนไม่ถูกต้อง');
      return;
    }

    if (!borrowerDocs.idSelfie?.dataUrl) {
      setErrorMsg('กรุณาแนบรูปถ่ายคู่บัตรประชาชนเพื่อยืนยันตัวตน');
      return;
    }

    if (!borrowerDocs.signedIdCopy?.dataUrl) {
      setErrorMsg(
        'กรุณาแนบสำเนาบัตรประชาชนที่เซ็นสำเนาถูกต้องพร้อมเขียนกำกับจำนวนเงินกู้'
      );
      return;
    }

    if (disbursementMethod !== 'cash' && !borrowerDocs.bankBook?.dataUrl) {
      setErrorMsg('กรุณาแนบรูปหน้าสมุดบัญชีธนาคารให้ตรงกับบัญชีรับเงินโอน');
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
        borrowerDocuments:
          Object.keys(borrowerDocs).length > 0 ? borrowerDocs : undefined,
      });
      onSubmitted(req);
    } catch (err: unknown) {
      setErrorMsg(`ยื่นคำขอกู้ไม่สำเร็จ: ${formatFirestoreErrorMessage(err)}`);
    } finally {
      setSubmitting(false);
    }
  };

  const sampleAmount = calculation.principalAmount > 0 ? calculation.principalAmount : 50000;
  const formattedSampleAmount = Number.isInteger(sampleAmount)
    ? sampleAmount.toLocaleString('th-TH')
    : formatCurrencyTHB(sampleAmount);
  const sampleAmountThaiText = numberToThaiBahtText(sampleAmount);

  const handleSelectKycFile = async (
    docKey: keyof BorrowerKycDocuments,
    label: string,
    file: File | null
  ) => {
    if (!file) return;
    setErrorMsg(null);
    setUploadingDocKey(docKey);
    try {
      const attachment = await compressImageFileToAttachment(file, { label });
      setBorrowerDocs((prev) => ({
        ...prev,
        [docKey]: attachment,
      }));
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'ไม่สามารถอ่านไฟล์รูปภาพได้ กรุณาลองเลือกไฟล์ใหม่อีกครั้ง'
      );
    } finally {
      setUploadingDocKey(null);
    }
  };

  const removeKycDoc = (docKey: keyof BorrowerKycDocuments) => {
    setBorrowerDocs((prev) => {
      const next = { ...prev };
      delete next[docKey];
      return next;
    });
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
          <div className="min-w-0 flex-1">
            <h2 className="text-lg sm:text-xl font-bold">
              <MarqueeText text="สมัครสินเชื่อ" />
            </h2>
            <p className="text-xs text-sky-100">
              <MarqueeText text="กรอกข้อมูลผู้กู้ บัญชีรับเงิน วงเงินกู้ และระยะเวลาผ่อน" />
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
          <div className="text-xs font-bold text-[#0D47B8]">อุ่นใจ ให้ยืม · สัญญากู้ยืมส่วนบุคคล</div>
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
                  min={0}
                  step="any"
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
                min={1}
                step="any"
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

        {/* 4. เอกสารยืนยันตัวตนและประกอบคำขอกู้ */}
        <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-[0_12px_28px_-16px_rgba(13,71,184,0.16)] border border-sky-100 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <div className="flex items-center gap-2 text-[#0F2547]">
              <FileCheck2 className="w-5 h-5 text-[#0D47B8]" />
              <div>
                <h3 className="text-base font-bold leading-snug">
                  เอกสารยืนยันตัวตนและประกอบคำขอกู้
                </h3>
                <p className="text-[11px] text-slate-500">
                  เอกสารจะถูกแนบเข้าในไฟล์สัญญากู้ยืมเงินฉบับ PDF (ขนาด A4) โดยอัตโนมัติ
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowWritingSampleModal(true)}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <PenTool className="w-3.5 h-3.5" />
              <span>ดูตัวอย่างการเขียน</span>
            </button>
          </div>

          <div className="rounded-2xl bg-[#F4F8FF] border border-sky-200/80 p-3.5 text-xs text-[#0F2547] space-y-1">
            <div className="font-bold flex items-center gap-1.5 text-[#0D47B8]">
              <PenTool className="w-3.5 h-3.5 shrink-0" />
              <span>ข้อความที่ต้องเขียนกำกับบนสำเนาบัตรประชาชน:</span>
            </div>
            <p className="text-slate-700 leading-relaxed font-medium">
              &quot;สำเนาถูกต้อง ใช้สำหรับกู้ยืมเงินจำนวน{' '}
              <span className="font-bold text-[#0D47B8] tabular-nums">
                {formattedSampleAmount}
              </span>{' '}
              บาท (<span className="font-bold text-[#0D47B8]">{sampleAmountThaiText}</span>)
              เท่านั้น&quot; พร้อมลงลายมือชื่อและวันที่
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {(
              [
                {
                  key: 'idSelfie' as const,
                  label: 'รูปถ่ายคู่บัตรประชาชน',
                  required: true,
                  helper: 'ถ่ายหน้าตรงถือบัตรประชาชนคู่ใบหน้าให้เห็นข้อมูลบนบัตรชัดเจน',
                  icon: <Camera className="w-4 h-4 text-[#0D47B8]" />,
                },
                {
                  key: 'signedIdCopy' as const,
                  label: 'สำเนาบัตรประชาชน (เซ็นสำเนาถูกต้อง)',
                  required: true,
                  helper: `เซ็นสำเนาถูกต้อง พร้อมเขียน "${'ใช้สำหรับกู้ยืมเงินจำนวน '}${formattedSampleAmount} บาท..."`,
                  icon: <CreditCard className="w-4 h-4 text-[#0D47B8]" />,
                  hasExampleBtn: true,
                },
                {
                  key: 'bankBook' as const,
                  label: 'หน้าบัญชีธนาคาร / พร้อมเพย์',
                  required: disbursementMethod !== 'cash',
                  helper: 'ภาพหน้าสมุดบัญชีหรือหน้าแอปธนาคารที่เห็นเลขบัญชีและชื่อบัญชีชัดเจน',
                  icon: <Landmark className="w-4 h-4 text-[#0D47B8]" />,
                },
                {
                  key: 'incomeProof' as const,
                  label: 'สลิปเงินเดือน / สเตจเม้นท์',
                  required: false,
                  helper: 'หลักฐานรายได้หรือรายการเดินบัญชีล่าสุด (แนะนำ — ช่วยให้พิจารณาเร็วขึ้น)',
                  icon: <FileText className="w-4 h-4 text-[#0D47B8]" />,
                },
              ] as Array<{
                key: keyof BorrowerKycDocuments;
                label: string;
                required: boolean;
                helper: string;
                icon: React.ReactNode;
                hasExampleBtn?: boolean;
              }>
            ).map((slot) => {
              const attached = borrowerDocs[slot.key];
              const isUploading = uploadingDocKey === slot.key;
              return (
                <div
                  key={slot.key}
                  className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-3 transition-colors ${
                    attached
                      ? 'border-emerald-200 bg-emerald-50/40'
                      : 'border-slate-200 bg-slate-50/50 hover:border-sky-300'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-[#0F2547]">
                        {slot.icon}
                        <span>
                          {slot.label}{' '}
                          {slot.required ? (
                            <span className="text-red-500">*</span>
                          ) : (
                            <span className="text-slate-400 font-normal">(ถ้ามี)</span>
                          )}
                        </span>
                      </div>
                      {attached && (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 leading-relaxed">{slot.helper}</p>
                  </div>

                  {attached?.dataUrl ? (
                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={() => setPreviewDoc(attached)}
                        className="relative group w-full h-36 rounded-xl overflow-hidden border border-slate-200 bg-white cursor-pointer block"
                      >
                        <img
                          src={attached.dataUrl}
                          alt={slot.label}
                          className="w-full h-full object-contain bg-slate-50"
                        />
                        <span className="absolute inset-x-0 bottom-0 py-1 px-2 bg-slate-900/65 text-white text-[10px] font-semibold flex items-center justify-center gap-1">
                          <Eye className="w-3 h-3" />
                          <span>แตะเพื่อขยายดูเอกสาร</span>
                        </span>
                      </button>
                      <div className="flex items-center justify-between gap-2">
                        <label className="flex-1 min-h-[36px] px-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer">
                          <Upload className="w-3.5 h-3.5" />
                          <span>เปลี่ยนรูป</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0] || null;
                              e.target.value = '';
                              void handleSelectKycFile(slot.key, slot.label, f);
                            }}
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => removeKycDoc(slot.key)}
                          className="min-h-[36px] min-w-[36px] px-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 hover:bg-red-100 text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                          aria-label={`ลบ ${slot.label}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <label className="w-full min-h-[96px] rounded-xl border-2 border-dashed border-sky-200 hover:border-[#0D47B8] bg-white hover:bg-sky-50/40 flex flex-col items-center justify-center gap-1.5 p-3 text-center cursor-pointer transition-colors">
                        <Upload className="w-5 h-5 text-[#0D47B8]" />
                        <span className="text-xs font-bold text-[#0D47B8]">
                          {isUploading ? 'กำลังบีบอัดรูปภาพ...' : 'เลือกรูปภาพ / ถ่ายภาพ'}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          รองรับ JPG, PNG (ปรับขนาดอัตโนมัติ)
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          disabled={isUploading}
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0] || null;
                            e.target.value = '';
                            void handleSelectKycFile(slot.key, slot.label, f);
                          }}
                        />
                      </label>
                      {slot.hasExampleBtn && (
                        <button
                          type="button"
                          onClick={() => setShowWritingSampleModal(true)}
                          className="w-full min-h-[34px] rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-[11px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <PenTool className="w-3.5 h-3.5" />
                          <span>ดูตัวอย่างการเขียนสำเนาบัตรประชาชน</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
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
              ยินยอมให้เก็บรวบรวมและเปิดเผยข้อมูลส่วนบุคคลแก่ผู้ให้กู้เพื่อระบุในสัญญากู้ยืมเงิน และขอรับรองว่าข้อมูลที่กรอกทั้งหมดเป็นความจริง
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

      {/* Sample Signed Thai ID Copy Modal */}
      {showWritingSampleModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          onClick={() => setShowWritingSampleModal(false)}
        >
          <div
            className="bg-white rounded-3xl max-w-xl w-full max-h-[88dvh] overflow-y-auto p-5 sm:p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2 text-[#0F2547] font-bold text-base">
                <PenTool className="w-5 h-5 text-[#0D47B8]" />
                <span>ตัวอย่างการเซ็นสำเนาบัตรประชาชน</span>
              </div>
              <button
                type="button"
                onClick={() => setShowWritingSampleModal(false)}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="ปิดหน้าต่าง"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Paper Mockup */}
            <div className="rounded-2xl border border-slate-200 bg-slate-100/80 p-3 sm:p-5">
              <div className="relative bg-white rounded-xl border border-slate-300 shadow-sm p-4 sm:p-5 overflow-hidden">
                {/* Mock Thai National ID Card */}
                <div className="relative mx-auto max-w-sm rounded-xl border-2 border-slate-300 bg-gradient-to-br from-slate-50 via-sky-50/40 to-slate-100 p-3.5 text-slate-700 select-none">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-2 mb-2">
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-full border border-slate-400 flex items-center justify-center text-[9px] font-bold text-slate-500">
                        ตัวอย่าง
                      </div>
                      <div>
                        <div className="text-[10px] font-bold text-slate-700">
                          บัตรประจำตัวประชาชน (ตัวอย่าง)
                        </div>
                        <div className="text-[9px] font-mono text-slate-500">
                          1 - XXXX - XXXXX - XX - X
                        </div>
                      </div>
                    </div>
                    <div className="w-11 h-12 rounded-md border border-slate-300 bg-slate-200/70 flex items-center justify-center">
                      <User className="w-6 h-6 text-slate-400" />
                    </div>
                  </div>
                  <div className="space-y-1 text-[10px] text-slate-600 pr-12">
                    <div>
                      <span className="text-slate-400">ชื่อตัวและชื่อสกุล</span>{' '}
                      <span className="font-semibold text-slate-700">
                        {fullName.trim() || 'นายตัวอย่าง ใจดี'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400">ที่อยู่</span>{' '}
                      <span>ตามทะเบียนบ้าน (เห็นชัดเจนไม่ขีดทับ)</span>
                    </div>
                  </div>

                  {/* Diagonal Two Parallel Cross Lines */}
                  <div className="pointer-events-none absolute -right-6 bottom-2 w-48 border-t-2 border-b-2 border-[#0D47B8]/70 h-2 -rotate-12" />
                </div>

                {/* Handwritten Blue Ink Annotation */}
                <div className="mt-3 sm:mt-4 mx-auto max-w-sm rounded-xl border border-dashed border-sky-200 bg-sky-50/50 px-4 py-3 text-center space-y-1 text-[#0D47B8]">
                  <div className="text-sm font-bold italic underline decoration-[#0D47B8]/50">
                    สำเนาถูกต้อง
                  </div>
                  <div className="text-xs sm:text-sm font-semibold leading-relaxed">
                    ใช้สำหรับกู้ยืมเงินจำนวน{' '}
                    <span className="font-bold underline tabular-nums">
                      {formattedSampleAmount}
                    </span>{' '}
                    บาท
                    <br />({sampleAmountThaiText}) เท่านั้น
                  </div>
                  <div className="pt-1 text-xs font-medium text-[#0B3B9E]">
                    ลงชื่อ{' '}
                    <span className="italic underline">
                      {fullName.trim() || 'ลงลายมือชื่อผู้กู้'}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#0D47B8]/80">
                    วันที่ {formatThaiDate(todayIso)}
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-2xl bg-amber-50/80 border border-amber-200 p-3.5 text-xs text-amber-900 space-y-1.5 leading-relaxed">
              <div className="font-bold">คำแนะนำเพื่อให้เอกสารอนุมัติรวดเร็วและปลอดภัย:</div>
              <ul className="list-disc pl-4 space-y-1">
                <li>ขีดเส้นขนาน 2 เส้นเฉียงบริเวณมุมสำเนาบัตร (ห้ามขีดทับใบหน้าและเลข 13 หลัก)</li>
                <li>
                  เขียนกำกับว่า{' '}
                  <strong className="text-[#0D47B8]">
                    &quot;ใช้สำหรับกู้ยืมเงินจำนวน {formattedSampleAmount} บาท (
                    {sampleAmountThaiText}) เท่านั้น&quot;
                  </strong>
                </li>
                <li>เขียนคำว่า &quot;สำเนาถูกต้อง&quot; พร้อมลงลายมือชื่อและวันที่ปัจจุบันให้ชัดเจน</li>
              </ul>
            </div>

            <button
              type="button"
              onClick={() => setShowWritingSampleModal(false)}
              className="w-full min-h-[44px] royal-btn text-xs font-bold rounded-2xl cursor-pointer"
            >
              เข้าใจแล้ว ปิดตัวอย่าง
            </button>
          </div>
        </div>
      )}

      {/* Lightbox Image Preview Modal */}
      {previewDoc && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewDoc(null)}
        >
          <div
            className="bg-white rounded-3xl max-w-2xl w-full max-h-[88dvh] overflow-hidden flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
              <div className="text-sm font-bold text-[#0F2547] min-w-0 flex-1">
                <MarqueeText text={previewDoc.label || 'เอกสารประกอบคำขอ'} />
              </div>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="min-w-[36px] min-h-[36px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-slate-50 overflow-auto flex items-center justify-center">
              <img
                src={previewDoc.dataUrl}
                alt={previewDoc.label}
                className="max-h-[70dvh] w-auto object-contain rounded-xl border border-slate-200 bg-white"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
