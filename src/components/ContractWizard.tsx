import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookmarkCheck,
  Calculator,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Plus,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import {
  addMonthsIso,
  calculateLoanSchedule,
  DISBURSEMENT_METHOD_LABELS,
  displayPartyNationalId,
  formatCurrencyTHB,
  formatThaiDate,
  formatThaiDateTime,
  formatThaiNationalId,
  getCurrentTimeHHMM,
  MONTHLY_TERM_PRESETS,
  normalizeThaiIdInput,
  REPAYMENT_TYPE_LABELS,
  validateThaiNationalId,
} from '../lib/thaiLegal';
import { formatFirestoreErrorMessage } from '../lib/firebase';
import {
  createContractWithSchedule,
  fetchContractDetailBundle,
  saveOrUpdateContractDraft,
  updateContractByLender,
} from '../lib/firestoreService';
import { downloadContractPdf } from '../lib/pdfClient';
import { MarqueeText } from './MarqueeText';
import { RtdbPermissionGuide } from './RtdbPermissionGuide';
import type {
  CustomInstallmentDraft,
  DisbursementMethod,
  LoanContract,
  LoanInstallment,
  PersonDirectoryEntry,
  RepaymentType,
  UserPrivatePII,
} from '../types/loan';

interface ContractWizardProps {
  lenderUid: string;
  userEmail: string;
  userPii: UserPrivatePII | null;
  activeLenderContractsCount: number;
  draftContractId?: string;
  prefillBorrower?: PersonDirectoryEntry | null;
  initialPrincipal?: number;
  initialMonths?: number;
  savedPeople?: PersonDirectoryEntry[];
  onCancel: () => void;
  onCreated: (contractId: string) => void;
}

