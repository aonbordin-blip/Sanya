import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Ban,
  Banknote,
  Calculator,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  EyeOff,
  FileCheck2,
  FileImage,
  FilePenLine,
  FileText,
  Fingerprint,
  History,
  Landmark,
  Link2,
  Lock,
  MapPin,
  Minus,
  Plus,
  PlusCircle,
  Printer,
  QrCode,
  Receipt,
  Send,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import { ActionFeedbackPopup, type ActionFeedbackPopupData } from './ActionFeedbackPopup';
import {
  detectBiometricSupport,
  verifySignerWithBiometric,
  type BiometricSupportStatus,
} from '../lib/biometricAuth';
import { formatFirestoreErrorMessage } from '../lib/firebase';
import {
  cancelContractByLender,
  confirmLoanDisbursement,
  createBorrowerInvite,
  deleteContractByLender,
  fetchLenderInvites,
  proposeAmendment,
  respondToAmendment,
  reviewPaymentSubmission,
  revokeInvite,
  setContractAdditionalLoanPermission,
  submitBorrowerSignature,
  submitLenderSignatureAndLock,
  submitPaymentWithSlip,
  subscribeContractDetailBundle,
  subscribePaymentChannels,
  updateContractFieldVisitCount,
  type ContractDetailBundle,
} from '../lib/firestoreService';
import { downloadContractPdf, downloadReceiptPdf } from '../lib/pdfClient';
import {
  addMonthsIso,
  calculateContractCollectionFees,
  calculateEarlyPayoff,
  computeCanonicalDocumentHash,
  computeInstallmentsWithRemainingPrincipal,
  CONTRACT_COLLECTION_FEE_TEXT,
  CONTRACT_DEFAULT_LEGAL_CLAUSE_TEXT,
  CONTRACT_STATUS_LABELS,
  DETAILED_CONTRACT_STATUS_LABELS,
  DISBURSEMENT_METHOD_LABELS,
  DISBURSEMENT_TRANSFER_LABELS,
  displayPartyNationalId,
  FIELD_VISIT_COLLECTION_FEE,
  formatCurrencyTHB,
  formatThaiDate,
  formatThaiDateTime,
  formatThaiTimestamp,
  getCurrentTimeHHMM,
  getDetailedContractStatus,
  getOverdueDays,
  INSTALLMENT_STATUS_LABELS,
  normalizeThaiIdInput,
  OVERDUE_ALERT_THRESHOLD_DAYS,
  PAYMENT_STATUS_LABELS,
  REPAYMENT_TYPE_LABELS,
  round2,
  sha256Hex,
  validateImageUploadFile,
  validateRejectionReason,
  validateThaiNationalId,
} from '../lib/thaiLegal';
import { MarqueeText } from './MarqueeText';
import { PaymentChannelsModal } from './borrower/PaymentChannelsModal';
import { RtdbPermissionGuide } from './RtdbPermissionGuide';
import { SignaturePad } from './SignaturePad';
import type {
  BiometricVerificationProof,
  DisbursementMethod,
  LenderPaymentChannel,
  LoanInvite,
  LoanPayment,
} from '../types/loan';

interface ContractDetailViewProps {
  contractId: string;
  currentUid: string;
  currentUserName: string;
  initialTab?: 'document' | 'payments' | 'amendments' | 'audit';
  onEditDraft?: (contractId: string) => void;
  onEditContract?: (contractId: string) => void;
  onDeleted?: () => void;
  onBack: () => void;
}

