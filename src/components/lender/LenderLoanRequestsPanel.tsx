import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Banknote,
  Briefcase,
  Calculator,
  Calendar,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  Eye,
  FileCheck2,
  Landmark,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  User,
  X,
  XCircle,
} from 'lucide-react';
import { formatFirestoreErrorMessage } from '../../lib/firebase';
import {
  approveLoanRequestAndCreateContract,
  rejectLoanRequest,
} from '../../lib/firestoreService';
import {
  addMonthsIso,
  calculateLoanSchedule,
  CONTRACT_STATUS_LABELS,
  DISBURSEMENT_METHOD_LABELS,
  displayPartyNationalId,
  formatCurrencyTHB,
  formatThaiDate,
  getCurrentTimeHHMM,
  normalizeThaiIdInput,
  validateThaiNationalId,
} from '../../lib/thaiLegal';
import type {
  BorrowerKycAttachment,
  BorrowerKycDocuments,
  DisbursementMethod,
  LoanRequest,
  RepaymentType,
  UserPrivatePII,
} from '../../types/loan';

import { ActionFeedbackPopup, type ActionFeedbackPopupData } from '../ActionFeedbackPopup';
import { MarqueeText } from '../MarqueeText';

interface LenderLoanRequestsPanelProps {
  lenderUid: string;
  userEmail: string;
  lenderName: string;
  userPii: UserPrivatePII | null;
  requests: LoanRequest[];
  focusRequestId?: string | null;
  onClearFocusRequest?: () => void;
  onApprovedContract: (contractId: string) => void;
}

const REQUEST_STATUS_MAP: Record<
  LoanRequest['status'],
  { label: string; cls: string }