export const ContractWizard: React.FC<ContractWizardProps> = ({
  lenderUid,
  userEmail,
  userPii,
  activeLenderContractsCount,
  draftContractId,
  prefillBorrower,
  initialPrincipal,
  initialMonths,
  savedPeople = [],
  onCancel,
  onCreated,
}) => {
  const todayIso = new Date().toISOString().slice(0, 10);
  const resolvedMonths = initialMonths && initialMonths >= 1 ? Math.min(120, initialMonths) : 6;
  const defaultMaturityIso = addMonthsIso(addMonthsIso(todayIso, 1), Math.max(0, resolvedMonths - 1));
  const footerErrorRef = useRef<HTMLDivElement | null>(null);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [activeDraftId, setActiveDraftId] = useState<string | undefined>(draftContractId);
  const [activeContractNumber, setActiveContractNumber] = useState<string | undefined>(undefined);
  const [loadedContract, setLoadedContract] = useState<LoanContract | null>(null);
  const [loadedInstallments, setLoadedInstallments] = useState<LoanInstallment[]>([]);
  const [loadingDraft, setLoadingDraft] = useState<boolean>(Boolean(draftContractId));
  const isEditingOfficial = Boolean(loadedContract && loadedContract.status !== 'draft');

  // Existing formatted/hashed IDs from PII or loaded draft
  const [existingLenderMasked, setExistingLenderMasked] = useState<string>(
    userPii ? displayPartyNationalId(userPii) : ''
  );
  const [existingLenderHash, setExistingLenderHash] = useState<string>(
    userPii?.nationalIdHash || ''
  );
  const [existingBorrowerMasked, setExistingBorrowerMasked] = useState<string>('');
  const [existingBorrowerHash, setExistingBorrowerHash] = useState<string>('');

  // Party Info
  const [lenderName, setLenderName] = useState(userPii?.fullName || '');
  const [lenderNationalId, setLenderNationalId] = useState(() => {
    const digits = normalizeThaiIdInput(userPii?.nationalId || userPii?.nationalIdMasked || '');
    return digits.length === 13 ? digits : '';
  });
  const [lenderAddress, setLenderAddress] = useState(userPii?.registeredAddress || '');
  const [lenderPhone, setLenderPhone] = useState(userPii?.phone || '');
  const [lenderEmail, setLenderEmail] = useState(userPii?.email || userEmail || '');

  const [borrowerName, setBorrowerName] = useState('');
  const [borrowerNationalId, setBorrowerNationalId] = useState('');
  const [borrowerRegAddress, setBorrowerRegAddress] = useState('');
  const [borrowerCurAddress, setBorrowerCurAddress] = useState('');
  const [borrowerPhone, setBorrowerPhone] = useState('');
  const [borrowerEmail, setBorrowerEmail] = useState('');

  const [witnessName, setWitnessName] = useState('');
  const [witnessRelation, setWitnessRelation] = useState('');

  // Loan Terms
  const [contractDate, setContractDate] = useState(todayIso);
  const [contractTime, setContractTime] = useState(() => getCurrentTimeHHMM());
  const [contractLocation, setContractLocation] = useState('กรุงเทพมหานคร');
  const [disbursementDate, setDisbursementDate] = useState(todayIso);
  const [disbursementMethod, setDisbursementMethod] =
    useState<DisbursementMethod>('bank_transfer');
  const [repaymentStartDate, setRepaymentStartDate] = useState(addMonthsIso(todayIso, 1));
  const [maturityDate, setMaturityDate] = useState(defaultMaturityIso);
  const [repaymentType, setRepaymentType] = useState<RepaymentType>('monthly');
  const [principalInput, setPrincipalInput] = useState<string>(() =>
    initialPrincipal && initialPrincipal > 0 ? String(initialPrincipal) : '50000'
  );
  const [interestRateInput, setInterestRateInput] = useState<string>('12');
  const [monthlyCountInput, setMonthlyCountInput] = useState<string>(() => String(resolvedMonths));
  const monthlyCount = useMemo(() => {
    const parsed = parseInt(monthlyCountInput, 10);
    if (Number.isNaN(parsed) || parsed < 1) return 1;
    return Math.min(120, parsed);
  }, [monthlyCountInput]);
  const [customInstallments, setCustomInstallments] = useState<CustomInstallmentDraft[]>([
    { dueDate: addMonthsIso(todayIso, 2), principalDue: 25000 },
    { dueDate: addMonthsIso(todayIso, 6), principalDue: 25000 },
  ]);
  const [additionalTerms, setAdditionalTerms] = useState('');
  const [occasionalConfirmed, setOccasionalConfirmed] = useState(false);

  // Invite options
  const [createInviteNow, setCreateInviteNow] = useState(true);
  const [inviteExpireDays, setInviteExpireDays] = useState(7);

  // Submission & Draft Result
  const [submitting, setSubmitting] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [draftSavedNotice, setDraftSavedNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [createdResult, setCreatedResult] = useState<{
    contractId: string;
    contractNumber: string;
    contract: LoanContract;
    installments: LoanInstallment[];
    inviteToken?: string;
    verificationPin?: string;
    isUpdated?: boolean;
  } | null>(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const reportError = (msg: string) => {
    setFormError(msg);
    window.requestAnimationFrame(() => {
      footerErrorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

  // Load existing draft or contract when editing
  useEffect(() => {
    if (!draftContractId) {
      setLoadedContract(null);
      setLoadedInstallments([]);
      setLoadingDraft(false);
      return;
    }
    let cancelled = false;
    setLoadingDraft(true);
    fetchContractDetailBundle(draftContractId)
      .then((bundle) => {
        if (cancelled || !bundle) return;
        const c = bundle.contract;
        setLoadedContract(c);
        setLoadedInstallments(bundle.installments || []);
        setActiveDraftId(c.id);
        setActiveContractNumber(c.contractNumber);
        if (c.status !== 'draft') {
          setOccasionalConfirmed(true);
          setCreateInviteNow(false);
        }

        setLenderName(c.lenderSnapshot.fullName || userPii?.fullName || '');
        const lenderDisplay = displayPartyNationalId(c.lenderSnapshot);
        setExistingLenderMasked(lenderDisplay !== '-' ? lenderDisplay : '');
        const lenderDigits = normalizeThaiIdInput(
          c.lenderSnapshot.nationalId || c.lenderSnapshot.nationalIdMasked || ''
        );
        if (lenderDigits.length === 13) setLenderNationalId(lenderDigits);
        setExistingLenderHash(c.lenderSnapshot.nationalIdHash || '');
        setLenderAddress(c.lenderSnapshot.registeredAddress || userPii?.registeredAddress || '');
        setLenderPhone(c.lenderSnapshot.phone || userPii?.phone || '');
        setLenderEmail(c.lenderSnapshot.email || userPii?.email || userEmail || '');

        setBorrowerName(c.borrowerSnapshot.fullName || '');
        const borrowerDisplay = displayPartyNationalId(c.borrowerSnapshot);
        setExistingBorrowerMasked(borrowerDisplay !== '-' ? borrowerDisplay : '');
        const borrowerDigits = normalizeThaiIdInput(
          c.borrowerSnapshot.nationalId || c.borrowerSnapshot.nationalIdMasked || ''
        );
        if (borrowerDigits.length === 13) setBorrowerNationalId(borrowerDigits);
        setExistingBorrowerHash(c.borrowerSnapshot.nationalIdHash || '');
        setBorrowerRegAddress(c.borrowerSnapshot.registeredAddress || '');
        setBorrowerCurAddress(c.borrowerSnapshot.currentAddress || '');
        setBorrowerPhone(c.borrowerSnapshot.phone || '');
        setBorrowerEmail(c.borrowerSnapshot.email || '');

        setWitnessName(c.witnessName || '');
        setWitnessRelation(c.witnessRelation || '');

        setContractDate(c.contractDate || todayIso);
        setContractTime(c.contractTime || getCurrentTimeHHMM());
        setContractLocation(c.contractLocation || 'กรุงเทพมหานคร');
        setDisbursementDate(c.disbursementDate || todayIso);
        setDisbursementMethod(c.disbursementMethod || 'bank_transfer');
        setRepaymentStartDate(c.repaymentStartDate || addMonthsIso(todayIso, 1));
        setMaturityDate(c.maturityDate || defaultMaturityIso);
        setRepaymentType(c.repaymentType || 'monthly');
        setPrincipalInput(String(c.principalAmount || 0));
        setInterestRateInput(String(c.annualInterestRate ?? 12));
        setAdditionalTerms(c.additionalTerms || '');

        if (bundle.installments.length > 0) {
          if (c.repaymentType === 'monthly') {
            setMonthlyCountInput(String(bundle.installments.length));
          } else if (c.repaymentType === 'custom') {
            setCustomInstallments(
              bundle.installments.map((inst) => ({
                dueDate: inst.dueDate,
                principalDue: inst.principalDue,
              }))
            );
          }
        }
      })
      .catch((err) => {
        if (!cancelled) {
          reportError(`ไม่สามารถโหลดแบบร่างได้: ${formatFirestoreErrorMessage(err)}`);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingDraft(false);
      });

    return () => {
      cancelled = true;
    };
  }, [draftContractId]);

  useEffect(() => {
    if (draftContractId || !userPii) return;
    setLenderName((prev) => prev || userPii.fullName || '');
    setLenderAddress((prev) => prev || userPii.registeredAddress || '');
    setLenderPhone((prev) => prev || userPii.phone || '');
    setLenderEmail((prev) => prev || userPii.email || userEmail || '');
    const digits = normalizeThaiIdInput(userPii.nationalId || userPii.nationalIdMasked || '');
    if (digits.length === 13) {
      setLenderNationalId((prev) => prev || digits);
    }
    const displayId = displayPartyNationalId(userPii);
    setExistingLenderMasked((prev) => prev || (displayId !== '-' ? displayId : ''));
    setExistingLenderHash((prev) => prev || userPii.nationalIdHash || '');
  }, [draftContractId, userPii, userEmail]);

  const handleApplySavedPii = () => {
    if (!userPii) return;
    setLenderName(userPii.fullName || '');
    setLenderAddress(userPii.registeredAddress || '');
    setLenderPhone(userPii.phone || '');
    setLenderEmail(userPii.email || userEmail || '');
    const displayId = displayPartyNationalId(userPii);
    setExistingLenderMasked(displayId !== '-' ? displayId : '');
    setExistingLenderHash(userPii.nationalIdHash || '');
    const digits = normalizeThaiIdInput(userPii.nationalId || userPii.nationalIdMasked || '');
    setLenderNationalId(digits.length === 13 ? digits : '');
    setFormError(null);
  };

  const applySavedBorrower = (person: PersonDirectoryEntry) => {
    setBorrowerName(person.fullName || '');
    const digits = normalizeThaiIdInput(person.nationalId || person.nationalIdMasked || '');
    setBorrowerNationalId(digits.length === 13 ? digits : '');
    const displayId = displayPartyNationalId(person);
    setExistingBorrowerMasked(displayId !== '-' ? displayId : '');
    setExistingBorrowerHash(person.nationalIdHash || '');
    setBorrowerRegAddress(person.registeredAddress || '');
    setBorrowerCurAddress(person.currentAddress || '');
    setBorrowerPhone(person.phone || '');
    setBorrowerEmail(person.email || '');
    setFormError(null);
  };

  useEffect(() => {
    if (draftContractId || !prefillBorrower) return;
    applySavedBorrower(prefillBorrower);
  }, [draftContractId, prefillBorrower]);

  const effectiveMaturityDate = useMemo(() => {
    if (repaymentType === 'monthly') {
      return addMonthsIso(repaymentStartDate, Math.max(0, monthlyCount - 1));
    }
    if (repaymentType === 'custom' && customInstallments.length > 0) {
      return customInstallments[customInstallments.length - 1].dueDate || maturityDate;
    }
    return maturityDate;
  }, [repaymentType, repaymentStartDate, monthlyCount, customInstallments, maturityDate]);

  const calculation = useMemo(
    () =>
      calculateLoanSchedule({
        principalAmount: parseFloat(principalInput) || 0,
        annualInterestRate: parseFloat(interestRateInput) || 0,
        disbursementDate,
        repaymentStartDate,
        maturityDate: effectiveMaturityDate,
        repaymentType,
        monthlyInstallmentCount: monthlyCount,
        customInstallments,
        activeLenderContractsCount,
      }),
    [
      principalInput,
      interestRateInput,
      disbursementDate,
      repaymentStartDate,
      effectiveMaturityDate,
      repaymentType,
      monthlyCount,
      customInstallments,
      activeLenderContractsCount,
    ]
  );

  const lenderIdValid =
    validateThaiNationalId(lenderNationalId) ||
    (!lenderNationalId && existingLenderHash.length === 64);
  const borrowerIdValid =
    validateThaiNationalId(borrowerNationalId) ||
    (!borrowerNationalId && existingBorrowerHash.length === 64);

  const validateStep1 = (): string | null => {
    if (!lenderName.trim()) return 'กรุณากรอกชื่อ-นามสกุลผู้ให้กู้';
    if (!lenderIdValid) {
      return 'กรุณากรอกเลขประจำตัวประชาชนผู้ให้กู้ให้ครบ 13 หลัก (ตามรูปแบบบัตรประชาชนไทย)';
    }
    if (!lenderAddress.trim()) return 'กรุณากรอกที่อยู่ตามเอกสารของผู้ให้กู้';
    if (lenderPhone.trim().length < 8) return 'กรุณากรอกเบอร์โทรศัพท์ผู้ให้กู้ (อย่างน้อย 8 หลัก)';

    if (!borrowerName.trim()) return 'กรุณากรอกชื่อ-นามสกุลผู้กู้';
    if (!borrowerIdValid) {
      return 'กรุณากรอกเลขประจำตัวประชาชนผู้กู้ให้ครบ 13 หลัก (ตามรูปแบบบัตรประชาชนไทย)';
    }
    if (
      lenderNationalId &&
      borrowerNationalId &&
      normalizeThaiIdInput(lenderNationalId) === normalizeThaiIdInput(borrowerNationalId)
    ) {
      return 'เลขประจำตัวประชาชนผู้ให้กู้และผู้กู้ต้องไม่ซ้ำกัน';
    }
    if (!borrowerRegAddress.trim()) return 'กรุณากรอกที่อยู่ตามเอกสารของผู้กู้';
    if (borrowerPhone.trim().length < 8) return 'กรุณากรอกเบอร์โทรศัพท์ผู้กู้ (อย่างน้อย 8 หลัก)';
    return null;
  };

  const validateStep2 = (): string | null => {
    if (!contractLocation.trim()) return 'กรุณาระบุสถานที่ทำสัญญา';
    if (!calculation.legalPassed) {
      return calculation.legalErrors[0] || 'เงื่อนไขสัญญาไม่ผ่านการตรวจสอบตามกฎหมายไทย';
    }
    if (!occasionalConfirmed) {
      return 'กรุณาติ๊กยืนยันว่าเป็นการให้กู้ยืมส่วนบุคคลเป็นครั้งคราวในขั้นตอนที่ 2';
    }
    return null;
  };

  const step1PendingMsg = validateStep1();
  const step2PendingMsg = validateStep2();

  const handleGoToStep = (targetStep: 1 | 2 | 3) => {
    setFormError(null);
    if (targetStep === 1) {
      setStep(1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (targetStep === 2) {
      const err1 = validateStep1();
      if (err1) {
        setStep(1);
        reportError(err1);
        return;
      }
      setStep(2);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (targetStep === 3) {
      const err1 = validateStep1();
      if (err1) {
        setStep(1);
        reportError(err1);
        return;
      }
      const err2 = validateStep2();
      if (err2) {
        setStep(2);
        reportError(err2);
        return;
      }
      setStep(3);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleNextStep = () => {
    if (step === 1) {
      handleGoToStep(2);
    } else if (step === 2) {
      handleGoToStep(3);
    }
  };

  const handleSaveDraft = async () => {
    setFormError(null);
    setDraftSavedNotice(null);
    const rate = parseFloat(interestRateInput) || 0;
    if (rate > 15) {
      reportError('กรุณาปรับอัตราดอกเบี้ยไม่เกิน 15% ต่อปีก่อนบันทึกแบบร่าง');
      return;
    }

    setSavingDraft(true);
    try {
      const res = await saveOrUpdateContractDraft({
        draftContractId: activeDraftId,
        existingContractNumber: activeContractNumber,
        lenderUid,
        lenderInfo: {
          fullName: lenderName,
          rawNationalId: lenderNationalId,
          existingNationalIdMasked: existingLenderMasked,
          existingNationalIdHash: existingLenderHash,
          registeredAddress: lenderAddress,
          phone: lenderPhone,
          email: lenderEmail,
        },
        borrowerInfo: {
          fullName: borrowerName,
          rawNationalId: borrowerNationalId,
          existingNationalIdMasked: existingBorrowerMasked,
          existingNationalIdHash: existingBorrowerHash,
          registeredAddress: borrowerRegAddress,
          currentAddress: borrowerCurAddress || borrowerRegAddress,
          phone: borrowerPhone,
          email: borrowerEmail,
        },
        witnessName,
        witnessRelation,
        contractDate,
        contractTime,
        contractLocation,
        disbursementDate,
        disbursementMethod,
        repaymentStartDate,
        maturityDate: effectiveMaturityDate,
        repaymentType,
        additionalTerms,
        calculation,
      });

      setActiveDraftId(res.contractId);
      setActiveContractNumber(res.contractNumber);
      setDraftSavedNotice(
        `บันทึกแบบร่างเลขที่ ${res.contractNumber} ลงฐานข้อมูลเรียลไทม์สำเร็จ สามารถกลับมาแก้ไขต่อได้ทุกเมื่อ`
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: any) {
      reportError(`ไม่สามารถบันทึกแบบร่างได้: ${formatFirestoreErrorMessage(err)}`);
    } finally {
      setSavingDraft(false);
    }
  };

  const handleCreateContract = async () => {
    setFormError(null);
    setDraftSavedNotice(null);
    const err1 = validateStep1();
    if (err1) {
      setStep(1);
      reportError(err1);
      return;
    }
    const err2 = validateStep2();
    if (err2) {
      setStep(2);
      reportError(err2);
      return;
    }

    setSubmitting(true);
    try {
      if (isEditingOfficial && loadedContract) {
        const res = await updateContractByLender({
          existingContract: loadedContract,
          existingInstallments: loadedInstallments,
          lenderUid,
          lenderInfo: {
            fullName: lenderName,
            rawNationalId: lenderNationalId,
            existingNationalIdMasked: existingLenderMasked,
            existingNationalIdHash: existingLenderHash,
            registeredAddress: lenderAddress,
            phone: lenderPhone,
            email: lenderEmail,
          },
          borrowerInfo: {
            fullName: borrowerName,
            rawNationalId: borrowerNationalId,
            existingNationalIdMasked: existingBorrowerMasked,
            existingNationalIdHash: existingBorrowerHash,
            registeredAddress: borrowerRegAddress,
            currentAddress: borrowerCurAddress || borrowerRegAddress,
            phone: borrowerPhone,
            email: borrowerEmail,
          },
          witnessName,
          witnessRelation,
          contractDate,
          contractTime,
          contractLocation,
          disbursementDate,
          disbursementMethod,
          repaymentStartDate,
          maturityDate: effectiveMaturityDate,
          repaymentType,
          additionalTerms,
          calculation,
          createInviteIfMissing: !loadedContract.borrowerId && createInviteNow,
          inviteExpiresInDays: inviteExpireDays,
        });
        setCreatedResult({ ...res, isUpdated: true });
      } else {
        const res = await createContractWithSchedule({
          draftContractId: activeDraftId,
          existingContractNumber: activeContractNumber,
          lenderUid,
          lenderInfo: {
            fullName: lenderName,
            rawNationalId: lenderNationalId,
            existingNationalIdMasked: existingLenderMasked,
            existingNationalIdHash: existingLenderHash,
            registeredAddress: lenderAddress,
            phone: lenderPhone,
            email: lenderEmail,
          },
          borrowerInfo: {
            fullName: borrowerName,
            rawNationalId: borrowerNationalId,
            existingNationalIdMasked: existingBorrowerMasked,
            existingNationalIdHash: existingBorrowerHash,
            registeredAddress: borrowerRegAddress,
            currentAddress: borrowerCurAddress || borrowerRegAddress,
            phone: borrowerPhone,
            email: borrowerEmail,
          },
          witnessName,
          witnessRelation,
          contractDate,
          contractTime,
          contractLocation,
          disbursementDate,
          disbursementMethod,
          repaymentStartDate,
          maturityDate: effectiveMaturityDate,
          repaymentType,
          additionalTerms,
          calculation,
          createInviteImmediately: createInviteNow,
          inviteExpiresInDays: inviteExpireDays,
        });
        setCreatedResult(res);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: any) {
      reportError(
        `${isEditingOfficial ? 'ไม่สามารถบันทึกการแก้ไขสัญญาได้' : 'ไม่สามารถสร้างสัญญาได้'}: ${formatFirestoreErrorMessage(err)}`
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopy = (label: string, value: string) => {
    void navigator.clipboard.writeText(value);
    setCopiedField(label);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const handleDownloadCreatedPdf = async () => {
    if (!createdResult) return;
    setDownloadingPdf(true);
    setPdfError(null);
    try {
      await downloadContractPdf({
        contract: createdResult.contract,
        installments: createdResult.installments,
        signatures: [],
        verifyUrl: `${window.location.origin}/?contract=${createdResult.contractId}`,
      });
    } catch (err: any) {
      setPdfError(err?.message || 'ไม่สามารถดาวน์โหลดไฟล์ PDF ได้ในขณะนี้');
    } finally {
      setDownloadingPdf(false);
    }
  };

  if (loadingDraft) {
    return (
      <div className="glass-panel rounded-3xl p-10 text-center">
        <div className="w-8 h-8 border-2 border-[#0284C7] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p className="text-sm text-slate-600">กำลังโหลดข้อมูลแบบร่างสัญญา...</p>
      </div>
    );
  }

  if (createdResult) {
    const inviteUrl = createdResult.inviteToken
      ? `${window.location.origin}/?invite=${createdResult.inviteToken}`
      : '';

    return (
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-w-3xl mx-auto glass-panel rounded-3xl p-5 sm:p-8"
      >
        <div className="flex items-center gap-3 text-emerald-700 mb-3">
          <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 border border-emerald-200 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-[#0F2547]">
              {createdResult.isUpdated ? 'บันทึกการแก้ไขสัญญาสำเร็จ' : 'สร้างสัญญากู้ยืมเงินสำเร็จ'}
            </h2>
            <p className="text-xs text-slate-600">
              {createdResult.isUpdated
                ? 'อัปเดตข้อมูลสัญญาและตารางผ่อนชำระเรียลไทม์เรียบร้อยแล้ว'
                : 'จัดเก็บเข้าแฟ้มสัญญาเรียลไทม์รายบุคคลเรียบร้อยแล้ว'}
            </p>
          </div>
        </div>
        <p className="text-sm text-slate-700 mb-6">
          เลขที่สัญญา{' '}
          <span className="font-mono font-semibold text-[#0F2547]">
            {createdResult.contractNumber}
          </span>{' '}
          ({formatThaiDateTime(createdResult.contract.contractDate, createdResult.contract.contractTime)}) ถูกบันทึกและคำนวณตารางชำระเรียบร้อยแล้ว
        </p>

        {pdfError && (
          <div className="mb-4 p-3.5 rounded-2xl border border-red-200 bg-red-50/90 text-red-800 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{pdfError}</span>
          </div>
        )}

        <div className="glass-inset rounded-2xl p-4 mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border border-sky-200/70">
          <div className="text-xs text-slate-700 leading-relaxed">
            <strong className="text-[#0F2547] block text-sm mb-0.5">
              ดาวน์โหลดเอกสารสัญญา PDF (A4)
            </strong>
            บันทึกไฟล์สัญญากู้ยืมเงินเก็บไว้ที่เครื่องได้ทันที
          </div>
          <motion.button
            whileTap={{ scale: 0.97 }}
            type="button"
            disabled={downloadingPdf}
            onClick={() => void handleDownloadCreatedPdf()}
            className="inline-flex items-center justify-center gap-2 px-5 min-h-[46px] glass-btn-navy text-xs sm:text-sm font-semibold rounded-2xl whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            {downloadingPdf ? 'กำลังสร้าง PDF...' : 'ดาวน์โหลดไฟล์ PDF เก็บไว้ที่เครื่อง'}
          </motion.button>
        </div>

        {createdResult.inviteToken && createdResult.verificationPin ? (
          <div className="glass-inset rounded-2xl p-4 sm:p-5 mb-6 space-y-4 border border-sky-200/70">
            <h3 className="text-sm font-semibold text-[#0F2547]">
              ข้อมูลเชิญผู้กู้ (ส่งให้ผู้กู้ผ่านช่องทางส่วนตัวเท่านั้น)
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              ผู้กู้จะต้องเข้าสู่ระบบด้วยบัญชีสมาชิก กรอกเลขประจำตัวประชาชน 13 หลัก และกรอกรหัสยืนยัน 6 หลักด้านล่างจึงจะเปิดอ่านและลงนามสัญญาได้
            </p>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                ลิงก์เชิญเฉพาะสำหรับผู้กู้ (หมดอายุใน {inviteExpireDays} วัน)
              </label>
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <input
                  readOnly
                  value={inviteUrl}
                  className="glass-input flex-1 font-mono text-xs sm:text-xs"
                />
                <motion.button
                  whileTap={{ scale: 0.97 }}
                  type="button"
                  onClick={() => handleCopy('link', inviteUrl)}
                  className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] glass-btn-navy text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {copiedField === 'link' ? 'คัดลอกแล้ว' : 'คัดลอกลิงก์'}
                </motion.button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                รหัสยืนยัน 6 หลัก (กรุณาส่งแยกต่างหากเพื่อความปลอดภัย)
              </label>
              <div className="flex flex-wrap items-center gap-3">
                <span className="px-4 py-2.5 glass-card rounded-xl font-mono text-lg font-bold tracking-widest text-[#0F2547] tabular-nums">
                  {createdResult.verificationPin}
                </span>
                <motion.button
                  whileTap={{ scale: 0.97 }}
                  type="button"
                  onClick={() => handleCopy('pin', createdResult.verificationPin || '')}
                  className="inline-flex items-center gap-1.5 px-4 min-h-[44px] glass-btn-ghost text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {copiedField === 'pin' ? 'คัดลอกแล้ว' : 'คัดลอกรหัส PIN'}
                </motion.button>
              </div>
            </div>
          </div>
        ) : (
          <div className="glass-inset rounded-2xl p-4 mb-6 text-xs text-slate-600">
            บันทึกสัญญาแล้ว ท่านสามารถเข้าไปสร้างลิงก์เชิญผู้กู้ได้จากหน้ารายละเอียดสัญญา
          </div>
        )}

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <motion.button
            whileTap={{ scale: 0.98 }}
            type="button"
            onClick={() => onCreated(createdResult.contractId)}
            className="px-5 min-h-[46px] glass-btn-primary text-sm font-semibold rounded-2xl transition-all cursor-pointer whitespace-nowrap"
          >
            เปิดดูรายละเอียดสัญญา
          </motion.button>
          <motion.button
            whileTap={{ scale: 0.98 }}
            type="button"
            onClick={onCancel}
            className="px-4 min-h-[46px] glass-btn-ghost text-sm font-medium rounded-2xl transition-all cursor-pointer whitespace-nowrap"
          >
            กลับไปหน้าแดชบอร์ด
          </motion.button>
        </div>
      </motion.div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Step Header */}
      <div className="glass-panel rounded-3xl p-4 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold text-[#0F2547]">
              {activeContractNumber
                ? isEditingOfficial
                  ? `แก้ไขสัญญากู้ยืม (${activeContractNumber})`
                  : `แก้ไขแบบร่างสัญญา (${activeContractNumber})`
                : 'สร้างสัญญากู้ยืมเงินส่วนบุคคล'}
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              {isEditingOfficial
                ? 'ปรับปรุงข้อมูลคู่สัญญา ยอดเงินต้น ดอกเบี้ย หรือตารางงวด แล้วกดบันทึกการแก้ไขในขั้นตอนที่ 3'
                : 'กรอกข้อมูลให้ครบทั้ง 3 ขั้นตอน ระบบตรวจสอบดอกเบี้ยตามกฎหมายไทยและบันทึกแบบร่างได้ทันที'}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            {!isEditingOfficial && (
              <motion.button
                whileTap={{ scale: 0.97 }}
                type="button"
                disabled={savingDraft || submitting}
                onClick={handleSaveDraft}
                className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] glass-btn-ghost text-[#0284C7] text-xs font-semibold rounded-2xl transition-all whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                {savingDraft ? 'กำลังบันทึกร่าง...' : 'บันทึกแบบร่าง'}
              </motion.button>
            )}

            <div className="grid grid-cols-3 gap-1 p-1 glass-inset rounded-2xl w-full sm:w-auto">
              {[
                { id: 1 as const, short: '1. คู่สัญญา', full: '1. คู่สัญญา' },
                { id: 2 as const, short: '2. ยอดกู้', full: '2. ยอดกู้และดอกเบี้ย' },
                { id: 3 as const, short: '3. ตรวจสอบ', full: '3. ตรวจสอบและสร้าง' },
              ].map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => handleGoToStep(s.id)}
                  className={`px-1.5 sm:px-3 min-h-[40px] min-w-0 text-[11px] sm:text-xs font-semibold rounded-xl transition-all cursor-pointer text-center flex items-center justify-center ${
                    step === s.id
                      ? 'bg-white text-[#0F2547] shadow-sm'
                      : 'text-slate-600 hover:text-[#0F2547] hover:bg-white/50'
                  }`}
                >
                  <span className="sm:hidden block w-full min-w-0">
                    <MarqueeText text={s.short} />
                  </span>
                  <span className="hidden sm:inline">{s.full}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {draftSavedNotice && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass-card rounded-2xl p-4 border-emerald-200/80 bg-emerald-50/75 text-emerald-950 text-xs sm:text-sm flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <BookmarkCheck className="w-5 h-5 shrink-0 mt-0.5 text-emerald-700" />
            <span>{draftSavedNotice}</span>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="text-xs font-semibold text-emerald-800 underline whitespace-nowrap shrink-0 cursor-pointer min-h-[36px]"
          >
            ดูในหน้าหลัก
          </button>
        </motion.div>
      )}

      {formError && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          className="p-4 rounded-2xl border border-red-200 bg-red-50/90 backdrop-blur-md text-red-800 text-xs sm:text-sm flex items-start gap-2.5 overflow-hidden"
        >
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1 break-words">
            <div>{formError}</div>
            {(formError.includes('Realtime Database') ||
              formError.includes('database.rules.json')) && <RtdbPermissionGuide />}
          </div>
        </motion.div>
      )}

      <AnimatePresence mode="wait">
        {step === 1 && (
          <motion.div
            key="step-1"
            initial={{ opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 8 }}
            transition={{ duration: 0.18 }}
            className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5"
          >
            {/* Lender Card */}
            <div className="glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200/60">
                <h3 className="text-base font-bold text-[#0F2547]">
                  ข้อมูลผู้ให้กู้ (Lender)
                </h3>
                {userPii && (
                  <button
                    type="button"
                    onClick={handleApplySavedPii}
                    className="inline-flex items-center gap-1 px-3 min-h-[36px] rounded-xl glass-btn-ghost text-[11px] font-semibold text-[#0284C7] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    ใช้ข้อมูลโปรไฟล์ของฉัน
                  </button>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  ชื่อและนามสกุล *
                </label>
                <input
                  type="text"
                  value={lenderName}
                  onChange={(e) => setLenderName(e.target.value)}
                  placeholder="เช่น นายสมชาย ใจดี"
                  className="glass-input"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  เลขประจำตัวประชาชน 13 หลัก *
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={13}
                  value={lenderNationalId}
                  onChange={(e) => setLenderNationalId(normalizeThaiIdInput(e.target.value))}
                  placeholder={
                    existingLenderMasked
                      ? `ยืนยันแล้ว (${existingLenderMasked}) · กรอกใหม่หากต้องการเปลี่ยน`
                      : 'กรอกตัวเลข 13 หลัก'
                  }
                  className="glass-input font-mono tabular-nums"
                />
                {lenderNationalId.length > 0 ? (
                  <p
                    className={`text-xs mt-1.5 ${
                      validateThaiNationalId(lenderNationalId) ? 'text-emerald-700' : 'text-red-600'
                    }`}
                  >
                    {validateThaiNationalId(lenderNationalId)
                      ? `รูปแบบถูกต้อง · แสดงผลในสัญญา: ${formatThaiNationalId(lenderNationalId)}`
                      : 'เลขประจำตัวประชาชนยังไม่ครบ 13 หลัก หรือรหัสตรวจสอบไม่ถูกต้อง'}
                  </p>
                ) : existingLenderHash.length === 64 ? (
                  <p className="text-xs mt-1.5 text-emerald-700">
                    ใช้ข้อมูลบัตรประชาชนที่บันทึกไว้เดิม ({existingLenderMasked})
                  </p>
                ) : (
                  <p className="text-[11px] mt-1.5 text-slate-500">
                    เคล็ดลับ: สามารถบันทึกเลขบัตรในหน้า PDPA เพื่อไม่ต้องกรอกซ้ำทุกครั้ง
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  ที่อยู่ตามเอกสาร *
                </label>
                <textarea
                  rows={2}
                  value={lenderAddress}
                  onChange={(e) => setLenderAddress(e.target.value)}
                  placeholder="บ้านเลขที่ ถนน แขวง/ตำบล เขต/อำเภอ จังหวัด รหัสไปรษณีย์"
                  className="glass-input min-h-[76px]"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    เบอร์โทรศัพท์ *
                  </label>
                  <input
                    type="tel"
                    value={lenderPhone}
                    onChange={(e) => setLenderPhone(e.target.value)}
                    placeholder="0812345678"
                    className="glass-input font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    อีเมล (ถ้ามี)
                  </label>
                  <input
                    type="email"
                    value={lenderEmail}
                    onChange={(e) => setLenderEmail(e.target.value)}
                    placeholder="lender@example.com"
                    className="glass-input"
                  />
                </div>
              </div>
            </div>

            {/* Borrower Card */}
            <div className="glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200/60">
                <h3 className="text-base font-bold text-[#0F2547]">
                  ข้อมูลผู้กู้ (Borrower)
                </h3>
                {savedPeople.filter((p) => p.roleTag === 'borrower').length > 0 && (
                  <div className="flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-[#0284C7] shrink-0" />
                    <select
                      aria-label="ดึงจากข้อมูลบุคคลที่บันทึกไว้"
                      defaultValue=""
                      onChange={(e) => {
                        const chosen = savedPeople.find((p) => p.id === e.target.value);
                        if (chosen) applySavedBorrower(chosen);
                      }}
                      className="glass-input !w-auto !py-1.5 !px-2.5 !text-xs"
                    >
                      <option value="">ดึงจากข้อมูลบุคคล...</option>
                      {savedPeople
                        .filter((p) => p.roleTag === 'borrower')
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.fullName} ({displayPartyNationalId(p) !== '-' ? displayPartyNationalId(p) : p.phone || '-'})
                          </option>
                        ))}
                    </select>
                  </div>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  ชื่อและนามสกุล *
                </label>
                <input
                  type="text"
                  value={borrowerName}
                  onChange={(e) => setBorrowerName(e.target.value)}
                  placeholder="เช่น นางสาวสมหญิง รักดี"
                  className="glass-input"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  เลขประจำตัวประชาชน 13 หลัก * (ระบุในสัญญาและใช้ตรวจสอบตัวตนผู้กู้)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={13}
                  value={borrowerNationalId}
                  onChange={(e) => setBorrowerNationalId(normalizeThaiIdInput(e.target.value))}
                  placeholder={
                    existingBorrowerMasked
                      ? `บันทึกไว้แล้ว (${existingBorrowerMasked}) · กรอกใหม่หากต้องการเปลี่ยน`
                      : 'กรอกตัวเลข 13 หลัก'
                  }
                  className="glass-input font-mono tabular-nums"
                />
                {borrowerNationalId.length > 0 ? (
                  <p
                    className={`text-xs mt-1.5 ${
                      validateThaiNationalId(borrowerNationalId) ? 'text-emerald-700' : 'text-red-600'
                    }`}
                  >
                    {validateThaiNationalId(borrowerNationalId)
                      ? `รูปแบบถูกต้อง · แสดงผลในสัญญา: ${formatThaiNationalId(borrowerNationalId)}`
                      : 'เลขประจำตัวประชาชนยังไม่ครบ 13 หลัก หรือรหัสตรวจสอบไม่ถูกต้อง'}
                  </p>
                ) : existingBorrowerHash.length === 64 ? (
                  <p className="text-xs mt-1.5 text-emerald-700">
                    ใช้ข้อมูลบัตรประชาชนผู้กู้จากแบบร่างเดิม ({existingBorrowerMasked})
                  </p>
                ) : null}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  ที่อยู่ตามเอกสาร *
                </label>
                <textarea
                  rows={2}
                  value={borrowerRegAddress}
                  onChange={(e) => setBorrowerRegAddress(e.target.value)}
                  placeholder="ที่อยู่ตามทะเบียนบ้าน / บัตรประชาชน"
                  className="glass-input min-h-[76px]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  ที่อยู่ปัจจุบัน (หากตรงกับที่อยู่ตามเอกสารให้เว้นว่างได้)
                </label>
                <input
                  type="text"
                  value={borrowerCurAddress}
                  onChange={(e) => setBorrowerCurAddress(e.target.value)}
                  placeholder="ที่อยู่ปัจจุบันที่ติดต่อได้"
                  className="glass-input"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    เบอร์โทรศัพท์ *
                  </label>
                  <input
                    type="tel"
                    value={borrowerPhone}
                    onChange={(e) => setBorrowerPhone(e.target.value)}
                    placeholder="0898765432"
                    className="glass-input font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    อีเมล (ถ้ามี)
                  </label>
                  <input
                    type="email"
                    value={borrowerEmail}
                    onChange={(e) => setBorrowerEmail(e.target.value)}
                    placeholder="borrower@example.com"
                    className="glass-input"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200/60 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    ชื่อพยาน (ถ้ามี)
                  </label>
                  <input
                    type="text"
                    value={witnessName}
                    onChange={(e) => setWitnessName(e.target.value)}
                    placeholder="ชื่อ-นามสกุลพยาน"
                    className="glass-input"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    ความสัมพันธ์พยาน
                  </label>
                  <input
                    type="text"
                    value={witnessRelation}
                    onChange={(e) => setWitnessRelation(e.target.value)}
                    placeholder="เช่น บุคคลใกล้ชิด / พยานร่วม"
                    className="glass-input"
                  />
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {step === 2 && (
          <motion.div
            key="step-2"
            initial={{ opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 8 }}
            transition={{ duration: 0.18 }}
            className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5"
          >
            {/* Left Form */}
            <div className="xl:col-span-7 glass-panel rounded-3xl p-5 sm:p-6 space-y-5">
              <h3 className="text-base font-bold text-[#0F2547] pb-3 border-b border-slate-200/60">
                รายละเอียดการกู้ยืมและเงื่อนไขการชำระคืน
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    วันที่ทำสัญญา *
                  </label>
                  <input
                    type="date"
                    value={contractDate}
                    onChange={(e) => setContractDate(e.target.value)}
                    className="glass-input font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    เวลาที่ทำสัญญา *
                  </label>
                  <input
                    type="time"
                    value={contractTime}
                    onChange={(e) => setContractTime(e.target.value)}
                    className="glass-input font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    สถานที่ทำสัญญา *
                  </label>
                  <input
                    type="text"
                    value={contractLocation}
                    onChange={(e) => setContractLocation(e.target.value)}
                    className="glass-input"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    จำนวนเงินกู้ (บาท) *
                  </label>
                  <input
                    type="number"
                    min={1}
                    step="0.01"
                    value={principalInput}
                    onChange={(e) => setPrincipalInput(e.target.value)}
                    className="glass-input font-mono tabular-nums"
                  />
                  <p className="text-xs text-[#0284C7] mt-1.5 font-medium">
                    ตัวอักษร: ({calculation.principalThaiText})
                  </p>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    อัตราดอกเบี้ยต่อปี (% สูงสุดไม่เกิน 15%) *
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    step="0.1"
                    value={interestRateInput}
                    onChange={(e) => setInterestRateInput(e.target.value)}
                    className={`glass-input font-mono tabular-nums ${
                      parseFloat(interestRateInput) > 15
                        ? '!border-red-400 !bg-red-50/90 text-red-900'
                        : ''
                    }`}
                  />
                  <p className="text-xs text-slate-500 mt-1.5">
                    คิดดอกเบี้ยแบบธรรมดา ไม่ทบต้น และไม่มีค่าธรรมเนียมแฝง
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    วันที่ส่งมอบเงิน *
                  </label>
                  <input
                    type="date"
                    value={disbursementDate}
                    onChange={(e) => setDisbursementDate(e.target.value)}
                    className="glass-input font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    วิธีส่งมอบเงิน *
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
              </div>

              {/* Repayment Method Selector */}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-2">
                  รูปแบบการชำระคืน *
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {(
                    [
                      { id: 'lump_sum', label: 'ชำระครั้งเดียว' },
                      { id: 'monthly', label: 'ผ่อนชำระรายเดือน' },
                      { id: 'custom', label: 'กำหนดงวดเอง' },
                    ] as const
                  ).map((opt) => (
                    <motion.button
                      whileTap={{ scale: 0.98 }}
                      key={opt.id}
                      type="button"
                      onClick={() => setRepaymentType(opt.id)}
                      className={`min-h-[44px] px-3 text-xs font-semibold rounded-2xl transition-all cursor-pointer whitespace-nowrap ${
                        repaymentType === opt.id
                          ? 'glass-btn-navy'
                          : 'glass-btn-ghost'
                      }`}
                    >
                      {opt.label}
                    </motion.button>
                  ))}
                </div>
              </div>

              {repaymentType === 'lump_sum' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      กำหนดวันเริ่มชำระ / ครบกำหนด *
                    </label>
                    <input
                      type="date"
                      value={maturityDate}
                      onChange={(e) => {
                        setMaturityDate(e.target.value);
                        setRepaymentStartDate(e.target.value);
                      }}
                      className="glass-input font-mono"
                    />
                  </div>
                </div>
              )}

              {repaymentType === 'monthly' && (
                <div className="space-y-3.5 glass-inset rounded-2xl p-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        วันเริ่มชำระงวดแรก *
                      </label>
                      <input
                        type="date"
                        value={repaymentStartDate}
                        onChange={(e) => setRepaymentStartDate(e.target.value)}
                        className="glass-input font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        ระยะเวลาผ่อน (เดือน) * (แก้ไขได้ 1–120 งวด)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={3}
                        value={monthlyCountInput}
                        onChange={(e) => {
                          const digits = e.target.value.replace(/\D/g, '').slice(0, 3);
                          setMonthlyCountInput(digits);
                        }}
                        onBlur={() => {
                          const parsed = parseInt(monthlyCountInput, 10);
                          const clamped = Math.max(1, Math.min(120, Number.isNaN(parsed) ? 1 : parsed));
                          setMonthlyCountInput(String(clamped));
                        }}
                        placeholder="ระบุจำนวนเดือน เช่น 6 หรือ 12"
                        className="glass-input font-mono tabular-nums"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="text-[11px] font-medium text-slate-600 mb-2">
                      เลือกระยะเวลาผ่อนยอดนิยม:
                    </div>
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                      {MONTHLY_TERM_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setMonthlyCountInput(String(preset))}
                          className={`min-h-[38px] px-2 text-xs font-semibold rounded-xl transition-all cursor-pointer whitespace-nowrap ${
                            monthlyCount === preset && monthlyCountInput !== ''
                              ? 'glass-btn-navy'
                              : 'glass-btn-ghost'
                          }`}
                        >
                          {preset} เดือน
                        </button>
                      ))}
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    ระบบคำนวณ<strong>ค่างวดคงที่รายเดือน</strong> (งวดสุดท้ายปรับยอดตามเงินต้นคงเหลือจริง) และหากผู้กู้ต้องการ<strong>ปิดบัญชีก่อนกำหนดจะคำนวณแบบลดต้นลดดอก</strong> ไม่มีค่าปรับ
                  </p>
                </div>
              )}

              {repaymentType === 'custom' && (
                <div className="space-y-3 glass-inset rounded-2xl p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#0F2547]">
                      กำหนดงวดชำระคืนตามที่ตกลงกัน
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setCustomInstallments((prev) => [
                          ...prev,
                          {
                            dueDate: addMonthsIso(
                              prev[prev.length - 1]?.dueDate || todayIso,
                              1
                            ),
                            principalDue: 0,
                          },
                        ])
                      }
                      className="inline-flex items-center gap-1 px-3 min-h-[40px] glass-btn-ghost rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      เพิ่มงวด
                    </button>
                  </div>
                  <div className="space-y-2.5">
                    {customInstallments.map((row, idx) => (
                      <div
                        key={idx}
                        className="glass-card rounded-2xl p-3 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center"
                      >
                        <div className="sm:col-span-2 flex items-center justify-between">
                          <span className="text-xs font-mono font-semibold text-[#0F2547]">
                            งวด {idx + 1}
                          </span>
                          <button
                            type="button"
                            disabled={customInstallments.length <= 1}
                            onClick={() =>
                              setCustomInstallments((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="sm:hidden inline-flex items-center gap-1 px-2.5 min-h-[36px] text-xs text-red-600 disabled:opacity-30 cursor-pointer"
                            aria-label="ลบงวด"
                          >
                            <Trash2 className="w-4 h-4" />
                            ลบ
                          </button>
                        </div>
                        <input
                          type="date"
                          value={row.dueDate}
                          onChange={(e) =>
                            setCustomInstallments((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, dueDate: e.target.value } : item
                              )
                            )
                          }
                          className="sm:col-span-5 glass-input font-mono"
                        />
                        <input
                          type="number"
                          min={1}
                          step="0.01"
                          value={row.principalDue}
                          onChange={(e) =>
                            setCustomInstallments((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, principalDue: parseFloat(e.target.value) || 0 }
                                  : item
                              )
                            )
                          }
                          placeholder="เงินต้น (บาท)"
                          className="sm:col-span-4 glass-input font-mono tabular-nums"
                        />
                        <button
                          type="button"
                          disabled={customInstallments.length <= 1}
                          onClick={() =>
                            setCustomInstallments((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="hidden sm:flex sm:col-span-1 items-center justify-center min-h-[44px] text-slate-400 hover:text-red-600 disabled:opacity-30 cursor-pointer"
                          aria-label="ลบงวด"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  รายละเอียดเงื่อนไขเพิ่มเติม (ถ้ามี)
                </label>
                <textarea
                  rows={3}
                  value={additionalTerms}
                  onChange={(e) => setAdditionalTerms(e.target.value)}
                  placeholder="ระบุเลขบัญชีสำหรับโอนชำระคืน หรือข้อตกลงเฉพาะอื่นๆ ที่ไม่ขัดต่อกฎหมาย"
                  className="glass-input min-h-[88px]"
                />
              </div>

              <label
                className={`flex items-start gap-3 p-4 rounded-2xl border cursor-pointer transition-colors ${
                  occasionalConfirmed
                    ? 'border-emerald-300/80 bg-emerald-50/70'
                    : 'border-sky-300/80 bg-sky-50/70'
                }`}
              >
                <input
                  type="checkbox"
                  checked={occasionalConfirmed}
                  onChange={(e) => setOccasionalConfirmed(e.target.checked)}
                  className="mt-0.5 w-5 h-5 rounded border-slate-300 text-[#0284C7] shrink-0"
                />
                <span className="text-xs text-slate-800 leading-relaxed">
                  ข้าพเจ้ายืนยันว่าการให้กู้ยืมเงินครั้งนี้เป็น <strong>การให้กู้ยืมส่วนบุคคลเป็นครั้งคราว</strong> ไม่ใช่การประกอบธุรกิจสินเชื่อหรือการค้าปกติอันต้องขออนุญาตตามกฎหมาย และยอมรับให้ผู้เชี่ยวชาญตรวจสอบร่างสัญญาก่อนนำไปใช้จริง
                </span>
              </label>
            </div>

            {/* Right Transparent Calculation & Legal Panel */}
            <div className="xl:col-span-5 space-y-4 sm:space-y-5">
              <div className="glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
                <div className="flex items-center gap-2 text-[#0F2547] pb-3 border-b border-slate-200/60">
                  <Calculator className="w-5 h-5 text-[#0284C7]" />
                  <h3 className="text-base font-bold">สรุปการคำนวณและตรวจสอบทางกฎหมาย</h3>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3.5 glass-inset rounded-2xl">
                    <div className="text-xs text-slate-500">เงินต้น</div>
                    <div className="text-base font-bold font-mono tabular-nums text-[#0F2547] mt-0.5">
                      {formatCurrencyTHB(calculation.principalAmount)} ฿
                    </div>
                  </div>
                  <div className="p-3.5 glass-inset rounded-2xl">
                    <div className="text-xs text-slate-500">
                      ดอกเบี้ยรวม ({calculation.durationDays} วัน)
                    </div>
                    <div className="text-base font-bold font-mono tabular-nums text-[#0F2547] mt-0.5">
                      {formatCurrencyTHB(calculation.totalInterest)} ฿
                    </div>
                  </div>
                  <div className="p-4 rounded-2xl bg-gradient-to-r from-sky-500/12 to-indigo-500/10 border border-sky-200/80 col-span-2 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-sky-950">
                        ยอดเงินต้นและดอกเบี้ยรวม
                      </span>
                      <span className="text-lg font-bold font-mono tabular-nums text-[#0F2547]">
                        {formatCurrencyTHB(calculation.totalRepayable)} บาท
                      </span>
                    </div>
                    {repaymentType === 'monthly' && calculation.fixedMonthlyInstallment !== undefined && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-sky-200/70">
                        <span className="text-xs font-semibold text-[#0284C7]">
                          ค่างวดคงที่ต่อเดือน ({monthlyCount} งวด)
                        </span>
                        <span className="text-base font-bold font-mono tabular-nums text-[#0F2547]">
                          {formatCurrencyTHB(calculation.fixedMonthlyInstallment)} บาท/เดือน
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="text-xs text-slate-600 glass-inset p-3.5 rounded-2xl leading-relaxed">
                  <span className="font-semibold text-slate-800 block mb-1">วิธีคำนวณอย่างโปร่งใส:</span>
                  {calculation.formulaDescription}
                </div>

                <div className="text-xs text-slate-600 flex items-center justify-between pt-2 border-t border-slate-200/60">
                  <span>อากรแสตมป์โดยประมาณ (1 บาท / 2,000 บาท)</span>
                  <span className="font-mono font-semibold text-slate-800 tabular-nums">
                    {formatCurrencyTHB(calculation.stampDutyAmount)} บาท
                  </span>
                </div>

                {/* Legal Guard Status */}
                {calculation.legalPassed ? (
                  <div className="p-3.5 rounded-2xl border border-emerald-200 bg-emerald-50/85 text-emerald-900 text-xs flex items-start gap-2">
                    <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
                    <span>
                      ผ่านการตรวจสอบเพดานดอกเบี้ย (ไม่เกิน 15%/ปี) และเงื่อนไขไม่ทบต้นเบื้องต้นแล้ว
                    </span>
                  </div>
                ) : (
                  <div className="p-3.5 rounded-2xl border border-red-200 bg-red-50/90 text-red-900 text-xs space-y-1.5">
                    <div className="flex items-center gap-1.5 font-semibold">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>ระงับการสร้างสัญญา — พบเงื่อนไขที่ไม่ผ่านการตรวจสอบทางกฎหมาย</span>
                    </div>
                    <ul className="list-disc pl-5 space-y-1">
                      {calculation.legalErrors.map((err, i) => (
                        <li key={i}>{err}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {calculation.legalWarnings.map((warn, i) => (
                  <div
                    key={i}
                    className="p-3.5 rounded-2xl border border-amber-200 bg-amber-50/85 text-amber-900 text-xs flex items-start gap-2 leading-relaxed"
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                    <span>{warn}</span>
                  </div>
                ))}
              </div>

              {/* Schedule Preview */}
              <div className="glass-panel rounded-3xl p-5">
                <h4 className="text-sm font-bold text-[#0F2547] mb-3">
                  ตารางกำหนดชำระ ({calculation.schedule.length} งวด)
                </h4>
                <div className="max-h-72 overflow-y-auto overflow-x-auto">
                  <table className="w-full text-xs min-w-[340px]">
                    <thead>
                      <tr className="border-b border-slate-200/80 text-slate-500">
                        <th className="py-2 text-left font-medium">งวด</th>
                        <th className="py-2 text-left font-medium">ครบกำหนด</th>
                        <th className="py-2 text-right font-medium">เงินต้น</th>
                        <th className="py-2 text-right font-medium">ดอกเบี้ย</th>
                        <th className="py-2 text-right font-medium">รวมชำระ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/50">
                      {calculation.schedule.map((row) => (
                        <tr key={row.installmentNumber} className="hover:bg-white/60">
                          <td className="py-2 font-mono">{row.installmentNumber}</td>
                          <td className="py-2 font-mono">{formatThaiDate(row.dueDate)}</td>
                          <td className="py-2 text-right font-mono tabular-nums">
                            {formatCurrencyTHB(row.principalDue)}
                          </td>
                          <td className="py-2 text-right font-mono tabular-nums">
                            {formatCurrencyTHB(row.interestDue)}
                          </td>
                          <td className="py-2 text-right font-mono font-semibold tabular-nums text-[#0F2547]">
                            {formatCurrencyTHB(row.totalDue)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {step === 3 && (
          <motion.div
            key="step-3"
            initial={{ opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 8 }}
            transition={{ duration: 0.18 }}
            className="glass-panel rounded-3xl p-5 sm:p-6 space-y-5"
          >
            <div className="flex items-center gap-2 pb-3 border-b border-slate-200/60">
              <FileText className="w-5 h-5 text-[#0284C7]" />
              <h3 className="text-base font-bold text-[#0F2547]">
                ตรวจสอบความถูกต้องของร่างสัญญาและตั้งค่าลิงก์เชิญ
              </h3>
            </div>

            {(step1PendingMsg || step2PendingMsg) && (
              <div className="p-4 rounded-2xl border border-red-200 bg-red-50/90 text-red-900 text-xs space-y-2">
                <div className="font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>กรุณาแก้ไขข้อมูลก่อนกดสร้างสัญญา:</span>
                </div>
                <p>{step1PendingMsg || step2PendingMsg}</p>
                <button
                  type="button"
                  onClick={() => setStep(step1PendingMsg ? 1 : 2)}
                  className="inline-flex items-center gap-1.5 px-3 min-h-[38px] bg-red-700 text-white rounded-xl font-semibold cursor-pointer"
                >
                  ไปแก้ไขข้อมูลในขั้นตอนที่ {step1PendingMsg ? 1 : 2}
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
              <div className="space-y-1.5 p-4 glass-inset rounded-2xl">
                <div className="text-xs font-semibold text-slate-500">ผู้ให้กู้</div>
                <div className="font-bold text-[#0F2547]">{lenderName || '-'}</div>
                <div className="text-xs text-slate-600 font-mono">
                  เลขบัตร:{' '}
                  {lenderNationalId
                    ? formatThaiNationalId(lenderNationalId)
                    : existingLenderMasked || '-'}
                </div>
                <div className="text-xs text-slate-600">ที่อยู่: {lenderAddress || '-'}</div>
                <div className="text-xs text-slate-600 font-mono">โทร: {lenderPhone || '-'}</div>
              </div>
              <div className="space-y-1.5 p-4 glass-inset rounded-2xl">
                <div className="text-xs font-semibold text-slate-500">ผู้กู้</div>
                <div className="font-bold text-[#0F2547]">{borrowerName || '-'}</div>
                <div className="text-xs text-slate-600 font-mono">
                  เลขบัตร:{' '}
                  {borrowerNationalId
                    ? formatThaiNationalId(borrowerNationalId)
                    : existingBorrowerMasked || '-'}
                </div>
                <div className="text-xs text-slate-600">
                  ที่อยู่ตามเอกสาร: {borrowerRegAddress || '-'}
                </div>
                <div className="text-xs text-slate-600 font-mono">โทร: {borrowerPhone || '-'}</div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 p-4 glass-inset rounded-2xl text-xs">
              <div className="col-span-2 sm:col-span-4 pb-2 border-b border-slate-200/60 flex flex-wrap items-center justify-between gap-2">
                <span className="text-slate-500">วันเดือนปีและเวลาที่ทำสัญญา</span>
                <span className="font-mono font-semibold text-[#0F2547]">
                  {formatThaiDateTime(contractDate, contractTime)} · ณ {contractLocation || '-'}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">จำนวนเงินต้น</span>
                <span className="font-mono font-bold text-sm text-[#0F2547] tabular-nums">
                  {formatCurrencyTHB(calculation.principalAmount)} บาท
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">ดอกเบี้ยต่อปี</span>
                <span className="font-mono font-bold text-sm text-[#0F2547] tabular-nums">
                  {calculation.annualInterestRate}%
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">รูปแบบชำระคืน</span>
                <span className="font-semibold text-slate-800">
                  {REPAYMENT_TYPE_LABELS[repaymentType]}
                  {repaymentType === 'monthly' && calculation.fixedMonthlyInstallment !== undefined
                    ? ` (${formatCurrencyTHB(calculation.fixedMonthlyInstallment)} ฿/เดือน)`
                    : ''}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">ครบกำหนดชำระ</span>
                <span className="font-mono font-semibold text-slate-800">
                  {formatThaiDate(effectiveMaturityDate)}
                </span>
              </div>
            </div>

            {isEditingOfficial && loadedContract?.borrowerId ? (
              <div className="p-4 glass-inset rounded-2xl text-xs text-slate-700 leading-relaxed">
                สัญญานี้เชื่อมโยงกับบัญชีผู้กู้แล้ว ({loadedContract.borrowerSnapshot.fullName}) เมื่อบันทึกการแก้ไข ระบบจะอัปเดตตารางผ่อนชำระและแจ้งเตือนผู้กู้โดยอัตโนมัติ
              </div>
            ) : (
              <div className="p-4 glass-inset rounded-2xl space-y-3">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={createInviteNow}
                    onChange={(e) => setCreateInviteNow(e.target.checked)}
                    className="mt-0.5 w-5 h-5 rounded border-slate-300 text-[#0284C7] shrink-0"
                  />
                  <span className="text-sm font-semibold text-[#0F2547]">
                    {isEditingOfficial
                      ? 'สร้างลิงก์เชิญใหม่เฉพาะสำหรับผู้กู้และรหัสยืนยัน 6 หลัก (แทนที่ลิงก์เดิม)'
                      : 'สร้างลิงก์เชิญเฉพาะสำหรับผู้กู้และรหัสยืนยัน 6 หลักทันทีหลังบันทึกสัญญา'}
                  </span>
                </label>
                {createInviteNow && (
                  <div className="pl-8 flex flex-wrap items-center gap-3 text-xs text-slate-700">
                    <span>ระยะเวลาหมดอายุของลิงก์เชิญ:</span>
                    <select
                      value={inviteExpireDays}
                      onChange={(e) => setInviteExpireDays(parseInt(e.target.value, 10))}
                      className="glass-input !w-auto min-w-[120px] !py-1.5"
                    >
                      <option value={3}>3 วัน</option>
                      <option value={7}>7 วัน</option>
                      <option value={14}>14 วัน</option>
                      <option value={30}>30 วัน</option>
                    </select>
                  </div>
                )}
              </div>
            )}

            <div className="p-4 rounded-2xl bg-amber-50/85 border border-amber-200 text-xs text-amber-950 leading-relaxed">
              <strong>คำเตือนทางกฎหมาย:</strong> ร่างสัญญานี้จัดทำขึ้นตามแบบมาตรฐานเพื่อช่วยอำนวยความสะดวกในการกู้ยืมระหว่างบุคคลเป็นครั้งคราว ควรให้ผู้เชี่ยวชาญด้านกฎหมายตรวจสอบความเหมาะสมของข้อความก่อนนำไปใช้บังคับจริง และระบบไม่ได้รับรองโดยหน่วยงานรัฐ
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Bottom Error Anchor + Responsive Navigation Footer */}
      <div ref={footerErrorRef} className="space-y-3">
        {formError && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            className="p-4 rounded-2xl border border-red-200 bg-red-50/95 backdrop-blur-md text-red-800 text-xs sm:text-sm flex items-start gap-2.5 shadow-sm overflow-hidden"
          >
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1 break-words">
              <div>{formError}</div>
              {(formError.includes('Realtime Database') ||
                formError.includes('database.rules.json')) && <RtdbPermissionGuide />}
            </div>
          </motion.div>
        )}

        <div className="glass-panel rounded-3xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <motion.button
            whileTap={{ scale: 0.98 }}
            type="button"
            onClick={() => (step > 1 ? setStep((step - 1) as 1 | 2) : onCancel())}
            className="inline-flex items-center justify-center gap-2 px-4 min-h-[46px] glass-btn-ghost text-sm font-semibold rounded-2xl transition-all cursor-pointer whitespace-nowrap order-3 sm:order-1"
          >
            <ArrowLeft className="w-4 h-4" />
            {step === 1 ? 'ยกเลิก' : 'ย้อนกลับ'}
          </motion.button>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 order-1 sm:order-2">
            {!isEditingOfficial && (
              <motion.button
                whileTap={{ scale: 0.98 }}
                type="button"
                disabled={savingDraft || submitting}
                onClick={handleSaveDraft}
                className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[46px] glass-btn-ghost text-[#0284C7] text-sm font-semibold rounded-2xl transition-all disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <Save className="w-4 h-4" />
                {savingDraft ? 'กำลังบันทึก...' : 'บันทึกแบบร่าง'}
              </motion.button>
            )}

            {step < 3 ? (
              <motion.button
                whileTap={{ scale: 0.98 }}
                type="button"
                onClick={handleNextStep}
                className="inline-flex items-center justify-center gap-2 px-6 min-h-[48px] glass-btn-navy text-sm font-semibold rounded-2xl transition-all cursor-pointer whitespace-nowrap"
              >
                ถัดไป
                <ArrowRight className="w-4 h-4" />
              </motion.button>
            ) : (
              <motion.button
                whileTap={{ scale: 0.98 }}
                type="button"
                disabled={submitting}
                onClick={handleCreateContract}
                className="inline-flex items-center justify-center gap-2 px-6 min-h-[48px] glass-btn-primary text-sm font-semibold rounded-2xl transition-all disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {submitting
                  ? 'กำลังบันทึกสัญญา...'
                  : isEditingOfficial
                    ? 'บันทึกการแก้ไขสัญญา'
                    : 'ยืนยันและสร้างสัญญากู้ยืมเงิน'}
              </motion.button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
