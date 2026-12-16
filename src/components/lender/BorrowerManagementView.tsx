import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Bell,
  CheckCircle2,
  FilePlus2,
  FileText,
  History,
  Pencil,
  Phone,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { formatFirestoreErrorMessage } from '../../lib/firebase';
import {
  deleteBorrowerByLender,
  fetchGlobalAuditLogs,
  updateBorrowerAccountByLender,
  updateBorrowerByLender,
} from '../../lib/firestoreService';
import {
  CONTRACT_STATUS_LABELS,
  displayPartyNationalId,
  formatCurrencyTHB,
  formatThaiDate,
  generateBorrowerCode,
  isInstallmentOverdue,
  PAYMENT_STATUS_LABELS,
  round2,
} from '../../lib/thaiLegal';
import type {
  AppNotification,
  AuditLogEntry,
  BorrowerAccountStatus,
  BorrowerRegistryRecord,
  LoanContract,
  LoanInstallment,
  LoanPayment,
  PersonDirectoryEntry,
} from '../../types/loan';
import { MarqueeText } from '../MarqueeText';
import { RtdbPermissionGuide } from '../RtdbPermissionGuide';

export interface UnifiedBorrowerProfile {
  key: string;
  uid?: string;
  borrowerCode: string;
  fullName: string;
  phone: string;
  email: string;
  nationalIdMasked: string;
  nationalIdHash: string;
  registeredAddress: string;
  currentAddress: string;
  occupation?: string;
  monthlyIncome?: number;
  accountStatus: BorrowerAccountStatus;
  lenderNote?: string;
  createdAt?: string;
  contracts: LoanContract[];
  remainingPrincipal: number;
  totalBorrowed: number;
  totalPaid: number;
  nextDueDate: string | null;
  overdueCount: number;
  pendingPaymentCount: number;
  isRegisteredInRegistry: boolean;
}

const ACCOUNT_STATUS_LABELS: Record<BorrowerAccountStatus, string> = {
  active: 'ใช้งานปกติ (ยืนยันแล้ว)',
  pending_kyc: 'รออัปเดตข้อมูลตัวตน',
  suspended: 'ระงับสิทธิ์ชั่วคราว',
};

interface EditBorrowerFormState {
  fullName: string;
  phone: string;
  email: string;
  occupation: string;
  monthlyIncome: string;
  registeredAddress: string;
  currentAddress: string;
  accountStatus: BorrowerAccountStatus;
  lenderNote: string;
}

interface BorrowerManagementViewProps {
  lenderUid: string;
  borrowers: BorrowerRegistryRecord[];
  people: PersonDirectoryEntry[];
  contracts: LoanContract[];
  installmentsMap: Record<string, LoanInstallment[]>;
  paymentsMap: Record<string, LoanPayment[]>;
  notifications: AppNotification[];
  selectedBorrowerKey: string | null;
  onSelectBorrowerKey: (key: string | null) => void;
  onSelectContract: (contractId: string) => void;
  onCreateContractForBorrower: (person: PersonDirectoryEntry) => void;
  onNavigatePayments: () => void;
}

