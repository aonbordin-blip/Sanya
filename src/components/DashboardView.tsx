import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Database,
  Edit3,
  FileCheck2,
  FilePlus2,
  FileText,
  FolderKanban,
  HandCoins,
  Headphones,
  Landmark,
  Link2,
  Phone,
  Search,
  Trash2,
  UserCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { formatFirestoreErrorMessage } from '../lib/firebase';
import {
  approveLoanRequestAndCreateContract,
  cancelLoanRequest,
  rejectLoanRequest,
} from '../lib/firestoreService';
import {
  addMonthsIso,
  calculateLoanSchedule,
  CONTRACT_STATUS_LABELS,
  DISBURSEMENT_METHOD_LABELS,
  DISBURSEMENT_TRANSFER_LABELS,
  displayPartyNationalId,
  formatCurrencyTHB,
  formatThaiDate,
  formatThaiDateTime,
  getCurrentTimeHHMM,
  LOAN_REQUEST_STATUS_LABELS,
  MONTHLY_TERM_PRESETS,
  normalizeThaiIdInput,
  round2,
  validateThaiNationalId,
} from '../lib/thaiLegal';
import type {
  AppNotification,
  DisbursementMethod,
  LoanContract,
  LoanRequest,
  PersonDirectoryEntry,
  RepaymentType,
  UserContractRecord,
  UserPrivatePII,
  UserRole,
} from '../types/loan';
import { RtdbPermissionGuide } from './RtdbPermissionGuide';

const THAI_MONTHS_FULL = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
];

interface DashboardViewProps {
  uid: string;
  role: UserRole;
  userEmail: string;
  displayName: string;
  userPii: UserPrivatePII | null;
  contracts: LoanContract[];
  contractRecords: UserContractRecord[];
  people?: PersonDirectoryEntry[];
  loanRequests?: LoanRequest[];
  notifications?: AppNotification[];
  loading: boolean;
  onCreateNew: () => void;
  onOpenLoanRequestForm: () => void;
  onCreateWithPerson?: (person: PersonDirectoryEntry) => void;
  onEditDraft: (contractId: string) => void;
  onDeleteDraft: (contractId: string) => Promise<void>;
  onSelectContract: (contractId: string) => void;
  onMarkNotificationRead: (notifId: string) => void;
  onMarkAllNotificationsRead: () => void;
  onRequestApproved: (contractId: string) => void;
  onBack?: () => void;
  onGoContact?: () => void;
}

type DbCategoryTab = 'date' | 'drafts' | 'contracts' | 'people';