async function compressImageToDataUrl(file: File): Promise<string> {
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
          reject(new Error('ไม่สามารถประมวลผลรูปภาพได้'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
        if (dataUrl.length > 340000) {
          resolve(canvas.toDataURL('image/jpeg', 0.5));
        } else {
          resolve(dataUrl);
        }
      };
      img.onerror = () => reject(new Error('ไฟล์รูปภาพไม่ถูกต้อง'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์ได้'));
    reader.readAsDataURL(file);
  });
}

export const ContractDetailView: React.FC<ContractDetailViewProps> = ({
  contractId,
  currentUid,
  currentUserName,
  initialTab,
  onEditDraft,
  onEditContract,
  onDeleted,
  onBack,
}) => {
  const [bundle, setBundle] = useState<ContractDetailBundle | null>(null);
  const [invites, setInvites] = useState<LoanInvite[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'document' | 'payments' | 'amendments' | 'audit'>(
    initialTab || 'document'
  );

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Hash verification state
  const [hashVerified, setHashVerified] = useState<boolean | null>(null);

  // Invite creation state
  const [newInviteInfo, setNewInviteInfo] = useState<{ token: string; pin: string } | null>(null);
  const [inviteDays, setInviteDays] = useState(7);

  // Signing states
  const [readStartedAt] = useState<string>(() => new Date().toISOString());
  const [checkReadFull, setCheckReadFull] = useState(false);
  const [checkUnderstandTerms, setCheckUnderstandTerms] = useState(false);
  const [checkIntentLegal, setCheckIntentLegal] = useState(false);
  const [borrowerSignId, setBorrowerSignId] = useState('');
  const [lenderSignId, setLenderSignId] = useState('');
  const [sigDataUrl, setSigDataUrl] = useState<string | null>(null);
  const [biometricSupport, setBiometricSupport] = useState<BiometricSupportStatus | null>(null);
  const [biometricBusy, setBiometricBusy] = useState(false);
  const [biometricProof, setBiometricProof] = useState<BiometricVerificationProof | null>(null);
  const [biometricError, setBiometricError] = useState<string | null>(null);
  const [biometricIframeBlocked, setBiometricIframeBlocked] = useState(false);
  const [allowNonBiometricFallback, setAllowNonBiometricFallback] = useState(false);

  // Payment submission state
  const [selectedInstallmentId, setSelectedInstallmentId] = useState<string>('');
  const [payAmount, setPayAmount] = useState<string>('');
  const [payDate, setPayDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [payMethod, setPayMethod] = useState<LoanPayment['paymentMethod']>('bank_transfer');
  const [payRef, setPayRef] = useState<string>('');
  const [slipDataUrl, setSlipDataUrl] = useState<string>('');
  const [previewSlip, setPreviewSlip] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState<string>('หลักฐานสลิปการโอนเงิน');
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [earlyPayoffDate, setEarlyPayoffDate] = useState<string>(
    new Date().toISOString().slice(0, 10)
  );

  // Amendment proposal state
  const [amendTitle, setAmendTitle] = useState('');
  const [amendSummary, setAmendSummary] = useState('');
  const [amendMaturity, setAmendMaturity] = useState('');
  const [amendRate, setAmendRate] = useState('');
  const [amendTerms, setAmendTerms] = useState('');

  // Lender Disbursement Transfer Confirmation state
  const [transferDate, setTransferDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [transferTime, setTransferTime] = useState<string>(() => getCurrentTimeHHMM());
  const [transferMethod, setTransferMethod] = useState<DisbursementMethod>('bank_transfer');
  const [transferRef, setTransferRef] = useState('');
  const [transferNote, setTransferNote] = useState('');
  const [transferSlipDataUrl, setTransferSlipDataUrl] = useState('');
  const [copiedDisbursementAcc, setCopiedDisbursementAcc] = useState(false);

  // Lender cancel / delete modals
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelReasonInput, setCancelReasonInput] = useState('');
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [feedbackPopup, setFeedbackPopup] = useState<ActionFeedbackPopupData | null>(null);
  const [paymentChannels, setPaymentChannels] = useState<LenderPaymentChannel[]>([]);
  const [paymentChannelsOpen, setPaymentChannelsOpen] = useState(false);

  const refreshInvitesOnly = useCallback(async (lenderId?: string) => {
    if (lenderId === currentUid) {
      const invList = await fetchLenderInvites(currentUid, contractId);
      setInvites(invList.filter((inv) => inv.contractId === contractId));
    }
  }, [contractId, currentUid]);

  const loadData = useCallback(async () => {
    await refreshInvitesOnly(bundle?.contract.lenderId);
  }, [refreshInvitesOnly, bundle?.contract.lenderId]);

  useEffect(() => {
    setLoading(true);
    setActionError(null);
    let initialized = false;
    const unsub = subscribeContractDetailBundle(
      contractId,
      (data) => {
        setBundle(data);
        setLoading(false);
        if (data) {
          void computeCanonicalDocumentHash(data.contract).then((computedHash) => {
            setHashVerified(
              !data.contract.documentHash || computedHash === data.contract.documentHash
            );
          });
          if (!initialized) {
            initialized = true;
            setAmendMaturity(addMonthsIso(data.contract.maturityDate, 1));
            setAmendRate(String(data.contract.annualInterestRate));
            setAmendTerms(data.contract.additionalTerms || '');
            setTransferMethod(data.contract.disbursementMethod || 'bank_transfer');
            const firstUnpaid = data.installments.find((i) => i.status !== 'paid');
            if (firstUnpaid) {
              setSelectedInstallmentId(firstUnpaid.id);
              setPayAmount(String(round2(firstUnpaid.totalDue - (firstUnpaid.paidAmount || 0))));
            }
            if (data.contract.lenderId === currentUid) {
              void refreshInvitesOnly(data.contract.lenderId);
            }
          }
        }
      },
      (err: any) => {
        setLoading(false);
        setActionError(`ไม่สามารถซิงค์รายละเอียดสัญญาได้: ${formatFirestoreErrorMessage(err)}`);
      }
    );
    return unsub;
  }, [contractId, currentUid, refreshInvitesOnly]);

  useEffect(() => {
    const unsub = subscribePaymentChannels((channels) => {
      setPaymentChannels(channels);
    });
    return () => {
      unsub();
    };
  }, []);

  useEffect(() => {
    setBiometricProof(null);
    setBiometricError(null);
    setBiometricIframeBlocked(false);
    setAllowNonBiometricFallback(false);
    let cancelled = false;
    void detectBiometricSupport().then((status) => {
      if (!cancelled) {
        setBiometricSupport(status);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [contractId]);

  const handleVerifyBiometric = async (signerRole: 'borrower' | 'lender', signerName: string) => {
    if (!bundle) return;
    setBiometricBusy(true);
    setBiometricError(null);
    setActionError(null);
    try {
      const proof = await verifySignerWithBiometric({
        uid: currentUid,
        signerName,
        role: signerRole,
        contractId: bundle.contract.id,
        contractNumber: bundle.contract.contractNumber,
      });
      setBiometricProof(proof);
      setBiometricIframeBlocked(false);
      setAllowNonBiometricFallback(false);
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : 'ไม่สามารถยืนยันตัวตนด้วย Biometric บนอุปกรณ์นี้ได้';
      setBiometricError(message);
      if (message.includes('หน้าต่างที่ฝังอยู่') || message.includes('SecurityError')) {
        setBiometricIframeBlocked(true);
      }
    } finally {
      setBiometricBusy(false);
    }
  };

  const role = useMemo(() => {
    if (!bundle) return null;
    if (bundle.contract.lenderId === currentUid) return 'lender' as const;
    if (bundle.contract.borrowerId === currentUid) return 'borrower' as const;
    return null;
  }, [bundle, currentUid]);

  const verifiedRemainingTotal = useMemo(() => {
    if (!bundle) return 0;
    return Math.max(0, round2(bundle.contract.totalRepayable - bundle.contract.verifiedPaidTotal));
  }, [bundle]);

  const collectionFees = useMemo(() => {
    if (!bundle) return null;
    return calculateContractCollectionFees(bundle.contract, bundle.installments);
  }, [bundle]);

  const verifiedRemainingWithFees = useMemo(() => {
    return round2(verifiedRemainingTotal + (collectionFees?.totalCollectionFee || 0));
  }, [verifiedRemainingTotal, collectionFees]);

  const installmentsWithRemaining = useMemo(() => {
    if (!bundle) return [];
    return computeInstallmentsWithRemainingPrincipal(
      bundle.contract.principalAmount,
      bundle.installments
    );
  }, [bundle]);

  const earlyPayoffSummary = useMemo(() => {
    if (!bundle) return null;
    return calculateEarlyPayoff({
      contract: bundle.contract,
      installments: bundle.installments,
      payoffDate: earlyPayoffDate,
    });
  }, [bundle, earlyPayoffDate]);

  const handleUpdateFieldVisit = async (delta: number) => {
    if (!bundle || role !== 'lender') return;
    const currentCount = Math.max(0, Math.floor(Number(bundle.contract.fieldVisitCount) || 0));
    const nextCount = Math.max(0, Math.min(100, currentCount + delta));
    if (nextCount === currentCount) return;
    setBusy(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      await updateContractFieldVisitCount({
        contract: bundle.contract,
        lenderUid: currentUid,
        lenderName: currentUserName,
        nextCount,
      });
      setActionSuccess(
        `อัปเดตจำนวนครั้งลงพื้นที่ติดตามทวงถามเป็น ${nextCount} ครั้ง (${formatCurrencyTHB(
          nextCount * FIELD_VISIT_COLLECTION_FEE
        )} บาท) เรียบร้อยแล้ว`
      );
    } catch (err: unknown) {
      setActionError(`ไม่สามารถอัปเดตค่าลงพื้นที่ได้: ${formatFirestoreErrorMessage(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmCancelContract = async () => {
    if (!bundle) return;
    setBusy(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      await cancelContractByLender({
        contract: bundle.contract,
        lenderUid: currentUid,
        lenderName: currentUserName,
        reason: cancelReasonInput.trim() || undefined,
      });
      setCancelModalOpen(false);
      setCancelReasonInput('');
      setActionSuccess('ยกเลิกสัญญาเรียบร้อยแล้ว');
    } catch (err: unknown) {
      setActionError(`ไม่สามารถยกเลิกสัญญาได้: ${formatFirestoreErrorMessage(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteContract = async () => {
    if (!bundle) return;
    setBusy(true);
    setActionError(null);
    try {
      await deleteContractByLender(bundle.contract.id, currentUid, bundle.contract);
      setDeleteModalOpen(false);
      (onDeleted || onBack)();
    } catch (err: unknown) {
      setActionError(`ไม่สามารถลบสัญญาได้: ${formatFirestoreErrorMessage(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadContractPdf = async () => {
    if (!bundle) return;
    setBusy(true);
    setActionError(null);
    try {
      await downloadContractPdf({
        contract: bundle.contract,
        installments: bundle.installments,
        signatures: bundle.signatures,
        verifyUrl: `${window.location.origin}/?contract=${bundle.contract.id}`,
      });
    } catch (err: any) {
      setActionError(err?.message || 'เกิดข้อผิดพลาดในการดาวน์โหลด PDF');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadReceiptPdf = async (payment: LoanPayment) => {
    if (!bundle) return;
    setBusy(true);
    setActionError(null);
    try {
      await downloadReceiptPdf({
        contract: bundle.contract,
        payment,
        remainingTotal: verifiedRemainingTotal,
      });
    } catch (err: any) {
      setActionError(err?.message || 'ดาวน์โหลดใบรับเงินไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateInvite = async () => {
    if (!bundle) return;
    setActionError(null);
    setActionSuccess(null);
    if (!/^[a-f0-9]{64}$/.test(bundle.contract.borrowerSnapshot.nationalIdHash || '')) {
      setActionError('ข้อมูลผู้กู้และเลขประจำตัวประชาชน 13 หลักยังไม่ครบถ้วน กรุณากด "แก้ไขแบบร่างต่อ" เพื่อกรอกข้อมูลให้ครบก่อนสร้างลิงก์เชิญ');
      return;
    }
    setBusy(true);
    try {
      const res = await createBorrowerInvite({
        contractId: bundle.contract.id,
        contractNumber: bundle.contract.contractNumber,
        lenderUid: currentUid,
        lenderDisplayName: bundle.contract.lenderSnapshot.fullName,
        borrowerDisplayName: bundle.contract.borrowerSnapshot.fullName,
        borrowerNationalIdHash: bundle.contract.borrowerSnapshot.nationalIdHash,
        principalAmount: bundle.contract.principalAmount,
        annualInterestRate: bundle.contract.annualInterestRate,
        contractDate: bundle.contract.contractDate,
        contractTime: bundle.contract.contractTime,
        expiresInDays: inviteDays,
      });
      setNewInviteInfo({ token: res.inviteToken, pin: res.verificationPin });
      setActionSuccess('สร้างลิงก์เชิญใหม่และรหัสยืนยัน 6 หลักเรียบร้อยแล้ว');
      await loadData();
    } catch (err: any) {
      setActionError(`สร้างลิงก์เชิญไม่สำเร็จ: ${formatFirestoreErrorMessage(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeInvite = async (inviteId: string) => {
    if (!bundle) return;
    setBusy(true);
    try {
      await revokeInvite(
        inviteId,
        bundle.contract.id,
        currentUid,
        bundle.contract.lenderSnapshot.fullName
      );
      setActionSuccess('เพิกถอนลิงก์เชิญเรียบร้อยแล้ว');
      await loadData();
    } catch (err: any) {
      setActionError(`เพิกถอนลิงก์ไม่สำเร็จ: ${formatFirestoreErrorMessage(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleBorrowerSign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bundle) return;
    setActionError(null);
    if (!checkReadFull || !checkUnderstandTerms || !checkIntentLegal) {
      setActionError('กรุณาติ๊กยืนยันการอ่านและยอมรับเงื่อนไขครบทั้ง 3 ข้อ');
      return;
    }
    if (!validateThaiNationalId(borrowerSignId)) {
      setActionError('กรุณากรอกเลขประจำตัวประชาชน 13 หลักให้ถูกต้องเพื่อยืนยันตัวตนก่อนลงนาม');
      return;
    }
    if (bundle.contract.borrowerSnapshot.nationalIdHash) {
      const enteredHash = await sha256Hex(normalizeThaiIdInput(borrowerSignId));
      if (enteredHash !== bundle.contract.borrowerSnapshot.nationalIdHash) {
        setActionError('เลขประจำตัวประชาชน 13 หลักไม่ตรงกับข้อมูลผู้กู้ที่ระบุไว้ในสัญญา');
        return;
      }
    }
    const biometricOptionalByHardware =
      Boolean(biometricSupport && !biometricSupport.supported) || biometricIframeBlocked;
    if (!biometricProof?.biometricVerified) {
      if (!biometricOptionalByHardware) {
        setActionError(
          'กรุณาสแกนยืนยันตัวตนด้วย Biometric บนโทรศัพท์มือถือ (สแกนลายนิ้วมือ / Face ID) ก่อนลงลายมือชื่อ'
        );
        return;
      }
      if (!allowNonBiometricFallback) {
        setActionError(
          'อุปกรณ์นี้ยังไม่สามารถใช้ Biometric ได้ กรุณาสแกนยืนยันหรือติ๊กยอมรับการลงนามโดยไม่ใช้ Biometric'
        );
        return;
      }
    }
    if (!sigDataUrl) {
      setActionError('กรุณาวาดลายมือชื่ออิเล็กทรอนิกส์ในช่องลงนาม');
      return;
    }

    setBusy(true);
    try {
      await submitBorrowerSignature({
        contract: bundle.contract,
        borrowerUid: currentUid,
        borrowerName: bundle.contract.borrowerSnapshot.fullName,
        rawNationalId: borrowerSignId,
        readStartedAt,
        signatureDataUrl: sigDataUrl,
        biometricProof,
      });
      setActionSuccess(
        'ผู้กู้ยืนยันตัวตนและลงลายมือชื่ออิเล็กทรอนิกส์สำเร็จ กำลังรอผู้ให้กู้ลงนามและดำเนินการโอนเงิน'
      );
      setFeedbackPopup({
        variant: 'next_step',
        badgeText: 'ลงนามผู้กู้สำเร็จ',
        title: 'ลงลายมือชื่อในสัญญาเรียบร้อยแล้ว',
        message: `ระบบบันทึกลายมือชื่ออิเล็กทรอนิกส์ของท่านในสัญญา ${bundle.contract.contractNumber} แล้ว`,
        nextStepTitle: 'สถานะถัดไป: รอผู้ให้กู้ลงนามล็อกสัญญาและโอนเงิน',
        nextStepText:
          'ผู้ให้กู้ได้รับแจ้งเตือนแล้ว เมื่อผู้ให้กู้ลงนามล็อกเอกสารและโอนเงินกู้เรียบร้อย ท่านจะได้รับการแจ้งเตือนแสดงความยินดีทันที',
        dismissLabel: 'เข้าใจแล้ว',
      });
      setSigDataUrl(null);
      setBiometricProof(null);
      setAllowNonBiometricFallback(false);
      await loadData();
    } catch (err: any) {
      setActionError(`ลงนามไม่สำเร็จ: ${formatFirestoreErrorMessage(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleLenderSignAndLock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bundle) return;
    setActionError(null);
    if (bundle.contract.lenderSnapshot.nationalIdHash) {
      if (!validateThaiNationalId(lenderSignId)) {
        setActionError('กรุณากรอกเลขประจำตัวประชาชน 13 หลักของผู้ให้กู้ให้ถูกต้อง');
        return;
      }
      const idHash = await sha256Hex(normalizeThaiIdInput(lenderSignId));
      if (idHash !== bundle.contract.lenderSnapshot.nationalIdHash) {
        setActionError('เลขประจำตัวประชาชนไม่ตรงกับข้อมูลผู้ให้กู้ในสัญญานี้');
        return;
      }
    }
    const biometricOptionalByHardware =
      Boolean(biometricSupport && !biometricSupport.supported) || biometricIframeBlocked;
    if (!biometricProof?.biometricVerified) {
      if (!biometricOptionalByHardware) {
        setActionError(
          'กรุณาสแกนยืนยันตัวตนด้วย Biometric บนอุปกรณ์ของผู้ให้กู้ก่อนลงนามและล็อกเอกสาร'
        );
        return;
      }
      if (!allowNonBiometricFallback) {
        setActionError(
          'อุปกรณ์นี้ยังไม่สามารถใช้ Biometric ได้ กรุณาสแกนยืนยันหรือติ๊กยอมรับการลงนามโดยไม่ใช้ Biometric'
        );
        return;
      }
    }
    if (!sigDataUrl) {
      setActionError('กรุณาวาดลายมือชื่ออิเล็กทรอนิกส์ของผู้ให้กู้');
      return;
    }
    setBusy(true);
    try {
      const finalHash = await submitLenderSignatureAndLock({
        contract: bundle.contract,
        lenderUid: currentUid,
        lenderName: bundle.contract.lenderSnapshot.fullName,
        signatureDataUrl: sigDataUrl,
        biometricProof,
      });
      setActionSuccess(
        `ลงนามครบทั้งสองฝ่ายและล็อกสัญญา v${bundle.contract.version}.0 เรียบร้อยแล้ว (Hash: ${finalHash.slice(0, 12)}...) สามารถแจ้งโอนเงินให้ผู้กู้ด้านล่างได้ทันที`
      );
      setFeedbackPopup({
        variant: 'celebration',
        badgeText: 'สัญญามีผลสมบูรณ์แล้ว',
        title: `🎉 ลงนามและล็อกสัญญา ${bundle.contract.contractNumber} สำเร็จ!`,
        message: `ล็อกเอกสารฉบับสมบูรณ์เวอร์ชัน v${bundle.contract.version}.0 และส่งข้อความแสดงความยินดีแจ้งเตือนผู้กู้เรียบร้อยแล้ว`,
        nextStepTitle: 'ขั้นตอนถัดไป: โอนเงินกู้และแนบหลักฐาน',
        nextStepText:
          'ท่านสามารถดำเนินการโอนเงินกู้ให้ผู้กู้และบันทึกหลักฐานการโอนเงินในส่วนด้านล่างของหน้านี้ได้ทันที',
        dismissLabel: 'ดำเนินการต่อ',
      });
      setSigDataUrl(null);
      setLenderSignId('');
      setBiometricProof(null);
      setAllowNonBiometricFallback(false);
      await loadData();
    } catch (err: any) {
      setActionError(`ลงนามและล็อกสัญญาไม่สำเร็จ: ${formatFirestoreErrorMessage(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleTransferSlipUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setActionError(null);
    const check = validateImageUploadFile(file);
    if (!check.valid) {
      setActionError(check.error || 'ไฟล์รูปภาพไม่ถูกต้อง');
      return;
    }
    try {
      const compressed = await compressImageToDataUrl(file);
      setTransferSlipDataUrl(compressed);
    } catch (err: any) {
      setActionError(err?.message || 'ไม่สามารถอ่านไฟล์สลิปโอนเงินได้');
    }
  };

  const handleConfirmDisbursement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bundle) return;
    setActionError(null);
    if (transferMethod !== 'cash' && !transferRef.trim() && !transferSlipDataUrl) {
      setActionError('กรุณากรอกเลขอ้างอิงการโอนหรือแนบสลิปหลักฐานการโอนเงิน');
      return;
    }
    setBusy(true);
    try {
      await confirmLoanDisbursement({
        contract: bundle.contract,
        lenderUid: currentUid,
        lenderName: bundle.contract.lenderSnapshot.fullName,
        transferDate,
        transferTime,
        transferMethod,
        referenceNo: transferRef,
        slipDataUrl: transferSlipDataUrl || undefined,
        note: transferNote,
      });
      setActionSuccess(
        'บันทึกสถานะการโอนเงินเรียบร้อยแล้ว ระบบได้ส่งแจ้งเตือนไปยังผู้กู้ทันที'
      );
      setFeedbackPopup({
        variant: 'celebration',
        badgeText: 'โอนเงินกู้สำเร็จ',
        title: `🎉 บันทึกการโอนเงินสัญญา ${bundle.contract.contractNumber} แล้ว`,
        message: `บันทึกหลักฐานส่งมอบเงินจำนวน ${formatCurrencyTHB(bundle.contract.principalAmount)} บาท และส่งแจ้งเตือนแสดงความยินดีไปยังผู้กู้เรียบร้อยแล้ว`,
        nextStepTitle: 'ขั้นตอนถัดไป',
        nextStepText: 'สัญญาเข้าสู่สถานะติดตามค่างวดและตรวจสอบสลิปการชำระจากผู้กู้',
        dismissLabel: 'รับทราบ',
      });
      setTransferRef('');
      setTransferNote('');
      setTransferSlipDataUrl('');
    } catch (err: any) {
      setActionError(`บันทึกการโอนเงินไม่สำเร็จ: ${formatFirestoreErrorMessage(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleSlipUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setActionError(null);
    const check = validateImageUploadFile(file);
    if (!check.valid) {
      setActionError(check.error || 'ไฟล์รูปภาพไม่ถูกต้อง');
      return;
    }
    try {
      const compressed = await compressImageToDataUrl(file);
      setSlipDataUrl(compressed);
    } catch (err: any) {
      setActionError(err?.message || 'ไม่สามารถอ่านไฟล์สลิปได้');
    }
  };

  const handlePaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bundle) return;
    setActionError(null);
    const inst = bundle.installments.find((i) => i.id === selectedInstallmentId);
    if (!inst) {
      setActionError('กรุณาเลือกงวดที่ต้องการแจ้งชำระเงิน');
      return;
    }
    const amt = round2(parseFloat(payAmount) || 0);
    if (amt <= 0) {
      setActionError('ยอดชำระเงินต้องมากกว่า 0 บาท');
      return;
    }
    if (payMethod !== 'cash' && !slipDataUrl) {
      setActionError('กรุณาแนบรูปภาพสลิปการโอนเงินเป็นหลักฐาน');
      return;
    }

    setBusy(true);
    try {
      await submitPaymentWithSlip({
        contract: bundle.contract,
        installment: inst,
        actorUid: currentUid,
        actorRole: role || 'borrower',
        actorName: currentUserName,
        amount: amt,
        paymentDate: payDate,
        paymentMethod: payMethod,
        referenceNo: payRef,
        slipDataUrl,
      });
      setActionSuccess('ส่งหลักฐานการชำระเงินเรียบร้อยแล้ว ยอดคงเหลือจะอัปเดตเมื่อผู้ให้กู้ตรวจสอบและยืนยัน');
      setFeedbackPopup({
        variant: 'next_step',
        badgeText: 'ส่งสลิปสำเร็จ',
        title: `ส่งหลักฐานชำระงวดที่ ${inst.installmentNumber} เรียบร้อยแล้ว`,
        message: `บันทึกยอดชำระ ${formatCurrencyTHB(amt)} บาท ในสัญญา ${bundle.contract.contractNumber} เรียบร้อยแล้ว`,
        nextStepTitle: 'สถานะถัดไป: รอผู้ให้กู้ตรวจสอบสลิป',
        nextStepText:
          'ผู้ให้กู้ได้รับแจ้งเตือนแล้ว เมื่อผู้ให้กู้ยืนยันรับชำระ ยอดหนี้คงเหลือจะถูกหักและระบบจะออกใบรับเงิน PDF ให้ท่านโดยอัตโนมัติ',
        dismissLabel: 'รับทราบ',
      });
      setSlipDataUrl('');
      setPayRef('');
      await loadData();
    } catch (err: any) {
      setActionError(`บันทึกรายการชำระเงินไม่สำเร็จ: ${formatFirestoreErrorMessage(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleReviewPayment = async (
    payment: LoanPayment,
    decision: 'approved' | 'rejected'
  ) => {
    if (!bundle) return;
    const inst = bundle.installments.find((i) => i.id === payment.installmentId);
    if (!inst) return;
    if (decision === 'rejected') {
      const reasonCheck = validateRejectionReason(reviewNotes[payment.id] || '');
      if (!reasonCheck.valid) {
        setActionError(reasonCheck.error || 'กรุณาระบุเหตุผลการปฏิเสธหลักฐาน');
        return;
      }
    }
    setBusy(true);
    setActionError(null);
    try {
      await reviewPaymentSubmission({
        contract: bundle.contract,
        installment: inst,
        payment,
        allPayments: bundle.payments,
        allInstallments: bundle.installments,
        lenderUid: currentUid,
        lenderName: bundle.contract.lenderSnapshot.fullName,
        decision,
        reviewerNote: reviewNotes[payment.id] || '',
      });
      setActionSuccess(
        decision === 'approved'
          ? 'ยืนยันรับชำระเงินและออกเลขที่ใบรับเงินเรียบร้อยแล้ว'
          : 'ปฏิเสธหลักฐานการชำระเงินเรียบร้อยแล้ว'
      );
      if (decision === 'approved') {
        setFeedbackPopup({
          variant: 'celebration',
          badgeText: 'ยืนยันรับชำระแล้ว',
          title: `🎉 ยืนยันรับชำระงวดที่ ${payment.installmentNumber} สำเร็จ!`,
          message: `บันทึกยอดรับชำระ ${formatCurrencyTHB(payment.amount)} บาท ออกใบรับเงินอิเล็กทรอนิกส์ และส่งแจ้งเตือนไปยังผู้กู้เรียบร้อยแล้ว`,
          nextStepTitle: 'อัปเดตระบบอัตโนมัติ',
          nextStepText: 'ยอดหนี้คงเหลือปรับลดลงตามหลักฐานแล้ว และสามารถดาวน์โหลดใบรับเงิน PDF ได้ทันที',
          dismissLabel: 'ตกลง',
        });
      }
      await loadData();
    } catch (err: any) {
      setActionError(`อัปเดตผลการตรวจสอบไม่สำเร็จ: ${formatFirestoreErrorMessage(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleProposeAmendment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bundle) return;
    setActionError(null);
    const rate = parseFloat(amendRate);
    if (Number.isNaN(rate) || rate < 0 || rate > 15) {
      setActionError('อัตราดอกเบี้ยใหม่ต้องอยู่ระหว่าง 0% ถึง 15% ต่อปีตามกฎหมายไทย');
      return;
    }
    if (!amendTitle.trim() || !amendSummary.trim()) {
      setActionError('กรุณากรอกหัวข้อและสรุปรายละเอียดการแก้ไขเพิ่มเติม');
      return;
    }
    setBusy(true);
    try {
      await proposeAmendment({
        contract: bundle.contract,
        lenderUid: currentUid,
        lenderName: bundle.contract.lenderSnapshot.fullName,
        amendmentNumber: bundle.amendments.length + 1,
        title: amendTitle,
        summary: amendSummary,
        newMaturityDate: amendMaturity,
        newInterestRate: rate,
        newAdditionalTerms: amendTerms,
      });
      setAmendTitle('');
      setAmendSummary('');
      setActionSuccess('ส่งข้อเสนอเอกสารแก้ไขเพิ่มเติมสัญญาให้ผู้กู้พิจารณาแล้ว');
      await loadData();
    } catch (err: any) {
      setActionError(`เสนอเอกสารแก้ไขไม่สำเร็จ: ${formatFirestoreErrorMessage(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleRespondAmendment = async (
    amendment: ContractDetailBundle['amendments'][number],
    actorRole: 'borrower' | 'lender',
    accept: boolean
  ) => {
    if (!bundle) return;
    setBusy(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      await respondToAmendment({
        contract: bundle.contract,
        amendment,
        actorUid: currentUid,
        actorRole,
        actorName: currentUserName,
        accept,
      });
      setActionSuccess(
        accept
          ? 'บันทึกการยอมรับเอกสารแก้ไขเพิ่มเติมเรียบร้อยแล้ว'
          : 'บันทึกการปฏิเสธเอกสารแก้ไขเพิ่มเติมเรียบร้อยแล้ว'
      );
      await loadData();
    } catch (err: any) {
      setActionError(`ดำเนินการแก้ไขสัญญาไม่สำเร็จ: ${formatFirestoreErrorMessage(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleToggleAdditionalLoanRequest = async () => {
    if (!bundle) return;
    const nextAllow = !bundle.contract.allowAdditionalLoanRequest;
    setBusy(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      await setContractAdditionalLoanPermission({
        contract: bundle.contract,
        lenderUid: currentUid,
        lenderName: bundle.contract.lenderSnapshot.fullName || currentUserName,
        allow: nextAllow,
      });
      setActionSuccess(
        nextAllow
          ? 'เปิดสิทธิ์แสดงปุ่ม "ยื่นคำขอกู้เงินใหม่" ให้ผู้กู้รายนี้เรียบร้อยแล้ว (พร้อมส่งแจ้งเตือนไปยังผู้กู้)'
          : 'ซ่อนปุ่ม "ยื่นคำขอกู้เงินใหม่" สำหรับผู้กู้ในสัญญานี้เรียบร้อยแล้ว'
      );
    } catch (err: unknown) {
      setActionError(
        `ตั้งค่าสิทธิ์ยื่นคำขอกู้เพิ่มไม่สำเร็จ: ${formatFirestoreErrorMessage(err)}`
      );
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="glass-panel rounded-3xl p-10 text-center">
        <div className="w-8 h-8 border-2 border-[#0284C7] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p className="text-sm text-slate-600">กำลังโหลดข้อมูลสัญญาและหลักฐาน...</p>
      </div>
    );
  }

  if (!bundle || !role) {
    return (
      <div className="glass-panel rounded-3xl p-6 sm:p-8">
        <div className="flex items-center gap-2 text-red-700 mb-2">
          <AlertCircle className="w-5 h-5" />
          <h3 className="text-base font-bold">ไม่พบสัญญาหรือไม่มีสิทธิ์เข้าถึง</h3>
        </div>
        <p className="text-sm text-slate-600 mb-4">
          ระบบอนุญาตให้เข้าถึงข้อมูลสัญญาเฉพาะผู้ให้กู้และผู้กู้ที่ยืนยันตัวตนแล้วเท่านั้น
        </p>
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

  const { contract, installments, signatures, payments, amendments, auditLogs } = bundle;
  const borrowerSig = signatures.find((s) => s.signerRole === 'borrower');
  const lenderSig = signatures.find((s) => s.signerRole === 'lender');
  const showAdditionalLoanToggle =
    role === 'lender' &&
    Boolean(contract.borrowerId) &&
    contract.status !== 'draft' &&
    contract.status !== 'cancelled';
  const showPaymentsTabButton = contract.status === 'active';

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Unmistakable Per-Contract Role Banner */}
      <motion.div
        initial={{ opacity: 0, y: -6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className={`no-print rounded-2xl px-4 py-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-xs ${
          role === 'lender'
            ? 'bg-[#062B59] text-white border border-[#E8B94F]/40'
            : 'bg-[#0D9488] text-white border border-teal-300/40'
        }`}
      >
        <div className="flex flex-wrap items-center gap-2 font-bold">
          <span
            className={`px-2.5 py-0.5 rounded-lg text-[11px] font-extrabold whitespace-nowrap ${
              role === 'lender' ? 'bg-[#E8B94F] text-[#062B59]' : 'bg-white text-[#0D9488]'
            }`}
          >
            {role === 'lender' ? 'ฐานะของคุณ: ผู้ให้กู้ (เจ้าหนี้)' : 'ฐานะของคุณ: ผู้กู้ (ลูกหนี้)'}
          </span>
          <span className="font-normal text-white/90">
            {role === 'lender'
              ? 'สามารถสร้าง/ส่งลิงก์เชิญ, ลงนามล็อกสัญญา, แจ้งโอนเงินให้กู้ และตรวจอนุมัติสลิป'
              : 'สามารถอ่านเงื่อนไขสัญญา, ลงนามผู้กู้, ตรวจหลักฐานรับเงิน และแนบสลิปชำระงวด'}
          </span>
        </div>
      </motion.div>

      {/* Top Header Strip */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, delay: 0.03, ease: [0.16, 1, 0.3, 1] }}
        className="no-print glass-panel rounded-3xl p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
      >
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1 min-h-[36px] text-[#0866D8] hover:underline font-bold cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              รายการสัญญา
            </button>
            <span aria-hidden="true">·</span>
            <span className="font-mono font-semibold">v{contract.version}.0</span>
            <span aria-hidden="true">·</span>
            <span
              className={`font-bold ${
                role === 'lender' ? 'text-[#062B59]' : 'text-[#0D9488]'
              }`}
            >
              {role === 'lender' ? 'มุมมองผู้ให้กู้' : 'มุมมองผู้กู้'}
            </span>
            {contract.isLocked && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                  <Lock className="w-3 h-3" />
                  ล็อกเวอร์ชันแล้ว
                </span>
              </>
            )}
          </div>
          <h2 className="text-lg sm:text-xl font-extrabold text-[#062B59] font-mono tracking-tight break-all">
            {contract.contractNumber}
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            สถานะ: <strong className="text-[#062B59]">{CONTRACT_STATUS_LABELS[contract.status]}</strong>
            {' · '}ทำสัญญาเมื่อ:{' '}
            <span className="font-mono text-slate-700">
              {formatThaiDateTime(contract.contractDate, contract.contractTime)}
            </span>
            {' · '}ยอดคงเหลือที่ยืนยันแล้ว:{' '}
            <strong className="font-mono tabular-nums text-[#0866D8]">
              {formatCurrencyTHB(verifiedRemainingTotal)} บาท
            </strong>
          </p>
        </div>

        <div className="flex flex-col gap-2 shrink-0">
          {/* Primary Document Actions */}
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 min-h-[42px] glass-btn-ghost text-xs font-bold rounded-xl transition-all whitespace-nowrap cursor-pointer"
            >
              <Printer className="w-4 h-4 shrink-0" />
              <span>พิมพ์หน้า A4</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleDownloadContractPdf}
              className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 min-h-[42px] glass-btn-navy text-xs font-bold rounded-xl transition-all whitespace-nowrap disabled:opacity-50 cursor-pointer"
            >
              <Download className="w-4 h-4 shrink-0 text-[#E8B94F]" />
              <span>ดาวน์โหลด PDF (A4)</span>
            </button>
          </div>

          {/* Lender Management Toolbar */}
          {role === 'lender' && (
            <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-2">
              {(onEditContract || onEditDraft) && (
                <button
                  type="button"
                  onClick={() => (onEditContract || onEditDraft)!(contract.id)}
                  className="inline-flex items-center justify-center gap-1 px-2.5 sm:px-3.5 min-h-[40px] glass-btn-ghost text-[#0866D8] text-[11px] sm:text-xs font-bold rounded-xl transition-all whitespace-nowrap cursor-pointer"
                >
                  <FilePenLine className="w-3.5 h-3.5 shrink-0" />
                  <span>{contract.status === 'draft' ? 'แก้แบบร่าง' : 'แก้ไขสัญญา'}</span>
                </button>
              )}
              {contract.status !== 'cancelled' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setCancelReasonInput('');
                    setCancelModalOpen(true);
                  }}
                  className="inline-flex items-center justify-center gap-1 px-2.5 sm:px-3.5 min-h-[40px] bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-[11px] sm:text-xs font-bold rounded-xl transition-all whitespace-nowrap disabled:opacity-50 cursor-pointer"
                >
                  <Ban className="w-3.5 h-3.5 shrink-0" />
                  <span>ยกเลิกสัญญา</span>
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => setDeleteModalOpen(true)}
                className="inline-flex items-center justify-center gap-1 px-2.5 sm:px-3.5 min-h-[40px] bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-[11px] sm:text-xs font-bold rounded-xl transition-all whitespace-nowrap disabled:opacity-50 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span>ลบสัญญา</span>
              </button>
            </div>
          )}
        </div>
      </motion.div>

      {/* Modern Animated Segmented Tabs (2x2 on mobile to prevent clipping/scrollbars, inline on desktop) */}
      <div className="no-print grid grid-cols-2 sm:inline-flex items-center gap-1.5 p-1.5 glass-card rounded-2xl w-full sm:w-auto">
        {(
          [
            {
              id: 'document',
              label: 'เอกสารสัญญาและลงนาม',
              shortLabel: 'เอกสารสัญญา',
              icon: FileText,
            },
            {
              id: 'payments',
              label: `ตารางชำระและสลิป (${payments.length})`,
              shortLabel: `ตารางชำระ (${payments.length})`,
              icon: Receipt,
            },
            {
              id: 'amendments',
              label: `แก้ไขเพิ่มเติม (${amendments.length})`,
              shortLabel: `แก้ไข (${amendments.length})`,
              icon: FilePenLine,
            },
            {
              id: 'audit',
              label: `ประวัติและหลักฐาน (${auditLogs.length})`,
              shortLabel: `ประวัติ (${auditLogs.length})`,
              icon: History,
            },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const isActive = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`relative inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 min-h-[42px] text-xs font-bold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isActive ? 'text-white' : 'text-slate-600 hover:text-[#062B59]'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="contract-detail-tab-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-xl bg-gradient-to-r from-[#062B59] to-[#0866D8] shadow-sm"
                />
              )}
              <span className="relative z-10 inline-flex items-center gap-1.5">
                <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-[#E8B94F]' : ''}`} />
                <span className="sm:hidden">{t.shortLabel}</span>
                <span className="hidden sm:inline">{t.label}</span>
              </span>
            </button>
          );
        })}
      </div>

      {actionError && (
        <div className="no-print p-4 rounded-2xl border border-red-200 bg-red-50/90 backdrop-blur-md text-red-800 text-xs space-y-2 overflow-hidden">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="min-w-0 flex-1 break-words">{actionError}</span>
          </div>
          {(actionError.includes('Realtime Database') ||
            actionError.includes('database.rules.json')) && <RtdbPermissionGuide />}
        </div>
      )}
      {actionSuccess && (
        <div className="no-print p-4 rounded-2xl border border-emerald-200 bg-emerald-50/90 backdrop-blur-md text-emerald-800 text-xs flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{actionSuccess}</span>
        </div>
      )}

      {/* TAB 1: DOCUMENT & SIGNING */}
      {activeTab === 'document' && (
        <motion.div
          key="tab-document"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="space-y-5"
        >
          {/* Modern Bento Contract Summary Card */}
          <div className="no-print glass-panel rounded-3xl p-4 sm:p-6 space-y-4">
            {/* Top Summary Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-slate-200/70">
              <div className="flex items-start justify-between gap-3 min-w-0">
                <div className="min-w-0 space-y-0.5">
                  <div className="text-xs font-bold text-[#0866D8] tracking-tight">
                    สรุปข้อมูลสัญญา
                  </div>
                  <div className="text-lg sm:text-xl font-extrabold text-[#062B59] font-mono tracking-tight truncate">
                    {contract.contractNumber}
                  </div>
                </div>

                <div
                  className={`inline-flex items-center gap-1.5 text-xs font-bold whitespace-nowrap shrink-0 mt-0.5 ${
                    contract.status === 'active' || contract.status === 'completed'
                      ? 'text-emerald-700'
                      : contract.status === 'cancelled'
                        ? 'text-red-700'
                        : 'text-[#0866D8]'
                  }`}
                >
                  {contract.status === 'active' || contract.status === 'completed' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <Clock className="w-4 h-4 shrink-0" />
                  )}
                  <span>{DETAILED_CONTRACT_STATUS_LABELS[getDetailedContractStatus(contract)]}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 shrink-0">
                <motion.button
                  whileTap={{ scale: 0.97 }}
                  type="button"
                  onClick={() => setActiveTab('amendments')}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 min-h-[42px] rounded-xl glass-btn-ghost text-xs font-bold text-[#062B59] whitespace-nowrap cursor-pointer"
                >
                  <FilePenLine className="w-3.5 h-3.5 text-[#0866D8] shrink-0" />
                  <span>แก้ไขสัญญา ({amendments.length})</span>
                </motion.button>
                <motion.button
                  whileTap={{ scale: 0.97 }}
                  type="button"
                  onClick={() => setActiveTab('audit')}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 min-h-[42px] rounded-xl glass-btn-ghost text-xs font-bold text-[#062B59] whitespace-nowrap cursor-pointer"
                >
                  <History className="w-3.5 h-3.5 text-[#0866D8] shrink-0" />
                  <span>ประวัติ ({auditLogs.length})</span>
                </motion.button>
              </div>
            </div>

            {/* Structured Bento Info Grid (2x2 Balanced Mobile + 4-Col Desktop) */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3 text-xs">
              {/* Parties Block */}
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.24, delay: 0.03, ease: [0.16, 1, 0.3, 1] }}
                className="col-span-2 lg:col-span-1 p-3.5 rounded-2xl bg-white/85 border border-slate-200/80 shadow-xs sanya-card-interactive min-w-0 space-y-2"
              >
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500">
                  <Users className="w-3.5 h-3.5 text-[#0866D8] shrink-0" />
                  <span>คู่สัญญา</span>
                </div>
                <div className="grid grid-cols-2 lg:grid-cols-1 gap-2.5 lg:gap-1.5">
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold text-slate-400">ผู้ให้กู้</div>
                    <div className="font-bold text-[#062B59] break-words leading-snug">
                      {contract.lenderSnapshot.fullName}
                    </div>
                  </div>
                  <div className="min-w-0 lg:pt-1 lg:border-t lg:border-slate-100">
                    <div className="text-[10px] font-semibold text-slate-400">ผู้กู้</div>
                    <div className="font-semibold text-slate-700 break-words leading-snug">
                      {contract.borrowerSnapshot.fullName}
                    </div>
                  </div>
                </div>
              </motion.div>

              {/* Principal & Interest Block */}
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.24, delay: 0.07, ease: [0.16, 1, 0.3, 1] }}
                className="col-span-1 p-3.5 rounded-2xl bg-white/85 border border-slate-200/80 shadow-xs sanya-card-interactive min-w-0 flex flex-col justify-between gap-2"
              >
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500">
                  <Banknote className="w-3.5 h-3.5 text-[#0866D8] shrink-0" />
                  <span className="truncate">เงินต้น / ดอกเบี้ย</span>
                </div>
                <div className="space-y-0.5">
                  <div className="text-sm sm:text-base font-extrabold font-mono tabular-nums text-[#062B59]">
                    {formatCurrencyTHB(contract.principalAmount)} ฿
                  </div>
                  <div className="text-[11px] text-slate-600 leading-snug">
                    {contract.annualInterestRate.toFixed(2)}% ต่อปี · ไม่ทบต้น
                  </div>
                </div>
              </motion.div>

              {/* Dates Block */}
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.24, delay: 0.11, ease: [0.16, 1, 0.3, 1] }}
                className="col-span-1 p-3.5 rounded-2xl bg-white/85 border border-slate-200/80 shadow-xs sanya-card-interactive min-w-0 flex flex-col justify-between gap-2"
              >
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500">
                  <Calendar className="w-3.5 h-3.5 text-[#0866D8] shrink-0" />
                  <span className="truncate">ระยะเวลาสัญญา</span>
                </div>
                <div className="space-y-0.5">
                  <div className="text-xs sm:text-sm font-bold font-mono text-[#062B59]">
                    {formatThaiDate(contract.contractDate)}
                  </div>
                  <div className="text-[11px] font-mono text-slate-600">
                    ถึง {formatThaiDate(contract.maturityDate)}
                  </div>
                </div>
              </motion.div>

              {/* Highlighted Balance Block */}
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.24, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}
                className="col-span-2 lg:col-span-1 p-3.5 rounded-2xl bg-gradient-to-br from-[#EAF4FF] via-[#F4F9FF] to-white border border-[#0866D8]/25 shadow-xs sanya-balance-sheen sanya-card-interactive min-w-0 space-y-2"
              >
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#062B59]">
                  <Wallet className="w-3.5 h-3.5 text-[#0866D8] shrink-0" />
                  <span>สรุปยอดชำระ</span>
                </div>
                <div className="grid grid-cols-2 lg:grid-cols-1 gap-2.5 lg:gap-1">
                  <div>
                    <div className="text-[10px] font-semibold text-slate-500">ยอดคงเหลือ</div>
                    <div className="text-sm sm:text-base font-extrabold font-mono tabular-nums text-[#0866D8]">
                      {formatCurrencyTHB(verifiedRemainingTotal)} ฿
                    </div>
                  </div>
                  <div className="lg:pt-1 lg:border-t lg:border-[#0866D8]/15">
                    <div className="text-[10px] font-semibold text-slate-500">ชำระแล้ว</div>
                    <div className="text-xs sm:text-sm font-bold font-mono tabular-nums text-emerald-700">
                      {formatCurrencyTHB(contract.verifiedPaidTotal)} ฿
                    </div>
                  </div>
                </div>
              </motion.div>
            </div>

            {/* Signature Verification & Organized Footer Actions */}
            <div className="pt-3.5 border-t border-slate-200/70 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <div className="inline-flex items-center gap-1.5">
                  {borrowerSig ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  ) : (
                    <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  )}
                  <span>ลงนามผู้กู้:</span>
                  <strong className={borrowerSig ? 'text-emerald-700' : 'text-amber-700'}>
                    {borrowerSig ? 'ลงนามแล้ว' : 'รอลงนาม'}
                  </strong>
                </div>

                <div className="inline-flex items-center gap-1.5">
                  {lenderSig ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  ) : (
                    <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  )}
                  <span>ลงนามผู้ให้กู้:</span>
                  <strong className={lenderSig ? 'text-emerald-700' : 'text-amber-700'}>
                    {lenderSig ? 'ลงนามแล้ว' : 'รอลงนาม'}
                  </strong>
                </div>
              </div>

              {(showPaymentsTabButton || showAdditionalLoanToggle) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {showAdditionalLoanToggle && (
                    <motion.button
                      whileTap={{ scale: 0.98 }}
                      type="button"
                      disabled={busy}
                      onClick={() => void handleToggleAdditionalLoanRequest()}
                      className={`w-full min-h-[44px] px-4 rounded-xl text-xs font-bold border inline-flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50 ${
                        contract.allowAdditionalLoanRequest
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100 shadow-xs'
                          : 'bg-[#EAF4FF] border-[#0866D8]/30 text-[#062B59] hover:bg-sky-100 shadow-xs'
                      } ${!showPaymentsTabButton ? 'sm:col-span-2' : ''}`}
                    >
                      {contract.allowAdditionalLoanRequest ? (
                        <EyeOff className="w-4 h-4 text-emerald-700 shrink-0" />
                      ) : (
                        <PlusCircle className="w-4 h-4 text-[#0866D8] shrink-0" />
                      )}
                      <span className="truncate">
                        {contract.allowAdditionalLoanRequest
                          ? 'กำลังเปิดปุ่มยื่นกู้เพิ่ม (กดเพื่อซ่อน)'
                          : 'แสดงปุ่มยื่นกู้เพิ่มให้ผู้กู้รายนี้'}
                      </span>
                    </motion.button>
                  )}

                  {showPaymentsTabButton && (
                    <motion.button
                      whileTap={{ scale: 0.98 }}
                      type="button"
                      onClick={() => setActiveTab('payments')}
                      className={`w-full min-h-[44px] px-4 rounded-xl royal-btn text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer ${
                        !showAdditionalLoanToggle ? 'sm:col-span-2' : ''
                      }`}
                    >
                      <Receipt className="w-4 h-4 text-[#E8B94F] shrink-0" />
                      <span>ไปที่ตารางชำระและสลิป</span>
                      <ArrowRight className="w-4 h-4 shrink-0" />
                    </motion.button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Lender Invite Box if borrower not yet bound */}
          {role === 'lender' &&
            !contract.borrowerId &&
            !contract.isLocked &&
            contract.status !== 'cancelled' && (
            <div className="no-print glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-2xl glass-inset flex items-center justify-center shrink-0">
                    <Link2 className="w-5 h-5 text-[#0284C7]" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-[#0F2547]">
                      เชิญผู้กู้เข้าตรวจสอบและลงนามสัญญา
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      ผู้กู้ต้องเข้าสู่ระบบ ยืนยันเลขบัตรประชาชน และกรอกรหัส 6 หลักจึงจะเปิดอ่านสัญญาได้
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={inviteDays}
                    onChange={(e) => setInviteDays(parseInt(e.target.value, 10))}
                    className="glass-input !w-auto min-w-[130px]"
                  >
                    <option value={3}>หมดอายุ 3 วัน</option>
                    <option value={7}>หมดอายุ 7 วัน</option>
                    <option value={14}>หมดอายุ 14 วัน</option>
                    <option value={30}>หมดอายุ 30 วัน</option>
                  </select>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleCreateInvite}
                    className="px-4 min-h-[44px] glass-btn-primary text-xs font-semibold rounded-2xl transition-all whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    สร้างลิงก์เชิญใหม่
                  </button>
                </div>
              </div>

              {newInviteInfo && (
                <div className="p-4 rounded-2xl glass-inset space-y-2.5 text-xs">
                  <div className="font-semibold text-[#0F2547]">ข้อมูลสำหรับส่งให้ผู้กู้:</div>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <code className="flex-1 px-3 py-2.5 bg-white/85 border border-slate-200 rounded-xl font-mono text-[11px] break-all">
                      {`${window.location.origin}/?invite=${newInviteInfo.token}`}
                    </code>
                    <button
                      type="button"
                      onClick={() =>
                        void navigator.clipboard.writeText(
                          `${window.location.origin}/?invite=${newInviteInfo.token}`
                        )
                      }
                      className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] glass-btn-navy rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      คัดลอกลิงก์
                    </button>
                  </div>
                  <div>
                    รหัสยืนยัน 6 หลัก:{' '}
                    <span className="font-mono font-bold text-sm text-[#0F2547] tracking-widest">
                      {newInviteInfo.pin}
                    </span>
                  </div>
                </div>
              )}

              {invites.length > 0 && (
                <div className="pt-3 border-t border-slate-200/60 space-y-2">
                  <div className="text-xs font-semibold text-slate-600">ประวัติลิงก์เชิญของสัญญานี้:</div>
                  {invites.map((inv) => (
                    <div
                      key={inv.id}
                      className="flex flex-wrap items-center justify-between gap-2 text-xs p-3 glass-inset rounded-2xl"
                    >
                      <div className="font-mono text-slate-700">
                        {inv.id.slice(0, 10)}... · หมดอายุ {formatThaiDate(inv.expiresAt.slice(0, 10))} ·{' '}
                        {inv.status === 'active'
                          ? 'ใช้งานได้'
                          : inv.status === 'used'
                            ? 'ผู้กู้ยืนยันแล้ว'
                            : 'เพิกถอนแล้ว'}
                      </div>
                      {inv.status === 'active' && (
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() =>
                              void navigator.clipboard.writeText(
                                `${window.location.origin}/?invite=${inv.id}`
                              )
                            }
                            className="min-h-[36px] text-[#0284C7] font-semibold hover:underline cursor-pointer"
                          >
                            คัดลอกลิงก์
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRevokeInvite(inv.id)}
                            className="min-h-[36px] text-red-600 font-semibold hover:underline cursor-pointer"
                          >
                            เพิกถอน
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Official Thai A4 Document Preview */}
          <div className="print-only-sheet glass-panel rounded-3xl p-5 sm:p-10 max-w-4xl mx-auto space-y-6 text-sm text-slate-800 leading-relaxed">
            <div className="border-b-2 border-[#0F2547] pb-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-[#0F2547]">สัญญากู้ยืมเงินส่วนบุคคล</h1>
                <p className="text-xs text-slate-500 mt-1 font-mono">
                  เลขที่สัญญา: {contract.contractNumber} · เวอร์ชัน: v{contract.version}.0 ·{' '}
                  {contract.isLocked ? 'ล็อกเอกสารแล้ว' : 'อยู่ระหว่างดำเนินการ'}
                </p>
              </div>
              <div className="text-left sm:text-right text-xs text-slate-600">
                <div>ทำขึ้น ณ {contract.contractLocation}</div>
                <div className="font-mono">
                  {formatThaiDateTime(contract.contractDate, contract.contractTime)}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200/80 text-xs">
              <div className="space-y-1">
                <div className="font-semibold text-[#0F2547]">ฝ่ายผู้ให้กู้ (Lender)</div>
                <div className="font-medium text-slate-900">{contract.lenderSnapshot.fullName}</div>
                <div className="font-mono text-slate-700">
                  เลขประจำตัวประชาชน: {displayPartyNationalId(contract.lenderSnapshot)}
                </div>
                <div className="text-slate-600">ที่อยู่: {contract.lenderSnapshot.registeredAddress}</div>
                <div className="font-mono text-slate-600">
                  โทร: {contract.lenderSnapshot.phone}
                  {contract.lenderSnapshot.email ? ` · ${contract.lenderSnapshot.email}` : ''}
                </div>
              </div>
              <div className="space-y-1">
                <div className="font-semibold text-[#0F2547]">ฝ่ายผู้กู้ (Borrower)</div>
                <div className="font-medium text-slate-900">{contract.borrowerSnapshot.fullName}</div>
                <div className="font-mono text-slate-700">
                  เลขประจำตัวประชาชน: {displayPartyNationalId(contract.borrowerSnapshot)}
                </div>
                <div className="text-slate-600">
                  ที่อยู่ตามเอกสาร: {contract.borrowerSnapshot.registeredAddress}
                </div>
                <div className="text-slate-600">
                  ที่อยู่ปัจจุบัน: {contract.borrowerSnapshot.currentAddress || contract.borrowerSnapshot.registeredAddress}
                </div>
                <div className="font-mono text-slate-600">
                  โทร: {contract.borrowerSnapshot.phone}
                  {contract.borrowerSnapshot.email ? ` · ${contract.borrowerSnapshot.email}` : ''}
                </div>
                {contract.borrowerReceivingAccount && (
                  <div className="text-slate-700 pt-0.5">
                    บัญชีรับเงินโอน: <strong>{contract.borrowerReceivingAccount}</strong>
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <h3 className="font-semibold text-[#0F2547] mb-1">
                  ข้อ 1. จำนวนเงินกู้และการส่งมอบเงิน
                </h3>
                <p>
                  ผู้กู้ตกลงกู้ยืมเงินจากผู้ให้กู้เป็นจำนวนเงินต้นทั้งสิ้น{' '}
                  <strong className="font-mono tabular-nums">
                    {formatCurrencyTHB(contract.principalAmount)} บาท
                  </strong>{' '}
                  ({contract.principalThaiText}) โดยผู้ให้กู้ได้ส่งมอบเงินกู้ให้แก่ผู้กู้ในวันที่{' '}
                  {formatThaiDate(contract.disbursementDate)} ด้วยวิธี{' '}
                  {DISBURSEMENT_METHOD_LABELS[contract.disbursementMethod]}
                </p>
              </div>

              <div>
                <h3 className="font-semibold text-[#0F2547] mb-1">
                  ข้อ 2. อัตราดอกเบี้ยและวิธีคำนวณอย่างโปร่งใส
                </h3>
                <p>
                  คู่สัญญาตกลงคิดดอกเบี้ยในอัตราร้อยละ{' '}
                  <strong className="font-mono tabular-nums">
                    {contract.annualInterestRate.toFixed(2)} ต่อปี
                  </strong>{' '}
                  (ไม่เกินอัตราสูงสุดร้อยละ 15 ต่อปี ตาม ป.พ.พ. มาตรา 654 และ พ.ร.บ.ห้ามเรียกดอกเบี้ยเกินอัตรา พ.ศ. 2560)
                  โดยคำนวณแบบดอกเบี้ยธรรมดาไม่ทบต้น และไม่มีค่าธรรมเนียมแฝง ระยะเวลากู้รวม{' '}
                  {contract.durationDays} วัน ดอกเบี้ยรวม{' '}
                  <strong className="font-mono tabular-nums">
                    {formatCurrencyTHB(contract.totalInterest)} บาท
                  </strong>{' '}
                  รวมยอดชำระทั้งสิ้น{' '}
                  <strong className="font-mono tabular-nums">
                    {formatCurrencyTHB(contract.totalRepayable)} บาท
                  </strong>
                </p>
              </div>

              <div>
                <h3 className="font-semibold text-[#0F2547] mb-1">
                  ข้อ 3. วิธีการชำระคืนและตารางกำหนดชำระ
                </h3>
                <p className="mb-3">
                  รูปแบบการชำระคืน: {REPAYMENT_TYPE_LABELS[contract.repaymentType]}{' '}
                  {contract.repaymentType === 'monthly' && installments.length > 0
                    ? `(จำนวน ${installments.length} งวด ค่างวดปกติงวดละ ${formatCurrencyTHB(installments[0].totalDue)} บาท) `
                    : ''}
                  เริ่มชำระวันที่ {formatThaiDate(contract.repaymentStartDate)} และครบกำหนดชำระทั้งหมดภายในวันที่{' '}
                  {formatThaiDate(contract.maturityDate)}
                </p>
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="py-2 px-3 text-left">งวด</th>
                        <th className="py-2 px-3 text-left">วันครบกำหนด</th>
                        <th className="py-2 px-3 text-right">เงินต้น (บาท)</th>
                        <th className="py-2 px-3 text-right">ดอกเบี้ย (บาท)</th>
                        <th className="py-2 px-3 text-right">ยอดชำระ (บาท)</th>
                        <th className="py-2 px-3 text-right">เงินต้นคงเหลือ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {installmentsWithRemaining.map((inst) => (
                        <tr key={inst.id}>
                          <td className="py-2 px-3 font-mono">{inst.installmentNumber}</td>
                          <td className="py-2 px-3 font-mono">{formatThaiDate(inst.dueDate)}</td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {formatCurrencyTHB(inst.principalDue)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {formatCurrencyTHB(inst.interestDue)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-semibold tabular-nums">
                            {formatCurrencyTHB(inst.totalDue)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                            {formatCurrencyTHB(inst.remainingPrincipalAfter)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <h3 className="font-semibold text-[#0F2547] mb-1">
                  ข้อ 4. การผิดนัดชำระหนี้ ค่าติดตามทวงถาม และสิทธิในการดำเนินคดี
                </h3>
                <div className="space-y-2 text-slate-700 leading-relaxed">
                  <p>
                    กรณีผู้กู้ผิดนัดไม่ชำระหนี้ตามกำหนด ผู้ให้กู้มีสิทธิคิดดอกเบี้ยผิดนัดตามที่กฎหมายกำหนดโดยไม่ทบต้น ทั้งนี้ผู้กู้มีสิทธิชำระคืนเงินต้นทั้งหมดหรือบางส่วนเพื่อปิดบัญชีก่อนครบกำหนดได้ตลอดเวลาโดยไม่เสียค่าปรับ และคำนวณยอดปิดบัญชีแบบลดต้นลดดอกตามเงินต้นคงเหลือและจำนวนวันที่ใช้เงินต้นจริงเท่านั้น
                  </p>
                  <p className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/80 text-xs text-amber-950">
                    <strong>เงื่อนไขค่าติดตามทวงถาม:</strong> {CONTRACT_COLLECTION_FEE_TEXT}
                  </p>
                  <p className="p-3 rounded-xl bg-red-50/70 border border-red-200/80 text-xs text-red-950">
                    <strong>เงื่อนไขการผิดนัดเกิน 2 เดือน / 2 งวดขึ้นไปและการบังคับคดี:</strong>{' '}
                    {CONTRACT_DEFAULT_LEGAL_CLAUSE_TEXT}
                  </p>
                </div>
              </div>

              <div>
                <h3 className="font-semibold text-[#0F2547] mb-1">
                  ข้อ 5. การแก้ไขสัญญาและการระงับข้อพิพาท
                </h3>
                <p>
                  เมื่อทั้งสองฝ่ายลงนามแล้วระบบจะล็อกเวอร์ชันเอกสาร การแก้ไขเปลี่ยนแปลงต้องจัดทำเป็นเอกสารแก้ไขเพิ่มเติม (Addendum) และลงนามยอมรับทั้งสองฝ่าย การตีความและการระงับข้อพิพาทให้อยู่ภายใต้กฎหมายไทย
                </p>
              </div>

              <div>
                <h3 className="font-semibold text-[#0F2547] mb-1">
                  ข้อ 6. การให้ความยินยอมเก็บรวบรวมและเปิดเผยข้อมูลส่วนบุคคล (PDPA พ.ศ. 2562)
                </h3>
                <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-2 text-xs text-slate-700 leading-relaxed">
                  <p>
                    ผู้กู้ ({contract.borrowerSnapshot.fullName}) ได้รับทราบและให้ความยินยอมโดยชัดแจ้งในการเก็บรวบรวม ใช้ และเปิดเผยข้อมูลส่วนบุคคล ได้แก่ ชื่อ-นามสกุล เลขประจำตัวประชาชน ที่อยู่ หมายเลขโทรศัพท์ บัญชีธนาคารรับโอนเงิน เอกสารยืนยันตัวตน (KYC) และหลักฐานชีวมิติในการลงลายมือชื่ออิเล็กทรอนิกส์ แก่ผู้ให้กู้ ({contract.lenderSnapshot.fullName}) เพื่อระบุลงในสัญญากู้ยืมเงินฉบับนี้ การพิสูจน์ตัวตนคู่สัญญา และการดำเนินการตามสิทธิและหน้าที่ทางกฎหมาย
                  </p>
                  {contract.borrowerPdpaConsent ? (
                    <div className="pt-1 border-t border-slate-200/80 space-y-1 text-[11px] text-slate-600">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {contract.borrowerPdpaConsent.collectionAccepted
                            ? 'ยินยอมให้เก็บรวบรวมข้อมูลส่วนบุคคลแล้ว'
                            : 'รอการยืนยันเก็บรวบรวมข้อมูล'}
                        </span>
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {contract.borrowerPdpaConsent.disclosureAccepted
                            ? 'ยินยอมให้เปิดเผยข้อมูลและระบุในสัญญาแล้ว'
                            : 'รอการยืนยันเปิดเผยข้อมูล'}
                        </span>
                      </div>
                      <div className="font-mono text-slate-500">
                        บันทึกความยินยอมเมื่อ: {contract.borrowerPdpaConsent.consentedAt || '-'} · เวอร์ชัน: {contract.borrowerPdpaConsent.consentVersion || 'PDPA-2562-v2'}
                      </div>
                    </div>
                  ) : (
                    <div className="pt-1 border-t border-slate-200/80 text-[11px] text-slate-500">
                      สถานะความยินยอม PDPA: จะบันทึกวัน-เวลาและหลักฐานความยินยอมลงในสัญญาโดยอัตโนมัติเมื่อผู้กู้ยืนยันบัญชีและลงนามในสัญญา
                    </div>
                  )}
                </div>
              </div>

              {contract.additionalTerms && (
                <div>
                  <h3 className="font-semibold text-[#0F2547] mb-1">ข้อ 7. เงื่อนไขเพิ่มเติม</h3>
                  <p className="whitespace-pre-line">{contract.additionalTerms}</p>
                </div>
              )}

              {contract.witnessName && (
                <div className="text-xs text-slate-600 pt-2">
                  <strong>พยานรับรอง:</strong> {contract.witnessName}
                  {contract.witnessRelation ? ` (${contract.witnessRelation})` : ''}
                </div>
              )}
            </div>

            {/* Signature Display Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-slate-200">
              <div className="border border-slate-200 rounded-lg p-4 space-y-2">
                <div className="text-xs font-semibold text-[#0F2547]">ลายมือชื่อผู้กู้ (Borrower)</div>
                <div className="text-xs text-slate-700">{contract.borrowerSnapshot.fullName}</div>
                {borrowerSig ? (
                  <>
                    <img
                      src={borrowerSig.signatureDataUrl}
                      alt="ลายมือชื่อผู้กู้"
                      className="h-20 object-contain border border-slate-100 rounded bg-white p-1"
                    />
                    <div className="text-[11px] text-slate-600 space-y-1">
                      <div>วิธีพิสูจน์ตัวตน: {borrowerSig.authMethod}</div>
                      {(borrowerSig.biometricVerified ?? contract.borrowerBiometricVerified) ? (
                        <div className="rounded-md bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 text-emerald-900 space-y-0.5">
                          <div className="font-semibold inline-flex items-center gap-1">
                            <Fingerprint className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                            <span>ยืนยันตัวตนด้วย Biometric บนมือถือแล้ว</span>
                          </div>
                          <div>
                            รูปแบบ: {borrowerSig.biometricMethod || contract.borrowerBiometricMethod}
                          </div>
                          {(borrowerSig.biometricCredentialId || contract.borrowerBiometricCredentialId) && (
                            <div className="font-mono text-[10px]">
                              รหัสอ้างอิง Biometric: {borrowerSig.biometricCredentialId || contract.borrowerBiometricCredentialId}
                            </div>
                          )}
                          {(borrowerSig.biometricVerifiedAt || contract.borrowerBiometricVerifiedAt) && (
                            <div className="font-mono text-[10px]">
                              เวลายืนยัน Biometric:{' '}
                              {formatThaiTimestamp(
                                borrowerSig.biometricVerifiedAt || contract.borrowerBiometricVerifiedAt
                              )}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="rounded-md bg-slate-50 border border-slate-200 px-2.5 py-1 text-slate-500">
                          ชีวมิติ (Biometric): {borrowerSig.biometricMethod || contract.borrowerBiometricMethod || 'ไม่ได้สแกน Biometric (ยืนยันด้วยบัญชี + บัตรประชาชน)'}
                        </div>
                      )}
                      <div className="font-mono text-slate-500">
                        เวลาลงนาม: {formatThaiTimestamp(borrowerSig.readConfirmedAt)}
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="h-20 flex items-center justify-center bg-slate-50 rounded text-xs text-slate-400">
                    รอผู้กู้ลงลายมือชื่ออิเล็กทรอนิกส์
                  </div>
                )}
              </div>

              <div className="border border-slate-200 rounded-lg p-4 space-y-2">
                <div className="text-xs font-semibold text-[#0F2547]">ลายมือชื่อผู้ให้กู้ (Lender)</div>
                <div className="text-xs text-slate-700">{contract.lenderSnapshot.fullName}</div>
                {lenderSig ? (
                  <>
                    <img
                      src={lenderSig.signatureDataUrl}
                      alt="ลายมือชื่อผู้ให้กู้"
                      className="h-20 object-contain border border-slate-100 rounded bg-white p-1"
                    />
                    <div className="text-[11px] text-slate-600 space-y-1">
                      <div>วิธีพิสูจน์ตัวตน: {lenderSig.authMethod}</div>
                      {(lenderSig.biometricVerified ?? contract.lenderBiometricVerified) ? (
                        <div className="rounded-md bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 text-emerald-900 space-y-0.5">
                          <div className="font-semibold inline-flex items-center gap-1">
                            <Fingerprint className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                            <span>ยืนยันตัวตนด้วย Biometric บนมือถือแล้ว</span>
                          </div>
                          <div>
                            รูปแบบ: {lenderSig.biometricMethod || contract.lenderBiometricMethod}
                          </div>
                          {(lenderSig.biometricCredentialId || contract.lenderBiometricCredentialId) && (
                            <div className="font-mono text-[10px]">
                              รหัสอ้างอิง Biometric: {lenderSig.biometricCredentialId || contract.lenderBiometricCredentialId}
                            </div>
                          )}
                          {(lenderSig.biometricVerifiedAt || contract.lenderBiometricVerifiedAt) && (
                            <div className="font-mono text-[10px]">
                              เวลายืนยัน Biometric:{' '}
                              {formatThaiTimestamp(
                                lenderSig.biometricVerifiedAt || contract.lenderBiometricVerifiedAt
                              )}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="rounded-md bg-slate-50 border border-slate-200 px-2.5 py-1 text-slate-500">
                          ชีวมิติ (Biometric): {lenderSig.biometricMethod || contract.lenderBiometricMethod || 'ไม่ได้สแกน Biometric (ยืนยันด้วยบัญชี + บัตรประชาชน)'}
                        </div>
                      )}
                      <div className="font-mono text-slate-500">
                        เวลาลงนาม: {formatThaiTimestamp(lenderSig.readConfirmedAt)}
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="h-20 flex items-center justify-center bg-slate-50 rounded text-xs text-slate-400">
                    รอผู้ให้กู้ลงลายมือชื่อและล็อกเอกสาร
                  </div>
                )}
              </div>
            </div>

            {/* Integrity & Legal Footer */}
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono break-all">
                  Document Hash (SHA-256): {contract.documentHash || '-'}
                </span>
                {hashVerified !== null && (
                  <span
                    className={`inline-flex items-center gap-1 font-medium ${
                      hashVerified ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {hashVerified
                      ? 'แฮชเอกสารตรงกัน (ไม่พบการแก้ไขปลอมแปลง)'
                      : 'คำเตือน: ค่าแฮชเอกสารไม่ตรงกับต้นฉบับ'}
                  </span>
                )}
              </div>
              <div>
                อากรแสตมป์โดยประมาณ: {formatCurrencyTHB(contract.stampDutyAmount)} บาท (ตามประมวลรัษฎากร)
              </div>
              <div className="text-slate-500">
                คำเตือนทางกฎหมาย: ร่างสัญญาอิเล็กทรอนิกส์นี้ใช้สำหรับการกู้ยืมส่วนบุคคลเป็นครั้งคราว ควรให้ผู้เชี่ยวชาญด้านกฎหมายตรวจสอบก่อนนำไปใช้จริง และลายมือชื่ออิเล็กทรอนิกส์แต่ละประเภทมีน้ำหนักทางกฎหมายขึ้นอยู่กับความน่าเชื่อถือของกระบวนการพิสูจน์ตัวตนตาม พ.ร.บ.ธุรกรรมทางอิเล็กทรอนิกส์ พ.ศ. 2544
              </div>
            </div>

            {(() => {
              const docs = contract.borrowerDocuments;
              const appendixItems: Array<{
                key: string;
                label: string;
                subtitle?: string;
                dataUrl: string;
              }> = [
                { key: 'idSelfie', label: 'รูปถ่ายคู่บัตรประชาชน', doc: docs?.idSelfie },
                { key: 'signedIdCopy', label: 'สำเนาบัตรประชาชน (เซ็นสำเนาถูกต้อง)', doc: docs?.signedIdCopy },
                { key: 'bankBook', label: 'หน้าสมุดบัญชีธนาคาร', doc: docs?.bankBook },
                { key: 'incomeProof', label: 'สลิปเงินเดือน / สเตจเม้นท์', doc: docs?.incomeProof },
              ]
                .filter((item): item is { key: string; label: string; doc: NonNullable<typeof item.doc> } =>
                  Boolean(item.doc?.dataUrl)
                )
                .map((item) => ({
                  key: item.key,
                  label: item.label,
                  dataUrl: item.doc.dataUrl,
                }));

              if (contract.disbursementSlipDataUrl) {
                appendixItems.push({
                  key: 'disbursementSlip',
                  label: 'หลักฐานการโอนเงินกู้ให้ผู้กู้ (สลิปจากผู้ให้กู้)',
                  subtitle: `ช่องทาง: ${DISBURSEMENT_METHOD_LABELS[contract.disbursementMethod]} · วัน-เวลาโอน: ${contract.disbursementTransferredAt || formatThaiDate(contract.disbursementDate)}${contract.disbursementReferenceNo ? ` · อ้างอิง: ${contract.disbursementReferenceNo}` : ''}`,
                  dataUrl: contract.disbursementSlipDataUrl,
                });
              }

              if (appendixItems.length === 0) return null;
              return (
                <div className="hidden print:block print:break-before-page pt-2 space-y-4">
                  <div className="border-b-2 border-[#0F2547] pb-2">
                    <h2 className="text-lg font-bold text-[#0F2547]">
                      ภาคผนวก: เอกสารยืนยันตัวตนและหลักฐานการโอนเงินกู้
                    </h2>
                    <p className="text-xs text-slate-600 font-mono">
                      เลขที่สัญญา: {contract.contractNumber} · ผู้กู้: {contract.borrowerSnapshot.fullName}
                    </p>
                  </div>
                  <div className="grid grid-cols-1 gap-4">
                    {appendixItems.map((item, idx) => (
                      <div
                        key={item.key}
                        className="border border-slate-300 rounded-xl p-3 space-y-2 break-inside-avoid"
                      >
                        <div className="text-xs font-bold text-[#0F2547]">
                          เอกสารแนบ {idx + 1}: {item.label}
                        </div>
                        {item.subtitle && (
                          <div className="text-[11px] text-slate-600 font-mono">{item.subtitle}</div>
                        )}
                        <div className="bg-slate-50 rounded-lg p-2 flex items-center justify-center">
                          <img
                            src={item.dataUrl}
                            alt={item.label}
                            className="max-h-[360px] w-auto object-contain mx-auto"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>

          {(() => {
            const docs = contract.borrowerDocuments;
            const kycEntries = [
              { key: 'idSelfie', label: 'รูปถ่ายคู่บัตรประชาชน', doc: docs?.idSelfie },
              { key: 'signedIdCopy', label: 'สำเนาบัตรประชาชน (เซ็นสำเนาถูกต้อง)', doc: docs?.signedIdCopy },
              { key: 'bankBook', label: 'หน้าสมุดบัญชีธนาคาร', doc: docs?.bankBook },
              { key: 'incomeProof', label: 'สลิปเงินเดือน / สเตจเม้นท์', doc: docs?.incomeProof },
            ].filter((item): item is { key: string; label: string; doc: NonNullable<typeof item.doc> } =>
              Boolean(item.doc?.dataUrl)
            );
            if (kycEntries.length === 0) return null;
            return (
              <div className="no-print glass-panel rounded-3xl p-5 sm:p-6 max-w-4xl mx-auto space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200/70">
                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-[#062B59]">
                      เอกสารยืนยันตัวตนและประกอบคำขอกู้ ({kycEntries.length} รายการ)
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      เอกสารเหล่านี้ถูกจัดเก็บแนบมากับคำขอกู้และจะรวมอยู่ในภาคผนวกไฟล์ PDF สัญญาขนาด A4 ด้วย
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {kycEntries.map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => {
                        setPreviewTitle(item.label);
                        setPreviewSlip(item.doc.dataUrl);
                      }}
                      className="text-left rounded-2xl border border-slate-200 bg-[#F8FAFC] hover:border-[#0866D8]/40 hover:bg-[#EAF4FF]/40 p-3 space-y-2 transition-colors cursor-pointer min-w-0"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#062B59] min-w-0 flex-1">
                          <MarqueeText text={item.label} />
                        </span>
                        <span className="text-[11px] font-semibold text-[#0866D8] shrink-0">ขยายดู</span>
                      </div>
                      <div className="h-36 rounded-xl bg-white border border-slate-200/80 overflow-hidden flex items-center justify-center p-1">
                        <img
                          src={item.doc.dataUrl}
                          alt={item.label}
                          className="max-h-full max-w-full object-contain"
                        />
                      </div>
                      <div className="text-[11px] text-slate-500 min-w-0">
                        <MarqueeText text={item.doc.fileName || 'เอกสารแนบ'} />
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            );
          })()}

          {/* Interactive Signing Box for Borrower */}
          {role === 'borrower' && contract.status === 'pending_borrower' && !borrowerSig && (
            <form
              onSubmit={handleBorrowerSign}
              className="no-print max-w-4xl mx-auto glass-panel rounded-3xl p-5 sm:p-6 space-y-5"
            >
              <div className="flex items-center gap-2.5 text-[#0F2547]">
                <FileCheck2 className="w-5 h-5 text-[#0284C7] shrink-0" />
                <h3 className="text-base font-bold">
                  ขั้นตอนที่ 5–6: ยืนยันความเข้าใจและลงลายมือชื่ออิเล็กทรอนิกส์ (ผู้กู้)
                </h3>
              </div>

              <div className="space-y-3 text-xs text-slate-700">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={checkReadFull}
                    onChange={(e) => setCheckReadFull(e.target.checked)}
                    className="mt-0.5 w-5 h-5 rounded border-slate-300 text-[#0284C7] shrink-0"
                  />
                  <span>
                    ข้าพเจ้าได้อ่านข้อความในสัญญากู้ยืมเงินฉบับเต็ม (ข้อ 1–{contract.additionalTerms ? '7' : '6'}) รวมถึงข้อตกลงความยินยอมข้อมูลส่วนบุคคล (PDPA) และตารางกำหนดชำระครบถ้วนแล้ว
                  </span>
                </label>
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={checkUnderstandTerms}
                    onChange={(e) => setCheckUnderstandTerms(e.target.checked)}
                    className="mt-0.5 w-5 h-5 rounded border-slate-300 text-[#0284C7] shrink-0"
                  />
                  <span>
                    ข้าพเจ้าเข้าใจจำนวนเงินต้น ({formatCurrencyTHB(contract.principalAmount)} บาท) อัตราดอกเบี้ย ({contract.annualInterestRate}% ต่อปี) และวันครบกำหนดชำระทุกประการ
                  </span>
                </label>
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={checkIntentLegal}
                    onChange={(e) => setCheckIntentLegal(e.target.checked)}
                    className="mt-0.5 w-5 h-5 rounded border-slate-300 text-[#0284C7] shrink-0"
                  />
                  <span>
                    ข้าพเจ้าแสดงเจตนาลงลายมือชื่ออิเล็กทรอนิกส์เพื่อผูกพันตามสัญญานี้โดยสมัครใจ และยินยอมให้ระบบบันทึกเวลา หลักฐาน Biometric วิธีพิสูจน์ตัวตน และค่า Document Hash เป็นหลักฐาน
                  </span>
                </label>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  ยืนยันเลขประจำตัวประชาชน 13 หลักอีกครั้งก่อนลงนาม *
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={13}
                  required
                  value={borrowerSignId}
                  onChange={(e) => setBorrowerSignId(normalizeThaiIdInput(e.target.value))}
                  placeholder="กรอกเลขบัตรประชาชน 13 หลัก"
                  className="glass-input sm:!w-80 font-mono tabular-nums"
                />
              </div>

              {/* Mobile Biometric Identity Verification Card (Borrower) */}
              <div className="rounded-2xl border border-[#0866D8]/25 bg-gradient-to-br from-[#F0F7FF] via-white to-[#F8FAFF] p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-start gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-[#0866D8]/10 border border-[#0866D8]/20 flex items-center justify-center shrink-0">
                      <Fingerprint className="w-5 h-5 text-[#0866D8]" />
                    </div>
                    <div>
                      <div className="text-xs sm:text-sm font-bold text-[#0F2547]">
                        ยืนยันตัวตนด้วย Biometric บนโทรศัพท์มือถือ *
                      </div>
                      <div className="text-[11px] text-slate-600">
                        อุปกรณ์ที่ตรวจพบ: {biometricSupport?.platformLabel || 'กำลังตรวจสอบเซ็นเซอร์บนอุปกรณ์...'}
                      </div>
                    </div>
                  </div>
                  {biometricProof?.biometricVerified && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-emerald-100 text-emerald-800 text-xs font-bold shrink-0">
                      <CheckCircle2 className="w-4 h-4" />
                      สแกนยืนยันตัวตนสำเร็จ
                    </span>
                  )}
                </div>

                {biometricProof?.biometricVerified ? (
                  <div className="rounded-xl bg-emerald-50/90 border border-emerald-200 p-3 text-xs text-emerald-950 space-y-1">
                    <div className="font-semibold">
                      ยืนยันตัวตนด้วย: {biometricProof.biometricMethod}
                    </div>
                    <div className="font-mono text-[11px] text-emerald-800">
                      รหัสอ้างอิง Biometric: {biometricProof.biometricCredentialId || '-'} · เวลา:{' '}
                      {formatThaiTimestamp(biometricProof.biometricVerifiedAt)}
                    </div>
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          void handleVerifyBiometric('borrower', contract.borrowerSnapshot.fullName)
                        }
                        disabled={biometricBusy}
                        className="text-[11px] font-semibold text-[#0866D8] hover:underline cursor-pointer"
                      >
                        สแกนยืนยันตัวตนใหม่อีกครั้ง
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      disabled={biometricBusy || (biometricSupport ? !biometricSupport.supported : false)}
                      onClick={() =>
                        void handleVerifyBiometric('borrower', contract.borrowerSnapshot.fullName)
                      }
                      className="inline-flex items-center justify-center gap-2 px-4 min-h-[44px] rounded-xl bg-[#0F2547] hover:bg-[#17396D] text-white text-xs sm:text-sm font-semibold transition-all disabled:opacity-50 cursor-pointer"
                    >
                      <Smartphone className="w-4 h-4 text-[#F2B705]" />
                      {biometricBusy
                        ? 'กำลังเรียกเซ็นเซอร์สแกนนิ้ว / ใบหน้า...'
                        : 'สแกนยืนยันตัวตนด้วย Biometric บนมือถือ (สแกนนิ้ว / Face ID)'}
                    </button>

                    {biometricError && (
                      <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                        {biometricError}
                      </div>
                    )}

                    {((biometricSupport && !biometricSupport.supported) || biometricIframeBlocked) && (
                      <div className="p-3 rounded-xl bg-slate-100 border border-slate-200 space-y-2 text-xs text-slate-700">
                        <div>
                          {biometricIframeBlocked
                            ? 'หน้าต่างพรีวิวที่ฝังอยู่จำกัดการเข้าถึงเซ็นเซอร์ Biometric แนะนำให้เปิดแอปในเบราว์เซอร์หลักของมือถือ (Safari / Chrome)'
                            : biometricSupport?.reason ||
                              'อุปกรณ์หรือเบราว์เซอร์ปัจจุบันยังไม่มีเซ็นเซอร์ Biometric ที่พร้อมใช้งาน'}
                        </div>
                        <label className="flex items-start gap-2.5 cursor-pointer font-medium text-[#0F2547]">
                          <input
                            type="checkbox"
                            checked={allowNonBiometricFallback}
                            onChange={(e) => setAllowNonBiometricFallback(e.target.checked)}
                            className="mt-0.5 w-4 h-4 rounded border-slate-300 text-[#0866D8] shrink-0"
                          />
                          <span>
                            รับทราบว่าอุปกรณ์นี้ไม่สามารถสแกน Biometric ได้ และยืนยันลงนามด้วยบัญชีที่ยืนยันอีเมล + เลขบัตรประชาชน 13 หลักแทน (ระบบจะระบุลงในสัญญาตามจริง)
                          </span>
                        </label>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <SignaturePad
                signerName={contract.borrowerSnapshot.fullName}
                onChange={setSigDataUrl}
              />

              <button
                type="submit"
                disabled={busy}
                className="w-full sm:w-auto px-6 min-h-[48px] glass-btn-primary text-sm font-semibold rounded-2xl transition-all disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'กำลังบันทึกหลักฐานการลงนาม...' : 'ยืนยันเจตนาและลงลายมือชื่อผู้กู้'}
              </button>
            </form>
          )}

          {/* Interactive Signing Box for Lender */}
          {role === 'lender' && contract.status === 'pending_lender' && !lenderSig && (
            <form
              onSubmit={handleLenderSignAndLock}
              className="no-print max-w-4xl mx-auto glass-panel rounded-3xl p-5 sm:p-6 space-y-5"
            >
              <div className="flex items-center gap-2.5 text-[#0F2547]">
                <Lock className="w-5 h-5 text-[#0284C7] shrink-0" />
                <h3 className="text-base font-bold">
                  ขั้นตอนที่ 7–8: ผู้ให้กู้ลงลายมือชื่ออิเล็กทรอนิกส์และล็อกเอกสาร v{contract.version}.0
                </h3>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                ผู้กู้ได้ยืนยันตัวตนและลงลายมือชื่ออิเล็กทรอนิกส์แล้ว เมื่อท่านยืนยันด้วย Biometric บนอุปกรณ์และลงนามในขั้นตอนนี้ ระบบจะบันทึกหลักฐาน Biometric พร้อมล็อกเอกสารสัญญาฉบับสมบูรณ์และสร้างค่า Document Hash
              </p>

              {contract.lenderSnapshot.nationalIdHash && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    ยืนยันเลขประจำตัวประชาชน 13 หลักของผู้ให้กู้ก่อนลงนาม *
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={13}
                    required
                    value={lenderSignId}
                    onChange={(e) => setLenderSignId(normalizeThaiIdInput(e.target.value))}
                    placeholder="กรอกเลขบัตรประชาชน 13 หลัก"
                    className="glass-input sm:!w-80 font-mono tabular-nums"
                  />
                </div>
              )}

              {/* Mobile Biometric Identity Verification Card (Lender) */}
              <div className="rounded-2xl border border-[#0866D8]/25 bg-gradient-to-br from-[#F0F7FF] via-white to-[#F8FAFF] p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-start gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-[#0866D8]/10 border border-[#0866D8]/20 flex items-center justify-center shrink-0">
                      <Fingerprint className="w-5 h-5 text-[#0866D8]" />
                    </div>
                    <div>
                      <div className="text-xs sm:text-sm font-bold text-[#0F2547]">
                        ยืนยันตัวตนผู้ให้กู้ด้วย Biometric บนโทรศัพท์มือถือ *
                      </div>
                      <div className="text-[11px] text-slate-600">
                        อุปกรณ์ที่ตรวจพบ: {biometricSupport?.platformLabel || 'กำลังตรวจสอบเซ็นเซอร์บนอุปกรณ์...'}
                      </div>
                    </div>
                  </div>
                  {biometricProof?.biometricVerified && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-emerald-100 text-emerald-800 text-xs font-bold shrink-0">
                      <CheckCircle2 className="w-4 h-4" />
                      สแกนยืนยันตัวตนสำเร็จ
                    </span>
                  )}
                </div>

                {biometricProof?.biometricVerified ? (
                  <div className="rounded-xl bg-emerald-50/90 border border-emerald-200 p-3 text-xs text-emerald-950 space-y-1">
                    <div className="font-semibold">
                      ยืนยันตัวตนด้วย: {biometricProof.biometricMethod}
                    </div>
                    <div className="font-mono text-[11px] text-emerald-800">
                      รหัสอ้างอิง Biometric: {biometricProof.biometricCredentialId || '-'} · เวลา:{' '}
                      {formatThaiTimestamp(biometricProof.biometricVerifiedAt)}
                    </div>
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          void handleVerifyBiometric('lender', contract.lenderSnapshot.fullName)
                        }
                        disabled={biometricBusy}
                        className="text-[11px] font-semibold text-[#0866D8] hover:underline cursor-pointer"
                      >
                        สแกนยืนยันตัวตนใหม่อีกครั้ง
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      disabled={biometricBusy || (biometricSupport ? !biometricSupport.supported : false)}
                      onClick={() =>
                        void handleVerifyBiometric('lender', contract.lenderSnapshot.fullName)
                      }
                      className="inline-flex items-center justify-center gap-2 px-4 min-h-[44px] rounded-xl bg-[#0F2547] hover:bg-[#17396D] text-white text-xs sm:text-sm font-semibold transition-all disabled:opacity-50 cursor-pointer"
                    >
                      <Smartphone className="w-4 h-4 text-[#F2B705]" />
                      {biometricBusy
                        ? 'กำลังเรียกเซ็นเซอร์สแกนนิ้ว / ใบหน้า...'
                        : 'สแกนยืนยันตัวตนด้วย Biometric บนมือถือ (สแกนนิ้ว / Face ID)'}
                    </button>

                    {biometricError && (
                      <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                        {biometricError}
                      </div>
                    )}

                    {((biometricSupport && !biometricSupport.supported) || biometricIframeBlocked) && (
                      <div className="p-3 rounded-xl bg-slate-100 border border-slate-200 space-y-2 text-xs text-slate-700">
                        <div>
                          {biometricIframeBlocked
                            ? 'หน้าต่างพรีวิวที่ฝังอยู่จำกัดการเข้าถึงเซ็นเซอร์ Biometric แนะนำให้เปิดแอปในเบราว์เซอร์หลักของมือถือ (Safari / Chrome)'
                            : biometricSupport?.reason ||
                              'อุปกรณ์หรือเบราว์เซอร์ปัจจุบันยังไม่มีเซ็นเซอร์ Biometric ที่พร้อมใช้งาน'}
                        </div>
                        <label className="flex items-start gap-2.5 cursor-pointer font-medium text-[#0F2547]">
                          <input
                            type="checkbox"
                            checked={allowNonBiometricFallback}
                            onChange={(e) => setAllowNonBiometricFallback(e.target.checked)}
                            className="mt-0.5 w-4 h-4 rounded border-slate-300 text-[#0866D8] shrink-0"
                          />
                          <span>
                            รับทราบว่าอุปกรณ์นี้ไม่สามารถสแกน Biometric ได้ และยืนยันลงนามด้วยบัญชีผู้ให้กู้แทน (ระบบจะระบุลงในสัญญาตามจริง)
                          </span>
                        </label>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <SignaturePad
                signerName={contract.lenderSnapshot.fullName}
                onChange={setSigDataUrl}
              />

              <button
                type="submit"
                disabled={busy}
                className="w-full sm:w-auto px-6 min-h-[48px] glass-btn-navy text-sm font-semibold rounded-2xl transition-all disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'กำลังล็อกเอกสารสัญญา...' : 'ลงลายมือชื่อผู้ให้กู้และล็อกสัญญาสมบูรณ์'}
              </button>
            </form>
          )}

          {/* Disbursement Status & Lender Transfer Confirmation Panel */}
          {contract.status !== 'draft' && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="no-print max-w-4xl mx-auto glass-panel rounded-3xl p-4 sm:p-6 space-y-4"
            >
              {/* Clean Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3.5 border-b border-slate-200/70">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#062B59] to-[#0866D8] text-white flex items-center justify-center shrink-0 shadow-xs">
                    <Landmark className="w-5 h-5 text-[#E8B94F]" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm sm:text-base font-extrabold text-[#062B59] leading-snug">
                      สถานะการโอนเงินกู้ให้ผู้กู้
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      ตรวจสอบบัญชีรับเงินและบันทึกหลักฐานการส่งมอบเงินกู้
                    </p>
                  </div>
                </div>

                <div
                  className={`inline-flex items-center gap-1.5 text-xs font-bold whitespace-nowrap shrink-0 ${
                    contract.disbursementStatus === 'transferred'
                      ? 'text-emerald-700'
                      : contract.status === 'active'
                        ? 'text-amber-700'
                        : 'text-slate-600'
                  }`}
                >
                  {contract.disbursementStatus === 'transferred' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <Clock className="w-4 h-4 shrink-0" />
                  )}
                  <span>
                    {contract.disbursementStatus === 'transferred'
                      ? DISBURSEMENT_TRANSFER_LABELS.transferred
                      : contract.status === 'active'
                        ? DISBURSEMENT_TRANSFER_LABELS.awaiting_transfer
                        : DISBURSEMENT_TRANSFER_LABELS.not_ready}
                  </span>
                </div>
              </div>

              {/* Principal & Borrower Receiving Account Bento Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div className="p-3.5 rounded-2xl bg-gradient-to-br from-[#EAF4FF] via-[#F5F9FF] to-white border border-[#0866D8]/25 sanya-balance-sheen flex items-center justify-between gap-3">
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-[11px] font-bold text-slate-500">จำนวนเงินกู้ตามสัญญา</div>
                    <div className="text-base sm:text-lg font-extrabold font-mono tabular-nums text-[#062B59]">
                      {formatCurrencyTHB(contract.principalAmount)} ฿
                    </div>
                  </div>
                  <div className="w-9 h-9 rounded-xl bg-white/90 border border-[#0866D8]/20 text-[#0866D8] flex items-center justify-center shrink-0">
                    <Banknote className="w-4 h-4" />
                  </div>
                </div>

                {contract.borrowerReceivingAccount && (
                  <div className="p-3.5 rounded-2xl bg-white/85 border border-slate-200/80 shadow-xs flex items-center justify-between gap-2.5 min-w-0">
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-[11px] font-bold text-slate-500">
                        บัญชีรับเงินของผู้กู้
                      </div>
                      <div className="font-mono text-xs font-bold text-[#062B59] break-words leading-snug">
                        {contract.borrowerReceivingAccount}
                      </div>
                    </div>
                    <motion.button
                      whileTap={{ scale: 0.94 }}
                      type="button"
                      onClick={() => {
                        const raw = contract.borrowerReceivingAccount || '';
                        const digitsMatch = raw.match(/\d{6,20}/);
                        const copyTarget = digitsMatch ? digitsMatch[0] : raw;
                        void navigator.clipboard.writeText(copyTarget).then(() => {
                          setCopiedDisbursementAcc(true);
                          window.setTimeout(() => setCopiedDisbursementAcc(false), 2000);
                        });
                      }}
                      className={`inline-flex items-center gap-1 px-2.5 min-h-[36px] rounded-xl text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        copiedDisbursementAcc
                          ? 'bg-emerald-600 text-white'
                          : 'bg-[#EAF4FF] hover:bg-sky-100 text-[#0866D8] border border-[#0866D8]/20'
                      }`}
                    >
                      {copiedDisbursementAcc ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>คัดลอกแล้ว</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>คัดลอกเลขบัญชี</span>
                        </>
                      )}
                    </motion.button>
                  </div>
                )}
              </div>

              {contract.disbursementStatus === 'transferred' ? (
                <motion.div
                  initial={{ opacity: 0, scale: 0.985 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                  className="p-4 rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50/90 to-white space-y-3 text-xs text-emerald-950"
                >
                  <div className="flex items-center gap-2 font-extrabold text-sm text-emerald-800">
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                    <span>
                      โอนเงินกู้จำนวน {formatCurrencyTHB(contract.principalAmount)} บาท เรียบร้อยแล้ว
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono text-emerald-900">
                    <div className="p-2.5 rounded-xl bg-white/80 border border-emerald-100">
                      <div className="text-[10px] font-sans text-emerald-700/80">วัน-เวลาที่โอน</div>
                      <div className="font-bold mt-0.5">
                        {contract.disbursementTransferredAt || formatThaiDate(contract.disbursementDate)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white/80 border border-emerald-100">
                      <div className="text-[10px] font-sans text-emerald-700/80">ช่องทางการโอน</div>
                      <div className="font-bold mt-0.5">
                        {DISBURSEMENT_METHOD_LABELS[contract.disbursementMethod]}
                      </div>
                    </div>
                    {contract.disbursementReferenceNo && (
                      <div className="p-2.5 rounded-xl bg-white/80 border border-emerald-100">
                        <div className="text-[10px] font-sans text-emerald-700/80">เลขอ้างอิงการโอน</div>
                        <div className="font-bold mt-0.5 break-all">{contract.disbursementReferenceNo}</div>
                      </div>
                    )}
                    {contract.disbursementNote && (
                      <div className="p-2.5 rounded-xl bg-white/80 border border-emerald-100">
                        <div className="text-[10px] font-sans text-emerald-700/80">หมายเหตุ</div>
                        <div className="font-sans font-semibold mt-0.5">{contract.disbursementNote}</div>
                      </div>
                    )}
                  </div>
                  {contract.disbursementSlipDataUrl && (
                    <motion.button
                      whileTap={{ scale: 0.97 }}
                      type="button"
                      onClick={() => {
                        setPreviewTitle('หลักฐานการโอนเงินกู้');
                        setPreviewSlip(contract.disbursementSlipDataUrl || null);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 min-h-[40px] bg-white hover:bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl font-bold cursor-pointer shadow-xs"
                    >
                      <FileImage className="w-4 h-4 text-emerald-700" />
                      <span>ดูสลิปการโอนเงินจากผู้ให้กู้</span>
                    </motion.button>
                  )}
                </motion.div>
              ) : role === 'lender' && contract.status === 'active' ? (
                <form onSubmit={handleConfirmDisbursement} className="space-y-4">
                  <div className="p-3 rounded-2xl bg-[#F4F8FD] border border-[#0866D8]/15 text-xs text-slate-600 leading-relaxed flex items-start gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#0866D8] shrink-0 mt-0.5" />
                    <span>
                      คู่สัญญาลงนามครบสมบูรณ์แล้ว เมื่อท่านโอนเงินให้ผู้กู้เรียบร้อย กรุณากรอกรายละเอียดด้านล่างเพื่อส่งแจ้งเตือนยืนยันไปยังผู้กู้ทันที
                    </span>
                  </div>

                  {/* Method + Side-by-Side Date & Time */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div className="col-span-2 sm:col-span-1">
                      <label className="block text-xs font-bold text-[#062B59] mb-1.5">
                        ช่องทางที่โอน *
                      </label>
                      <select
                        value={transferMethod}
                        onChange={(e) => setTransferMethod(e.target.value as DisbursementMethod)}
                        className="glass-input text-xs font-semibold text-[#062B59]"
                      >
                        {Object.entries(DISBURSEMENT_METHOD_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-span-1">
                      <label className="block text-xs font-bold text-[#062B59] mb-1.5">
                        วันที่โอนเงิน *
                      </label>
                      <input
                        type="date"
                        required
                        value={transferDate}
                        onChange={(e) => setTransferDate(e.target.value)}
                        className="glass-input font-mono text-xs"
                      />
                    </div>
                    <div className="col-span-1">
                      <label className="block text-xs font-bold text-[#062B59] mb-1.5">
                        เวลาที่โอน *
                      </label>
                      <input
                        type="time"
                        required
                        value={transferTime}
                        onChange={(e) => setTransferTime(e.target.value)}
                        className="glass-input font-mono text-xs"
                      />
                    </div>
                  </div>

                  {/* Reference + Note */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-[#062B59] mb-1.5">
                        เลขอ้างอิงสลิป / รายการโอน
                      </label>
                      <input
                        type="text"
                        value={transferRef}
                        onChange={(e) => setTransferRef(e.target.value)}
                        placeholder="เช่น Ref 20261216XXXX"
                        className="glass-input font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#062B59] mb-1.5">
                        หมายเหตุถึงผู้กู้ (ถ้ามี)
                      </label>
                      <input
                        type="text"
                        value={transferNote}
                        onChange={(e) => setTransferNote(e.target.value)}
                        placeholder="เช่น โอนเข้าบัญชีที่ระบุเรียบร้อยแล้ว"
                        className="glass-input text-xs"
                      />
                    </div>
                  </div>

                  {/* Custom Styled Slip Upload Dropzone */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-[#062B59]">
                      แนบสลิปการโอนเงิน (ถ้ามี)
                    </label>

                    {!transferSlipDataUrl ? (
                      <label className="flex items-center gap-3 p-3.5 rounded-2xl border border-dashed border-slate-300 hover:border-[#0866D8] bg-[#F5F8FC]/90 hover:bg-[#EAF4FF]/60 transition-colors cursor-pointer">
                        <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-[#0866D8] shrink-0 shadow-2xs">
                          <FileImage className="w-5 h-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-[#062B59]">
                            แตะเพื่อเลือกรูปสลิปการโอนเงิน
                          </div>
                          <div className="text-[11px] text-slate-500">
                            รองรับไฟล์ JPG, PNG, WebP (ระบบบีบอัดอัตโนมัติ)
                          </div>
                        </div>
                        <span className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-[11px] font-bold text-[#0866D8] whitespace-nowrap shrink-0">
                          เลือกไฟล์
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleTransferSlipUpload}
                          className="hidden"
                        />
                      </label>
                    ) : (
                      <div className="flex items-center gap-3 p-3 rounded-2xl border border-emerald-200 bg-emerald-50/60">
                        <button
                          type="button"
                          onClick={() => {
                            setPreviewTitle('ตัวอย่างสลิปการโอนเงินกู้');
                            setPreviewSlip(transferSlipDataUrl);
                          }}
                          className="shrink-0 cursor-pointer"
                        >
                          <img
                            src={transferSlipDataUrl}
                            alt="ตัวอย่างสลิปโอนเงิน"
                            className="w-14 h-14 rounded-xl object-cover border border-emerald-200 bg-white"
                          />
                        </button>
                        <div className="min-w-0 flex-1 text-xs">
                          <div className="font-bold text-emerald-800 flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>แนบภาพสลิปเรียบร้อยแล้ว</span>
                          </div>
                          <div className="text-[11px] text-slate-600 mt-0.5">
                            แตะที่รูปเพื่อดูตัวอย่างขนาดเต็ม
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <label className="px-2.5 min-h-[34px] rounded-xl bg-white border border-slate-200 text-[11px] font-bold text-[#062B59] inline-flex items-center cursor-pointer">
                            เปลี่ยนรูป
                            <input
                              type="file"
                              accept="image/*"
                              onChange={handleTransferSlipUpload}
                              className="hidden"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => setTransferSlipDataUrl('')}
                            className="px-2.5 min-h-[34px] rounded-xl bg-red-50 hover:bg-red-100 text-[11px] font-bold text-red-700 cursor-pointer"
                          >
                            ลบ
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  <motion.button
                    whileTap={{ scale: 0.985 }}
                    type="submit"
                    disabled={busy}
                    className="w-full min-h-[48px] px-6 royal-btn text-xs sm:text-sm font-extrabold rounded-2xl inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                  >
                    <Send className="w-4 h-4 text-[#E8B94F] shrink-0" />
                    <span>
                      {busy ? 'กำลังบันทึก...' : 'ยืนยันโอนเงินเรียบร้อยแล้ว (แจ้งเตือนผู้กู้)'}
                    </span>
                  </motion.button>
                </form>
              ) : (
                <div className="p-4 glass-inset rounded-2xl text-xs text-slate-700 leading-relaxed flex items-start gap-2.5">
                  <Clock className="w-4 h-4 text-[#0866D8] shrink-0 mt-0.5" />
                  <span>
                    {contract.status === 'pending_borrower'
                      ? 'ขั้นตอนถัดไป: ผู้กู้กรุณาตรวจสอบรายละเอียดสัญญาและลงลายมือชื่ออิเล็กทรอนิกส์ด้านบน'
                      : contract.status === 'pending_lender'
                        ? role === 'borrower'
                          ? 'ท่านลงลายมือชื่อเรียบร้อยแล้ว ขณะนี้อยู่ระหว่างรอผู้ให้กู้ลงนามล็อกสัญญาและดำเนินการโอนเงินให้ท่าน'
                          : 'ผู้กู้ลงนามแล้ว กรุณาลงนามล็อกสัญญาด้านบน จากนั้นระบบจะเปิดให้ยืนยันการโอนเงิน'
                        : 'ลงนามครบสมบูรณ์แล้ว กำลังรอผู้ให้กู้โอนเงินจำนวน ' +
                          formatCurrencyTHB(contract.principalAmount) +
                          ' บาท และแจ้งยืนยันสถานะในระบบ'}
                  </span>
                </div>
              )}
            </motion.div>
          )}
        </motion.div>
      )}

      {/* TAB 2: PAYMENTS & INSTALLMENTS */}
      {activeTab === 'payments' && (
        <motion.div
          key="tab-payments"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="space-y-5"
        >
          {/* Verified Balance Summary */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="glass-card sanya-card-interactive rounded-2xl p-4">
              <div className="text-xs text-slate-500">ยอดเงินต้นและดอกเบี้ยรวม</div>
              <div className="text-base sm:text-lg font-bold font-mono tabular-nums text-[#0F2547] mt-1">
                {formatCurrencyTHB(contract.totalRepayable)} ฿
              </div>
            </div>
            <div className="glass-card sanya-card-interactive rounded-2xl p-4">
              <div className="text-xs text-slate-500">ชำระแล้ว (ยืนยันสลิปแล้ว)</div>
              <div className="text-base sm:text-lg font-bold font-mono tabular-nums text-emerald-700 mt-1">
                {formatCurrencyTHB(contract.verifiedPaidTotal)} ฿
              </div>
            </div>
            <div className="glass-card sanya-card-interactive sanya-balance-sheen rounded-2xl p-4">
              <div className="text-xs text-slate-500">ยอดคงเหลือรวมค่าติดตาม</div>
              <div className="text-base sm:text-lg font-bold font-mono tabular-nums text-[#0284C7] mt-1">
                {formatCurrencyTHB(verifiedRemainingWithFees)} ฿
              </div>
              {collectionFees && collectionFees.totalCollectionFee > 0 && (
                <div className="text-[11px] font-semibold text-red-700 mt-0.5 tabular-nums">
                  รวมค่าติดตามทวงถาม +{formatCurrencyTHB(collectionFees.totalCollectionFee)} ฿
                </div>
              )}
            </div>
            <div className="glass-card rounded-2xl p-4">
              <div className="text-xs text-slate-500">รายการรอผู้ให้กู้ตรวจสอบ</div>
              <div className="text-base sm:text-lg font-bold font-mono tabular-nums text-amber-700 mt-1">
                {payments.filter((p) => p.status === 'pending_verification').length} รายการ
              </div>
            </div>
          </div>

          {/* Collection Fees & Overdue Default Status Panel */}
          {contract.status === 'active' && collectionFees && (
            <div
              className={`rounded-3xl p-4 sm:p-5 border space-y-3 ${
                collectionFees.isIntentionalDefault || collectionFees.overdueOver7DaysCount > 0
                  ? 'bg-red-50/90 border-red-200'
                  : collectionFees.totalCollectionFee > 0
                    ? 'bg-amber-50/90 border-amber-200'
                    : 'glass-panel border-slate-200/70'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      collectionFees.totalCollectionFee > 0
                        ? 'bg-red-100 text-red-700'
                        : 'glass-inset text-[#0284C7]'
                    }`}
                  >
                    {collectionFees.totalCollectionFee > 0 ? (
                      <AlertTriangle className="w-4 h-4" />
                    ) : (
                      <MapPin className="w-4 h-4" />
                    )}
                  </div>
                  <div className="space-y-0.5">
                    <h3 className="text-sm font-bold text-[#0F2547]">
                      ค่าติดตามทวงถามและสถานะการค้างชำระ
                    </h3>
                    <p className="text-xs text-slate-700">
                      ค้าง 1 งวด = 50 ฿ · ค้าง 2+ งวด = 100 ฿ · ลงพื้นที่ติดตาม = 400 ฿/ครั้ง
                    </p>
                  </div>
                </div>
                <div className="text-left sm:text-right">
                  <div className="text-[11px] text-slate-600">ค่าติดตามทวงถามสะสม</div>
                  <div
                    className={`text-lg font-extrabold font-mono tabular-nums ${
                      collectionFees.totalCollectionFee > 0 ? 'text-red-700' : 'text-[#0F2547]'
                    }`}
                  >
                    {formatCurrencyTHB(collectionFees.totalCollectionFee)} ฿
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <div className="p-3 rounded-2xl bg-white/85 border border-slate-200/70">
                  <div className="text-slate-500">ค่าติดตามค้างชำระ ({collectionFees.overdueInstallmentCount} งวด)</div>
                  <div className="font-bold font-mono tabular-nums text-[#0F2547] mt-0.5">
                    {formatCurrencyTHB(collectionFees.baseCollectionFee)} ฿
                  </div>
                </div>
                <div className="p-3 rounded-2xl bg-white/85 border border-slate-200/70 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-slate-500">ค่าลงพื้นที่ ({collectionFees.fieldVisitCount} ครั้ง × 400 ฿)</div>
                    <div className="font-bold font-mono tabular-nums text-[#0F2547] mt-0.5">
                      {formatCurrencyTHB(collectionFees.fieldVisitFee)} ฿
                    </div>
                  </div>
                  {role === 'lender' && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busy || collectionFees.fieldVisitCount <= 0}
                        onClick={() => void handleUpdateFieldVisit(-1)}
                        title="ลดจำนวนครั้งลงพื้นที่"
                        aria-label="ลดจำนวนครั้งลงพื้นที่"
                        className="w-8 h-8 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 flex items-center justify-center cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5 text-slate-700" />
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleUpdateFieldVisit(1)}
                        title="บันทึกการลงพื้นที่ +1 ครั้ง (400 ฿)"
                        aria-label="บันทึกการลงพื้นที่ +1 ครั้ง"
                        className="px-2.5 h-8 rounded-xl bg-[#062B59] hover:bg-[#083874] disabled:opacity-50 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>ลงพื้นที่</span>
                      </button>
                    </div>
                  )}
                </div>
                <div className="p-3 rounded-2xl bg-white/85 border border-slate-200/70">
                  <div className="text-slate-500">ค้างชำระนานสุด</div>
                  <div
                    className={`font-bold font-mono tabular-nums mt-0.5 ${
                      collectionFees.maxOverdueDays > OVERDUE_ALERT_THRESHOLD_DAYS
                        ? 'text-red-700'
                        : 'text-[#0F2547]'
                    }`}
                  >
                    {collectionFees.maxOverdueDays > 0 ? `${collectionFees.maxOverdueDays} วัน` : 'ไม่มียอดค้าง'}
                  </div>
                </div>
              </div>

              {collectionFees.overdueOver7DaysCount > 0 && (
                <div className="p-3 rounded-2xl bg-red-100/90 border border-red-300 text-xs text-red-900 leading-relaxed">
                  <strong>แจ้งเตือนค้างชำระเกิน {OVERDUE_ALERT_THRESHOLD_DAYS} วัน:</strong> มีงวดที่เกินกำหนดมากกว่า{' '}
                  {OVERDUE_ALERT_THRESHOLD_DAYS} วัน จำนวน {collectionFees.overdueOver7DaysCount} งวด ระบบได้ส่งการแจ้งเตือนทั้งฝั่งผู้กู้และผู้ให้กู้ พร้อมบันทึกเข้าระบบตรวจสอบแล้ว
                </div>
              )}

              {collectionFees.isIntentionalDefault && (
                <div className="p-3 rounded-2xl bg-red-950 text-white text-xs leading-relaxed">
                  <strong>เข้าเงื่อนไขเจตนาผิดนัดชำระ (เกิน 2 เดือน หรือ ≥ 2 งวดติดต่อกัน):</strong>{' '}
                  ผู้ให้กู้สามารถใช้สิทธิตามข้อ 4 ของสัญญาในการแจ้งความดำเนินคดี ฟ้องร้องต่อศาล และขอหมายบังคับคดียึดทรัพย์สินได้ตามกฎหมาย
                </div>
              )}
            </div>
          )}

          {/* Reducing-Balance Early Payoff Calculator */}
          {contract.status === 'active' && earlyPayoffSummary && (
            <div className="glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200/60">
                <div className="flex items-start gap-2.5">
                  <div className="w-9 h-9 rounded-xl glass-inset flex items-center justify-center shrink-0">
                    <Calculator className="w-4 h-4 text-[#0284C7]" />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-[#0F2547]">
                      คำนวณยอดปิดบัญชีก่อนกำหนด (ลดต้นลดดอก)
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      คำนวณเฉพาะเงินต้นคงเหลือ + ดอกเบี้ยตามจำนวนวันใช้งานจริง (+ ค่าติดตามทวงถามหากมี) ไม่มีค่าปรับปิดบัญชี
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <label className="text-xs text-slate-600 whitespace-nowrap">วันที่ต้องการปิดบัญชี:</label>
                  <input
                    type="date"
                    value={earlyPayoffDate}
                    onChange={(e) => setEarlyPayoffDate(e.target.value)}
                    className="glass-input !w-auto font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
                <div className="p-3.5 glass-inset rounded-2xl">
                  <div className="text-slate-500">เงินต้นคงเหลือ</div>
                  <div className="text-base font-bold font-mono tabular-nums text-[#0F2547] mt-0.5">
                    {formatCurrencyTHB(earlyPayoffSummary.remainingPrincipal)} ฿
                  </div>
                </div>
                <div className="p-3.5 glass-inset rounded-2xl">
                  <div className="text-slate-500">
                    ดอกเบี้ยถึงวันที่เลือก ({earlyPayoffSummary.elapsedDays} วัน)
                  </div>
                  <div className="text-base font-bold font-mono tabular-nums text-[#0F2547] mt-0.5">
                    {formatCurrencyTHB(earlyPayoffSummary.accruedInterest)} ฿
                  </div>
                </div>
                <div className="p-3.5 glass-inset rounded-2xl">
                  <div className="text-slate-500">ค่าติดตามทวงถาม</div>
                  <div
                    className={`text-base font-bold font-mono tabular-nums mt-0.5 ${
                      earlyPayoffSummary.collectionFee > 0 ? 'text-red-700' : 'text-[#0F2547]'
                    }`}
                  >
                    {formatCurrencyTHB(earlyPayoffSummary.collectionFee)} ฿
                  </div>
                </div>
                <div className="p-3.5 rounded-2xl bg-gradient-to-br from-sky-50/90 to-white/80 border border-sky-200/80">
                  <div className="text-sky-900 font-semibold">ยอดปิดบัญชีสุทธิ</div>
                  <div className="text-base font-bold font-mono tabular-nums text-[#0284C7] mt-0.5">
                    {formatCurrencyTHB(earlyPayoffSummary.earlyPayoffTotal)} ฿
                  </div>
                </div>
                <div className="p-3.5 rounded-2xl bg-emerald-50/80 border border-emerald-200/80">
                  <div className="text-emerald-900 font-semibold">ประหยัดดอกเบี้ยได้</div>
                  <div className="text-base font-bold font-mono tabular-nums text-emerald-700 mt-0.5">
                    {formatCurrencyTHB(earlyPayoffSummary.interestSaved)} ฿
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-slate-600">
                <span>
                  นับดอกเบี้ยตั้งแต่วันที่ {formatThaiDate(earlyPayoffSummary.interestStartDate)} ถึง{' '}
                  {formatThaiDate(earlyPayoffSummary.payoffDate)} (ยอดผ่อนตามตารางที่เหลือรวมค่าติดตาม{' '}
                  {formatCurrencyTHB(earlyPayoffSummary.scheduledRemainingTotal)} ฿)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const nextUnpaid = installments.find((i) => i.status !== 'paid');
                    if (nextUnpaid) setSelectedInstallmentId(nextUnpaid.id);
                    setPayAmount(String(earlyPayoffSummary.earlyPayoffTotal));
                    setPayDate(earlyPayoffDate);
                    setActionSuccess(
                      `กรอกยอดปิดบัญชีก่อนกำหนด (${formatCurrencyTHB(earlyPayoffSummary.earlyPayoffTotal)} บาท) ลงในแบบฟอร์มชำระเงินด้านล่างแล้ว`
                    );
                  }}
                  className="px-3.5 min-h-[38px] glass-btn-ghost text-[#0284C7] font-semibold rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
                >
                  ใช้ยอดปิดบัญชีนี้ในฟอร์มชำระ
                </button>
              </div>
            </div>
          )}

          {/* Installments Table */}
          <div className="glass-panel rounded-3xl p-4 sm:p-6">
            <h3 className="text-base font-bold text-[#0F2547] mb-4">ตารางกำหนดชำระเงินแต่ละงวด</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs min-w-[620px]">
                <thead>
                  <tr className="border-b border-slate-200/70 text-slate-500">
                    <th className="py-2.5 px-3 text-left font-medium">งวดที่</th>
                    <th className="py-2.5 px-3 text-left font-medium">วันครบกำหนด</th>
                    <th className="py-2.5 px-3 text-right font-medium">เงินต้น</th>
                    <th className="py-2.5 px-3 text-right font-medium">ดอกเบี้ย</th>
                    <th className="py-2.5 px-3 text-right font-medium">ยอดต้องชำระ</th>
                    <th className="py-2.5 px-3 text-right font-medium">เงินต้นคงเหลือ</th>
                    <th className="py-2.5 px-3 text-right font-medium">ยืนยันชำระแล้ว</th>
                    <th className="py-2.5 px-3 text-left font-medium">สถานะ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/50">
                  {installmentsWithRemaining.map((inst) => {
                    const isOverdue =
                      inst.status !== 'paid' &&
                      inst.status !== 'pending_verification' &&
                      (inst.status === 'overdue' ||
                        inst.dueDate < new Date().toISOString().slice(0, 10));
                    const overdueDays = isOverdue ? getOverdueDays(inst.dueDate) : 0;
                    return (
                      <tr key={inst.id} className="hover:bg-white/45">
                        <td className="py-2.5 px-3 font-mono">{inst.installmentNumber}</td>
                        <td className="py-2.5 px-3 font-mono">{formatThaiDate(inst.dueDate)}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {formatCurrencyTHB(inst.principalDue)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {formatCurrencyTHB(inst.interestDue)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums">
                          {formatCurrencyTHB(inst.totalDue)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                          {formatCurrencyTHB(inst.remainingPrincipalAfter)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700">
                          {formatCurrencyTHB(inst.paidAmount || 0)}
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`text-xs font-semibold ${
                              inst.status === 'paid'
                                ? 'text-emerald-700'
                                : inst.status === 'pending_verification'
                                  ? 'text-amber-700'
                                  : isOverdue
                                    ? 'text-red-700'
                                    : 'text-slate-600'
                            }`}
                          >
                            {isOverdue
                              ? overdueDays > 0
                                ? `เกินกำหนด ${overdueDays} วัน${
                                    overdueDays > OVERDUE_ALERT_THRESHOLD_DAYS ? ' (แจ้งเตือนแล้ว)' : ''
                                  }`
                                : 'เกินกำหนดชำระ'
                              : INSTALLMENT_STATUS_LABELS[inst.status]}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Submit Payment Form */}
          {contract.status === 'active' && (
            <form
              onSubmit={handlePaymentSubmit}
              className="glass-panel rounded-3xl p-5 sm:p-6 space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-slate-200/60">
                <div className="flex items-center gap-2 text-[#0F2547]">
                  <Upload className="w-4 h-4 text-[#0284C7]" />
                  <h3 className="text-base font-bold">
                    บันทึกการชำระเงินและแนบสลิปโอนเงิน
                  </h3>
                </div>
                {role === 'borrower' && (
                  <button
                    type="button"
                    onClick={() => setPaymentChannelsOpen(true)}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 min-h-[38px] rounded-xl bg-[#062B59] hover:bg-[#093A77] text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <QrCode className="w-3.5 h-3.5 text-[#E8B94F]" />
                    <span>ช่องทางโอน &amp; QR Code ผู้ให้กู้</span>
                  </button>
                )}
              </div>
              <p className="text-xs text-slate-600">
                หมายเหตุ: ระบบจะยังไม่ตัดยอดหนี้คงเหลือจนกว่าผู้ให้กู้จะตรวจสอบหลักฐานสลิปและกดยืนยันรับชำระ
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    เลือกงวดที่ชำระ *
                  </label>
                  <select
                    value={selectedInstallmentId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setSelectedInstallmentId(id);
                      const found = installments.find((i) => i.id === id);
                      if (found) {
                        setPayAmount(String(round2(found.totalDue - (found.paidAmount || 0))));
                      }
                    }}
                    className="glass-input"
                  >
                    {installments
                      .filter((i) => i.status !== 'paid')
                      .map((i) => (
                        <option key={i.id} value={i.id}>
                          งวดที่ {i.installmentNumber} ({formatThaiDate(i.dueDate)}) —{' '}
                          {formatCurrencyTHB(i.totalDue - (i.paidAmount || 0))} ฿
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    ยอดที่โอนชำระ (บาท) *
                  </label>
                  <input
                    type="number"
                    min={1}
                    step="0.01"
                    required
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="glass-input font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    วันที่ชำระเงิน *
                  </label>
                  <input
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="glass-input font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    ช่องทางชำระ *
                  </label>
                  <select
                    value={payMethod}
                    onChange={(e) =>
                      setPayMethod(e.target.value as LoanPayment['paymentMethod'])
                    }
                    className="glass-input"
                  >
                    <option value="bank_transfer">โอนเงินผ่านธนาคาร</option>
                    <option value="promptpay">พร้อมเพย์ (PromptPay)</option>
                    <option value="cash">เงินสด</option>
                    <option value="other">อื่นๆ</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    เลขอ้างอิงสลิป (ถ้ามี)
                  </label>
                  <input
                    type="text"
                    value={payRef}
                    onChange={(e) => setPayRef(e.target.value)}
                    placeholder="เช่น Ref 20261215XXXX"
                    className="glass-input font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    แนบภาพสลิปการโอนเงิน (JPG / PNG)
                  </label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleSlipUpload}
                    className="w-full text-xs text-slate-600 file:mr-3 file:min-h-[40px] file:px-3.5 file:rounded-xl file:border file:border-white/85 file:text-xs file:font-semibold file:bg-white/80 file:text-[#0F2547] hover:file:bg-white cursor-pointer"
                  />
                  {slipDataUrl && (
                    <p className="text-[11px] text-emerald-700 mt-1.5 font-medium">
                      แนบสลิปและสร้างค่าแฮชหลักฐานเรียบร้อยแล้ว
                    </p>
                  )}
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full sm:w-auto px-5 min-h-[46px] glass-btn-primary text-xs sm:text-sm font-semibold rounded-2xl transition-all disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'กำลังส่งหลักฐาน...' : 'ส่งหลักฐานการชำระเงินเพื่อรอตรวจสอบ'}
              </button>
            </form>
          )}

          {/* Payment History & Lender Verification Queue */}
          <div className="glass-panel rounded-3xl p-4 sm:p-6 space-y-4">
            <h3 className="text-base font-bold text-[#0F2547]">
              ประวัติการแจ้งชำระและตรวจสอบหลักฐาน
            </h3>

            {payments.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                ยังไม่มีประวัติการส่งหลักฐานชำระเงินในสัญญานี้
              </p>
            ) : (
              <div className="space-y-3">
                {payments.map((p) => (
                  <div
                    key={p.id}
                    className="p-4 glass-inset rounded-2xl flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-semibold text-[#0F2547]">
                          งวดที่ {p.installmentNumber}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono font-bold text-[#0F2547] tabular-nums">
                          {formatCurrencyTHB(p.amount)} บาท
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-slate-600">
                          โอนวันที่ {formatThaiDate(p.paymentDate)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-semibold ${
                            p.status === 'approved'
                              ? 'text-emerald-700'
                              : p.status === 'rejected'
                                ? 'text-red-700'
                                : 'text-amber-700'
                          }`}
                        >
                          {PAYMENT_STATUS_LABELS[p.status]}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        {p.referenceNo ? `อ้างอิง: ${p.referenceNo} · ` : ''}
                        {p.receiptNumber ? `เลขที่ใบรับเงิน: ${p.receiptNumber} · ` : ''}
                        {p.reviewerNote ? `หมายเหตุ: ${p.reviewerNote}` : ''}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {p.slipDataUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            setPreviewTitle('หลักฐานสลิปการโอนเงิน');
                            setPreviewSlip(p.slipDataUrl || null);
                          }}
                          className="px-3.5 min-h-[40px] glass-btn-ghost rounded-xl text-xs font-semibold cursor-pointer"
                        >
                          ดูสลิปโอนเงิน
                        </button>
                      )}

                      {p.status === 'approved' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDownloadReceiptPdf(p)}
                          className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] glass-btn-navy rounded-xl text-xs font-semibold cursor-pointer"
                        >
                          <Receipt className="w-3.5 h-3.5" />
                          ดาวน์โหลดใบรับเงิน PDF
                        </button>
                      )}

                      {role === 'lender' && p.status === 'pending_verification' && (
                        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
                          <input
                            type="text"
                            placeholder="หมายเหตุ / เหตุผลหากปฏิเสธ *"
                            value={reviewNotes[p.id] || ''}
                            onChange={(e) =>
                              setReviewNotes((prev) => ({ ...prev, [p.id]: e.target.value }))
                            }
                            className="col-span-2 glass-input !min-h-[40px] sm:!w-48"
                          />
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleReviewPayment(p, 'rejected')}
                            className="inline-flex items-center justify-center gap-1 px-3.5 min-h-[40px] bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs font-semibold rounded-xl cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>ปฏิเสธ</span>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleReviewPayment(p, 'approved')}
                            className="inline-flex items-center justify-center gap-1 px-3.5 min-h-[40px] bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-xl cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>ยืนยันรับชำระ</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </motion.div>
      )}

      {/* TAB 3: AMENDMENTS (FOR LOCKED CONTRACTS) */}
      {activeTab === 'amendments' && (
        <motion.div
          key="tab-amendments"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="space-y-5"
        >
          <div className="glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
            <h3 className="text-base font-bold text-[#0F2547]">
              เอกสารแก้ไขเพิ่มเติมสัญญา (Contract Addendum)
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              เพื่อความมั่นคงของหลักฐานตาม พ.ร.บ.ธุรกรรมทางอิเล็กทรอนิกส์ สัญญาที่ลงนามและล็อกเวอร์ชันแล้วจะไม่สามารถแก้ไขต้นฉบับโดยตรงได้ หากต้องการเปลี่ยนแปลงเงื่อนไข ต้องจัดทำเอกสารแก้ไขเพิ่มเติมและให้ทั้งสองฝ่ายยอมรับ
            </p>

            {role === 'lender' && contract.isLocked && contract.status === 'active' && (
              <form
                onSubmit={handleProposeAmendment}
                className="p-4 glass-inset rounded-2xl space-y-4"
              >
                <div className="text-xs font-bold text-[#0F2547]">
                  สร้างข้อเสนอแก้ไขเพิ่มเติม (เป็นเวอร์ชัน v{contract.version + 1}.0)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    required
                    value={amendTitle}
                    onChange={(e) => setAmendTitle(e.target.value)}
                    placeholder="หัวข้อ เช่น ขยายวันครบกำหนดชำระ"
                    className="sm:col-span-2 glass-input"
                  />
                  <input
                    type="number"
                    min={0}
                    max={15}
                    step="0.1"
                    required
                    value={amendRate}
                    onChange={(e) => setAmendRate(e.target.value)}
                    placeholder="อัตราดอกเบี้ยใหม่ (<=15%)"
                    className="glass-input font-mono"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">
                      วันครบกำหนดชำระใหม่
                    </label>
                    <input
                      type="date"
                      value={amendMaturity}
                      onChange={(e) => setAmendMaturity(e.target.value)}
                      className="glass-input font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">
                      สรุปเหตุผลและรายละเอียดการแก้ไข *
                    </label>
                    <input
                      type="text"
                      required
                      value={amendSummary}
                      onChange={(e) => setAmendSummary(e.target.value)}
                      placeholder="อธิบายข้อตกลงที่เปลี่ยนแปลง"
                      className="glass-input"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full sm:w-auto px-5 min-h-[44px] glass-btn-navy text-xs font-semibold rounded-2xl cursor-pointer"
                >
                  ส่งข้อเสนอแก้ไขให้ผู้กู้พิจารณา
                </button>
              </form>
            )}

            {amendments.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">ยังไม่มีเอกสารแก้ไขเพิ่มเติม</p>
            ) : (
              <div className="space-y-3">
                {amendments.map((am) => (
                  <div
                    key={am.id}
                    className="p-4 glass-inset rounded-2xl space-y-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[#0F2547]">
                        เอกสารแก้ไขฉบับที่ {am.amendmentNumber} (v{am.baseVersion}.0 → v{am.newVersion}.0): {am.title}
                      </span>
                      <span className="font-semibold text-[#0284C7]">
                        {am.status === 'approved'
                          ? 'อนุมัติและมีผลบังคับใช้แล้ว'
                          : am.status === 'rejected'
                            ? 'ถูกปฏิเสธ'
                            : am.status === 'pending_borrower'
                              ? 'รอผู้กู้ยอมรับ'
                              : 'รอผู้ให้กู้ยืนยันขั้นสุดท้าย'}
                      </span>
                    </div>
                    <p className="text-slate-600">{am.summary}</p>
                    <div className="font-mono text-[11px] text-slate-500">
                      ดอกเบี้ยใหม่: {am.newInterestRate}%/ปี · วันครบกำหนดใหม่:{' '}
                      {formatThaiDate(am.newMaturityDate)} · Hash: {am.amendmentHash.slice(0, 14)}...
                    </div>

                    {role === 'borrower' && am.status === 'pending_borrower' && (
                      <div className="flex flex-wrap items-center gap-2 pt-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleRespondAmendment(am, 'borrower', true)}
                          className="px-4 min-h-[40px] bg-emerald-700 text-white rounded-xl font-semibold cursor-pointer disabled:opacity-50"
                        >
                          ผู้กู้ยอมรับการแก้ไข
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleRespondAmendment(am, 'borrower', false)}
                          className="px-4 min-h-[40px] bg-red-600 text-white rounded-xl font-semibold cursor-pointer disabled:opacity-50"
                        >
                          ปฏิเสธ
                        </button>
                      </div>
                    )}

                    {role === 'lender' && am.status === 'pending_lender' && (
                      <div className="flex items-center gap-2 pt-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleRespondAmendment(am, 'lender', true)}
                          className="px-4 min-h-[40px] glass-btn-navy rounded-xl font-semibold cursor-pointer disabled:opacity-50"
                        >
                          ยืนยันและอัปเดตสัญญาเป็น v{am.newVersion}.0
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </motion.div>
      )}

      {/* TAB 4: AUDIT LOG */}
      {activeTab === 'audit' && (
        <motion.div
          key="tab-audit"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="glass-panel rounded-3xl p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center gap-2 text-[#0F2547]">
            <Clock className="w-5 h-5 text-[#0284C7]" />
            <h3 className="text-base font-bold">
              บันทึกกิจกรรมและหลักฐานอิเล็กทรอนิกส์ (Audit Log)
            </h3>
          </div>
          <p className="text-xs text-slate-600">
            บันทึกกิจกรรมทั้งหมดถูกจัดเก็บแบบ Append-Only ไม่สามารถแก้ไขหรือลบย้อนหลังได้
          </p>
          <div className="divide-y divide-slate-200/60">
            {auditLogs.map((log) => (
              <div
                key={log.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-[#0F2547]">{log.action}</span>
                  <span className="mx-2 text-slate-400">·</span>
                  <span className="text-slate-700">{log.details}</span>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    ผู้ดำเนินการ: {log.actorName} (
                    {log.actorRole === 'lender' ? 'ผู้ให้กู้' : log.actorRole === 'borrower' ? 'ผู้กู้' : 'ระบบ'})
                    {log.documentHash ? ` · Hash: ${log.documentHash.slice(0, 16)}...` : ''}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </motion.div>
      )}

      {/* Slip Image Lightbox */}
      {previewSlip && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setPreviewSlip(null)}
        >
          <div
            className="glass-panel rounded-3xl max-w-lg w-full p-4 sm:p-5 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-[#0F2547]">{previewTitle}</h4>
              <button
                type="button"
                onClick={() => setPreviewSlip(null)}
                className="px-3 min-h-[38px] glass-btn-ghost rounded-xl text-xs font-semibold cursor-pointer"
              >
                ปิดหน้าต่าง
              </button>
            </div>
            <img
              src={previewSlip}
              alt={previewTitle}
              className="w-full max-h-[70vh] object-contain rounded-2xl border border-white/80 bg-white"
            />
          </div>
        </div>
      )}

      {/* Cancel Contract Confirmation Modal */}
      {cancelModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => !busy && setCancelModalOpen(false)}
        >
          <div
            className="bg-white rounded-3xl max-w-md w-full p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                <Ban className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h4 className="text-base font-extrabold text-[#062B59]">ยืนยันการยกเลิกสัญญา</h4>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  คุณต้องการยกเลิกสัญญา{' '}
                  <strong className="font-mono text-[#062B59]">{contract.contractNumber}</strong>{' '}
                  ใช่หรือไม่? ระบบจะยกเลิกคำเชิญที่ค้างอยู่และบันทึกประวัติการยกเลิกไว้ในสัญญา
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#062B59] mb-1.5">
                เหตุผลในการยกเลิก (ไม่บังคับ)
              </label>
              <input
                type="text"
                value={cancelReasonInput}
                onChange={(e) => setCancelReasonInput(e.target.value)}
                placeholder="เช่น ปรับเงื่อนไขใหม่ หรือคู่สัญญายกเลิก"
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-xs text-[#062B59] focus:outline-none focus:border-[#0866D8]"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={() => setCancelModalOpen(false)}
                className="px-4 min-h-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                ปิด
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmCancelContract()}
                className="px-4 min-h-[40px] rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {busy ? 'กำลังยกเลิก...' : 'ยืนยันยกเลิกสัญญา'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Contract Confirmation Modal */}
      {deleteModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => !busy && setDeleteModalOpen(false)}
        >
          <div
            className="bg-white rounded-3xl max-w-md w-full p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h4 className="text-base font-extrabold text-[#062B59]">ยืนยันการลบสัญญาถาวร</h4>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  คุณต้องการลบสัญญา{' '}
                  <strong className="font-mono text-[#062B59]">{contract.contractNumber}</strong>{' '}
                  ออกจากระบบใช่หรือไม่? ข้อมูลสัญญา ตารางงวด คำเชิญ และประวัติการชำระทั้งหมดจะถูกลบถาวร
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={() => setDeleteModalOpen(false)}
                className="px-4 min-h-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                ปิด
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmDeleteContract()}
                className="px-4 min-h-[40px] rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {busy ? 'กำลังลบ...' : 'ยืนยันลบสัญญา'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ActionFeedbackPopup
        popup={feedbackPopup}
        onClose={() => setFeedbackPopup(null)}
      />

      <PaymentChannelsModal
        open={paymentChannelsOpen}
        channels={paymentChannels}
        lenderName={contract.lenderSnapshot.fullName}
        onClose={() => setPaymentChannelsOpen(false)}
      />
    </div>
  );
};