> = {
  pending_review: {
    label: 'รอผู้ให้กู้พิจารณา',
    cls: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  approved: {
    label: 'อนุมัติแล้ว — สร้างสัญญาแล้ว',
    cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  rejected: {
    label: 'ปฏิเสธคำขอ',
    cls: 'bg-red-50 text-red-800 border-red-200',
  },
  cancelled: {
    label: 'ผู้กู้ยกเลิกคำขอ',
    cls: 'bg-slate-100 text-slate-600 border-slate-200',
  },
};

const KYC_SLOTS: Array<{ key: keyof BorrowerKycDocuments; label: string }> = [
  { key: 'idSelfie', label: 'รูปถ่ายคู่บัตรประชาชน' },
  { key: 'signedIdCopy', label: 'สำเนาบัตรประชาชน (เซ็นสำเนาถูกต้อง)' },
  { key: 'bankBook', label: 'หน้าบัญชีธนาคาร / พร้อมเพย์' },
  { key: 'incomeProof', label: 'สลิปเงินเดือน / สเตจเม้นท์' },
];

export const LenderLoanRequestsPanel: React.FC<LenderLoanRequestsPanelProps> = ({
  lenderUid,
  userEmail,
  lenderName,
  userPii,
  requests,
  focusRequestId,
  onClearFocusRequest,
  onApprovedContract,
}) => {
  const [filterStatus, setFilterStatus] = useState<'all' | LoanRequest['status']>('pending_review');
  const [reviewingRequest, setReviewingRequest] = useState<LoanRequest | null>(null);
  const [rejectingRequest, setRejectingRequest] = useState<LoanRequest | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [lightboxDoc, setLightboxDoc] = useState<BorrowerKycAttachment | null>(null);

  // Approval Form State
  const todayIso = new Date().toISOString().slice(0, 10);
  const [lenderFullName, setLenderFullName] = useState(userPii?.fullName || lenderName || '');
  const [lenderRawId, setLenderRawId] = useState(() => {
    const digits = normalizeThaiIdInput(userPii?.nationalId || userPii?.nationalIdMasked || '');
    return digits.length === 13 ? digits : '';
  });
  const [lenderAddress, setLenderAddress] = useState(userPii?.registeredAddress || '');
  const [lenderPhone, setLenderPhone] = useState(userPii?.phone || '');
  const [lenderEmailInput, setLenderEmailInput] = useState(userPii?.email || userEmail || '');

  const [approvedPrincipal, setApprovedPrincipal] = useState('0');
  const [annualRate, setAnnualRate] = useState('12');
  const [repaymentType, setRepaymentType] = useState<RepaymentType>('monthly');
  const [monthlyCount, setMonthlyCount] = useState('12');
  const [contractDate, setContractDate] = useState(todayIso);
  const [contractTime, setContractTime] = useState(getCurrentTimeHHMM());
  const [contractLocation, setContractLocation] = useState('กรุงเทพมหานคร (ออนไลน์ผ่าน อุ่นใจ ให้ยืม)');
  const [disbursementDate, setDisbursementDate] = useState(todayIso);
  const [disbursementMethod, setDisbursementMethod] =
    useState<DisbursementMethod>('bank_transfer');
  const [repaymentStartDate, setRepaymentStartDate] = useState(addMonthsIso(todayIso, 1));
  const [maturityDate, setMaturityDate] = useState(addMonthsIso(todayIso, 12));
  const [additionalTerms, setAdditionalTerms] = useState('');
  const [reviewerNote, setReviewerNote] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [celebrationPopup, setCelebrationPopup] = useState<ActionFeedbackPopupData | null>(null);

  const pendingCount = useMemo(
    () => requests.filter((r) => r.status === 'pending_review').length,
    [requests]
  );

  const filteredRequests = useMemo(() => {
    if (filterStatus === 'all') return requests;
    return requests.filter((r) => r.status === filterStatus);
  }, [requests, filterStatus]);

  const openApproveModal = (req: LoanRequest) => {
    setActionError(null);
    setReviewingRequest(req);
    setLenderFullName(userPii?.fullName || lenderName || '');
    const digits = normalizeThaiIdInput(userPii?.nationalId || userPii?.nationalIdMasked || '');
    setLenderRawId(digits.length === 13 ? digits : '');
    setLenderAddress(userPii?.registeredAddress || '');
    setLenderPhone(userPii?.phone || '');
    setLenderEmailInput(userPii?.email || userEmail || '');

    setApprovedPrincipal(String(req.principalAmount));
    setAnnualRate(String(req.proposedInterestRate > 0 ? req.proposedInterestRate : 12));
    setRepaymentType(req.repaymentType || 'monthly');
    const count = req.monthlyCount || 12;
    setMonthlyCount(String(count));
    const start = req.repaymentStartDate || addMonthsIso(todayIso, 1);
    setContractDate(todayIso);
    setContractTime(getCurrentTimeHHMM());
    setDisbursementDate(todayIso);
    setDisbursementMethod(req.disbursementMethod || 'bank_transfer');
    setRepaymentStartDate(start);
    setMaturityDate(
      req.maturityDate || addMonthsIso(start, Math.max(0, count - 1))
    );
    setAdditionalTerms('');
    setReviewerNote('');
  };

  useEffect(() => {
    if (!focusRequestId) return;
    const target = requests.find((r) => r.id === focusRequestId);
    if (target) {
      setFilterStatus(target.status);
      if (target.status === 'pending_review') {
        openApproveModal(target);
      }
      onClearFocusRequest?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequestId, requests]);

  const approvalCalculation = useMemo(() => {
    const parsedMonthly = Math.min(120, Math.max(1, parseInt(monthlyCount, 10) || 1));
    return calculateLoanSchedule({
      principalAmount: parseFloat(approvedPrincipal) || 0,
      annualInterestRate: Math.min(15, Math.max(0, parseFloat(annualRate) || 0)),
      disbursementDate,
      repaymentStartDate,
      maturityDate,
      repaymentType,
      monthlyInstallmentCount: parsedMonthly,
      customInstallments: [],
    });
  }, [
    approvedPrincipal,
    annualRate,
    disbursementDate,
    repaymentStartDate,
    maturityDate,
    repaymentType,
    monthlyCount,
  ]);

  const handleConfirmApprove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewingRequest) return;
    setActionError(null);

    if (!lenderFullName.trim() || !lenderAddress.trim() || lenderPhone.trim().length < 8) {
      setActionError('กรุณากรอกชื่อ-นามสกุล ที่อยู่ และเบอร์โทรของผู้ให้กู้ให้ครบถ้วน');
      return;
    }

    const cleanLenderId = normalizeThaiIdInput(lenderRawId);
    const hasSavedLenderHash = /^[a-f0-9]{64}$/.test(userPii?.nationalIdHash || '');
    if (cleanLenderId.length > 0 && !validateThaiNationalId(cleanLenderId)) {
      setActionError('เลขประจำตัวประชาชน 13 หลักของผู้ให้กู้ไม่ถูกต้อง');
      return;
    }
    if (cleanLenderId.length === 0 && !hasSavedLenderHash) {
      setActionError('กรุณากรอกเลขประจำตัวประชาชน 13 หลักของผู้ให้กู้เพื่อใช้ในสัญญา');
      return;
    }

    if (!approvalCalculation.legalPassed) {
      setActionError(approvalCalculation.legalErrors[0] || 'เงื่อนไขสัญญาไม่ถูกต้องตามกฎหมาย');
      return;
    }

    setSubmitting(true);
    try {
      const res = await approveLoanRequestAndCreateContract({
        request: reviewingRequest,
        lenderUid,
        lenderInfo: {
          fullName: lenderFullName.trim(),
          rawNationalId: cleanLenderId,
          existingNationalIdMasked: userPii?.nationalId || userPii?.nationalIdMasked,
          existingNationalIdHash: userPii?.nationalIdHash,
          registeredAddress: lenderAddress.trim(),
          phone: lenderPhone.trim(),
          email: lenderEmailInput.trim(),
        },
        contractDate,
        contractTime,
        contractLocation: contractLocation.trim() || 'กรุงเทพมหานคร',
        disbursementDate,
        disbursementMethod,
        repaymentStartDate,
        maturityDate,
        repaymentType,
        calculation: approvalCalculation,
        additionalTerms: additionalTerms.trim() || undefined,
        reviewerNote: reviewerNote.trim() || undefined,
      });
      const reqNo = reviewingRequest.requestNumber;
      const borrowerFullName = reviewingRequest.borrowerSnapshot.fullName;
      setReviewingRequest(null);
      setBannerMsg(
        `อนุมัติคำขอกู้ ${reqNo} และสร้างสัญญา ${res.contractNumber} เรียบร้อยแล้ว`
      );
      setCelebrationPopup({
        variant: 'celebration',
        badgeText: 'อนุมัติคำขอกู้สำเร็จ',
        title: `🎉 อนุมัติและสร้างสัญญา ${res.contractNumber} แล้ว`,
        message: `อนุมัติวงเงินกู้จำนวน ${formatCurrencyTHB(approvalCalculation.principalAmount)} บาท ให้คุณ ${borrowerFullName} เรียบร้อยแล้ว`,
        nextStepTitle: 'ขั้นตอนถัดไปและแจ้งเตือนผู้กู้',
        nextStepText:
          'ระบบส่งการแจ้งเตือนแสดงความยินดีไปยังผู้กู้แล้ว เพื่อเข้ามาอ่านสัญญาและลงลายมือชื่ออิเล็กทรอนิกส์',
        primaryActionLabel: 'เปิดหน้าสัญญาที่สร้าง',
        onPrimaryAction: () => onApprovedContract(res.contractId),
        dismissLabel: 'อยู่ในหน้านี้ต่อ',
      });
    } catch (err: unknown) {
      setActionError(`อนุมัติคำขอกู้ไม่สำเร็จ: ${formatFirestoreErrorMessage(err)}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectingRequest) return;
    setActionError(null);
    setSubmitting(true);
    try {
      await rejectLoanRequest({
        request: rejectingRequest,
        lenderUid,
        lenderName: userPii?.fullName || lenderName || 'ผู้ให้กู้หลัก',
        reviewerNote: rejectReason.trim() || 'ไม่ผ่านเกณฑ์การพิจารณาเบื้องต้น',
      });
      setBannerMsg(`บันทึกปฏิเสธคำขอกู้ ${rejectingRequest.requestNumber} เรียบร้อยแล้ว`);
      setRejectingRequest(null);
      setRejectReason('');
    } catch (err: unknown) {
      setActionError(`บันทึกผลการพิจารณาไม่สำเร็จ: ${formatFirestoreErrorMessage(err)}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="royal-wave-header rounded-3xl p-5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
            <ClipboardList className="w-5 h-5 text-[#E8B94F]" />
          </div>
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold leading-snug">
              คำขอกู้เงินจากผู้กู้ ({pendingCount} รอพิจารณา)
            </h2>
            <p className="text-xs text-sky-100 leading-relaxed mt-0.5">
              ตรวจสอบข้อมูลผู้กู้ เอกสาร KYC ที่แนบมา กำหนดอัตราดอกเบี้ยตามกฎหมาย และอนุมัติสร้างสัญญาได้ทันที
            </p>
          </div>
        </div>
      </div>

      {bannerMsg && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span className="leading-relaxed">{bannerMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setBannerMsg(null)}
            className="font-bold underline shrink-0 cursor-pointer"
          >
            ปิด
          </button>
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'pending_review', label: `รอพิจารณา (${pendingCount})` },
            { id: 'approved', label: 'อนุมัติแล้ว' },
            { id: 'rejected', label: 'ปฏิเสธ' },
            { id: 'all', label: `ทั้งหมด (${requests.length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilterStatus(tab.id)}
            className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
              filterStatus === tab.id
                ? 'bg-[#062B59] text-white border-[#062B59]'
                : 'bg-white text-slate-600 border-slate-200 hover:border-[#0866D8]/40'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {filteredRequests.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center space-y-2">
          <ClipboardList className="w-9 h-9 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-[#062B59]">
            ไม่มีรายการคำขอกู้ในหมวดนี้
          </p>
          <p className="text-xs text-slate-500">
            เมื่อผู้กู้ยื่นคำขอกู้พร้อมแนบเอกสารผ่านระบบ รายการจะแสดงที่นี่ทันทีแบบเรียลไทม์
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredRequests.map((req) => {
            const badge = REQUEST_STATUS_MAP[req.status];
            const attachedDocs = KYC_SLOTS.filter((s) => req.borrowerDocuments?.[s.key]?.dataUrl);
            return (
              <div
                key={req.id}
                className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 space-y-4 shadow-xs"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-slate-100">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-extrabold text-[#0866D8]">
                        {req.requestNumber}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-lg border text-[11px] font-bold ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                    </div>
                    <h3 className="text-base font-extrabold text-[#062B59] min-w-0">
                      <MarqueeText text={req.borrowerSnapshot?.fullName || 'ไม่ระบุชื่อผู้กู้'} />
                    </h3>
                    <div className="text-xs text-slate-500">
                      ยื่นคำขอเมื่อ {formatThaiDate(req.requestDate)} {req.requestTime || ''} น. · บัตรประชาชน{' '}
                      <span className="font-mono">
                        {displayPartyNationalId(req.borrowerSnapshot)}
                      </span>
                    </div>
                  </div>

                  <div className="sm:text-right shrink-0">
                    <div className="text-[11px] text-slate-500">วงเงินที่ขอกู้</div>
                    <div className="text-xl font-extrabold font-mono text-[#062B59] tabular-nums">
                      {formatCurrencyTHB(req.principalAmount)} ฿
                    </div>
                    <div className="text-xs text-[#0866D8] font-semibold">
                      ผ่อน {req.monthlyCount || 12} งวด · เริ่ม {formatThaiDate(req.repaymentStartDate)}
                    </div>
                  </div>
                </div>

                {/* Borrower Details & Bank Info */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-2xl bg-[#F8FAFD] border border-slate-200/80 p-3.5 space-y-1.5">
                    <div className="font-bold text-[#062B59] flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 text-[#0866D8]" />
                      <span>ข้อมูลผู้กู้และรายได้</span>
                    </div>
                    <div className="text-slate-700 flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="font-mono">{req.borrowerSnapshot?.phone || '-'}</span>
                    </div>
                    <div className="text-slate-700 flex items-center gap-1.5">
                      <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="break-all">{req.borrowerSnapshot?.email || '-'}</span>
                    </div>
                    <div className="text-slate-700 flex items-center gap-1.5">
                      <Briefcase className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>
                        อาชีพ: <strong>{req.occupation || '-'}</strong>
                        {req.monthlyIncome
                          ? ` · รายได้ ${formatCurrencyTHB(req.monthlyIncome)} ฿/ด.`
                          : ''}
                      </span>
                    </div>
                    <div className="text-slate-700 flex items-start gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                      <span className="leading-relaxed">
                        {req.borrowerSnapshot?.registeredAddress || '-'}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-2xl bg-[#F8FAFD] border border-slate-200/80 p-3.5 space-y-1.5">
                    <div className="font-bold text-[#062B59] flex items-center gap-1.5">
                      <Landmark className="w-3.5 h-3.5 text-[#0866D8]" />
                      <span>บัญชีรับเงิน & วัตถุประสงค์</span>
                    </div>
                    <div className="text-slate-700">
                      วิธีรับเงิน:{' '}
                      <strong>{DISBURSEMENT_METHOD_LABELS[req.disbursementMethod]}</strong>
                    </div>
                    {req.disbursementMethod !== 'cash' && (
                      <div className="text-slate-700">
                        บัญชีรับโอน: <strong>{req.receivingBankName || '-'}</strong> ·{' '}
                        <span className="font-mono font-bold">{req.receivingAccountNo || '-'}</span>{' '}
                        ({req.receivingAccountName || '-'})
                      </div>
                    )}
                    <div className="text-slate-700 leading-relaxed">
                      วัตถุประสงค์: <strong>{req.purpose || '-'}</strong>
                    </div>
                    {req.reviewerNote && (
                      <div className="pt-1 text-slate-600">
                        หมายเหตุผู้พิจารณา: <strong>{req.reviewerNote}</strong>
                      </div>
                    )}
                  </div>
                </div>

                {/* Uploaded KYC Attachments Gallery */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-[#062B59] flex items-center gap-1.5">
                      <FileCheck2 className="w-4 h-4 text-[#0866D8]" />
                      <span>เอกสารยืนยันตัวตนที่แนบมา ({attachedDocs.length} รายการ)</span>
                    </div>
                  </div>
                  {attachedDocs.length === 0 ? (
                    <div className="text-xs text-slate-400 italic">
                      คำขอนี้ไม่มีไฟล์เอกสารแนบเพิ่มเติม
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {attachedDocs.map((slot) => {
                        const docItem = req.borrowerDocuments?.[slot.key];
                        if (!docItem) return null;
                        return (
                          <button
                            key={slot.key}
                            type="button"
                            onClick={() => setLightboxDoc(docItem)}
                            className="group text-left rounded-2xl border border-slate-200 hover:border-[#0866D8] overflow-hidden bg-slate-50 cursor-pointer transition-colors"
                          >
                            <div className="h-24 bg-white overflow-hidden relative">
                              <img
                                src={docItem.dataUrl}
                                alt={slot.label}
                                className="w-full h-full object-contain"
                              />
                              <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded-md bg-slate-900/70 text-white text-[10px] font-semibold inline-flex items-center gap-1">
                                <Eye className="w-3 h-3" />
                                <span>ดู</span>
                              </span>
                            </div>
                            <div className="px-2.5 py-1.5 text-[11px] font-semibold text-[#062B59] min-w-0">
                              <MarqueeText text={docItem.label || slot.label} />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Action Footer */}
                <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                  {req.status === 'pending_review' && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setActionError(null);
                          setRejectReason('');
                          setRejectingRequest(req);
                        }}
                        className="min-h-[42px] px-4 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <XCircle className="w-4 h-4" />
                        <span>ปฏิเสธคำขอ</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openApproveModal(req)}
                        className="min-h-[42px] px-5 rounded-xl royal-btn text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>อนุมัติและสร้างสัญญา</span>
                      </button>
                    </>
                  )}
                  {req.status === 'approved' && req.contractId && (
                    <button
                      type="button"
                      onClick={() => onApprovedContract(req.contractId!)}
                      className="min-h-[40px] px-4 rounded-xl bg-[#EAF4FF] hover:bg-sky-100 text-[#062B59] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>เปิดสัญญา {req.contractNumber || CONTRACT_STATUS_LABELS.pending_borrower}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Approve & Create Contract Modal */}
      {reviewingRequest && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          onClick={() => !submitting && setReviewingRequest(null)}
        >
          <div
            className="bg-white rounded-3xl max-w-2xl w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2 text-[#062B59]">
                <ShieldCheck className="w-5 h-5 text-[#0866D8]" />
                <div>
                  <h3 className="text-base font-extrabold">
                    อนุมัติคำขอและสร้างสัญญากู้ยืมเงิน
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {reviewingRequest.requestNumber} · ผู้กู้ {reviewingRequest.borrowerSnapshot.fullName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setReviewingRequest(null)}
                className="min-w-[36px] min-h-[36px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {actionError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{actionError}</span>
              </div>
            )}

            <form onSubmit={handleConfirmApprove} className="space-y-4 text-xs">
              {/* Lender Info */}
              <div className="rounded-2xl bg-[#F8FAFD] border border-slate-200 p-4 space-y-3">
                <div className="font-bold text-[#062B59]">ข้อมูลผู้ให้กู้ในสัญญา</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      ชื่อ-นามสกุล ผู้ให้กู้ *
                    </label>
                    <input
                      type="text"
                      required
                      value={lenderFullName}
                      onChange={(e) => setLenderFullName(e.target.value)}
                      className="glass-input"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      เลขบัตรประชาชน 13 หลัก{' '}
                      {userPii?.nationalIdHash ? `(เดิม: ${displayPartyNationalId(userPii)})` : '*'}
                    </label>
                    <div className="relative">
                      <CreditCard className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3 pointer-events-none" />
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={13}
                        value={lenderRawId}
                        onChange={(e) => setLenderRawId(normalizeThaiIdInput(e.target.value))}
                        placeholder={userPii?.nationalIdHash ? 'ใช้เลขเดิมหรือกรอกใหม่' : '13 หลัก'}
                        className="glass-input !pl-9 font-mono tabular-nums"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      เบอร์โทรศัพท์ *
                    </label>
                    <input
                      type="tel"
                      required
                      value={lenderPhone}
                      onChange={(e) => setLenderPhone(e.target.value)}
                      className="glass-input font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      อีเมล
                    </label>
                    <input
                      type="email"
                      value={lenderEmailInput}
                      onChange={(e) => setLenderEmailInput(e.target.value)}
                      className="glass-input"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      ที่อยู่ตามทะเบียนบ้านผู้ให้กู้ *
                    </label>
                    <textarea
                      rows={2}
                      required
                      value={lenderAddress}
                      onChange={(e) => setLenderAddress(e.target.value)}
                      className="glass-input min-h-[64px]"
                    />
                  </div>
                </div>
              </div>

              {/* Financial Terms */}
              <div className="rounded-2xl bg-[#F8FAFD] border border-slate-200 p-4 space-y-3">
                <div className="font-bold text-[#062B59] flex items-center gap-1.5">
                  <Calculator className="w-4 h-4 text-[#0866D8]" />
                  <span>เงื่อนไขยอดเงิน ดอกเบี้ย และวันผ่อนชำระ</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      วงเงินอนุมัติ (บาท) *
                    </label>
                    <div className="relative">
                      <Banknote className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3 pointer-events-none" />
                      <input
                        type="number"
                        min={1}
                        step="any"
                        required
                        value={approvedPrincipal}
                        onChange={(e) => setApprovedPrincipal(e.target.value)}
                        className="glass-input !pl-9 font-mono font-bold tabular-nums"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      ดอกเบี้ยต่อปี (0-15%) *
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={15}
                      step="any"
                      required
                      value={annualRate}
                      onChange={(e) => setAnnualRate(e.target.value)}
                      className="glass-input font-mono font-bold tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      รูปแบบการชำระ *
                    </label>
                    <select
                      value={repaymentType}
                      onChange={(e) => setRepaymentType(e.target.value as RepaymentType)}
                      className="glass-input"
                    >
                      <option value="monthly">ผ่อนชำระรายงวด (เดือน)</option>
                      <option value="lump_sum">ชำระคืนครั้งเดียวเมื่อครบกำหนด</option>
                    </select>
                  </div>
                  {repaymentType === 'monthly' && (
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        จำนวนงวด (เดือน)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={120}
                        value={monthlyCount}
                        onChange={(e) => {
                          setMonthlyCount(e.target.value);
                          const c = Math.max(1, parseInt(e.target.value, 10) || 1);
                          setMaturityDate(addMonthsIso(repaymentStartDate, Math.max(0, c - 1)));
                        }}
                        className="glass-input font-mono tabular-nums"
                      />
                    </div>
                  )}
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      วันเริ่มผ่อนงวดแรก *
                    </label>
                    <div className="relative">
                      <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3 pointer-events-none" />
                      <input
                        type="date"
                        required
                        value={repaymentStartDate}
                        onChange={(e) => setRepaymentStartDate(e.target.value)}
                        className="glass-input !pl-9 font-mono"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      วันครบกำหนดสัญญา *
                    </label>
                    <input
                      type="date"
                      required
                      value={maturityDate}
                      onChange={(e) => setMaturityDate(e.target.value)}
                      className="glass-input font-mono"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      สถานที่ทำสัญญา *
                    </label>
                    <input
                      type="text"
                      required
                      value={contractLocation}
                      onChange={(e) => setContractLocation(e.target.value)}
                      className="glass-input"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      วิธีส่งมอบเงิน
                    </label>
                    <select
                      value={disbursementMethod}
                      onChange={(e) =>
                        setDisbursementMethod(e.target.value as DisbursementMethod)
                      }
                      className="glass-input"
                    >
                      {Object.entries(DISBURSEMENT_METHOD_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Live Summary Box */}
                <div className="rounded-xl bg-[#EAF4FF] border border-sky-200 p-3 grid grid-cols-3 gap-2">
                  <div>
                    <div className="text-[10px] text-slate-600">เงินต้น</div>
                    <div className="font-mono font-bold text-[#062B59] tabular-nums">
                      {formatCurrencyTHB(approvalCalculation.principalAmount)} ฿
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-600">ดอกเบี้ยรวม</div>
                    <div className="font-mono font-bold text-[#0866D8] tabular-nums">
                      {formatCurrencyTHB(approvalCalculation.totalInterest)} ฿
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-600">ยอดชำระคืนรวม</div>
                    <div className="font-mono font-extrabold text-[#062B59] tabular-nums">
                      {formatCurrencyTHB(approvalCalculation.totalRepayable)} ฿
                    </div>
                  </div>
                </div>

                {!approvalCalculation.legalPassed && (
                  <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-[11px]">
                    {approvalCalculation.legalErrors.join(' · ')}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      ข้อตกลงเพิ่มเติมในสัญญา (ถ้ามี)
                    </label>
                    <input
                      type="text"
                      value={additionalTerms}
                      onChange={(e) => setAdditionalTerms(e.target.value)}
                      placeholder="เช่น โอนชำระทุกวันที่ 5 ของเดือน"
                      className="glass-input"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      บันทึกถึงผู้กู้ (Reviewer Note)
                    </label>
                    <input
                      type="text"
                      value={reviewerNote}
                      onChange={(e) => setReviewerNote(e.target.value)}
                      placeholder="เช่น อนุมัติตามวงเงินที่ขอ"
                      className="glass-input"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setReviewingRequest(null)}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={submitting || !approvalCalculation.legalPassed}
                  className="min-h-[44px] px-5 rounded-xl royal-btn text-xs font-bold cursor-pointer disabled:opacity-55"
                >
                  {submitting ? 'กำลังสร้างสัญญา...' : 'ยืนยันอนุมัติและสร้างสัญญา'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reject Modal */}
      {rejectingRequest && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !submitting && setRejectingRequest(null)}
        >
          <div
            className="bg-white rounded-3xl max-w-md w-full p-5 sm:p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div className="text-sm font-extrabold text-red-700 flex items-center gap-2">
                <XCircle className="w-5 h-5" />
                <span>ปฏิเสธคำขอกู้ {rejectingRequest.requestNumber}</span>
              </div>
              <button
                type="button"
                onClick={() => setRejectingRequest(null)}
                className="min-w-[34px] min-h-[34px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {actionError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs">
                {actionError}
              </div>
            )}

            <form onSubmit={handleConfirmReject} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 mb-1.5">
                  เหตุผลหรือคำแนะนำเพิ่มเติมถึงผู้กู้ *
                </label>
                <textarea
                  rows={3}
                  required
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="เช่น เอกสารสำเนาบัตรประชาชนไม่ชัดเจน กรุณายื่นใหม่อีกครั้ง"
                  className="glass-input min-h-[84px]"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setRejectingRequest(null)}
                  className="min-h-[42px] px-4 rounded-xl border border-slate-200 text-slate-700 font-bold cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[42px] px-5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold cursor-pointer disabled:opacity-55"
                >
                  {submitting ? 'กำลังบันทึก...' : 'ยืนยันปฏิเสธคำขอ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Lightbox Image Modal */}
      {lightboxDoc && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLightboxDoc(null)}
        >
          <div
            className="bg-white rounded-3xl max-w-2xl w-full max-h-[88dvh] overflow-hidden flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
              <div className="text-sm font-bold text-[#062B59] min-w-0 flex-1">
                <MarqueeText text={lightboxDoc.label || 'เอกสารประกอบคำขอ'} />
              </div>
              <button
                type="button"
                onClick={() => setLightboxDoc(null)}
                className="min-w-[36px] min-h-[36px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-slate-50 overflow-auto flex items-center justify-center">
              <img
                src={lightboxDoc.dataUrl}
                alt={lightboxDoc.label}
                className="max-h-[70dvh] w-auto object-contain rounded-xl border border-slate-200 bg-white"
              />
            </div>
          </div>
        </div>
      )}

      <ActionFeedbackPopup
        popup={celebrationPopup}
        onClose={() => setCelebrationPopup(null)}
      />
    </div>
  );
};