export const DashboardView: React.FC<DashboardViewProps> = ({
  uid,
  role,
  userEmail,
  displayName,
  userPii,
  contracts,
  contractRecords,
  people = [],
  loanRequests = [],
  notifications = [],
  loading,
  onCreateNew,
  onOpenLoanRequestForm,
  onCreateWithPerson,
  onEditDraft,
  onDeleteDraft,
  onSelectContract,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onRequestApproved,
  onBack,
  onGoContact,
}) => {
  const [categoryTab, setCategoryTab] = useState<DbCategoryTab>('date');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [dayFilter, setDayFilter] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'timeline' | 'list'>('timeline');
  const [deletingDraftId, setDeletingDraftId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copiedInviteLink, setCopiedInviteLink] = useState(false);
  const [cancellingReqId, setCancellingReqId] = useState<string | null>(null);
  const [selectedTrackerReqId, setSelectedTrackerReqId] = useState<string | null>(null);

  // Lender Request Review Modal State
  const [reviewingRequest, setReviewingRequest] = useState<LoanRequest | null>(null);
  const [lenderFullName, setLenderFullName] = useState('');
  const [lenderRawId, setLenderRawId] = useState('');
  const [lenderAddress, setLenderAddress] = useState('');
  const [lenderPhone, setLenderPhone] = useState('');
  const [approvedPrincipalInput, setApprovedPrincipalInput] = useState('');
  const [approvedRateInput, setApprovedRateInput] = useState('');
  const [approvedRepaymentType, setApprovedRepaymentType] = useState<RepaymentType>('monthly');
  const [approvedMonthlyCountInput, setApprovedMonthlyCountInput] = useState('6');
  const [approvedContractDate, setApprovedContractDate] = useState('');
  const [approvedContractTime, setApprovedContractTime] = useState('');
  const [approvedContractLocation, setApprovedContractLocation] = useState('กรุงเทพมหานคร');
  const [approvedDisbursementDate, setApprovedDisbursementDate] = useState('');
  const [approvedDisbursementMethod, setApprovedDisbursementMethod] =
    useState<DisbursementMethod>('bank_transfer');
  const [approvedRepaymentStartDate, setApprovedRepaymentStartDate] = useState('');
  const [approvedMaturityDate, setApprovedMaturityDate] = useState('');
  const [approvedAdditionalTerms, setApprovedAdditionalTerms] = useState('');
  const [reviewerNote, setReviewerNote] = useState('');
  const [showRejectBox, setShowRejectBox] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  const openReviewModal = (req: LoanRequest) => {
    const today = new Date().toISOString().slice(0, 10);
    setReviewingRequest(req);
    setLenderFullName(userPii?.fullName || displayName || '');
    const savedDigits = normalizeThaiIdInput(userPii?.nationalId || userPii?.nationalIdMasked || '');
    setLenderRawId(savedDigits.length === 13 ? savedDigits : '');
    setLenderAddress(userPii?.registeredAddress || '');
    setLenderPhone(userPii?.phone || '');
    setApprovedPrincipalInput(String(req.principalAmount));
    setApprovedRateInput(req.proposedInterestRate > 0 ? String(req.proposedInterestRate) : '12');
    setApprovedRepaymentType(req.repaymentType);
    const months = Math.max(1, req.monthlyCount || 6);
    setApprovedMonthlyCountInput(String(months));
    setApprovedContractDate(today);
    setApprovedContractTime(getCurrentTimeHHMM());
    setApprovedContractLocation('ทำสัญญาผ่านระบบอิเล็กทรอนิกส์ SanyaTrust');
    setApprovedDisbursementDate(today);
    setApprovedDisbursementMethod(req.disbursementMethod || 'bank_transfer');
    const startDate = req.repaymentStartDate || addMonthsIso(today, 1);
    setApprovedRepaymentStartDate(startDate);
    setApprovedMaturityDate(
      req.repaymentType === 'monthly'
        ? addMonthsIso(startDate, Math.max(0, months - 1))
        : req.maturityDate || addMonthsIso(today, 6)
    );
    setApprovedAdditionalTerms(
      req.purpose ? `วัตถุประสงค์การกู้: ${req.purpose}` : ''
    );
    setReviewerNote('');
    setShowRejectBox(false);
    setRejectReason('');
    setReviewError(null);
  };

  const approvedMonthlyCount = useMemo(() => {
    const parsed = parseInt(approvedMonthlyCountInput, 10);
    if (Number.isNaN(parsed) || parsed < 1) return 1;
    return Math.min(120, parsed);
  }, [approvedMonthlyCountInput]);

  const reviewCalculation = useMemo(() => {
    if (!reviewingRequest) return null;
    const matDate =
      approvedRepaymentType === 'monthly'
        ? addMonthsIso(approvedRepaymentStartDate, Math.max(0, approvedMonthlyCount - 1))
        : approvedMaturityDate;
    return calculateLoanSchedule({
      principalAmount: parseFloat(approvedPrincipalInput) || 0,
      annualInterestRate: parseFloat(approvedRateInput) || 0,
      disbursementDate: approvedDisbursementDate || approvedContractDate,
      repaymentStartDate: approvedRepaymentStartDate,
      maturityDate: matDate,
      repaymentType: approvedRepaymentType,
      monthlyInstallmentCount: approvedMonthlyCount,
      customInstallments: [],
    });
  }, [
    reviewingRequest,
    approvedPrincipalInput,
    approvedRateInput,
    approvedDisbursementDate,
    approvedContractDate,
    approvedRepaymentStartDate,
    approvedMaturityDate,
    approvedRepaymentType,
    approvedMonthlyCount,
  ]);

  const unreadNotifications = useMemo(
    () => notifications.filter((n) => !n.isRead),
    [notifications]
  );

  const pendingIncomingRequests = useMemo(() => {
    const pending = loanRequests.filter(
      (r) => r.status === 'pending_review' && r.borrowerUid !== uid
    );
    const emailLower = userEmail.trim().toLowerCase();
    return [...pending].sort((a, b) => {
      const aTargeted =
        a.preferredLenderUid === uid ||
        (emailLower && a.preferredLenderEmail?.toLowerCase() === emailLower)
          ? 1
          : 0;
      const bTargeted =
        b.preferredLenderUid === uid ||
        (emailLower && b.preferredLenderEmail?.toLowerCase() === emailLower)
          ? 1
          : 0;
      if (aTargeted !== bTargeted) return bTargeted - aTargeted;
      return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    });
  }, [loanRequests, uid, userEmail]);

  const myLoanRequests = useMemo(
    () => loanRequests.filter((r) => r.borrowerUid === uid),
    [loanRequests, uid]
  );

  const contractById = useMemo(() => {
    const map = new Map<string, LoanContract>();
    contracts.forEach((c) => map.set(c.id, c));
    return map;
  }, [contracts]);

  const roleContracts = useMemo(() => {
    return contracts.filter((c) =>
      role === 'lender' ? c.lenderId === uid : c.borrowerId === uid
    );
  }, [contracts, role, uid]);

  const recordById = useMemo(() => {
    const map = new Map<string, UserContractRecord>();
    contractRecords.forEach((r) => map.set(r.contractId, r));
    return map;
  }, [contractRecords]);

  const enrichedContracts = useMemo(() => {
    return roleContracts.map((c) => {
      const rec = recordById.get(c.id);
      const iso = c.contractDate || rec?.contractDate || '';
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
      const year = rec?.contractYear || (m ? parseInt(m[1], 10) : new Date().getFullYear());
      const month = rec?.contractMonth || (m ? parseInt(m[2], 10) : new Date().getMonth() + 1);
      const day = rec?.contractDay || (m ? parseInt(m[3], 10) : new Date().getDate());
      const counterpartyName =
        role === 'lender'
          ? c.borrowerSnapshot.fullName || rec?.counterpartyName || 'ยังไม่ระบุชื่อผู้กู้'
          : c.lenderSnapshot.fullName || rec?.counterpartyName || 'ผู้ให้กู้';
      return {
        contract: c,
        year,
        month,
        day,
        counterpartyName,
      };
    });
  }, [roleContracts, recordById, role]);

  const availableYears = useMemo(() => {
    return Array.from(new Set(enrichedContracts.map((x) => x.year))).sort((a, b) => b - a);
  }, [enrichedContracts]);

  const availableDays = useMemo(() => {
    return Array.from(
      new Set(
        enrichedContracts
          .filter(
            (x) =>
              (yearFilter === 'all' || String(x.year) === yearFilter) &&
              (monthFilter === 'all' || String(x.month) === monthFilter)
          )
          .map((x) => x.day)
      )
    ).sort((a, b) => b - a);
  }, [enrichedContracts, yearFilter, monthFilter]);

  const metrics = useMemo(() => {
    const total = roleContracts.length;
    const drafts = roleContracts.filter((c) => c.status === 'draft').length;
    const awaitingSignature = roleContracts.filter(
      (c) => c.status === 'pending_borrower' || c.status === 'pending_lender'
    ).length;
    const awaitingTransfer = roleContracts.filter(
      (c) => c.status === 'active' && c.disbursementStatus !== 'transferred'
    ).length;
    const active = roleContracts.filter((c) => c.status === 'active').length;
    const completed = roleContracts.filter((c) => c.status === 'completed').length;
    const outstandingPrincipal = round2(
      roleContracts
        .filter((c) => c.status === 'active')
        .reduce(
          (sum, c) => sum + Math.max(0, c.principalAmount - (c.verifiedPaidPrincipal || 0)),
          0
        )
    );
    const totalVerifiedCollected = round2(
      roleContracts.reduce((sum, c) => sum + (c.verifiedPaidTotal || 0), 0)
    );
    return {
      total,
      drafts,
      awaitingSignature,
      awaitingTransfer,
      active,
      completed,
      outstandingPrincipal,
      totalVerifiedCollected,
    };
  }, [roleContracts]);

  const borrowerLifecycleStage = useMemo(() => {
    if (role !== 'borrower') return 0;
    const activeOrCompleted = roleContracts.find(
      (c) => c.status === 'active' || c.status === 'completed'
    );
    if (activeOrCompleted) {
      return activeOrCompleted.disbursementStatus === 'transferred' || activeOrCompleted.status === 'completed'
        ? 4
        : 3;
    }
    const signing = roleContracts.find(
      (c) => c.status === 'pending_borrower' || c.status === 'pending_lender'
    );
    if (signing) return signing.status === 'pending_lender' ? 3 : 2;
    const approvedReq = myLoanRequests.find((r) => r.status === 'approved');
    if (approvedReq) return 2;
    if (myLoanRequests.some((r) => r.status === 'pending_review')) return 1;
    return 0;
  }, [role, roleContracts, myLoanRequests]);

  const upcomingDueContracts = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const next14 = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
    return roleContracts
      .filter((c) => c.status === 'active' && c.maturityDate <= next14)
      .sort((a, b) => a.maturityDate.localeCompare(b.maturityDate))
      .map((c) => ({
        ...c,
        isOverdue: c.maturityDate < today,
      }));
  }, [roleContracts]);

  const recentPaymentsSummary = useMemo(() => {
    return roleContracts.filter((c) => (c.verifiedPaidTotal || 0) > 0).slice(0, 4);
  }, [roleContracts]);

  const filteredItems = useMemo(() => {
    return enrichedContracts.filter((item) => {
      const c = item.contract;
      const matchesCategory =
        categoryTab === 'drafts'
          ? c.status === 'draft'
          : categoryTab === 'contracts'
            ? c.status !== 'draft'
            : true;

      const matchesStatus =
        categoryTab === 'drafts' || statusFilter === 'all'
          ? true
          : statusFilter === 'signing'
            ? c.status === 'pending_borrower' || c.status === 'pending_lender'
            : c.status === statusFilter;

      const matchesYear = yearFilter === 'all' || String(item.year) === yearFilter;
      const matchesMonth = monthFilter === 'all' || String(item.month) === monthFilter;
      const matchesDay = dayFilter === 'all' || String(item.day) === dayFilter;

      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        c.contractNumber.toLowerCase().includes(q) ||
        item.counterpartyName.toLowerCase().includes(q) ||
        c.lenderSnapshot.fullName.toLowerCase().includes(q) ||
        c.borrowerSnapshot.fullName.toLowerCase().includes(q);

      return (
        matchesCategory &&
        matchesStatus &&
        matchesYear &&
        matchesMonth &&
        matchesDay &&
        matchesSearch
      );
    });
  }, [enrichedContracts, categoryTab, statusFilter, yearFilter, monthFilter, dayFilter, searchQuery]);

  const filteredPeople = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return people;
    return people.filter(
      (p) =>
        p.fullName.toLowerCase().includes(q) ||
        (p.phone || '').toLowerCase().includes(q) ||
        (p.lastContractNumber || '').toLowerCase().includes(q) ||
        displayPartyNationalId(p).toLowerCase().includes(q)
    );
  }, [people, searchQuery]);

  const groupedByDate = useMemo(() => {
    const yearGroups = new Map<
      number,
      Map<number, Map<number, typeof filteredItems>>
    >();

    for (const item of filteredItems) {
      if (!yearGroups.has(item.year)) yearGroups.set(item.year, new Map());
      const mMap = yearGroups.get(item.year)!;
      if (!mMap.has(item.month)) mMap.set(item.month, new Map());
      const dMap = mMap.get(item.month)!;
      if (!dMap.has(item.day)) dMap.set(item.day, []);
      dMap.get(item.day)!.push(item);
    }

    return Array.from(yearGroups.entries())
      .sort(([yA], [yB]) => yB - yA)
      .map(([year, mMap]) => ({
        year,
        yearBe: year + 543,
        months: Array.from(mMap.entries())
          .sort(([mA], [mB]) => mB - mA)
          .map(([month, dMap]) => ({
            month,
            monthName: THAI_MONTHS_FULL[month - 1] || String(month),
            days: Array.from(dMap.entries())
              .sort(([dA], [dB]) => dB - dA)
              .map(([day, items]) => ({
                day,
                items,
              })),
          })),
      }));
  }, [filteredItems]);

  const handleDeleteDraftClick = async (e: React.MouseEvent, contractId: string) => {
    e.stopPropagation();
    setActionError(null);
    setDeletingDraftId(contractId);
    try {
      await onDeleteDraft(contractId);
    } catch (err: unknown) {
      setActionError(
        `ไม่สามารถลบแบบร่างได้: ${formatFirestoreErrorMessage(err)}`
      );
    } finally {
      setDeletingDraftId(null);
    }
  };

  const handleCopyLenderPortalLink = async () => {
    const link = `${window.location.origin}/?lender=${encodeURIComponent(uid)}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopiedInviteLink(true);
      window.setTimeout(() => setCopiedInviteLink(false), 3000);
    } catch {
      setActionError(`ลิงก์สำหรับส่งให้ผู้กู้สมัครและยื่นคำขอ: ${link}`);
    }
  };

  const handleCancelLoanRequest = async (requestId: string) => {
    setActionError(null);
    setCancellingReqId(requestId);
    try {
      await cancelLoanRequest(requestId);
    } catch (err: unknown) {
      setActionError(`ไม่สามารถยกเลิกคำขอได้: ${formatFirestoreErrorMessage(err)}`);
    } finally {
      setCancellingReqId(null);
    }
  };

  const handleApproveRequestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewingRequest || !reviewCalculation) return;
    setReviewError(null);

    if (!lenderFullName.trim()) {
      setReviewError('กรุณากรอกชื่อ-นามสกุลของผู้ให้กู้');
      return;
    }
    const cleanId = normalizeThaiIdInput(lenderRawId);
    if (cleanId.length > 0 && !validateThaiNationalId(cleanId)) {
      setReviewError('เลขประจำตัวประชาชนของผู้ให้กู้ไม่ถูกต้อง');
      return;
    }
    if (cleanId.length === 0 && !userPii?.nationalIdHash) {
      setReviewError('กรุณากรอกเลขประจำตัวประชาชน 13 หลักของผู้ให้กู้ (ครั้งแรกเพื่อยืนยันตัวตน)');
      return;
    }
    if (!lenderAddress.trim() || !lenderPhone.trim()) {
      setReviewError('กรุณากรอกที่อยู่และเบอร์โทรศัพท์ของผู้ให้กู้ให้ครบถ้วน');
      return;
    }
    if (!reviewCalculation.legalPassed) {
      setReviewError(reviewCalculation.legalErrors.join(' '));
      return;
    }

    const finalMaturityDate =
      approvedRepaymentType === 'monthly'
        ? addMonthsIso(approvedRepaymentStartDate, Math.max(0, approvedMonthlyCount - 1))
        : approvedMaturityDate;

    setReviewSubmitting(true);
    try {
      const res = await approveLoanRequestAndCreateContract({
        request: reviewingRequest,
        lenderUid: uid,
        lenderInfo: {
          fullName: lenderFullName,
          rawNationalId: cleanId,
          existingNationalIdMasked: userPii?.nationalId || userPii?.nationalIdMasked,
          existingNationalIdHash: userPii?.nationalIdHash,
          registeredAddress: lenderAddress,
          phone: lenderPhone,
          email: userPii?.email || userEmail,
        },
        contractDate: approvedContractDate,
        contractTime: approvedContractTime,
        contractLocation: approvedContractLocation,
        disbursementDate: approvedDisbursementDate,
        disbursementMethod: approvedDisbursementMethod,
        repaymentStartDate: approvedRepaymentStartDate,
        maturityDate: finalMaturityDate,
        repaymentType: approvedRepaymentType,
        calculation: reviewCalculation,
        additionalTerms: approvedAdditionalTerms,
        reviewerNote,
      });
      setReviewingRequest(null);
      onRequestApproved(res.contractId);
    } catch (err: unknown) {
      setReviewError(`ไม่สามารถอนุมัติคำขอกู้ได้: ${formatFirestoreErrorMessage(err)}`);
    } finally {
      setReviewSubmitting(false);
    }
  };

  const handleRejectRequestSubmit = async () => {
    if (!reviewingRequest) return;
    setReviewError(null);
    if (!rejectReason.trim()) {
      setReviewError('กรุณาระบุเหตุผลที่ไม่อนุมัติเพื่อแจ้งให้ผู้กู้ทราบ');
      return;
    }
    setReviewSubmitting(true);
    try {
      await rejectLoanRequest({
        request: reviewingRequest,
        lenderUid: uid,
        lenderName: lenderFullName || displayName || 'ผู้ให้กู้',
        reviewerNote: rejectReason,
      });
      setReviewingRequest(null);
    } catch (err: unknown) {
      setReviewError(`ไม่สามารถบันทึกผลการพิจารณาได้: ${formatFirestoreErrorMessage(err)}`);
    } finally {
      setReviewSubmitting(false);
    }
  };

  const trackerRequests = useMemo(() => {
    if (role === 'lender') {
      return loanRequests.slice(0, 12);
    }
    return myLoanRequests;
  }, [role, loanRequests, myLoanRequests]);

  const activeTrackerRequest = useMemo(() => {
    if (trackerRequests.length === 0) return null;
    if (selectedTrackerReqId) {
      const found = trackerRequests.find((r) => r.id === selectedTrackerReqId);
      if (found) return found;
    }
    return trackerRequests[0];
  }, [trackerRequests, selectedTrackerReqId]);

  const activeTrackerContract = useMemo(() => {
    if (activeTrackerRequest?.contractId) {
      return contractById.get(activeTrackerRequest.contractId) || null;
    }
    if (role === 'borrower' && roleContracts.length > 0) {
      return roleContracts[0];
    }
    return null;
  }, [activeTrackerRequest, contractById, role, roleContracts]);

  const trackerTimelineSteps = useMemo(() => {
    const req = activeTrackerRequest;
    const ctr = activeTrackerContract;

    const step1Done = Boolean(req || ctr);
    const step1Sub = req
      ? `${formatThaiDateTime(req.requestDate, req.requestTime)} (${req.requestNumber})`
      : ctr
        ? `${formatThaiDateTime(ctr.contractDate, ctr.contractTime)} (${ctr.contractNumber})`
        : 'ยังไม่มีรายการคำขอสินเชื่อ';

    const isRejected = req?.status === 'rejected' || req?.status === 'cancelled';
    const isApproved = req?.status === 'approved' || Boolean(ctr);
    const step2Done = isApproved || isRejected;
    const step2Active = Boolean(req && req.status === 'pending_review');
    const step2Sub = isApproved
      ? 'ตรวจสอบข้อมูลเรียบร้อยแล้ว'
      : req?.status === 'rejected'
        ? `ไม่ผ่านการพิจารณา: ${req.reviewerNote || '-'}`
        : req?.status === 'cancelled'
          ? 'คำขอถูกยกเลิกโดยผู้กู้'
          : step2Active
            ? 'กำลังดำเนินการตรวจสอบข้อมูล...'
            : 'รอการส่งคำขอสินเชื่อ';

    const step3Done = Boolean(
      ctr && (ctr.status === 'active' || ctr.status === 'completed' || ctr.lenderSignedAt)
    );
    const step3Active = Boolean(
      req?.status === 'approved' &&
        (!ctr || ctr.status === 'pending_borrower' || ctr.status === 'pending_lender')
    );
    const step3Sub = !ctr
      ? isApproved
        ? 'กำลังเตรียมสัญญา'
        : 'รอผู้ให้กู้อนุมัติวงเงินและดอกเบี้ย'
      : ctr.status === 'pending_borrower'
        ? 'อนุมัติแล้ว — รอผู้กู้ตรวจและลงลายมือชื่อ'
        : ctr.status === 'pending_lender'
          ? 'ผู้กู้ลงนามแล้ว — รอผู้ให้กู้ลงนามล็อกสัญญา'
          : `อนุมัติและล็อกสัญญา ${ctr.contractNumber} (${formatCurrencyTHB(ctr.principalAmount)} บาท)`;

    const step4Done = Boolean(
      ctr && (ctr.disbursementStatus === 'transferred' || ctr.status === 'completed')
    );
    const step4Active = Boolean(ctr && ctr.status === 'active' && !step4Done);
    const step4Sub = step4Done && ctr
      ? `โอนเงินสำเร็จเมื่อ ${ctr.disbursementTransferredAt || formatThaiDate(ctr.disbursementDate)}${
          ctr.disbursementReferenceNo ? ` · อ้างอิง ${ctr.disbursementReferenceNo}` : ''
        }`
      : step4Active
        ? 'คู่สัญญาลงนามครบแล้ว — รอผู้ให้กู้โอนเงินเข้าบัญชี'
        : 'โอนเงินเข้าบัญชีผู้กู้หลังลงนามครบถ้วน';

    return [
      {
        num: 1,
        title: 'ส่งคำขอสินเชื่อ',
        subtitle: step1Sub,
        done: step1Done,
        active: false,
      },
      {
        num: 2,
        title: 'ตรวจสอบข้อมูล',
        subtitle: step2Sub,
        done: step2Done && !isRejected,
        active: step2Active,
        failed: isRejected,
      },
      {
        num: 3,
        title: 'อนุมัติสินเชื่อ',
        subtitle: step3Sub,
        done: step3Done,
        active: step3Active,
      },
      {
        num: 4,
        title: 'โอนเงินเข้าบัญชี',
        subtitle: step4Sub,
        done: step4Done,
        active: step4Active,
      },
    ];
  }, [activeTrackerRequest, activeTrackerContract]);

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Screen 7 Header */}
      <div className="royal-wave-header rounded-3xl px-5 py-4 text-white flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="min-w-[42px] min-h-[42px] -ml-1 flex items-center justify-center rounded-xl hover:bg-white/15 cursor-pointer shrink-0"
              aria-label="ย้อนกลับ"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold truncate">
              {role === 'lender' ? 'ประวัติคำขอและคลังสัญญา' : 'สถานะคำขอสินเชื่อ'}
            </h2>
            <p className="text-xs text-sky-100 truncate">
              ติดตามความคืบหน้า 4 ขั้นตอน พร้อมประวัติและเอกสารสัญญา
            </p>
          </div>
        </div>
        <FileCheck2 className="w-6 h-6 text-amber-300 shrink-0" />
      </div>

      {/* Screen 7 Vertical 4-Step Live Status Tracker + Verified Card */}
      <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-[0_14px_34px_-16px_rgba(13,71,184,0.18)] border border-sky-100 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-base font-bold text-[#0F2547]">
              ติดตามสถานะคำขอสินเชื่อล่าสุด
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {activeTrackerRequest
                ? `${activeTrackerRequest.requestNumber} · ${activeTrackerRequest.borrowerSnapshot.fullName} · ${formatCurrencyTHB(activeTrackerRequest.approvedAmount || activeTrackerRequest.principalAmount)} บาท`
                : activeTrackerContract
                  ? `${activeTrackerContract.contractNumber} · ${formatCurrencyTHB(activeTrackerContract.principalAmount)} บาท`
                  : 'ยังไม่มีรายการคำขอสินเชื่อ — เริ่มยื่นคำขอใหม่เพื่อติดตามสถานะแบบเรียลไทม์'}
            </p>
          </div>

          {trackerRequests.length > 1 && (
            <select
              value={activeTrackerRequest?.id || ''}
              onChange={(e) => setSelectedTrackerReqId(e.target.value)}
              aria-label="เลือกคำขอสินเชื่อเพื่อติดตามสถานะ"
              className="glass-input !w-auto text-xs font-semibold"
            >
              {trackerRequests.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.requestNumber} · {r.borrowerSnapshot.fullName} ({formatCurrencyTHB(r.principalAmount)} ฿)
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* 4-Step Vertical Timeline */}
          <div className="lg:col-span-7 space-y-0">
            {trackerTimelineSteps.map((st, idx) => {
              const isLast = idx === trackerTimelineSteps.length - 1;
              return (
                <div key={st.num} className="flex gap-3.5">
                  <div className="flex flex-col items-center">
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 border-2 transition-colors ${
                        st.failed
                          ? 'bg-red-600 border-red-600 text-white'
                          : st.done || st.active
                            ? 'bg-[#16A34A] border-[#16A34A] text-white shadow-[0_6px_14px_-4px_rgba(22,163,74,0.5)]'
                            : 'bg-slate-200 border-slate-200 text-slate-500'
                      }`}
                    >
                      {st.failed ? (
                        <X className="w-4 h-4 stroke-[2.5]" />
                      ) : (
                        <Check className="w-4 h-4 stroke-[2.75]" />
                      )}
                    </div>
                    {!isLast && (
                      <div
                        className={`w-0.5 flex-1 min-h-[30px] my-1 ${
                          st.done ? 'bg-[#16A34A]' : 'bg-slate-200'
                        }`}
                      />
                    )}
                  </div>

                  <div className="pb-5 min-w-0 flex-1">
                    <div
                      className={`text-sm font-bold ${
                        st.failed
                          ? 'text-red-700'
                          : st.done || st.active
                            ? 'text-[#0F2547]'
                            : 'text-slate-400'
                      }`}
                    >
                      {st.title}
                    </div>
                    <div
                      className={`text-xs mt-0.5 leading-relaxed ${
                        st.failed
                          ? 'text-red-600 font-medium'
                          : st.active
                            ? 'text-[#0D47B8] font-semibold'
                            : st.done
                              ? 'text-slate-600'
                              : 'text-slate-400'
                      }`}
                    >
                      {st.subtitle}
                    </div>

                    {st.num === 3 &&
                      activeTrackerContract &&
                      (activeTrackerContract.status === 'pending_borrower' ||
                        activeTrackerContract.status === 'pending_lender') && (
                        <button
                          type="button"
                          onClick={() => onSelectContract(activeTrackerContract.id)}
                          className="mt-2 inline-flex items-center gap-1.5 px-3.5 min-h-[36px] royal-btn text-xs font-bold rounded-xl cursor-pointer"
                        >
                          <span>
                            {activeTrackerContract.status === 'pending_borrower'
                              ? 'ตรวจสอบสัญญาและลงลายมือชื่อ'
                              : 'เปิดดู / ลงนามล็อกสัญญา'}
                          </span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      )}

                    {st.num === 4 && activeTrackerContract && (
                      <button
                        type="button"
                        onClick={() => onSelectContract(activeTrackerContract.id)}
                        className="mt-2 inline-flex items-center gap-1.5 px-3.5 min-h-[36px] royal-outline-btn text-xs font-bold rounded-xl cursor-pointer"
                      >
                        <span>เปิดดูตารางผ่อน / โหลดสัญญา PDF</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right Verified Notice Card & Contact Officer CTA (Screen 7) */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-3xl bg-gradient-to-b from-[#EFF6FF] to-[#F8FAFF] border border-sky-200/80 p-5 text-center space-y-3 shadow-xs">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-white border border-sky-100 shadow-sm flex items-center justify-center relative">
                <FileText className="w-8 h-8 text-[#0D47B8]" />
                <span className="w-6 h-6 rounded-full bg-[#16A34A] text-white flex items-center justify-center absolute -bottom-1.5 -right-1.5 border-2 border-white">
                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                </span>
              </div>
              <p className="text-sm font-bold text-[#0F2547] leading-relaxed">
                เราจะแจ้งผลทาง SMS / การแจ้งเตือนในระบบ
                <br />
                เมื่อดำเนินการเสร็จสิ้นครับ
              </p>
              <p className="text-[11px] text-slate-500">
                ท่านสามารถตรวจสอบความคืบหน้าได้ตลอด 24 ชั่วโมง หรือติดต่อสอบถามเพิ่มเติมได้ทันที
              </p>
            </div>

            {onGoContact && (
              <button
                type="button"
                onClick={onGoContact}
                className="w-full min-h-[46px] royal-outline-btn rounded-2xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Headphones className="w-4 h-4" />
                <span>ติดต่อเจ้าหน้าที่</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {actionError && (
        <div className="glass-card border-red-200/80 bg-red-50/85 rounded-2xl p-3.5 text-xs text-red-800 space-y-2">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
            <span className="min-w-0 flex-1 break-words leading-relaxed">{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError(null)}
              aria-label="ปิดการแจ้งเตือน"
              className="p-0.5 text-red-600 hover:text-red-800 shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {(actionError.includes('Realtime Database') ||
            actionError.includes('database.rules.json')) && <RtdbPermissionGuide />}
        </div>
      )}

      {/* Real-Time Unread Notifications Strip */}
      {unreadNotifications.length > 0 && (
        <div className="glass-panel rounded-3xl p-4 border-sky-300/70 bg-sky-50/75 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0F2547]">
              <Bell className="w-4 h-4 text-[#0284C7]" />
              <span>การแจ้งเตือนล่าสุด ({unreadNotifications.length} รายการใหม่)</span>
            </div>
            <button
              type="button"
              onClick={onMarkAllNotificationsRead}
              className="text-[11px] font-semibold text-[#0284C7] hover:underline cursor-pointer whitespace-nowrap"
            >
              ทำเครื่องหมายว่าอ่านแล้วทั้งหมด
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {unreadNotifications.slice(0, 4).map((notif) => (
              <button
                key={notif.id}
                type="button"
                onClick={() => {
                  onMarkNotificationRead(notif.id);
                  if (notif.contractId) {
                    onSelectContract(notif.contractId);
                  }
                }}
                className="glass-card rounded-2xl p-3 text-left hover:bg-white/95 transition-all cursor-pointer flex items-start justify-between gap-2.5"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="text-xs font-bold text-[#0F2547] truncate">{notif.title}</div>
                  <div className="text-[11px] text-slate-600 line-clamp-2 leading-relaxed">
                    {notif.message}
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[#0284C7] shrink-0 mt-0.5" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Enterprise Fintech Executive Hero Card (Automatic Role Detection) */}
      <div className="glass-executive rounded-3xl p-5 sm:p-7 text-white space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0 space-y-1.5">
            <div className="text-[11px] font-medium text-sky-300 tracking-wide uppercase">
              {role === 'lender'
                ? `พอร์ตผู้ให้กู้หลัก · ${userEmail}`
                : `พอร์ทัลผู้กู้ส่วนบุคคล · ${userEmail}`}
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-white leading-snug">
              สวัสดีคุณ {displayName}
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed max-w-2xl">
              {role === 'lender'
                ? 'ศูนย์บริหารสัญญากู้ยืม พิจารณาอนุมัติคำขอกู้ ยืนยันการโอนเงิน ตรวจสลิป และออกเอกสารสัญญา PDF มาตรฐาน'
                : 'ติดตามคำขอกู้ ตรวจสอบเงื่อนไขดอกเบี้ย ลงลายมือชื่ออิเล็กทรอนิกส์ และตรวจสอบตารางผ่อนชำระแบบเรียลไทม์'}
            </p>
          </div>

          {role === 'lender' ? (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => void handleCopyLenderPortalLink()}
                className="inline-flex items-center justify-center gap-2 px-4 min-h-[44px] bg-white/12 hover:bg-white/20 text-white border border-white/20 text-xs font-semibold rounded-2xl transition-all whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedInviteLink ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-300" />
                    <span className="text-emerald-200">คัดลอกลิงก์ให้ผู้กู้แล้ว</span>
                  </>
                ) : (
                  <>
                    <Link2 className="w-4 h-4 text-sky-300" />
                    <span>คัดลอกลิงก์รับคำขอกู้</span>
                  </>
                )}
              </button>

              <motion.button
                whileTap={{ scale: 0.97 }}
                type="button"
                onClick={onCreateNew}
                className="inline-flex items-center justify-center gap-2 px-5 min-h-[44px] glass-btn-primary text-xs sm:text-sm font-semibold rounded-2xl transition-all whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FilePlus2 className="w-4 h-4" />
                สร้างสัญญากู้ยืมเงินใหม่
              </motion.button>
            </div>
          ) : (
            <motion.button
              whileTap={{ scale: 0.97 }}
              type="button"
              onClick={onOpenLoanRequestForm}
              className="inline-flex items-center justify-center gap-2 px-5 min-h-[46px] glass-btn-primary text-xs sm:text-sm font-semibold rounded-2xl transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <HandCoins className="w-4 h-4" />
              ยื่นคำขอกู้เงินใหม่
            </motion.button>
          )}
        </div>

        {role === 'lender' ? (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-4 border-t border-white/15">
            <div className="rounded-2xl bg-white/8 border border-white/12 p-3.5 min-w-0">
              <div className="text-[11px] text-slate-300">เงินต้นคงเหลือในพอร์ต</div>
              <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-white mt-0.5 truncate">
                {formatCurrencyTHB(metrics.outstandingPrincipal)} ฿
              </div>
            </div>
            <div className="rounded-2xl bg-white/8 border border-white/12 p-3.5 min-w-0">
              <div className="text-[11px] text-slate-300">รับชำระยืนยันแล้วรวม</div>
              <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-emerald-300 mt-0.5 truncate">
                {formatCurrencyTHB(metrics.totalVerifiedCollected)} ฿
              </div>
            </div>
            <div className="rounded-2xl bg-white/8 border border-white/12 p-3.5 min-w-0">
              <div className="text-[11px] text-slate-300">คำขอกู้รอพิจารณา</div>
              <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-amber-300 mt-0.5">
                {pendingIncomingRequests.length} รายการ
              </div>
            </div>
            <div className="rounded-2xl bg-white/8 border border-white/12 p-3.5 min-w-0">
              <div className="text-[11px] text-slate-300">รอลงนาม / รอโอนเงินกู้</div>
              <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-sky-300 mt-0.5">
                {metrics.awaitingSignature} / {metrics.awaitingTransfer} สัญญา
              </div>
            </div>
          </div>
        ) : (
          <div className="pt-4 border-t border-white/15 space-y-3">
            <div className="text-[11px] font-medium text-sky-200">
              ขั้นตอนการดำเนินการคำขอกู้และรับเงิน
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {[
                { step: 1, title: '1. ยื่นคำขอกู้', desc: 'กรอกยอดและงวดเดือน' },
                { step: 2, title: '2. อนุมัติยอด', desc: 'ผู้ให้กู้กำหนดดอกเบี้ย' },
                { step: 3, title: '3. ลงนามสัญญา', desc: 'ตรวจอ่านและเซ็นชื่อ' },
                { step: 4, title: '4. รับเงินโอน', desc: 'โอนเงินและผ่อนชำระ' },
              ].map((s) => {
                const done = borrowerLifecycleStage >= s.step;
                const current = borrowerLifecycleStage + 1 === s.step;
                return (
                  <div
                    key={s.step}
                    className={`rounded-2xl p-3 border transition-colors ${
                      done
                        ? 'bg-emerald-500/20 border-emerald-300/40 text-white'
                        : current
                          ? 'bg-sky-500/25 border-sky-300/50 text-white'
                          : 'bg-white/6 border-white/12 text-slate-300'
                    }`}
                  >
                    <div className="text-xs font-bold whitespace-nowrap truncate">{s.title}</div>
                    <div className="text-[11px] opacity-85 mt-0.5 truncate">{s.desc}</div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Role-Specific Live Workflow Queue */}
      {role === 'lender' ? (
        <div className="glass-panel rounded-3xl p-4 sm:p-5 space-y-3 border-sky-200/75">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200/60">
            <div className="flex items-center gap-2">
              <HandCoins className="w-4 h-4 text-[#0284C7]" />
              <h3 className="text-sm font-bold text-[#0F2547]">
                คำขอกู้จากผู้กู้ที่รอการพิจารณา ({pendingIncomingRequests.length} รายการ)
              </h3>
            </div>
            <span className="text-[11px] text-slate-500">
              กด &quot;พิจารณา / อนุมัติยอด&quot; เพื่อสร้างสัญญาและส่งแจ้งเตือนให้ผู้กู้ลงนาม
            </span>
          </div>

          {pendingIncomingRequests.length === 0 ? (
            <div className="py-5 text-center space-y-2">
              <p className="text-xs text-slate-500">
                ยังไม่มีคำขอกู้ใหม่ที่รอพิจารณาในขณะนี้ — ท่านสามารถกด &quot;คัดลอกลิงก์รับคำขอกู้สำหรับผู้กู้&quot; ด้านบนเพื่อให้ผู้กู้สมัครและกรอกข้อมูลส่งคำขอเข้ามาได้ทันที
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {pendingIncomingRequests.map((req) => {
                const emailLower = userEmail.trim().toLowerCase();
                const isTargeted =
                  req.preferredLenderUid === uid ||
                  (emailLower && req.preferredLenderEmail?.toLowerCase() === emailLower);
                return (
                  <div
                    key={req.id}
                    className={`glass-card rounded-2xl p-4 space-y-3 ${
                      isTargeted ? 'border-sky-400/70 bg-sky-50/50' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-bold text-[#0F2547] truncate">
                            {req.borrowerSnapshot.fullName}
                          </span>
                          {isTargeted && (
                            <span className="text-[11px] font-semibold text-[#0284C7]">
                              · ส่งถึงท่านโดยตรง
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                          {req.requestNumber} · {formatThaiDateTime(req.requestDate, req.requestTime)}
                        </div>
                      </div>
                      <span className="text-[11px] font-semibold text-amber-700 shrink-0 whitespace-nowrap">
                        รอพิจารณา
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs glass-inset rounded-xl p-3">
                      <div>
                        <span className="text-[11px] text-slate-500 block">ยอดเงินที่ขอกู้</span>
                        <span className="font-mono font-bold text-[#0F2547] text-sm tabular-nums">
                          {formatCurrencyTHB(req.principalAmount)} ฿
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-[11px] text-slate-500 block">ระยะเวลาที่ขอกู้</span>
                        <span className="font-semibold text-[#0284C7]">
                          {req.repaymentType === 'monthly'
                            ? `ผ่อน ${req.monthlyCount || '-'} เดือน`
                            : 'ชำระครั้งเดียว'}
                          {req.proposedInterestRate > 0
                            ? ` · ${req.proposedInterestRate}%/ปี`
                            : ' · รอกำหนดดอกเบี้ย'}
                        </span>
                      </div>
                    </div>

                    <div className="text-[11px] text-slate-600 space-y-1">
                      <div>
                        บัตร: <span className="font-mono">{displayPartyNationalId(req.borrowerSnapshot)}</span> · โทร:{' '}
                        <span className="font-mono">{req.borrowerSnapshot.phone}</span>
                      </div>
                      <div className="truncate">
                        บัญชีรับเงิน: {req.receivingBankName} ·{' '}
                        <span className="font-mono">{req.receivingAccountNo}</span> ({req.receivingAccountName})
                      </div>
                      {req.purpose && <div className="line-clamp-2">วัตถุประสงค์: {req.purpose}</div>}
                    </div>

                    <div className="pt-1 flex justify-end">
                      <button
                        type="button"
                        onClick={() => openReviewModal(req)}
                        className="inline-flex items-center gap-1.5 px-4 min-h-[42px] glass-btn-navy text-xs font-semibold rounded-xl cursor-pointer whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        พิจารณา / อนุมัติยอด
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="glass-panel rounded-3xl p-4 sm:p-5 space-y-3.5 border-sky-200/75">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200/60">
            <div className="flex items-center gap-2">
              <HandCoins className="w-4 h-4 text-[#0284C7]" />
              <h3 className="text-sm font-bold text-[#0F2547]">
                สถานะคำขอกู้และการรับเงินโอนของฉัน ({myLoanRequests.length} รายการ)
              </h3>
            </div>
            <button
              type="button"
              onClick={onOpenLoanRequestForm}
              className="text-xs font-semibold text-[#0284C7] hover:underline text-left cursor-pointer whitespace-nowrap"
            >
              + กรอกข้อมูลและยื่นคำขอกู้ใหม่
            </button>
          </div>

          {myLoanRequests.length === 0 ? (
            <div className="py-5 text-center space-y-3">
              <p className="text-xs text-slate-600 max-w-lg mx-auto leading-relaxed">
                ท่านยังไม่มีรายการคำขอกู้ในระบบ — กรอกข้อมูลส่วนตัว บัญชีรับเงิน และจำนวนเงินที่ต้องการกู้เพื่อส่งให้ผู้ให้กู้พิจารณาและอนุมัติยอดได้ทันที
              </p>
              <button
                type="button"
                onClick={onOpenLoanRequestForm}
                className="inline-flex items-center gap-2 px-5 min-h-[44px] glass-btn-primary text-xs font-semibold rounded-2xl cursor-pointer"
              >
                <HandCoins className="w-4 h-4" />
                เริ่มกรอกคำขอกู้เงิน
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {myLoanRequests.map((req) => {
                const linkedContract = req.contractId ? contractById.get(req.contractId) : undefined;
                let stageLabel = LOAN_REQUEST_STATUS_LABELS[req.status];
                let stageTone = 'text-amber-700';
                if (req.status === 'rejected') {
                  stageTone = 'text-red-700';
                } else if (req.status === 'cancelled') {
                  stageTone = 'text-slate-500';
                } else if (req.status === 'approved' && linkedContract) {
                  if (linkedContract.status === 'pending_borrower') {
                    stageLabel = 'อนุมัติยอดแล้ว — รอท่านลงลายมือชื่อ';
                    stageTone = 'text-[#0284C7]';
                  } else if (linkedContract.status === 'pending_lender') {
                    stageLabel = 'ท่านลงนามแล้ว — รอผู้ให้กู้ลงนามล็อกสัญญา';
                    stageTone = 'text-amber-700';
                  } else if (
                    linkedContract.status === 'active' &&
                    linkedContract.disbursementStatus === 'transferred'
                  ) {
                    stageLabel = 'ผู้ให้กู้โอนเงินเรียบร้อยแล้ว';
                    stageTone = 'text-emerald-700';
                  } else if (linkedContract.status === 'active') {
                    stageLabel = DISBURSEMENT_TRANSFER_LABELS.awaiting_transfer;
                    stageTone = 'text-amber-700';
                  } else if (linkedContract.status === 'completed') {
                    stageLabel = 'ชำระหนี้ครบถ้วนปิดสัญญาแล้ว';
                    stageTone = 'text-emerald-700';
                  }
                } else if (req.status === 'approved') {
                  stageLabel = 'อนุมัติยอดแล้ว — กำลังเตรียมสัญญา';
                  stageTone = 'text-[#0284C7]';
                }

                return (
                  <div key={req.id} className="glass-card rounded-2xl p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-mono font-bold text-[#0F2547]">
                          {req.requestNumber}
                          {req.contractNumber ? ` · ${req.contractNumber}` : ''}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          ยื่นคำขอเมื่อ {formatThaiDateTime(req.requestDate, req.requestTime)}
                        </div>
                      </div>
                      <span className={`text-[11px] font-bold shrink-0 text-right ${stageTone}`}>
                        {stageLabel}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs glass-inset rounded-xl p-2.5">
                      <div>
                        <span className="text-[11px] text-slate-500 block">
                          {req.approvedAmount ? 'ยอดที่ได้รับอนุมัติ' : 'ยอดที่ขอกู้'}
                        </span>
                        <span className="font-mono font-bold text-[#0F2547] tabular-nums">
                          {formatCurrencyTHB(req.approvedAmount || req.principalAmount)} ฿
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-[11px] text-slate-500 block">ระยะเวลา / ดอกเบี้ย</span>
                        <span className="font-semibold text-slate-700">
                          {req.repaymentType === 'monthly'
                            ? `${req.monthlyCount || '-'} เดือน`
                            : 'ครั้งเดียว'}
                          {req.approvedInterestRate !== undefined
                            ? ` · ${req.approvedInterestRate}%/ปี`
                            : req.proposedInterestRate > 0
                              ? ` · ${req.proposedInterestRate}%/ปี`
                              : ' · รอกำหนดดอกเบี้ย'}
                        </span>
                      </div>
                    </div>

                    {linkedContract?.disbursementStatus === 'transferred' && (
                      <div className="glass-inset rounded-xl p-2.5 border-emerald-200/80 bg-emerald-50/75 text-[11px] text-emerald-900 space-y-0.5">
                        <div className="font-bold flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>โอนเงินแล้วเมื่อ {linkedContract.disbursementTransferredAt || '-'}</span>
                        </div>
                        {linkedContract.disbursementReferenceNo && (
                          <div className="font-mono">
                            อ้างอิงสลิป: {linkedContract.disbursementReferenceNo}
                          </div>
                        )}
                      </div>
                    )}

                    {req.status === 'rejected' && req.reviewerNote && (
                      <div className="text-[11px] text-red-700 bg-red-50/75 rounded-xl p-2.5">
                        เหตุผลจากผู้ให้กู้: {req.reviewerNote}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                      {req.status === 'pending_review' && (
                        <button
                          type="button"
                          disabled={cancellingReqId === req.id}
                          onClick={() => void handleCancelLoanRequest(req.id)}
                          className="inline-flex items-center gap-1 px-3 min-h-[38px] text-xs font-medium text-red-600 hover:bg-red-50/70 rounded-xl cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          {cancellingReqId === req.id ? 'กำลังยกเลิก...' : 'ยกเลิกคำขอ'}
                        </button>
                      )}
                      {req.contractId && (
                        <button
                          type="button"
                          onClick={() => onSelectContract(req.contractId!)}
                          className="inline-flex items-center gap-1.5 px-4 min-h-[40px] glass-btn-navy text-xs font-semibold rounded-xl cursor-pointer whitespace-nowrap"
                        >
                          {linkedContract?.status === 'pending_borrower'
                            ? 'ตรวจสอบสัญญาและลงลายมือชื่อ'
                            : 'เปิดดูสัญญา / สถานะโอนเงิน'}
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Dimensional Frosted Glass KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'สัญญาทั้งหมด', val: String(metrics.total), color: 'text-[#0F2547]' },
          { label: 'แบบร่างที่บันทึกไว้', val: String(metrics.drafts), color: 'text-sky-700' },
          { label: 'รอการลงนาม', val: String(metrics.awaitingSignature), color: 'text-amber-700' },
          { label: 'อยู่ระหว่างชำระ', val: String(metrics.active), color: 'text-[#0284C7]' },
          { label: 'ชำระครบแล้ว', val: String(metrics.completed), color: 'text-emerald-700' },
          {
            label: 'เงินต้นคงเหลือจริง',
            val: `${formatCurrencyTHB(metrics.outstandingPrincipal)} ฿`,
            color: 'text-[#0F2547]',
            highlight: true,
          },
        ].map((kpi, idx) => (
          <motion.div
            key={kpi.label}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: idx * 0.03, duration: 0.18 }}
            className={`glass-card rounded-2xl p-4 ${
              kpi.highlight ? 'bg-gradient-to-br from-sky-50/90 to-white/75' : ''
            }`}
          >
            <div className="text-[11px] font-medium text-slate-500">{kpi.label}</div>
            <div
              className={`${
                kpi.highlight ? 'text-base sm:text-lg' : 'text-2xl'
              } font-bold font-mono tabular-nums ${kpi.color} mt-1 truncate`}
            >
              {kpi.val}
            </div>
          </motion.div>
        ))}
      </div>

      {/* Upcoming Due Dates & Recent Verified Payments */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-panel rounded-3xl p-4 sm:p-5">
          <div className="flex items-center gap-2 text-[#0F2547] pb-3 border-b border-slate-200/60 mb-2">
            <Bell className="w-4 h-4 text-[#0284C7]" />
            <h3 className="text-sm font-bold">กำหนดชำระที่ใกล้ถึงและติดตามผล</h3>
          </div>
          {upcomingDueContracts.length === 0 ? (
            <p className="text-xs text-slate-500 py-5 text-center">
              ไม่มีรายการครบกำหนดชำระภายใน 14 วันข้างหน้า
            </p>
          ) : (
            <div className="divide-y divide-slate-200/50">
              {upcomingDueContracts.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onSelectContract(c.id)}
                  className="w-full py-3 min-h-[52px] flex items-center justify-between gap-3 text-left hover:bg-white/50 px-2.5 rounded-2xl transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#0F2547] font-mono truncate">
                      {c.contractNumber} ·{' '}
                      {role === 'lender' ? c.borrowerSnapshot.fullName : c.lenderSnapshot.fullName}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      ครบกำหนด {formatThaiDate(c.maturityDate)}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div
                      className={`text-xs font-semibold ${
                        c.isOverdue ? 'text-red-700' : 'text-amber-700'
                      }`}
                    >
                      {c.isOverdue ? 'เกินกำหนด' : 'ใกล้ครบกำหนด'}
                    </div>
                    <div className="text-xs font-mono tabular-nums text-slate-700">
                      คงเหลือ {formatCurrencyTHB(c.totalRepayable - c.verifiedPaidTotal)} ฿
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="glass-panel rounded-3xl p-4 sm:p-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200/60 mb-2">
            <h3 className="text-sm font-bold text-[#0F2547]">
              ความคืบหน้าการชำระเงินล่าสุด (ยืนยันแล้ว)
            </h3>
          </div>
          {recentPaymentsSummary.length === 0 ? (
            <p className="text-xs text-slate-500 py-5 text-center">
              ยังไม่มีรายการชำระเงินที่ได้รับการตรวจสอบและยืนยัน
            </p>
          ) : (
            <div className="divide-y divide-slate-200/50">
              {recentPaymentsSummary.map((c) => {
                const pct =
                  c.totalRepayable > 0
                    ? Math.min(100, Math.round((c.verifiedPaidTotal / c.totalRepayable) * 100))
                    : 0;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onSelectContract(c.id)}
                    className="w-full py-3 text-left hover:bg-white/50 px-2.5 rounded-2xl transition-colors cursor-pointer space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#0F2547] font-mono truncate">
                          {c.contractNumber}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {role === 'lender' ? c.borrowerSnapshot.fullName : c.lenderSnapshot.fullName}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-xs font-mono font-semibold text-emerald-700 tabular-nums">
                          {formatCurrencyTHB(c.verifiedPaidTotal)} ฿ ({pct}%)
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                          จาก {formatCurrencyTHB(c.totalRepayable)} ฿
                        </div>
                      </div>
                    </div>
                    <div className="w-full h-1.5 bg-white/70 rounded-full overflow-hidden">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${pct}%` }}
                        transition={{ duration: 0.45 }}
                        className="h-full bg-emerald-500 rounded-full"
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Realtime Per-Person / Date-Grouped Archive Section */}
      <div className="glass-panel rounded-3xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#0F2547] flex items-center gap-2">
              <Database className="w-4 h-4 text-[#0284C7]" />
              {role === 'lender'
                ? 'คลังข้อมูล Realtime Database แยกหมวดหมู่ชัดเจน'
                : 'แฟ้มสัญญาที่ท่านเป็นผู้กู้ (Realtime Database)'}
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              จัดเก็บและดึงข้อมูลแยกหมวดหมู่: วันเดือนปี · แบบร่าง · สัญญา · ข้อมูลบุคคล พร้อมระบุเวลาที่ทำสัญญา
            </p>
          </div>

          {categoryTab !== 'people' && (
            <div className="grid grid-cols-2 sm:flex items-center gap-1 p-1 glass-inset rounded-2xl">
              <button
                type="button"
                onClick={() => setViewMode('timeline')}
                className={`inline-flex items-center justify-center gap-1.5 px-3 min-h-[40px] text-xs font-semibold rounded-xl transition-all cursor-pointer whitespace-nowrap ${
                  viewMode === 'timeline'
                    ? 'bg-white text-[#0F2547] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                จัดกลุ่มวัน/เดือน/ปี
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`inline-flex items-center justify-center gap-1.5 px-3 min-h-[40px] text-xs font-semibold rounded-xl transition-all cursor-pointer whitespace-nowrap ${
                  viewMode === 'list'
                    ? 'bg-white text-[#0F2547] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                รายการทั้งหมด
              </button>
            </div>
          )}
        </div>

        {/* 4 Explicit Realtime Database Category Tabs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-1.5 glass-inset rounded-2xl">
          {(
            [
              {
                id: 'date' as const,
                label: 'วันเดือนปี',
                count: roleContracts.length,
                icon: Calendar,
              },
              {
                id: 'drafts' as const,
                label: 'แบบร่าง',
                count: metrics.drafts,
                icon: Edit3,
              },
              {
                id: 'contracts' as const,
                label: 'สัญญา',
                count: metrics.total - metrics.drafts,
                icon: FolderKanban,
              },
              {
                id: 'people' as const,
                label: 'ข้อมูลบุคคล',
                count: people.length,
                icon: Users,
              },
            ]
          ).map((cat) => {
            const Icon = cat.icon;
            const active = categoryTab === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setCategoryTab(cat.id);
                  if (cat.id === 'date') setViewMode('timeline');
                  if (cat.id === 'drafts') {
                    setStatusFilter('all');
                    setViewMode('list');
                  }
                  if (cat.id === 'contracts' && statusFilter === 'draft') {
                    setStatusFilter('all');
                  }
                }}
                className={`flex items-center justify-between gap-2 px-3.5 min-h-[44px] rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  active
                    ? 'glass-btn-navy shadow-sm'
                    : 'text-slate-700 hover:bg-white/70'
                }`}
              >
                <span className="inline-flex items-center gap-1.5 truncate">
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{cat.label}</span>
                </span>
                <span
                  className={`font-mono text-[11px] px-2 py-0.5 rounded-lg ${
                    active ? 'bg-white/20 text-white' : 'bg-white text-[#0F2547]'
                  }`}
                >
                  {cat.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Filter Bar */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pt-1">
          <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2">
            <div className="relative sm:flex-initial">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  categoryTab === 'people'
                    ? 'ค้นหาชื่อ เบอร์โทร หรือเลขบัตร...'
                    : 'ค้นหาชื่อคู่สัญญา หรือเลขที่สัญญา...'
                }
                className="glass-input !pl-10 sm:!w-60"
              />
            </div>

            {categoryTab !== 'people' && (
              <div className="grid grid-cols-3 sm:flex items-center gap-2">
                <select
                  value={yearFilter}
                  onChange={(e) => {
                    setYearFilter(e.target.value);
                    setDayFilter('all');
                  }}
                  aria-label="เลือกปี"
                  className="glass-input !px-2.5 sm:!w-auto"
                >
                  <option value="all">ทุกปี พ.ศ.</option>
                  {availableYears.map((y) => (
                    <option key={y} value={String(y)}>
                      พ.ศ. {y + 543}
                    </option>
                  ))}
                </select>

                <select
                  value={monthFilter}
                  onChange={(e) => {
                    setMonthFilter(e.target.value);
                    setDayFilter('all');
                  }}
                  aria-label="เลือกเดือน"
                  className="glass-input !px-2.5 sm:!w-auto"
                >
                  <option value="all">ทุกเดือน</option>
                  {THAI_MONTHS_FULL.map((name, idx) => (
                    <option key={name} value={String(idx + 1)}>
                      {name}
                    </option>
                  ))}
                </select>

                <select
                  value={dayFilter}
                  onChange={(e) => setDayFilter(e.target.value)}
                  aria-label="เลือกวันที่"
                  className="glass-input !px-2.5 sm:!w-auto"
                >
                  <option value="all">ทุกวัน</option>
                  {availableDays.map((d) => (
                    <option key={d} value={String(d)}>
                      วันที่ {d}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {categoryTab !== 'people' && categoryTab !== 'drafts' && (
            <div className="flex items-center gap-1 p-1 glass-inset rounded-2xl overflow-x-auto max-w-full">
              {[
                { id: 'all', label: 'ทั้งหมด' },
                ...(categoryTab === 'date' ? [{ id: 'draft', label: 'แบบร่าง' }] : []),
                { id: 'signing', label: 'รอลงนาม' },
                { id: 'active', label: 'กำลังชำระ' },
                { id: 'completed', label: 'ชำระครบ' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3 min-h-[38px] text-xs font-semibold rounded-xl transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                    statusFilter === tab.id
                      ? 'bg-white text-[#0F2547] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {categoryTab === 'people' ? (
          filteredPeople.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <Users className="w-10 h-10 text-slate-400/70 mx-auto" />
              <div className="text-sm font-semibold text-slate-700">
                ยังไม่มีรายชื่อในหมวดหมู่ข้อมูลบุคคล
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                เมื่อท่านบันทึกแบบร่าง อนุมัติคำขอกู้ หรือสร้างสัญญา ระบบจะจัดเก็บข้อมูลคู่สัญญาลงในหมวดหมู่ &quot;ข้อมูลบุคคล&quot; โดยอัตโนมัติ
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pt-1">
              {filteredPeople.map((person) => (
                <div
                  key={person.id}
                  className="glass-card rounded-2xl p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#0F2547] truncate">
                          {person.fullName}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                          เลขบัตร: {displayPartyNationalId(person)}
                        </div>
                      </div>
                      <span className="text-[11px] font-semibold text-[#0284C7] shrink-0 whitespace-nowrap">
                        · {person.roleTag === 'borrower' ? 'ผู้กู้' : 'ผู้ให้กู้'}
                      </span>
                    </div>

                    <div className="text-xs text-slate-600 space-y-1 pt-1">
                      {person.phone && (
                        <div className="flex items-center gap-1.5 font-mono">
                          <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{person.phone}</span>
                        </div>
                      )}
                      {person.registeredAddress && (
                        <div className="text-[11px] text-slate-500 line-clamp-2">
                          ที่อยู่: {person.registeredAddress}
                        </div>
                      )}
                      {person.lastContractNumber && (
                        <div className="text-[11px] font-mono text-slate-500 pt-1">
                          สัญญาล่าสุด: {person.lastContractNumber} ·{' '}
                          {formatThaiDateTime(person.lastContractDate, person.lastContractTime)}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/50">
                    {person.lastContractId && (
                      <button
                        type="button"
                        onClick={() => onSelectContract(person.lastContractId!)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-[#0F2547] min-h-[38px] cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        เปิดสัญญาล่าสุด
                      </button>
                    )}
                    {role === 'lender' && onCreateWithPerson && person.roleTag === 'borrower' && (
                      <button
                        type="button"
                        onClick={() => onCreateWithPerson(person)}
                        className="inline-flex items-center gap-1.5 px-3.5 min-h-[38px] glass-btn-navy text-xs font-semibold rounded-xl cursor-pointer ml-auto"
                      >
                        <FilePlus2 className="w-3.5 h-3.5" />
                        สร้างสัญญากับบุคคลนี้
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )
        ) : loading ? (
          <div className="space-y-2.5 py-4">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-16 glass-inset rounded-2xl animate-pulse" />
            ))}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="py-10 text-center space-y-3">
            <FileText className="w-10 h-10 text-slate-400/70 mx-auto" />
            <div className="text-sm font-semibold text-slate-700">
              {categoryTab === 'drafts'
                ? 'ยังไม่มีแบบร่างสัญญาที่บันทึกไว้'
                : role === 'lender'
                  ? 'ยังไม่มีรายการสัญญาในช่วงเวลาที่เลือก'
                  : 'ยังไม่มีสัญญากู้ยืมในบทบาทผู้กู้'}
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {role === 'lender'
                ? 'เริ่มต้นสร้างสัญญากู้ยืมเงิน บันทึกแบบร่าง หรืออนุมัติคำขอกู้จากผู้กู้เพื่อจัดเก็บใน Realtime Database'
                : 'เมื่อผู้ให้กู้อนุมัติคำขอกู้ของท่านหรือส่งลิงก์เชิญ สัญญาจะปรากฏในรายการนี้แบบเรียลไทม์'}
            </p>
            <motion.button
              whileTap={{ scale: 0.98 }}
              type="button"
              onClick={role === 'lender' ? onCreateNew : onOpenLoanRequestForm}
              className="inline-flex items-center gap-2 px-5 min-h-[44px] glass-btn-primary text-xs font-semibold rounded-2xl cursor-pointer"
            >
              {role === 'lender' ? (
                <>
                  <FilePlus2 className="w-4 h-4" />
                  สร้างสัญญาฉบับใหม่
                </>
              ) : (
                <>
                  <HandCoins className="w-4 h-4" />
                  ยื่นคำขอกู้เงินใหม่
                </>
              )}
            </motion.button>
          </div>
        ) : viewMode === 'timeline' ? (
          <div className="space-y-4 pt-1">
            {groupedByDate.map((yGroup) => (
              <div key={yGroup.year} className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-[#0F2547] glass-inset px-3.5 py-2.5 rounded-2xl">
                  <Calendar className="w-4 h-4 text-[#0284C7]" />
                  <span>ปี พ.ศ. {yGroup.yearBe}</span>
                </div>

                <div className="space-y-4 sm:pl-3">
                  {yGroup.months.map((mGroup) => (
                    <div key={`${yGroup.year}-${mGroup.month}`} className="space-y-2.5">
                      <div className="text-xs font-semibold text-sky-900 px-1.5">
                        เดือน{mGroup.monthName} {yGroup.yearBe}
                      </div>

                      {mGroup.days.map((dGroup) => (
                        <div
                          key={`${yGroup.year}-${mGroup.month}-${dGroup.day}`}
                          className="glass-inset rounded-3xl p-3 sm:p-4 space-y-2.5"
                        >
                          <div className="text-[11px] font-semibold text-slate-600 flex items-center justify-between px-1">
                            <span>
                              วันที่ {dGroup.day} {mGroup.monthName} {yGroup.yearBe}
                            </span>
                            <span className="font-mono text-slate-500">
                              {dGroup.items.length} สัญญา
                            </span>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {dGroup.items.map(({ contract: c, counterpartyName }) => {
                              const remaining = Math.max(
                                0,
                                round2(c.totalRepayable - (c.verifiedPaidTotal || 0))
                              );
                              const isDraft = c.status === 'draft';
                              return (
                                <motion.div
                                  key={c.id}
                                  whileHover={{ y: -1 }}
                                  whileTap={{ scale: 0.99 }}
                                  onClick={() =>
                                    isDraft && role === 'lender'
                                      ? onEditDraft(c.id)
                                      : onSelectContract(c.id)
                                  }
                                  className="glass-card rounded-2xl p-4 hover:shadow-md transition-all cursor-pointer flex flex-col justify-between gap-3"
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5 text-sm font-bold text-[#0F2547] truncate">
                                        <UserCheck className="w-4 h-4 text-[#0284C7] shrink-0" />
                                        <span className="truncate">{counterpartyName}</span>
                                      </div>
                                      <div className="text-xs font-mono text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                                        <span>{c.contractNumber}</span>
                                        {c.contractTime && (
                                          <span className="inline-flex items-center gap-0.5 text-[11px] text-slate-500">
                                            · <Clock className="w-3 h-3" /> {c.contractTime} น.
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                    <span
                                      className={`text-[11px] font-semibold shrink-0 whitespace-nowrap ${
                                        c.status === 'active'
                                          ? 'text-[#0284C7]'
                                          : c.status === 'completed'
                                            ? 'text-emerald-700'
                                            : c.status === 'draft'
                                              ? 'text-sky-700'
                                              : c.status === 'cancelled'
                                                ? 'text-red-700'
                                                : 'text-amber-700'
                                      }`}
                                    >
                                      {CONTRACT_STATUS_LABELS[c.status]}
                                    </span>
                                  </div>

                                  {c.status === 'active' && c.disbursementStatus && (
                                    <div
                                      className={`text-[11px] font-semibold ${
                                        c.disbursementStatus === 'transferred'
                                          ? 'text-emerald-700'
                                          : 'text-amber-700'
                                      }`}
                                    >
                                      {DISBURSEMENT_TRANSFER_LABELS[c.disbursementStatus]}
                                    </div>
                                  )}

                                  <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-slate-200/50">
                                    <div>
                                      <span className="text-[11px] text-slate-500 block">
                                        เงินต้น
                                      </span>
                                      <span className="font-mono font-bold text-[#0F2547] tabular-nums">
                                        {formatCurrencyTHB(c.principalAmount)} ฿
                                      </span>
                                    </div>
                                    <div className="text-right">
                                      <span className="text-[11px] text-slate-500 block">
                                        คงเหลือจริง
                                      </span>
                                      <span className="font-mono font-bold text-[#0284C7] tabular-nums">
                                        {formatCurrencyTHB(remaining)} ฿
                                      </span>
                                    </div>
                                  </div>

                                  <div className="flex items-center justify-between gap-2 pt-1">
                                    {isDraft && role === 'lender' ? (
                                      <>
                                        <button
                                          type="button"
                                          disabled={deletingDraftId === c.id}
                                          onClick={(e) => void handleDeleteDraftClick(e, c.id)}
                                          className="inline-flex items-center gap-1 px-2.5 min-h-[40px] text-xs font-medium text-red-600 hover:bg-red-50/70 rounded-xl transition-colors cursor-pointer"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                          {deletingDraftId === c.id ? 'กำลังลบ...' : 'ลบร่าง'}
                                        </button>
                                        <span className="inline-flex items-center gap-1.5 px-3 min-h-[40px] text-[#0284C7] text-xs font-semibold">
                                          <Edit3 className="w-3.5 h-3.5" />
                                          แก้ไขแบบร่างต่อ
                                        </span>
                                      </>
                                    ) : (
                                      <>
                                        <span className="text-[11px] text-slate-500 font-mono">
                                          ดอกเบี้ย {c.annualInterestRate}%/ปี
                                        </span>
                                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0284C7]">
                                          เปิดดูรายละเอียด
                                          <ChevronRight className="w-4 h-4" />
                                        </span>
                                      </>
                                    )}
                                  </div>
                                </motion.div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <>
            <div className="md:hidden space-y-3">
              {filteredItems.map(({ contract: c, counterpartyName }) => {
                const remaining = Math.max(
                  0,
                  round2(c.totalRepayable - (c.verifiedPaidTotal || 0))
                );
                const isDraft = c.status === 'draft';
                return (
                  <motion.div
                    key={c.id}
                    whileTap={{ scale: 0.99 }}
                    onClick={() =>
                      isDraft && role === 'lender'
                        ? onEditDraft(c.id)
                        : onSelectContract(c.id)
                    }
                    className="glass-card rounded-2xl p-4 space-y-2.5 cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-[#0F2547] truncate">
                          {counterpartyName}
                        </div>
                        <div className="text-xs font-mono text-slate-500">
                          {c.contractNumber} · {formatThaiDateTime(c.contractDate, c.contractTime)}
                        </div>
                      </div>
                      <span className="text-xs font-semibold text-[#0284C7] whitespace-nowrap shrink-0">
                        {CONTRACT_STATUS_LABELS[c.status]}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-200/50">
                      <span className="text-slate-500">
                        เงินต้น{' '}
                        <strong className="font-mono text-[#0F2547] tabular-nums">
                          {formatCurrencyTHB(c.principalAmount)} ฿
                        </strong>
                      </span>
                      <span className="text-slate-500">
                        คงเหลือ{' '}
                        <strong className="font-mono text-[#0284C7] tabular-nums">
                          {formatCurrencyTHB(remaining)} ฿
                        </strong>
                      </span>
                    </div>
                  </motion.div>
                );
              })}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200/70 text-slate-500">
                    <th className="py-2.5 px-3 text-left font-medium">เลขที่สัญญา</th>
                    <th className="py-2.5 px-3 text-left font-medium">
                      {role === 'lender' ? 'ผู้กู้' : 'ผู้ให้กู้'}
                    </th>
                    <th className="py-2.5 px-3 text-left font-medium">วันที่ทำสัญญา</th>
                    <th className="py-2.5 px-3 text-right font-medium">เงินต้น</th>
                    <th className="py-2.5 px-3 text-right font-medium">ดอกเบี้ย</th>
                    <th className="py-2.5 px-3 text-right font-medium">คงเหลือจริง</th>
                    <th className="py-2.5 px-3 text-left font-medium">สถานะ</th>
                    <th className="py-2.5 px-3 text-right font-medium">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/50">
                  {filteredItems.map(({ contract: c, counterpartyName }) => {
                    const remaining = Math.max(
                      0,
                      round2(c.totalRepayable - (c.verifiedPaidTotal || 0))
                    );
                    const isDraft = c.status === 'draft';
                    return (
                      <tr
                        key={c.id}
                        onClick={() =>
                          isDraft && role === 'lender'
                            ? onEditDraft(c.id)
                            : onSelectContract(c.id)
                        }
                        className="hover:bg-white/50 transition-colors cursor-pointer"
                      >
                        <td className="py-3 px-3 font-mono font-semibold text-[#0F2547]">
                          {c.contractNumber}
                        </td>
                        <td className="py-3 px-3 text-slate-800">{counterpartyName}</td>
                        <td className="py-3 px-3 font-mono text-slate-600">
                          {formatThaiDateTime(c.contractDate, c.contractTime)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums">
                          {formatCurrencyTHB(c.principalAmount)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums">
                          {c.annualInterestRate}%
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums text-[#0F2547]">
                          {formatCurrencyTHB(remaining)}
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`font-semibold ${
                              c.status === 'active'
                                ? 'text-[#0284C7]'
                                : c.status === 'completed'
                                  ? 'text-emerald-700'
                                  : c.status === 'cancelled'
                                    ? 'text-red-700'
                                    : 'text-amber-700'
                            }`}
                          >
                            {CONTRACT_STATUS_LABELS[c.status]}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right">
                          <span className="inline-flex items-center gap-1 text-[#0284C7] font-semibold">
                            {isDraft && role === 'lender' ? 'แก้ไขร่างต่อ' : 'เปิดดู'}
                            <ChevronRight className="w-3.5 h-3.5" />
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Lender Loan Request Approval & Rejection Modal */}
      {reviewingRequest && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
          onClick={() => !reviewSubmitting && setReviewingRequest(null)}
        >
          <div
            className="glass-panel rounded-3xl w-full max-w-3xl max-h-[92dvh] overflow-y-auto p-5 sm:p-7 space-y-5 my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200/70">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-[#0F2547]">
                  พิจารณาคำขอกู้เงิน {reviewingRequest.requestNumber}
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  ผู้ยื่นคำขอ: {reviewingRequest.borrowerSnapshot.fullName} ·{' '}
                  {formatThaiDateTime(reviewingRequest.requestDate, reviewingRequest.requestTime)}
                </p>
              </div>
              <button
                type="button"
                disabled={reviewSubmitting}
                onClick={() => setReviewingRequest(null)}
                aria-label="ปิดหน้าต่าง"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-800 hover:bg-white/60 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {reviewError && (
              <div className="bg-red-50/90 border border-red-200 rounded-2xl p-3 text-xs text-red-800 space-y-2">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                  <span>{reviewError}</span>
                </div>
                {(reviewError.includes('Realtime Database') ||
                  reviewError.includes('database.rules.json')) && <RtdbPermissionGuide />}
              </div>
            )}

            {/* Borrower Summary & Receiving Account */}
            <div className="glass-inset rounded-2xl p-4 space-y-2 text-xs">
              <div className="font-bold text-[#0F2547] flex items-center gap-1.5">
                <UserCheck className="w-4 h-4 text-[#0284C7]" />
                ข้อมูลผู้กู้และบัญชีรับโอนเงิน
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-slate-700">
                <div>ชื่อ-สกุล: <strong>{reviewingRequest.borrowerSnapshot.fullName}</strong></div>
                <div className="font-mono">
                  บัตร ปชช.: {displayPartyNationalId(reviewingRequest.borrowerSnapshot)}
                </div>
                <div className="font-mono">โทร: {reviewingRequest.borrowerSnapshot.phone}</div>
                <div>อีเมล: {reviewingRequest.borrowerSnapshot.email || '-'}</div>
                <div className="sm:col-span-2">
                  ที่อยู่ตามทะเบียนบ้าน: {reviewingRequest.borrowerSnapshot.registeredAddress}
                </div>
                <div className="sm:col-span-2 flex items-center gap-1.5 font-semibold text-[#0F2547] pt-1">
                  <Landmark className="w-3.5 h-3.5 text-[#0284C7] shrink-0" />
                  <span>
                    บัญชีรับเงิน: {reviewingRequest.receivingBankName} ·{' '}
                    {reviewingRequest.receivingAccountNo} ({reviewingRequest.receivingAccountName})
                  </span>
                </div>
              </div>
            </div>

            <form onSubmit={handleApproveRequestSubmit} className="space-y-4">
              {/* Lender Identity */}
              <div className="glass-card rounded-2xl p-4 space-y-3">
                <div className="text-xs font-bold text-[#0F2547]">
                  ข้อมูลผู้ให้กู้ (บันทึกลงในสัญญา)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block text-slate-600 mb-1">ชื่อ-นามสกุลผู้ให้กู้ *</label>
                    <input
                      type="text"
                      value={lenderFullName}
                      onChange={(e) => setLenderFullName(e.target.value)}
                      className="glass-input"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">
                      เลขประจำตัวประชาชน 13 หลัก{' '}
                      {userPii?.nationalIdHash ? `(${displayPartyNationalId(userPii)})` : '*'}
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={13}
                      value={lenderRawId}
                      onChange={(e) => setLenderRawId(normalizeThaiIdInput(e.target.value))}
                      placeholder={
                        userPii?.nationalIdHash
                          ? 'ใช้เลขเดิมได้ หรือกรอกใหม่ 13 หลัก'
                          : 'กรอกเลขบัตรประชาชน 13 หลัก'
                      }
                      className="glass-input font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">เบอร์โทรศัพท์ผู้ให้กู้ *</label>
                    <input
                      type="tel"
                      value={lenderPhone}
                      onChange={(e) => setLenderPhone(e.target.value)}
                      className="glass-input font-mono"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">สถานที่ทำสัญญา</label>
                    <input
                      type="text"
                      value={approvedContractLocation}
                      onChange={(e) => setApprovedContractLocation(e.target.value)}
                      className="glass-input"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-slate-600 mb-1">ที่อยู่ตามทะเบียนบ้านผู้ให้กู้ *</label>
                    <input
                      type="text"
                      value={lenderAddress}
                      onChange={(e) => setLenderAddress(e.target.value)}
                      className="glass-input"
                      required
                    />
                  </div>
                </div>
              </div>

              {/* Approved Loan Parameters */}
              <div className="glass-card rounded-2xl p-4 space-y-3">
                <div className="text-xs font-bold text-[#0F2547]">
                  กำหนดยอดอนุมัติ เงื่อนไขดอกเบี้ย และระยะเวลาผ่อน
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="block text-slate-600 mb-1">ยอดเงินอนุมัติ (บาท) *</label>
                    <input
                      type="number"
                      min="1"
                      step="0.01"
                      value={approvedPrincipalInput}
                      onChange={(e) => setApprovedPrincipalInput(e.target.value)}
                      className="glass-input font-mono font-bold"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">อัตราดอกเบี้ย (% ต่อปี, สูงสุด 15%)</label>
                    <input
                      type="number"
                      min="0"
                      max="15"
                      step="0.1"
                      value={approvedRateInput}
                      onChange={(e) => setApprovedRateInput(e.target.value)}
                      className="glass-input font-mono"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">รูปแบบการผ่อน</label>
                    <select
                      value={approvedRepaymentType}
                      onChange={(e) => setApprovedRepaymentType(e.target.value as RepaymentType)}
                      className="glass-input"
                    >
                      <option value="monthly">ผ่อนรายเดือน (ลดต้นลดดอกเมื่อปิดก่อน)</option>
                      <option value="lump_sum">ชำระครั้งเดียวเมื่อครบกำหนด</option>
                    </select>
                  </div>
                </div>

                {approvedRepaymentType === 'monthly' && (
                  <div className="space-y-2 pt-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-slate-600 mr-1">เลือกงวดเดือน:</span>
                      {MONTHLY_TERM_PRESETS.map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setApprovedMonthlyCountInput(String(m))}
                          className={`px-3 min-h-[34px] rounded-xl text-xs font-semibold cursor-pointer ${
                            approvedMonthlyCount === m
                              ? 'glass-btn-navy'
                              : 'glass-inset text-slate-700 hover:bg-white'
                          }`}
                        >
                          {m} เดือน
                        </button>
                      ))}
                      <input
                        type="number"
                        min="1"
                        max="120"
                        value={approvedMonthlyCountInput}
                        onChange={(e) => setApprovedMonthlyCountInput(e.target.value)}
                        aria-label="จำนวนงวดเดือน"
                        className="glass-input !w-20 !py-1.5 font-mono text-center"
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <div>
                    <label className="block text-slate-600 mb-1">วันที่ทำสัญญา</label>
                    <input
                      type="date"
                      value={approvedContractDate}
                      onChange={(e) => setApprovedContractDate(e.target.value)}
                      className="glass-input font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">เวลาทำสัญญา</label>
                    <input
                      type="time"
                      value={approvedContractTime}
                      onChange={(e) => setApprovedContractTime(e.target.value)}
                      className="glass-input font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">วันที่เริ่มชำระงวดแรก</label>
                    <input
                      type="date"
                      value={approvedRepaymentStartDate}
                      onChange={(e) => setApprovedRepaymentStartDate(e.target.value)}
                      className="glass-input font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">วิธีโอนเงินให้ผู้กู้</label>
                    <select
                      value={approvedDisbursementMethod}
                      onChange={(e) =>
                        setApprovedDisbursementMethod(e.target.value as DisbursementMethod)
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

                {approvedRepaymentType === 'lump_sum' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <div>
                      <label className="block text-slate-600 mb-1">วันที่ครบกำหนดชำระคืนทั้งหมด</label>
                      <input
                        type="date"
                        value={approvedMaturityDate}
                        onChange={(e) => setApprovedMaturityDate(e.target.value)}
                        className="glass-input font-mono"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs text-slate-600 mb-1">
                    หมายเหตุถึงผู้กู้ / เงื่อนไขเพิ่มเติมในสัญญา (ถ้ามี)
                  </label>
                  <input
                    type="text"
                    value={reviewerNote}
                    onChange={(e) => setReviewerNote(e.target.value)}
                    placeholder="เช่น อนุมัติยอดตามคำขอ กรุณาตรวจสอบตารางงวดและลงนามภายใน 24 ชม."
                    className="glass-input text-xs"
                  />
                </div>
              </div>

              {/* Calculation Preview */}
              {reviewCalculation && (
                <div className="glass-inset rounded-2xl p-4 space-y-2 text-xs">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {reviewCalculation.fixedMonthlyInstallment !== undefined && (
                      <div>
                        <span className="text-[11px] text-slate-500 block">ค่างวดรายเดือน</span>
                        <span className="font-mono font-bold text-[#0284C7] tabular-nums">
                          {formatCurrencyTHB(reviewCalculation.fixedMonthlyInstallment)} ฿
                        </span>
                      </div>
                    )}
                    <div>
                      <span className="text-[11px] text-slate-500 block">ดอกเบี้ยรวม</span>
                      <span className="font-mono font-bold text-[#0F2547] tabular-nums">
                        {formatCurrencyTHB(reviewCalculation.totalInterest)} ฿
                      </span>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-500 block">รวมชำระทั้งสิ้น</span>
                      <span className="font-mono font-bold text-emerald-700 tabular-nums">
                        {formatCurrencyTHB(reviewCalculation.totalRepayable)} ฿
                      </span>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-500 block">อากรแสตมป์</span>
                      <span className="font-mono font-semibold text-slate-700 tabular-nums">
                        {formatCurrencyTHB(reviewCalculation.stampDutyAmount)} ฿
                      </span>
                    </div>
                  </div>
                  {!reviewCalculation.legalPassed && (
                    <div className="text-red-700 font-medium">
                      {reviewCalculation.legalErrors.join(' ')}
                    </div>
                  )}
                </div>
              )}

              {showRejectBox && (
                <div className="bg-red-50/85 border border-red-200 rounded-2xl p-4 space-y-2.5">
                  <label className="block text-xs font-bold text-red-900">
                    ระบุเหตุผลที่ไม่อนุมัติคำขอกู้ (จะแจ้งเตือนไปยังผู้กู้)
                  </label>
                  <textarea
                    rows={2}
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="เช่น ยอดขอสูงเกินวงเงินที่ให้กู้ได้ในขณะนี้ หรือข้อมูลติดต่อยังไม่ครบ"
                    className="glass-input text-xs"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowRejectBox(false)}
                      className="px-3 min-h-[38px] glass-btn-ghost text-xs font-semibold rounded-xl cursor-pointer"
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="button"
                      disabled={reviewSubmitting}
                      onClick={() => void handleRejectRequestSubmit()}
                      className="px-4 min-h-[38px] bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-60"
                    >
                      ยืนยันไม่อนุมัติคำขอ
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 pt-2">
                {!showRejectBox ? (
                  <button
                    type="button"
                    disabled={reviewSubmitting}
                    onClick={() => setShowRejectBox(true)}
                    className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] text-xs font-semibold text-red-600 hover:bg-red-50/70 rounded-2xl cursor-pointer"
                  >
                    <XCircle className="w-4 h-4" />
                    ไม่อนุมัติคำขอนี้
                  </button>
                ) : (
                  <div />
                )}

                <button
                  type="submit"
                  disabled={reviewSubmitting || (reviewCalculation ? !reviewCalculation.legalPassed : false)}
                  className="inline-flex items-center justify-center gap-2 px-6 min-h-[46px] glass-btn-primary text-xs sm:text-sm font-semibold rounded-2xl cursor-pointer disabled:opacity-60"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {reviewSubmitting
                    ? 'กำลังสร้างสัญญาและส่งแจ้งเตือน...'
                    : 'อนุมัติยอดและส่งสัญญาให้ผู้กู้ลงนาม'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