export const BorrowerManagementView: React.FC<BorrowerManagementViewProps> = ({
  lenderUid,
  borrowers,
  people,
  contracts,
  installmentsMap,
  paymentsMap,
  notifications,
  selectedBorrowerKey,
  onSelectBorrowerKey,
  onSelectContract,
  onCreateContractForBorrower,
  onNavigatePayments,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'active' | 'pending_kyc' | 'suspended' | 'overdue'
  >('all');
  const [sortBy, setSortBy] = useState<'recent' | 'principal_desc' | 'name' | 'overdue'>('recent');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [editStatus, setEditStatus] = useState<BorrowerAccountStatus>('active');
  const [editNote, setEditNote] = useState('');
  const [savingStatus, setSavingStatus] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [detailAuditLogs, setDetailAuditLogs] = useState<
    Array<AuditLogEntry & { contractNumber?: string }>
  >([]);

  // Global feedback toast/banner for edit & delete operations
  const [actionBanner, setActionBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  // Edit Borrower Modal State
  const [editingTarget, setEditingTarget] = useState<UnifiedBorrowerProfile | null>(null);
  const [editForm, setEditForm] = useState<EditBorrowerFormState>({
    fullName: '',
    phone: '',
    email: '',
    occupation: '',
    monthlyIncome: '',
    registeredAddress: '',
    currentAddress: '',
    accountStatus: 'active',
    lenderNote: '',
  });
  const [savingEditModal, setSavingEditModal] = useState(false);
  const [editModalError, setEditModalError] = useState<string | null>(null);

  // Delete Borrower Modal State
  const [deletingTarget, setDeletingTarget] = useState<UnifiedBorrowerProfile | null>(null);
  const [deleteAssociatedContracts, setDeleteAssociatedContracts] = useState(true);
  const [deletingSubmitting, setDeletingSubmitting] = useState(false);
  const [deleteModalError, setDeleteModalError] = useState<string | null>(null);

  const unifiedBorrowers = useMemo<UnifiedBorrowerProfile[]>(() => {
    const map = new Map<string, UnifiedBorrowerProfile>();
    const todayIso = new Date().toISOString().slice(0, 10);

    const resolveKey = (
      uid?: string,
      idHash?: string,
      fullName?: string,
      phone?: string
    ): string => {
      if (uid && uid.trim()) return `uid:${uid.trim()}`;
      if (idHash && idHash.trim()) return `hash:${idHash.trim()}`;
      return `name:${(fullName || '').trim().toLowerCase()}|${(phone || '').trim()}`;
    };

    // 1. Registered borrowers from RTDB borrowers/{uid}
    for (const b of borrowers) {
      const key = resolveKey(b.uid, b.nationalIdHash, b.fullName, b.phone);
      map.set(key, {
        key,
        uid: b.uid,
        borrowerCode: b.borrowerCode || generateBorrowerCode(b.uid),
        fullName: b.fullName || b.email || 'ผู้กู้ลงทะเบียน',
        phone: b.phone || '-',
        email: b.email || '',
        nationalIdMasked: b.nationalIdMasked || '',
        nationalIdHash: b.nationalIdHash || '',
        registeredAddress: b.registeredAddress || '',
        currentAddress: b.currentAddress || '',
        occupation: b.occupation,
        monthlyIncome: b.monthlyIncome,
        accountStatus: b.accountStatus || 'pending_kyc',
        lenderNote: b.lenderNote || '',
        createdAt: b.createdAt || b.updatedAt,
        contracts: [],
        remainingPrincipal: 0,
        totalBorrowed: 0,
        totalPaid: 0,
        nextDueDate: null,
        overdueCount: 0,
        pendingPaymentCount: 0,
        isRegisteredInRegistry: true,
      });
    }

    // 2. Merge directory entries tagged as borrower
    for (const p of people) {
      if (p.roleTag !== 'borrower') continue;
      const existingByHash = p.nationalIdHash
        ? Array.from(map.values()).find((x) => x.nationalIdHash === p.nationalIdHash)
        : undefined;
      if (existingByHash) {
        if (!existingByHash.registeredAddress && p.registeredAddress) {
          existingByHash.registeredAddress = p.registeredAddress;
        }
        if (!existingByHash.currentAddress && p.currentAddress) {
          existingByHash.currentAddress = p.currentAddress;
        }
        if ((existingByHash.phone === '-' || !existingByHash.phone) && p.phone) {
          existingByHash.phone = p.phone;
        }
        if (!existingByHash.email && p.email) {
          existingByHash.email = p.email;
        }
        continue;
      }
      const key = resolveKey(undefined, p.nationalIdHash, p.fullName, p.phone);
      if (!map.has(key)) {
        map.set(key, {
          key,
          borrowerCode: generateBorrowerCode(p.nationalIdHash || p.id),
          fullName: p.fullName || 'ไม่ระบุชื่อผู้กู้',
          phone: p.phone || '-',
          email: p.email || '',
          nationalIdMasked: p.nationalIdMasked || '',
          nationalIdHash: p.nationalIdHash || '',
          registeredAddress: p.registeredAddress || '',
          currentAddress: p.currentAddress || '',
          accountStatus: 'active',
          createdAt: typeof p.updatedAt === 'string' ? p.updatedAt : undefined,
          contracts: [],
          remainingPrincipal: 0,
          totalBorrowed: 0,
          totalPaid: 0,
          nextDueDate: null,
          overdueCount: 0,
          pendingPaymentCount: 0,
          isRegisteredInRegistry: false,
        });
      }
    }

    // 3. Attach real contracts, installments, and payments
    for (const c of contracts) {
      const snap = c.borrowerSnapshot;
      let target: UnifiedBorrowerProfile | undefined;

      if (c.borrowerId) {
        target = map.get(`uid:${c.borrowerId}`);
      }
      if (!target && snap.nationalIdHash) {
        target = Array.from(map.values()).find((x) => x.nationalIdHash === snap.nationalIdHash);
      }
      if (!target) {
        const fallbackKey = resolveKey(
          c.borrowerId || undefined,
          snap.nationalIdHash,
          snap.fullName,
          snap.phone
        );
        target = map.get(fallbackKey);
        if (!target) {
          target = {
            key: fallbackKey,
            uid: c.borrowerId || undefined,
            borrowerCode: generateBorrowerCode(c.borrowerId || snap.nationalIdHash || c.id),
            fullName: snap.fullName || 'ไม่ระบุชื่อผู้กู้',
            phone: snap.phone || '-',
            email: snap.email || '',
            nationalIdMasked: snap.nationalIdMasked || '',
            nationalIdHash: snap.nationalIdHash || '',
            registeredAddress: snap.registeredAddress || '',
            currentAddress: snap.currentAddress || '',
            accountStatus: 'active',
            createdAt: typeof c.createdAt === 'string' ? c.createdAt : c.contractDate,
            contracts: [],
            remainingPrincipal: 0,
            totalBorrowed: 0,
            totalPaid: 0,
            nextDueDate: null,
            overdueCount: 0,
            pendingPaymentCount: 0,
            isRegisteredInRegistry: false,
          };
          map.set(fallbackKey, target);
        }
      }

      if (!target.registeredAddress && snap.registeredAddress) {
        target.registeredAddress = snap.registeredAddress;
      }
      if ((target.phone === '-' || !target.phone) && snap.phone) {
        target.phone = snap.phone;
      }
      if (!target.email && snap.email) {
        target.email = snap.email;
      }
      target.contracts.push(c);

      if (c.status === 'active' || c.status === 'completed') {
        target.totalBorrowed = round2(target.totalBorrowed + (Number(c.principalAmount) || 0));
        target.totalPaid = round2(target.totalPaid + (Number(c.verifiedPaidTotal) || 0));
      }
      if (c.status === 'active') {
        const rem = Math.max(0, (Number(c.principalAmount) || 0) - (Number(c.verifiedPaidPrincipal) || 0));
        target.remainingPrincipal = round2(target.remainingPrincipal + rem);

        const insts = installmentsMap[c.id] || [];
        for (const inst of insts) {
          if (inst.status !== 'paid') {
            if (!target.nextDueDate || (inst.dueDate && inst.dueDate < target.nextDueDate)) {
              target.nextDueDate = inst.dueDate;
            }
          }
          if (isInstallmentOverdue(inst, todayIso)) {
            target.overdueCount += 1;
          }
        }
      }

      const pays = paymentsMap[c.id] || [];
      target.pendingPaymentCount += pays.filter((p) => p.status === 'pending_verification').length;
    }

    return Array.from(map.values());
  }, [borrowers, people, contracts, installmentsMap, paymentsMap]);

  const selectedBorrower = useMemo(
    () => unifiedBorrowers.find((b) => b.key === selectedBorrowerKey) || null,
    [unifiedBorrowers, selectedBorrowerKey]
  );

  useEffect(() => {
    if (!selectedBorrower) {
      setDetailAuditLogs([]);
      return;
    }
    setEditStatus(selectedBorrower.accountStatus);
    setEditNote(selectedBorrower.lenderNote || '');
    setStatusMessage(null);

    if (selectedBorrower.contracts.length > 0) {
      void fetchGlobalAuditLogs(selectedBorrower.contracts).then(setDetailAuditLogs);
    } else {
      setDetailAuditLogs([]);
    }
  }, [selectedBorrower]);

  const filteredBorrowers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = unifiedBorrowers.filter((b) => {
      if (statusFilter === 'overdue' && b.overdueCount === 0) return false;
      if (
        statusFilter !== 'all' &&
        statusFilter !== 'overdue' &&
        b.accountStatus !== statusFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        b.fullName.toLowerCase().includes(q) ||
        b.borrowerCode.toLowerCase().includes(q) ||
        b.phone.toLowerCase().includes(q) ||
        b.email.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'principal_desc') return b.remainingPrincipal - a.remainingPrincipal;
      if (sortBy === 'name') return a.fullName.localeCompare(b.fullName, 'th');
      if (sortBy === 'overdue') return b.overdueCount - a.overdueCount;
      return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    });
  }, [unifiedBorrowers, searchQuery, statusFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredBorrowers.length / pageSize));
  const pagedBorrowers = filteredBorrowers.slice((page - 1) * pageSize, page * pageSize);

  const openEditModal = (borrower: UnifiedBorrowerProfile) => {
    setEditModalError(null);
    setEditingTarget(borrower);
    setEditForm({
      fullName: borrower.fullName,
      phone: borrower.phone === '-' ? '' : borrower.phone,
      email: borrower.email,
      occupation: borrower.occupation || '',
      monthlyIncome:
        borrower.monthlyIncome !== undefined && borrower.monthlyIncome > 0
          ? String(borrower.monthlyIncome)
          : '',
      registeredAddress: borrower.registeredAddress,
      currentAddress: borrower.currentAddress,
      accountStatus: borrower.accountStatus,
      lenderNote: borrower.lenderNote || '',
    });
  };

  const handleSaveEditModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTarget) return;
    setSavingEditModal(true);
    setEditModalError(null);
    setActionBanner(null);

    try {
      const parsedIncome = editForm.monthlyIncome.trim()
        ? Number(editForm.monthlyIncome)
        : undefined;
      await updateBorrowerByLender(lenderUid, {
        borrowerUid: editingTarget.uid,
        nationalIdHash: editingTarget.nationalIdHash || undefined,
        existingNationalIdMasked: editingTarget.nationalIdMasked || undefined,
        fullName: editForm.fullName,
        phone: editForm.phone,
        email: editForm.email,
        occupation: editForm.occupation,
        monthlyIncome:
          parsedIncome !== undefined && Number.isFinite(parsedIncome) ? parsedIncome : undefined,
        registeredAddress: editForm.registeredAddress,
        currentAddress: editForm.currentAddress,
        accountStatus: editForm.accountStatus,
        lenderNote: editForm.lenderNote,
      });
      setActionBanner({
        type: 'ok',
        text: `บันทึกการแก้ไขข้อมูลผู้กู้ "${editForm.fullName.trim()}" เรียบร้อยแล้ว`,
      });
      setEditingTarget(null);
    } catch (err) {
      setEditModalError(`บันทึกข้อมูลไม่สำเร็จ: ${formatFirestoreErrorMessage(err)}`);
    } finally {
      setSavingEditModal(false);
    }
  };

  const openDeleteModal = (borrower: UnifiedBorrowerProfile) => {
    setDeleteModalError(null);
    setDeletingTarget(borrower);
    setDeleteAssociatedContracts(borrower.contracts.length > 0);
  };

  const handleConfirmDeleteBorrower = async () => {
    if (!deletingTarget) return;
    setDeletingSubmitting(true);
    setDeleteModalError(null);
    setActionBanner(null);

    try {
      const res = await deleteBorrowerByLender(lenderUid, {
        borrowerUid: deletingTarget.uid,
        nationalIdHash: deletingTarget.nationalIdHash || undefined,
        contracts: deletingTarget.contracts,
        deleteAssociatedContracts:
          deletingTarget.contracts.length > 0 ? deleteAssociatedContracts : false,
      });

      const deletedName = deletingTarget.fullName;
      if (selectedBorrowerKey === deletingTarget.key) {
        onSelectBorrowerKey(null);
      }
      setDeletingTarget(null);
      setActionBanner({
        type: 'ok',
        text:
          res.deletedContracts > 0
            ? `ลบข้อมูลผู้กู้ "${deletedName}" และสัญญาที่เกี่ยวข้อง ${res.deletedContracts} รายการเรียบร้อยแล้ว`
            : `ลบข้อมูลผู้กู้ "${deletedName}" ออกจากทะเบียนเรียบร้อยแล้ว`,
      });
    } catch (err) {
      setDeleteModalError(`ลบข้อมูลผู้กู้ไม่สำเร็จ: ${formatFirestoreErrorMessage(err)}`);
    } finally {
      setDeletingSubmitting(false);
    }
  };

  const handleSaveBorrowerStatus = async () => {
    if (!selectedBorrower?.uid) return;
    setSavingStatus(true);
    setStatusMessage(null);
    try {
      await updateBorrowerAccountByLender(lenderUid, selectedBorrower.uid, {
        accountStatus: editStatus,
        lenderNote: editNote,
      });
      setStatusMessage({ type: 'ok', text: 'อัปเดตสถานะบัญชีผู้กู้เรียบร้อยแล้ว' });
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: `บันทึกไม่สำเร็จ: ${formatFirestoreErrorMessage(err)}`,
      });
    } finally {
      setSavingStatus(false);
    }
  };

  const toPersonDirectoryEntry = (b: UnifiedBorrowerProfile): PersonDirectoryEntry => ({
    id: b.uid || b.borrowerCode,
    uid: b.uid || '',
    roleTag: 'borrower',
    fullName: b.fullName,
    nationalIdMasked: b.nationalIdMasked,
    nationalIdHash: b.nationalIdHash,
    registeredAddress: b.registeredAddress,
    currentAddress: b.currentAddress,
    phone: b.phone === '-' ? '' : b.phone,
    email: b.email,
  });

  // -------------------------------------------------------------------------
  // Modals (Edit & Delete Borrower) rendered in both list and detail view
  // -------------------------------------------------------------------------
  const modalsMarkup = (
    <>
      {editingTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !savingEditModal && setEditingTarget(null)}
        >
          <div
            className="bg-white rounded-3xl border border-slate-200 max-w-2xl w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="min-w-0 space-y-0.5">
                <div className="text-[11px] font-mono font-bold text-[#0866D8]">
                  {editingTarget.borrowerCode}
                </div>
                <h3 className="text-base sm:text-lg font-extrabold text-[#062B59]">
                  แก้ไขข้อมูลผู้กู้
                </h3>
              </div>
              <button
                type="button"
                disabled={savingEditModal}
                onClick={() => setEditingTarget(null)}
                aria-label="ปิดหน้าต่างแก้ไขผู้กู้"
                className="min-w-[40px] min-h-[40px] rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {editModalError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{editModalError}</span>
              </div>
            )}

            <form onSubmit={handleSaveEditModal} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">
                    ชื่อ-นามสกุลผู้กู้ *
                  </label>
                  <input
                    type="text"
                    required
                    value={editForm.fullName}
                    onChange={(e) => setEditForm((f) => ({ ...f, fullName: e.target.value }))}
                    className="glass-input text-xs"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">เบอร์โทรศัพท์</label>
                  <input
                    type="tel"
                    value={editForm.phone}
                    onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))}
                    className="glass-input text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">อีเมล</label>
                  <input
                    type="email"
                    value={editForm.email}
                    onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))}
                    className="glass-input text-xs"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">สถานะบัญชี</label>
                  <select
                    value={editForm.accountStatus}
                    onChange={(e) =>
                      setEditForm((f) => ({
                        ...f,
                        accountStatus: e.target.value as BorrowerAccountStatus,
                      }))
                    }
                    className="glass-input text-xs font-semibold"
                  >
                    <option value="active">ใช้งานปกติ (ยืนยันแล้ว)</option>
                    <option value="pending_kyc">รออัปเดตข้อมูลตัวตน</option>
                    <option value="suspended">ระงับสิทธิ์ชั่วคราว</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">อาชีพ</label>
                  <input
                    type="text"
                    value={editForm.occupation}
                    onChange={(e) => setEditForm((f) => ({ ...f, occupation: e.target.value }))}
                    className="glass-input text-xs"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">
                    รายได้ต่อเดือน (บาท)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={100}
                    value={editForm.monthlyIncome}
                    onChange={(e) =>
                      setEditForm((f) => ({ ...f, monthlyIncome: e.target.value }))
                    }
                    className="glass-input text-xs font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-600 mb-1">
                  ที่อยู่ตามทะเบียนบ้าน
                </label>
                <textarea
                  rows={2}
                  value={editForm.registeredAddress}
                  onChange={(e) =>
                    setEditForm((f) => ({ ...f, registeredAddress: e.target.value }))
                  }
                  className="glass-input text-xs"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-600 mb-1">ที่อยู่ปัจจุบัน</label>
                <textarea
                  rows={2}
                  value={editForm.currentAddress}
                  onChange={(e) =>
                    setEditForm((f) => ({ ...f, currentAddress: e.target.value }))
                  }
                  className="glass-input text-xs"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-600 mb-1">
                  หมายเหตุผู้ให้กู้ (บันทึกภายใน)
                </label>
                <textarea
                  rows={2}
                  value={editForm.lenderNote}
                  onChange={(e) => setEditForm((f) => ({ ...f, lenderNote: e.target.value }))}
                  className="glass-input text-xs"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={savingEditModal}
                  onClick={() => setEditingTarget(null)}
                  className="px-4 min-h-[44px] rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer whitespace-nowrap"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={savingEditModal}
                  className="px-5 min-h-[44px] rounded-xl royal-btn font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  {savingEditModal ? 'กำลังบันทึก...' : 'บันทึกข้อมูลผู้กู้'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deletingTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !deletingSubmitting && setDeletingTarget(null)}
        >
          <div
            className="bg-white rounded-3xl border border-red-200 max-w-lg w-full p-5 sm:p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-red-50 border border-red-200 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5 text-red-700" />
                </div>
                <div className="min-w-0 space-y-0.5">
                  <h3 className="text-base font-extrabold text-red-900">ยืนยันการลบข้อมูลผู้กู้</h3>
                  <div className="text-xs text-slate-600 truncate">
                    {deletingTarget.fullName} ({deletingTarget.borrowerCode})
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={deletingSubmitting}
                onClick={() => setDeletingTarget(null)}
                aria-label="ปิดหน้าต่างลบผู้กู้"
                className="min-w-[38px] min-h-[38px] rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {deleteModalError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 space-y-2">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{deleteModalError}</span>
                </div>
                {(deleteModalError.includes('Realtime Database') ||
                  deleteModalError.includes('PERMISSION_DENIED')) && <RtdbPermissionGuide />}
              </div>
            )}

            <div className="p-3.5 rounded-2xl bg-red-50/70 border border-red-200 text-xs text-red-900 space-y-1.5 leading-relaxed">
              <p>
                การดำเนินการนี้จะลบระเบียนของ <strong>{deletingTarget.fullName}</strong>{' '}
                ออกจากทะเบียนผู้กู้และสมุดรายชื่อผู้ติดต่อของระบบ
              </p>
              {deletingTarget.contracts.length > 0 && (
                <div className="flex items-start gap-2 pt-1 text-red-800 font-semibold">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    ผู้กู้รายนี้มีสัญญาในระบบอยู่จำนวน {deletingTarget.contracts.length} สัญญา (ยอดเงินต้นคงเหลือ{' '}
                    {formatCurrencyTHB(deletingTarget.remainingPrincipal)} ฿)
                  </span>
                </div>
              )}
            </div>

            {deletingTarget.contracts.length > 0 && (
              <label className="flex items-start gap-2.5 p-3 rounded-2xl border border-slate-200 bg-[#F5F8FC] cursor-pointer text-xs">
                <input
                  type="checkbox"
                  checked={deleteAssociatedContracts}
                  onChange={(e) => setDeleteAssociatedContracts(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-red-600 cursor-pointer"
                />
                <span className="text-slate-700 leading-relaxed">
                  <strong>ลบสัญญาที่เกี่ยวข้องทั้งหมด ({deletingTarget.contracts.length} สัญญา)</strong>{' '}
                  รวมถึงตารางผ่อนชำระและประวัติการชำระเงินของผู้กู้รายนี้ด้วย (หากไม่เลือก ข้อมูลสัญญาเดิมจะยังคงถูกอ้างอิงในรายชื่อ)
                </span>
              </label>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={deletingSubmitting}
                onClick={() => setDeletingTarget(null)}
                className="px-4 min-h-[44px] rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={deletingSubmitting}
                onClick={handleConfirmDeleteBorrower}
                className="px-5 min-h-[44px] rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {deletingSubmitting ? 'กำลังลบข้อมูล...' : 'ยืนยันลบผู้กู้'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );

  // -------------------------------------------------------------------------
  // Borrower Detail Subview
  // -------------------------------------------------------------------------
  if (selectedBorrower) {
    const borrowerPayments = selectedBorrower.contracts
      .flatMap((c) =>
        (paymentsMap[c.id] || []).map((p) => ({
          payment: p,
          contractNumber: c.contractNumber,
        }))
      )
      .sort((a, b) =>
        String(b.payment.createdAt || '').localeCompare(String(a.payment.createdAt || ''))
      );

    const borrowerContractIds = new Set(selectedBorrower.contracts.map((c) => c.id));
    const relatedNotifications = notifications.filter(
      (n) => n.contractId && borrowerContractIds.has(n.contractId)
    );

    return (
      <div className="space-y-5">
        {modalsMarkup}

        {actionBanner && (
          <div
            className={`p-3.5 rounded-2xl border text-xs flex items-center justify-between gap-3 ${
              actionBanner.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {actionBanner.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <MarqueeText text={actionBanner.text} />
            </div>
            <button
              type="button"
              onClick={() => setActionBanner(null)}
              className="text-xs font-bold underline cursor-pointer shrink-0"
            >
              ปิด
            </button>
          </div>
        )}

        {/* Header Bar */}
        <div className="royal-wave-header rounded-3xl p-5 text-white flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => onSelectBorrowerKey(null)}
              aria-label="กลับไปรายชื่อผู้กู้"
              className="min-w-[44px] min-h-[44px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="text-xs font-mono text-[#E8B94F]">{selectedBorrower.borrowerCode}</div>
              <h2 className="text-lg sm:text-xl font-extrabold">
                <MarqueeText text={selectedBorrower.fullName} />
              </h2>
              <div className="text-xs text-sky-100">
                <MarqueeText
                  text={`${ACCOUNT_STATUS_LABELS[selectedBorrower.accountStatus]} · ${
                    selectedBorrower.phone || '-'
                  }${selectedBorrower.email ? ` · ${selectedBorrower.email}` : ''}`}
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openEditModal(selectedBorrower)}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 min-h-[44px] rounded-2xl bg-white/15 hover:bg-white/25 border border-white/20 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>แก้ไขข้อมูล</span>
            </button>
            <button
              type="button"
              onClick={() => openDeleteModal(selectedBorrower)}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 min-h-[44px] rounded-2xl bg-red-600/90 hover:bg-red-700 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>ลบผู้กู้</span>
            </button>
            <button
              type="button"
              onClick={() => onCreateContractForBorrower(toPersonDirectoryEntry(selectedBorrower))}
              className="inline-flex items-center justify-center gap-2 px-4 min-h-[44px] rounded-2xl bg-[#E8B94F] hover:bg-[#dca93a] text-[#062B59] text-xs font-bold whitespace-nowrap cursor-pointer shadow-sm"
            >
              <FilePlus2 className="w-4 h-4" />
              <span>สร้างสัญญาใหม่</span>
            </button>
          </div>
        </div>

        {/* Summary Metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white rounded-2xl p-4 border border-slate-200">
            <div className="text-[11px] font-semibold text-slate-500">จำนวนสัญญา</div>
            <div className="text-2xl font-extrabold font-mono text-[#062B59] mt-1 tabular-nums">
              {selectedBorrower.contracts.length}
            </div>
          </div>
          <div className="bg-[#EAF4FF] rounded-2xl p-4 border border-[#0866D8]/25">
            <div className="text-[11px] font-semibold text-[#062B59]">เงินต้นคงเหลือ</div>
            <div className="text-xl font-extrabold font-mono text-[#0866D8] mt-1 tabular-nums">
              {formatCurrencyTHB(selectedBorrower.remainingPrincipal)} ฿
            </div>
          </div>
          <div className="bg-white rounded-2xl p-4 border border-slate-200">
            <div className="text-[11px] font-semibold text-slate-500">ยอดปล่อยกู้รวม</div>
            <div className="text-xl font-extrabold font-mono text-[#062B59] mt-1 tabular-nums">
              {formatCurrencyTHB(selectedBorrower.totalBorrowed)} ฿
            </div>
          </div>
          <div className="bg-white rounded-2xl p-4 border border-slate-200">
            <div className="text-[11px] font-semibold text-slate-500">ชำระแล้ว (ยืนยันแล้ว)</div>
            <div className="text-xl font-extrabold font-mono text-emerald-700 mt-1 tabular-nums">
              {formatCurrencyTHB(selectedBorrower.totalPaid)} ฿
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Column: Profile Info & Status Control */}
          <div className="lg:col-span-5 space-y-5">
            <div className="bg-white rounded-3xl p-5 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 text-[#062B59]">
                <div className="flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-[#0866D8]" />
                  <h3 className="text-sm font-bold">ข้อมูลบัญชีและตัวตนผู้กู้</h3>
                </div>
                <button
                  type="button"
                  onClick={() => openEditModal(selectedBorrower)}
                  className="text-xs font-semibold text-[#0866D8] hover:underline cursor-pointer whitespace-nowrap"
                >
                  แก้ไข
                </button>
              </div>
              <dl className="space-y-2.5 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500 shrink-0">เลขบัตรประชาชน</dt>
                  <dd className="font-mono font-semibold text-[#062B59]">
                    {displayPartyNationalId({ nationalIdMasked: selectedBorrower.nationalIdMasked })}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500 shrink-0">โทรศัพท์</dt>
                  <dd className="font-mono font-semibold text-[#062B59]">
                    {selectedBorrower.phone || '-'}
                  </dd>
                </div>
                <div className="flex justify-between gap-2 items-center">
                  <dt className="text-slate-500 shrink-0">อีเมล</dt>
                  <dd className="font-medium text-[#062B59] min-w-0 max-w-[220px] text-right">
                    <MarqueeText text={selectedBorrower.email || '-'} />
                  </dd>
                </div>
                {selectedBorrower.occupation && (
                  <div className="flex justify-between gap-2 items-center">
                    <dt className="text-slate-500 shrink-0">อาชีพ</dt>
                    <dd className="font-medium text-[#062B59] min-w-0 max-w-[220px] text-right">
                      <MarqueeText text={selectedBorrower.occupation} />
                    </dd>
                  </div>
                )}
                {selectedBorrower.monthlyIncome !== undefined && (
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500 shrink-0">รายได้ต่อเดือน</dt>
                    <dd className="font-mono font-semibold text-[#062B59] tabular-nums">
                      {formatCurrencyTHB(selectedBorrower.monthlyIncome)} ฿
                    </dd>
                  </div>
                )}
                <div className="pt-1 border-t border-slate-100">
                  <dt className="text-slate-500 mb-0.5">ที่อยู่ตามทะเบียนบ้าน</dt>
                  <dd className="text-slate-700 leading-relaxed">
                    <MarqueeText text={selectedBorrower.registeredAddress || '-'} />
                  </dd>
                </div>
                {selectedBorrower.currentAddress && (
                  <div>
                    <dt className="text-slate-500 mb-0.5">ที่อยู่ปัจจุบัน</dt>
                    <dd className="text-slate-700 leading-relaxed">
                      <MarqueeText text={selectedBorrower.currentAddress} />
                    </dd>
                  </div>
                )}
              </dl>
            </div>

            {selectedBorrower.isRegisteredInRegistry && selectedBorrower.uid && (
              <div className="bg-white rounded-3xl p-5 border border-slate-200 space-y-3">
                <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100 text-[#062B59]">
                  <ShieldCheck className="w-4 h-4 text-[#0866D8]" />
                  <h3 className="text-sm font-bold">จัดการสถานะบัญชีผู้กู้ด่วน</h3>
                </div>
                {statusMessage && (
                  <div
                    className={`p-3 rounded-xl text-xs flex items-start gap-2 ${
                      statusMessage.type === 'ok'
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'bg-red-50 text-red-800 border border-red-200'
                    }`}
                  >
                    {statusMessage.type === 'ok' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <span>{statusMessage.text}</span>
                  </div>
                )}
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-600">สถานะบัญชี</label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as BorrowerAccountStatus)}
                    className="glass-input text-xs font-semibold"
                  >
                    <option value="active">ใช้งานปกติ (ยืนยันแล้ว)</option>
                    <option value="pending_kyc">รออัปเดตข้อมูลตัวตน</option>
                    <option value="suspended">ระงับสิทธิ์ชั่วคราว</option>
                  </select>
                </div>
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-600">
                    หมายเหตุผู้ให้กู้ (เก็บเป็นการภายใน)
                  </label>
                  <textarea
                    rows={2}
                    value={editNote}
                    onChange={(e) => setEditNote(e.target.value)}
                    placeholder="บันทึกเพิ่มเติมเกี่ยวกับประวัติการติดต่อหรือการชำระเงิน..."
                    className="glass-input text-xs"
                  />
                </div>
                <button
                  type="button"
                  disabled={savingStatus}
                  onClick={handleSaveBorrowerStatus}
                  className="w-full min-h-[44px] royal-btn rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {savingStatus ? 'กำลังบันทึก...' : 'บันทึกการเปลี่ยนแปลงสถานะ'}
                </button>
              </div>
            )}
          </div>

          {/* Right Column: Contracts, Payments, Notifications & Audit */}
          <div className="lg:col-span-7 space-y-5">
            {/* Contracts */}
            <div className="bg-white rounded-3xl p-5 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                <div className="flex items-center gap-2 text-[#062B59]">
                  <FileText className="w-4 h-4 text-[#0866D8]" />
                  <h3 className="text-sm font-bold">
                    สัญญาทั้งหมดของผู้กู้ ({selectedBorrower.contracts.length})
                  </h3>
                </div>
              </div>
              {selectedBorrower.contracts.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">
                  ผู้กู้รายนี้ยังไม่มีสัญญากู้ยืมกับระบบ
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {selectedBorrower.contracts.map((c) => {
                    const remP = Math.max(
                      0,
                      (c.principalAmount || 0) - (c.verifiedPaidPrincipal || 0)
                    );
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => onSelectContract(c.id)}
                        className="w-full py-3 px-2 rounded-xl hover:bg-[#F5F8FC] flex items-center justify-between gap-3 text-left cursor-pointer"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold font-mono text-[#062B59]">
                            <MarqueeText text={c.contractNumber} />
                          </div>
                          <div className="text-[11px] text-slate-500">
                            <MarqueeText
                              text={`${CONTRACT_STATUS_LABELS[c.status] || c.status} · วันทำสัญญา ${formatThaiDate(
                                c.contractDate
                              )} · ครบกำหนด ${formatThaiDate(c.maturityDate)}`}
                            />
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-xs font-mono font-bold text-[#062B59] tabular-nums">
                            {formatCurrencyTHB(c.principalAmount)} ฿
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                            คงเหลือ {formatCurrencyTHB(remP)} ฿
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Payments Queue & History */}
            <div className="bg-white rounded-3xl p-5 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                <h3 className="text-sm font-bold text-[#062B59]">
                  ประวัติการชำระและรายการรอตรวจสอบ ({borrowerPayments.length})
                </h3>
                {selectedBorrower.pendingPaymentCount > 0 && (
                  <button
                    type="button"
                    onClick={onNavigatePayments}
                    className="text-xs font-semibold text-amber-700 hover:underline cursor-pointer whitespace-nowrap"
                  >
                    ตรวจสลิป ({selectedBorrower.pendingPaymentCount})
                  </button>
                )}
              </div>
              {borrowerPayments.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">
                  ยังไม่มีรายการชำระเงินจากผู้กู้รายนี้
                </p>
              ) : (
                <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                  {borrowerPayments.map(({ payment, contractNumber }) => (
                    <div
                      key={payment.id}
                      className="py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-[#062B59] font-mono">
                          <MarqueeText
                            text={`${contractNumber} · งวดที่ ${payment.installmentNumber}`}
                          />
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {formatThaiDate(payment.paymentDate)} ·{' '}
                          {PAYMENT_STATUS_LABELS[payment.status]}
                        </div>
                      </div>
                      <div className="font-mono font-bold text-[#062B59] shrink-0 tabular-nums">
                        {formatCurrencyTHB(payment.amount)} ฿
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Notifications & Audit */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-white rounded-3xl p-4 border border-slate-200 space-y-2.5">
                <div className="flex items-center gap-2 text-[#062B59] pb-2 border-b border-slate-100">
                  <Bell className="w-4 h-4 text-[#0866D8]" />
                  <h4 className="text-xs font-bold">
                    แจ้งเตือนที่เกี่ยวข้อง ({relatedNotifications.length})
                  </h4>
                </div>
                {relatedNotifications.length === 0 ? (
                  <p className="text-[11px] text-slate-500 py-3 text-center">ไม่มีแจ้งเตือน</p>
                ) : (
                  <div className="space-y-2 max-h-48 overflow-y-auto">
                    {relatedNotifications.slice(0, 6).map((n) => (
                      <div key={n.id} className="text-[11px] border-b border-slate-100 pb-1.5 min-w-0">
                        <div className="font-semibold text-[#062B59]">
                          <MarqueeText text={n.title} />
                        </div>
                        <div className="text-slate-500">
                          <MarqueeText text={n.message} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white rounded-3xl p-4 border border-slate-200 space-y-2.5">
                <div className="flex items-center gap-2 text-[#062B59] pb-2 border-b border-slate-100">
                  <History className="w-4 h-4 text-[#0866D8]" />
                  <h4 className="text-xs font-bold">
                    Audit Logs ({detailAuditLogs.length})
                  </h4>
                </div>
                {detailAuditLogs.length === 0 ? (
                  <p className="text-[11px] text-slate-500 py-3 text-center">ยังไม่มีประวัติ</p>
                ) : (
                  <div className="space-y-2 max-h-48 overflow-y-auto">
                    {detailAuditLogs.slice(0, 8).map((log) => (
                      <div key={log.id} className="text-[11px] border-b border-slate-100 pb-1.5 min-w-0">
                        <div className="font-semibold text-[#062B59]">
                          <MarqueeText text={`${log.contractNumber || ''} · ${log.action}`} />
                        </div>
                        <div className="text-slate-500">
                          <MarqueeText text={log.details} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Borrower Directory Table / List
  // -------------------------------------------------------------------------
  return (
    <div className="space-y-5">
      {modalsMarkup}

      <div className="royal-wave-header rounded-3xl p-5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="w-11 h-11 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5 text-[#E8B94F]" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg sm:text-xl font-bold">จัดการผู้กู้ (Borrower Registry)</h2>
            <p className="text-xs text-sky-100 leading-relaxed mt-0.5">
              รายชื่อผู้กู้ที่ลงทะเบียนและคู่สัญญาทั้งหมด ({unifiedBorrowers.length} ราย) สามารถแก้ไขข้อมูล ระงับสิทธิ์ ลบผู้กู้ และสร้างสัญญาได้โดยตรง
            </p>
          </div>
        </div>
      </div>

      {actionBanner && (
        <div
          className={`p-3.5 rounded-2xl border text-xs flex items-center justify-between gap-3 ${
            actionBanner.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <div className="flex items-start gap-2 min-w-0">
            {actionBanner.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span className="leading-relaxed break-words">{actionBanner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionBanner(null)}
            className="text-xs font-bold underline cursor-pointer shrink-0"
          >
            ปิด
          </button>
        </div>
      )}

      {/* Filters Bar */}
      <div className="bg-white rounded-3xl p-4 sm:p-5 border border-slate-200 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="ค้นหาชื่อผู้กู้ รหัสผู้กู้ เบอร์โทร หรืออีเมล..."
              className="glass-input !pl-10"
            />
          </div>

          <div className="grid grid-cols-2 sm:flex sm:items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as typeof statusFilter);
                setPage(1);
              }}
              aria-label="กรองตามสถานะผู้กู้"
              className="glass-input sm:!w-auto text-xs font-semibold"
            >
              <option value="all">สถานะทั้งหมด</option>
              <option value="active">ใช้งานปกติ</option>
              <option value="pending_kyc">รออัปเดตตัวตน</option>
              <option value="suspended">ระงับสิทธิ์ชั่วคราว</option>
              <option value="overdue">มีงวดเกินกำหนด</option>
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              aria-label="เรียงลำดับผู้กู้"
              className="glass-input sm:!w-auto text-xs font-semibold"
            >
              <option value="recent">เรียง: เพิ่ม/อัปเดตล่าสุด</option>
              <option value="principal_desc">เรียง: เงินต้นคงเหลือสูงสุด</option>
              <option value="overdue">เรียง: งวดเกินกำหนดมากสุด</option>
              <option value="name">เรียง: ชื่อ ก-ฮ</option>
            </select>
          </div>
        </div>

        {/* Desktop Table */}
        {pagedBorrowers.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <Users className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-[#062B59]">ไม่พบข้อมูลผู้กู้ที่ตรงกับเงื่อนไข</p>
            <p className="text-xs text-slate-500">
              ผู้กู้ที่สมัครสมาชิกหรือมีสัญญาในระบบจะปรากฏในทะเบียนนี้โดยอัตโนมัติ
            </p>
          </div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 font-semibold">
                    <th className="py-3 px-3">ชื่อ-นามสกุล / รหัสผู้กู้</th>
                    <th className="py-3 px-3">เบอร์ติดต่อ</th>
                    <th className="py-3 px-3">สถานะบัญชี</th>
                    <th className="py-3 px-3 text-right">สัญญา</th>
                    <th className="py-3 px-3 text-right">เงินต้นคงเหลือ</th>
                    <th className="py-3 px-3">กำหนดชำระถัดไป</th>
                    <th className="py-3 px-3 text-right">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagedBorrowers.map((b) => (
                    <tr key={b.key} className="hover:bg-[#F5F8FC] transition-colors">
                      <td className="py-3 px-3 max-w-[230px]">
                        <div className="font-bold text-[#062B59]">
                          <MarqueeText text={b.fullName} />
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {b.borrowerCode}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-700 whitespace-nowrap">
                        {b.phone}
                      </td>
                      <td className="py-3 px-3 max-w-[180px]">
                        <div
                          className={`text-[11px] font-semibold ${
                            b.accountStatus === 'suspended'
                              ? 'text-red-700'
                              : b.accountStatus === 'pending_kyc'
                                ? 'text-amber-700'
                                : 'text-emerald-700'
                          }`}
                        >
                          <MarqueeText text={ACCOUNT_STATUS_LABELS[b.accountStatus]} />
                        </div>
                        {b.overdueCount > 0 && (
                          <div className="text-[11px] font-bold text-red-700">
                            ค้างเกินกำหนด {b.overdueCount} งวด
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold text-[#062B59] tabular-nums">
                        {b.contracts.length}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-[#0866D8] tabular-nums whitespace-nowrap">
                        {formatCurrencyTHB(b.remainingPrincipal)} ฿
                      </td>
                      <td className="py-3 px-3 text-slate-600 whitespace-nowrap">
                        {b.nextDueDate ? formatThaiDate(b.nextDueDate) : '-'}
                      </td>
                      <td className="py-3 px-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSelectBorrowerKey(b.key)}
                            className="px-2.5 min-h-[36px] rounded-xl bg-[#EAF4FF] hover:bg-[#d8ebff] text-[#062B59] font-semibold whitespace-nowrap cursor-pointer"
                          >
                            รายละเอียด
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(b)}
                            aria-label={`แก้ไขข้อมูล ${b.fullName}`}
                            className="inline-flex items-center gap-1 px-2.5 min-h-[36px] rounded-xl border border-slate-200 hover:bg-slate-100 text-[#062B59] font-semibold whitespace-nowrap cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>แก้ไข</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openDeleteModal(b)}
                            aria-label={`ลบผู้กู้ ${b.fullName}`}
                            className="inline-flex items-center gap-1 px-2.5 min-h-[36px] rounded-xl border border-red-200 bg-red-50/70 hover:bg-red-100 text-red-700 font-semibold whitespace-nowrap cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>ลบ</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onCreateContractForBorrower(toPersonDirectoryEntry(b))}
                            className="px-2.5 min-h-[36px] rounded-xl bg-[#062B59] hover:bg-[#093b78] text-white font-semibold whitespace-nowrap cursor-pointer"
                          >
                            สร้างสัญญา
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List */}
            <div className="md:hidden space-y-3">
              {pagedBorrowers.map((b) => (
                <div
                  key={b.key}
                  className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-white"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-[#062B59]">
                        <MarqueeText text={b.fullName} />
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                        {b.borrowerCode} · <Phone className="w-3 h-3 inline" /> {b.phone}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-mono font-bold text-[#0866D8] tabular-nums">
                        {formatCurrencyTHB(b.remainingPrincipal)} ฿
                      </div>
                      <div className="text-[11px] text-slate-500">{b.contracts.length} สัญญา</div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                    <div className="min-w-0 flex-1">
                      <MarqueeText text={ACCOUNT_STATUS_LABELS[b.accountStatus]} />
                    </div>
                    <span className="shrink-0">
                      งวดถัดไป: {b.nextDueDate ? formatThaiDate(b.nextDueDate) : '-'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onSelectBorrowerKey(b.key)}
                      className="min-h-[44px] rounded-xl bg-[#EAF4FF] text-[#062B59] text-xs font-bold cursor-pointer"
                    >
                      ดูรายละเอียด
                    </button>
                    <button
                      type="button"
                      onClick={() => onCreateContractForBorrower(toPersonDirectoryEntry(b))}
                      className="min-h-[44px] rounded-xl bg-[#062B59] text-white text-xs font-bold cursor-pointer"
                    >
                      สร้างสัญญา
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(b)}
                      className="min-h-[44px] rounded-xl border border-slate-200 bg-white text-[#062B59] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>แก้ไขผู้กู้</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openDeleteModal(b)}
                      className="min-h-[44px] rounded-xl border border-red-200 bg-red-50 text-red-700 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>ลบผู้กู้</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between pt-3 border-t border-slate-100 text-xs">
                <span className="text-slate-500">
                  หน้า {page} จาก {totalPages} ({filteredBorrowers.length} ราย)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="px-3 min-h-[38px] rounded-xl border border-slate-200 disabled:opacity-40 cursor-pointer font-semibold"
                  >
                    ก่อนหน้า
                  </button>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="px-3 min-h-[38px] rounded-xl border border-slate-200 disabled:opacity-40 cursor-pointer font-semibold"
                  >
                    ถัดไป
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
