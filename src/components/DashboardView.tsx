import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  Ban,
  Bell,
  Calendar,
  ChevronRight,
  Clock,
  Database,
  Edit3,
  Eye,
  FileCheck2,
  FilePlus2,
  FileText,
  FolderKanban,
  Phone,
  Search,
  Trash2,
  User,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { formatFirestoreErrorMessage } from '../lib/firebase';
import {
  DETAILED_CONTRACT_STATUS_LABELS,
  DISBURSEMENT_TRANSFER_LABELS,
  displayPartyNationalId,
  formatCurrencyTHB,
  formatThaiDate,
  formatThaiDateTime,
  getDetailedContractStatus,
  round2,
} from '../lib/thaiLegal';
import type {
  AppNotification,
  DetailedContractStatus,
  LoanContract,
  PersonDirectoryEntry,
  UserContractRecord,
} from '../types/loan';
import { MarqueeText } from './MarqueeText';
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

const STATUS_BADGE_CLASSES: Record<DetailedContractStatus, string> = {
  draft: 'bg-slate-100 text-slate-600 border-transparent',
  pending_borrower: 'bg-slate-100 text-slate-700 border-transparent',
  pending_lender: 'bg-amber-50 text-amber-700 border-transparent',
  signed_ready: 'bg-[#DCEEFF] text-[#0866D8] border-transparent',
  repaying: 'bg-[#DCEEFF] text-[#0866D8] border-transparent',
  completed: 'bg-emerald-50 text-emerald-700 border-transparent',
  cancelled: 'bg-red-50 text-red-700 border-transparent',
};

interface DashboardViewProps {
  uid: string;
  workspaceMode: 'lender' | 'borrower';
  singleRoleMode?: boolean;
  onChangeWorkspaceMode?: (mode: 'lender' | 'borrower') => void;
  contracts: LoanContract[];
  contractRecords: UserContractRecord[];
  people?: PersonDirectoryEntry[];
  notifications?: AppNotification[];
  loading: boolean;
  onCreateNew: () => void;
  onCreateWithPerson?: (person: PersonDirectoryEntry) => void;
  onEditDraft: (contractId: string) => void;
  onEditContract?: (contractId: string) => void;
  onDeleteDraft: (contractId: string) => Promise<void>;
  onCancelContract?: (contract: LoanContract, reason?: string) => Promise<void>;
  onDeleteContract?: (contract: LoanContract) => Promise<void>;
  onSelectContract: (contractId: string) => void;
  onMarkNotificationRead: (notifId: string) => void;
  onMarkAllNotificationsRead: () => void;
  onBack?: () => void;
}

type DbCategoryTab = 'date' | 'drafts' | 'contracts' | 'people';
type RoleFilter = 'all' | 'lender' | 'borrower';
type SortKey = 'newest' | 'due_soon' | 'principal_desc' | 'contract_number';

export const DashboardView: React.FC<DashboardViewProps> = ({
  uid,
  workspaceMode,
  singleRoleMode = false,
  onChangeWorkspaceMode,
  contracts,
  contractRecords,
  people = [],
  notifications = [],
  loading,
  onCreateNew,
  onCreateWithPerson,
  onEditDraft,
  onEditContract,
  onDeleteDraft,
  onCancelContract,
  onDeleteContract,
  onSelectContract,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onBack,
}) => {
  const [categoryTab, setCategoryTab] = useState<DbCategoryTab>('contracts');
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>(workspaceMode);

  useEffect(() => {
    setRoleFilter(workspaceMode);
    if (workspaceMode === 'borrower') {
      setCategoryTab((prev) => (prev === 'drafts' ? 'contracts' : prev));
    }
  }, [workspaceMode]);
  const [statusFilter, setStatusFilter] = useState<'all' | DetailedContractStatus>('all');
  const [sortKey, setSortKey] = useState<SortKey>('newest');
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [dayFilter, setDayFilter] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'timeline' | 'list'>('list');
  const [deletingDraftId, setDeletingDraftId] = useState<string | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [confirmCancelTarget, setConfirmCancelTarget] = useState<LoanContract | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<LoanContract | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [previewContractId, setPreviewContractId] = useState<string | null>(null);

  const unreadNotifications = useMemo(
    () => notifications.filter((n) => !n.isRead),
    [notifications]
  );

  const myContracts = useMemo(
    () => contracts.filter((c) => c.lenderId === uid || c.borrowerId === uid),
    [contracts, uid]
  );

  const recordById = useMemo(() => {
    const map = new Map<string, UserContractRecord>();
    contractRecords.forEach((r) => map.set(r.contractId, r));
    return map;
  }, [contractRecords]);

  const enrichedContracts = useMemo(() => {
    return myContracts.map((c) => {
      const isLender = c.lenderId === uid;
      const rec = recordById.get(c.id);
      const iso = c.contractDate || rec?.contractDate || '';
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
      const year = rec?.contractYear || (m ? parseInt(m[1], 10) : new Date().getFullYear());
      const month = rec?.contractMonth || (m ? parseInt(m[2], 10) : new Date().getMonth() + 1);
      const day = rec?.contractDay || (m ? parseInt(m[3], 10) : new Date().getDate());
      const counterpartyName = isLender
        ? c.borrowerSnapshot.fullName || rec?.counterpartyName || 'ยังไม่ระบุชื่อผู้กู้'
        : c.lenderSnapshot.fullName || rec?.counterpartyName || 'ผู้ให้กู้';
      const detailedStatus = getDetailedContractStatus(c);
      return {
        contract: c,
        isLender,
        year,
        month,
        day,
        counterpartyName,
        detailedStatus,
      };
    });
  }, [myContracts, recordById, uid]);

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

  const roleScopedContracts = useMemo(() => {
    if (roleFilter === 'lender') return myContracts.filter((c) => c.lenderId === uid);
    if (roleFilter === 'borrower') return myContracts.filter((c) => c.borrowerId === uid);
    return myContracts;
  }, [myContracts, roleFilter, uid]);

  const roleScopedEnriched = useMemo(() => {
    if (roleFilter === 'lender') return enrichedContracts.filter((x) => x.isLender);
    if (roleFilter === 'borrower') return enrichedContracts.filter((x) => !x.isLender);
    return enrichedContracts;
  }, [enrichedContracts, roleFilter]);

  const metrics = useMemo(() => {
    const total = roleScopedContracts.length;
    const drafts = roleScopedContracts.filter((c) => c.status === 'draft').length;
    const awaitingSignature = roleScopedContracts.filter(
      (c) => c.status === 'pending_borrower' || c.status === 'pending_lender'
    ).length;
    const active = roleScopedContracts.filter((c) => c.status === 'active').length;
    const completed = roleScopedContracts.filter((c) => c.status === 'completed').length;
    const outstandingPrincipal = round2(
      roleScopedContracts
        .filter((c) => c.status === 'active')
        .reduce(
          (sum, c) => sum + Math.max(0, c.principalAmount - (c.verifiedPaidPrincipal || 0)),
          0
        )
    );
    const totalVerifiedCollected = round2(
      roleScopedContracts.reduce((sum, c) => sum + (c.verifiedPaidTotal || 0), 0)
    );
    return {
      total,
      drafts,
      awaitingSignature,
      active,
      completed,
      outstandingPrincipal,
      totalVerifiedCollected,
    };
  }, [roleScopedContracts]);

  const statusCounts = useMemo(() => {
    const counts: Record<'all' | DetailedContractStatus, number> = {
      all: roleScopedEnriched.length,
      draft: 0,
      pending_borrower: 0,
      pending_lender: 0,
      signed_ready: 0,
      repaying: 0,
      completed: 0,
      cancelled: 0,
    };
    for (const item of roleScopedEnriched) {
      counts[item.detailedStatus] += 1;
    }
    return counts;
  }, [roleScopedEnriched]);

  const upcomingDueContracts = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const next14 = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
    return roleScopedContracts
      .filter((c) => c.status === 'active' && c.maturityDate && c.maturityDate <= next14)
      .sort((a, b) => a.maturityDate.localeCompare(b.maturityDate))
      .map((c) => ({
        ...c,
        isOverdue: c.maturityDate < today,
      }));
  }, [roleScopedContracts]);

  const recentPaymentsSummary = useMemo(() => {
    return roleScopedContracts.filter((c) => (c.verifiedPaidTotal || 0) > 0).slice(0, 4);
  }, [roleScopedContracts]);

  const filteredItems = useMemo(() => {
    const matched = enrichedContracts.filter((item) => {
      const c = item.contract;
      const matchesCategory =
        categoryTab === 'drafts'
          ? c.status === 'draft'
          : categoryTab === 'contracts'
            ? statusFilter === 'draft'
              ? c.status === 'draft'
              : true
            : true;

      const matchesRole =
        roleFilter === 'all'
          ? true
          : roleFilter === 'lender'
            ? item.isLender
            : !item.isLender;

      const matchesStatus =
        categoryTab === 'drafts' || statusFilter === 'all'
          ? true
          : item.detailedStatus === statusFilter;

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
        matchesRole &&
        matchesStatus &&
        matchesYear &&
        matchesMonth &&
        matchesDay &&
        matchesSearch
      );
    });

    return [...matched].sort((a, b) => {
      if (sortKey === 'due_soon') {
        return (a.contract.maturityDate || '9999-12-31').localeCompare(
          b.contract.maturityDate || '9999-12-31'
        );
      }
      if (sortKey === 'principal_desc') {
        return (b.contract.principalAmount || 0) - (a.contract.principalAmount || 0);
      }
      if (sortKey === 'contract_number') {
        return a.contract.contractNumber.localeCompare(b.contract.contractNumber);
      }
      return String(b.contract.updatedAt || b.contract.createdAt || '').localeCompare(
        String(a.contract.updatedAt || a.contract.createdAt || '')
      );
    });
  }, [
    enrichedContracts,
    categoryTab,
    roleFilter,
    statusFilter,
    yearFilter,
    monthFilter,
    dayFilter,
    searchQuery,
    sortKey,
  ]);

  const previewItem = useMemo(
    () => enrichedContracts.find((x) => x.contract.id === previewContractId) || null,
    [enrichedContracts, previewContractId]
  );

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
      if (previewContractId === contractId) setPreviewContractId(null);
    } catch (err: unknown) {
      setActionError(`ไม่สามารถลบแบบร่างได้: ${formatFirestoreErrorMessage(err)}`);
    } finally {
      setDeletingDraftId(null);
    }
  };

  const handleEditAction = (e: React.MouseEvent, contractId: string) => {
    e.stopPropagation();
    (onEditContract || onEditDraft)(contractId);
  };

  const openCancelModal = (e: React.MouseEvent, contract: LoanContract) => {
    e.stopPropagation();
    setActionError(null);
    setCancelReason('');
    setConfirmCancelTarget(contract);
  };

  const openDeleteModal = (e: React.MouseEvent, contract: LoanContract) => {
    e.stopPropagation();
    setActionError(null);
    setConfirmDeleteTarget(contract);
  };

  const confirmCancelAction = async () => {
    if (!confirmCancelTarget || !onCancelContract) return;
    const target = confirmCancelTarget;
    setActionBusyId(target.id);
    setActionError(null);
    try {
      await onCancelContract(target, cancelReason.trim() || undefined);
      setConfirmCancelTarget(null);
      setCancelReason('');
    } catch (err: unknown) {
      setActionError(`ไม่สามารถยกเลิกสัญญาได้: ${formatFirestoreErrorMessage(err)}`);
    } finally {
      setActionBusyId(null);
    }
  };

  const confirmDeleteAction = async () => {
    if (!confirmDeleteTarget) return;
    const target = confirmDeleteTarget;
    setActionBusyId(target.id);
    setActionError(null);
    try {
      if (onDeleteContract) {
        await onDeleteContract(target);
      } else if (target.status === 'draft') {
        await onDeleteDraft(target.id);
      }
      if (previewContractId === target.id) setPreviewContractId(null);
      setConfirmDeleteTarget(null);
    } catch (err: unknown) {
      setActionError(`ไม่สามารถลบสัญญาได้: ${formatFirestoreErrorMessage(err)}`);
    } finally {
      setActionBusyId(null);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* FinTech Contract Hub Header */}
      <div
        className={`rounded-3xl px-5 py-5 text-white flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
          roleFilter === 'borrower'
            ? 'bg-gradient-to-r from-[#0B4F6C] via-[#0866D8] to-[#0D9488]'
            : 'royal-wave-header'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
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
          <div className="min-w-0 flex-1">
            <h2 className="text-lg sm:text-xl font-bold">
              <MarqueeText
                text={
                  roleFilter === 'lender'
                    ? 'สัญญาที่ฉันให้กู้ (ฝั่งผู้ให้กู้)'
                    : roleFilter === 'borrower'
                      ? 'สัญญาที่ฉันกู้ยืม (ฝั่งผู้กู้)'
                      : 'คลังสัญญากู้ยืมทั้งหมด'
                }
              />
            </h2>
            <p className="text-xs text-sky-100">
              <MarqueeText
                text={
                  roleFilter === 'lender'
                    ? 'จัดการสัญญาที่ท่านเป็นผู้ให้กู้ แบบร่าง ส่งลิงก์เชิญ และสถานะรับชำระ'
                    : roleFilter === 'borrower'
                      ? 'ตรวจสอบสัญญาที่ท่านเป็นผู้กู้ ยืนยันตัวตนลงนาม และติดตามยอดผ่อน'
                      : 'ดูและเปรียบเทียบสัญญาทั้งหมดในบัญชีทั้งฝั่งผู้ให้กู้และผู้กู้'
                }
              />
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!singleRoleMode && (
            <div className="flex items-center gap-1 bg-white/12 p-1 rounded-2xl border border-white/15">
              {(
                [
                  { id: 'lender', label: 'ผู้ให้กู้' },
                  { id: 'borrower', label: 'ผู้กู้' },
                  { id: 'all', label: 'ทั้งหมด' },
                ] as const
              ).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    setRoleFilter(r.id);
                    if (r.id === 'borrower' && categoryTab === 'drafts') {
                      setCategoryTab('contracts');
                    }
                    if (r.id === 'lender' || r.id === 'borrower') {
                      onChangeWorkspaceMode?.(r.id);
                    }
                  }}
                  className={`px-3 min-h-[34px] rounded-xl text-[11px] font-bold cursor-pointer transition-colors whitespace-nowrap ${
                    roleFilter === r.id ? 'bg-white text-[#062B59]' : 'text-sky-100 hover:bg-white/10'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          )}

          {roleFilter !== 'borrower' && (
            <button
              type="button"
              onClick={onCreateNew}
              className="inline-flex items-center justify-center gap-2 px-4 min-h-[42px] rounded-2xl bg-[#E8B94F] hover:bg-[#dca93a] text-[#062B59] text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
            >
              <FilePlus2 className="w-4 h-4" />
              <span>สร้างสัญญาใหม่</span>
            </button>
          )}
        </div>
      </div>

      {actionError && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-3.5 text-xs text-red-800 space-y-2">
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

      {/* Unread Contract Alerts Strip */}
      {unreadNotifications.length > 0 && (
        <div className="bg-[#EAF4FF] rounded-3xl p-4 border border-[#0866D8]/25 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-[#062B59]">
              <Bell className="w-4 h-4 text-[#0866D8]" />
              <span>การแจ้งเตือนล่าสุด ({unreadNotifications.length} รายการใหม่)</span>
            </div>
            <button
              type="button"
              onClick={onMarkAllNotificationsRead}
              className="text-[11px] font-semibold text-[#0866D8] hover:underline cursor-pointer whitespace-nowrap"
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
                  if (notif.contractId) onSelectContract(notif.contractId);
                }}
                className="glass-card rounded-2xl p-3 text-left hover:border-[#0866D8]/40 transition-all cursor-pointer flex items-start justify-between gap-2.5"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="text-xs font-bold text-[#062B59]">
                    <MarqueeText text={notif.title} />
                  </div>
                  <div className="text-[11px] text-slate-600 line-clamp-2 leading-relaxed">
                    {notif.message}
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[#0866D8] shrink-0 mt-0.5" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Portfolio KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'สัญญาทั้งหมด', val: String(metrics.total), color: 'text-[#062B59]' },
          { label: 'ฉบับร่าง', val: String(metrics.drafts), color: 'text-slate-700' },
          { label: 'รอลงนาม', val: String(metrics.awaitingSignature), color: 'text-amber-700' },
          { label: 'มีผลบังคับใช้', val: String(metrics.active), color: 'text-[#0866D8]' },
          { label: 'ชำระครบแล้ว', val: String(metrics.completed), color: 'text-emerald-700' },
          {
            label: 'เงินต้นคงเหลือรวม',
            val: `${formatCurrencyTHB(metrics.outstandingPrincipal)} ฿`,
            color: 'text-[#062B59]',
            highlight: true,
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className={`rounded-2xl p-4 ${
              kpi.highlight
                ? 'glass-inset border border-[#0866D8]/25'
                : 'glass-card'
            }`}
          >
            <div className="text-[11px] font-medium text-slate-500">{kpi.label}</div>
            <div
              className={`${
                kpi.highlight ? 'text-base sm:text-lg break-words' : 'text-2xl'
              } font-bold font-mono tabular-nums ${kpi.color} mt-1`}
            >
              {kpi.val}
            </div>
          </div>
        ))}
      </div>

      {/* Upcoming Due Dates & Recent Verified Payments */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card rounded-3xl p-4 sm:p-5">
          <div className="flex items-center gap-2 text-[#062B59] pb-3 border-b border-slate-200/60 mb-2">
            <Bell className="w-4 h-4 text-[#0866D8]" />
            <h3 className="text-sm font-bold">กำหนดครบชำระภายใน 14 วัน</h3>
          </div>
          {upcomingDueContracts.length === 0 ? (
            <p className="text-xs text-slate-500 py-5 text-center">
              ไม่มีรายการครบกำหนดชำระภายใน 14 วันข้างหน้า
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {upcomingDueContracts.map((c) => {
                const isLender = c.lenderId === uid;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onSelectContract(c.id)}
                    className="w-full py-3 min-h-[52px] flex items-center justify-between gap-3 text-left hover:bg-[#F5F8FC] px-2.5 rounded-2xl transition-colors cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-[#062B59] font-mono">
                        <MarqueeText
                          text={`${c.contractNumber} · ${
                            isLender ? c.borrowerSnapshot.fullName : c.lenderSnapshot.fullName
                          }`}
                        />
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
                );
              })}
            </div>
          )}
        </div>

        <div className="glass-card rounded-3xl p-4 sm:p-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-2">
            <h3 className="text-sm font-bold text-[#062B59]">
              ความคืบหน้าการชำระเงินล่าสุด (ยืนยันแล้ว)
            </h3>
          </div>
          {recentPaymentsSummary.length === 0 ? (
            <p className="text-xs text-slate-500 py-5 text-center">
              ยังไม่มีรายการชำระเงินที่ได้รับการตรวจสอบและยืนยัน
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentPaymentsSummary.map((c) => {
                const isLender = c.lenderId === uid;
                const pct =
                  c.totalRepayable > 0
                    ? Math.min(100, Math.round((c.verifiedPaidTotal / c.totalRepayable) * 100))
                    : 0;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onSelectContract(c.id)}
                    className="w-full py-3 text-left hover:bg-[#F5F8FC] px-2.5 rounded-2xl transition-colors cursor-pointer space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-[#062B59] font-mono">
                          <MarqueeText text={c.contractNumber} />
                        </div>
                        <div className="text-[11px] text-slate-500">
                          <MarqueeText
                            text={
                              isLender ? c.borrowerSnapshot.fullName : c.lenderSnapshot.fullName
                            }
                          />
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
                    <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        style={{ width: `${pct}%` }}
                        className="h-full bg-emerald-500 rounded-full transition-all"
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Contract Detail Preview Card (when user selects "ดูตัวอย่าง") */}
      {previewItem && (
        <div className="glass-panel rounded-3xl p-5 border-2 border-[#0866D8]/35 space-y-4">
          <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-mono font-bold text-[#062B59]">
                  {previewItem.contract.contractNumber}
                </span>
                <span
                  className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-lg border ${
                    STATUS_BADGE_CLASSES[previewItem.detailedStatus]
                  }`}
                >
                  {DETAILED_CONTRACT_STATUS_LABELS[previewItem.detailedStatus]}
                </span>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-lg bg-[#EAF4FF] text-[#0866D8]">
                  ท่านเป็น: {previewItem.isLender ? 'ผู้ให้กู้' : 'ผู้กู้'}
                </span>
              </div>
              <div className="text-xs text-slate-600">
                คู่สัญญา: <strong>{previewItem.counterpartyName}</strong> · วันที่ทำสัญญา{' '}
                {formatThaiDateTime(previewItem.contract.contractDate, previewItem.contract.contractTime)}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setPreviewContractId(null)}
              aria-label="ปิดตัวอย่างสัญญา"
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-2xl bg-[#F5F8FC]">
              <div className="text-[11px] text-slate-500">เงินต้น</div>
              <div className="font-mono font-bold text-[#062B59] mt-0.5 tabular-nums">
                {formatCurrencyTHB(previewItem.contract.principalAmount)} ฿
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-[#F5F8FC]">
              <div className="text-[11px] text-slate-500">อัตราดอกเบี้ย</div>
              <div className="font-mono font-bold text-[#062B59] mt-0.5 tabular-nums">
                {previewItem.contract.annualInterestRate}% ต่อปี
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-[#F5F8FC]">
              <div className="text-[11px] text-slate-500">ครบกำหนดสัญญา</div>
              <div className="font-semibold text-[#062B59] mt-0.5">
                {formatThaiDate(previewItem.contract.maturityDate)}
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-[#EAF4FF]">
              <div className="text-[11px] text-[#062B59]/80">ยอดคงเหลือสุทธิ</div>
              <div className="font-mono font-bold text-[#0866D8] mt-0.5 tabular-nums">
                {formatCurrencyTHB(
                  Math.max(
                    0,
                    round2(
                      previewItem.contract.totalRepayable -
                        (previewItem.contract.verifiedPaidTotal || 0)
                    )
                  )
                )}{' '}
                ฿
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="text-xs text-slate-600 flex flex-wrap items-center gap-3">
              <span>
                ผู้กู้ลงนาม:{' '}
                <strong className={previewItem.contract.borrowerSignedAt ? 'text-emerald-700' : 'text-amber-700'}>
                  {previewItem.contract.borrowerSignedAt ? 'ลงนามแล้ว' : 'รอลงนาม'}
                </strong>
              </span>
              <span>
                ผู้ให้กู้ลงนาม:{' '}
                <strong className={previewItem.contract.lenderSignedAt ? 'text-emerald-700' : 'text-amber-700'}>
                  {previewItem.contract.lenderSignedAt ? 'ลงนามแล้ว' : 'รอลงนาม'}
                </strong>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {previewItem.isLender && (
                <>
                  <button
                    type="button"
                    onClick={(e) => handleEditAction(e, previewItem.contract.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-xl border border-[#0866D8]/30 bg-[#EAF4FF] hover:bg-sky-100 text-[#0866D8] text-xs font-bold cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>แก้ไข</span>
                  </button>
                  {previewItem.contract.status !== 'cancelled' && onCancelContract && (
                    <button
                      type="button"
                      disabled={actionBusyId === previewItem.contract.id}
                      onClick={(e) => openCancelModal(e, previewItem.contract)}
                      className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>ยกเลิก</span>
                    </button>
                  )}
                  {(onDeleteContract || previewItem.contract.status === 'draft') && (
                    <button
                      type="button"
                      disabled={actionBusyId === previewItem.contract.id}
                      onClick={(e) => openDeleteModal(e, previewItem.contract)}
                      className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>ลบ</span>
                    </button>
                  )}
                </>
              )}

              <button
                type="button"
                onClick={() =>
                  previewItem.contract.status === 'draft' && previewItem.isLender
                    ? (onEditContract || onEditDraft)(previewItem.contract.id)
                    : onSelectContract(previewItem.contract.id)
                }
                className="inline-flex items-center gap-1.5 px-5 min-h-[42px] royal-btn rounded-xl text-xs font-bold cursor-pointer"
              >
                <FileCheck2 className="w-4 h-4" />
                <span>
                  {previewItem.contract.status === 'draft' && previewItem.isLender
                    ? 'แก้ไขแบบร่างต่อ'
                    : 'เปิดเอกสารฉบับเต็ม / จัดการ'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Contract Repository */}
      <div className="glass-panel rounded-3xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-lg sm:text-xl font-extrabold text-[#062B59] flex items-center gap-2 tracking-tight">
              <Database className="w-4 h-4 text-[#0866D8]" />
              <span>รายการสัญญาทั้งหมด</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              แยกหมวดหมู่ตามวันเดือนปี แบบร่าง สัญญา และสมุดคู่สัญญา พร้อมสถานะ 7 ขั้นตอน
            </p>
          </div>

          {categoryTab !== 'people' && (
            <div className="grid grid-cols-2 sm:flex items-center gap-1 p-1 glass-inset rounded-2xl">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`inline-flex items-center justify-center gap-1.5 px-3 min-h-[38px] text-xs font-semibold rounded-xl transition-all cursor-pointer whitespace-nowrap ${
                  viewMode === 'list'
                    ? 'bg-white/95 text-[#062B59] shadow-xs'
                    : 'text-slate-600 hover:text-[#062B59]'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                รายการ
              </button>
              <button
                type="button"
                onClick={() => setViewMode('timeline')}
                className={`inline-flex items-center justify-center gap-1.5 px-3 min-h-[38px] text-xs font-semibold rounded-xl transition-all cursor-pointer whitespace-nowrap ${
                  viewMode === 'timeline'
                    ? 'bg-white/95 text-[#062B59] shadow-xs'
                    : 'text-slate-600 hover:text-[#062B59]'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                จัดกลุ่มวัน/เดือน/ปี
              </button>
            </div>
          )}
        </div>

        {/* Archive Category Tabs (Drafts shown for Lender/All) */}
        <div
          className={`grid grid-cols-2 ${
            roleFilter === 'borrower' ? 'sm:grid-cols-3' : 'sm:grid-cols-4'
          } gap-2 p-1.5 glass-inset rounded-2xl`}
        >
          {(
            [
              {
                id: 'contracts' as const,
                label: 'สัญญาทั้งหมด',
                count: metrics.total,
                icon: FolderKanban,
              },
              {
                id: 'date' as const,
                label: 'วันเดือนปี',
                count: roleScopedContracts.length,
                icon: Calendar,
              },
              ...(roleFilter === 'borrower'
                ? []
                : [
                    {
                      id: 'drafts' as const,
                      label: 'แบบร่าง',
                      count: metrics.drafts,
                      icon: Edit3,
                    },
                  ]),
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
                }}
                className={`flex items-center justify-between gap-2 px-3.5 min-h-[42px] rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  active
                    ? 'bg-[#062B59] text-white shadow-xs'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                <span className="inline-flex items-center gap-1.5 min-w-0 flex-1">
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="min-w-0 flex-1">
                    <MarqueeText text={cat.label} />
                  </span>
                </span>
                <span
                  className={`font-mono text-[11px] px-2 py-0.5 rounded-lg ${
                    active ? 'bg-white/20 text-white' : 'bg-white text-[#062B59]'
                  }`}
                >
                  {cat.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* 7 Detailed Contract Status Filter Pills matching Mockup Screen 2 */}
        {categoryTab !== 'people' && categoryTab !== 'drafts' && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {(
              [
                'all',
                'draft',
                'pending_borrower',
                'pending_lender',
                'signed_ready',
                'repaying',
                'completed',
                'cancelled',
              ] as const
            ).map((key) => {
              const active = statusFilter === key;
              const label = key === 'all' ? 'ทั้งหมด' : DETAILED_CONTRACT_STATUS_LABELS[key];
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStatusFilter(key)}
                  className={`px-4 min-h-[38px] rounded-full text-xs font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-2 ${
                    active
                      ? 'bg-[#0866D8] text-white shadow-[0_8px_18px_-6px_rgba(8,102,216,0.45)]'
                      : 'bg-[#F4F7FC] text-slate-600 border border-slate-200/80 hover:border-[#0866D8]/40'
                  }`}
                >
                  <span>{label}</span>
                  <span
                    className={`font-mono text-[11px] px-2 py-0.2 rounded-full tabular-nums ${
                      active ? 'bg-white/25 text-white' : 'bg-white text-[#062B59]'
                    }`}
                  >
                    {statusCounts[key]}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Search, Role Filter, Date Filters, Sort Selector */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-initial">
              <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  categoryTab === 'people'
                    ? 'ค้นหาชื่อ เบอร์โทร หรือเลขบัตร...'
                    : 'ค้นหาสัญญา ชื่อคู่สัญญา หรือเลขที่สัญญา...'
                }
                className="w-full sm:w-72 min-h-[42px] pl-10 pr-4 rounded-full bg-[#F4F7FC] border border-slate-200/80 text-xs text-[#062B59] focus:outline-none focus:border-[#0866D8] focus:bg-white transition-colors"
              />
            </div>

            {categoryTab !== 'people' && (
              <>
                {!singleRoleMode && (
                  <select
                    value={roleFilter}
                    onChange={(e) => setRoleFilter(e.target.value as RoleFilter)}
                    aria-label="กรองตามบทบาท"
                    className="glass-input !px-3 !w-auto text-xs font-semibold"
                  >
                    <option value="all">ทุกบทบาท</option>
                    <option value="lender">ในฐานะผู้ให้กู้</option>
                    <option value="borrower">ในฐานะผู้กู้</option>
                  </select>
                )}

                <div className="relative flex items-center">
                  <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
                  <select
                    value={sortKey}
                    onChange={(e) => setSortKey(e.target.value as SortKey)}
                    aria-label="เรียงลำดับสัญญา"
                    className="glass-input !pl-8 !pr-3 !w-auto text-xs font-semibold"
                  >
                    <option value="newest">เรียง: อัปเดตล่าสุด</option>
                    <option value="due_soon">เรียง: ใกล้ครบกำหนด</option>
                    <option value="principal_desc">เรียง: เงินต้นสูงสุด</option>
                    <option value="contract_number">เรียง: เลขที่สัญญา</option>
                  </select>
                </div>
              </>
            )}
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
                className="glass-input !px-2.5 sm:!w-auto text-xs"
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
                className="glass-input !px-2.5 sm:!w-auto text-xs"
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
                className="glass-input !px-2.5 sm:!w-auto text-xs"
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

        {/* Category Content */}
        {categoryTab === 'people' ? (
          filteredPeople.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <Users className="w-10 h-10 text-slate-300 mx-auto" />
              <div className="text-sm font-semibold text-slate-700">
                ยังไม่มีรายชื่อในหมวดหมู่ข้อมูลบุคคล
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                เมื่อท่านสร้างสัญญาหรือบันทึกแบบร่าง ระบบจะจัดเก็บข้อมูลคู่สัญญาลงในหมวดหมู่ &quot;ข้อมูลบุคคล&quot; ให้เรียกใช้ซ้ำได้สะดวก
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pt-1">
              {filteredPeople.map((person) => (
                <div
                  key={person.id}
                  className="bg-[#F5F8FC] rounded-2xl p-4 border border-slate-200/80 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold text-[#062B59]">
                          <MarqueeText text={person.fullName} />
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                          เลขบัตร: {displayPartyNationalId(person)}
                        </div>
                      </div>
                      <span className="text-[11px] font-semibold text-[#0866D8] shrink-0 whitespace-nowrap">
                        {person.roleTag === 'borrower' ? 'ผู้กู้' : 'ผู้ให้กู้'}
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

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70">
                    {person.lastContractId && (
                      <button
                        type="button"
                        onClick={() => onSelectContract(person.lastContractId!)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-[#062B59] min-h-[38px] cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        เปิดสัญญาล่าสุด
                      </button>
                    )}
                    {onCreateWithPerson && person.roleTag === 'borrower' && (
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
              <div key={n} className="h-16 bg-slate-100 rounded-2xl animate-pulse" />
            ))}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="py-10 text-center space-y-3">
            <FileText className="w-10 h-10 text-slate-300 mx-auto" />
            <div className="text-sm font-semibold text-slate-700">
              {categoryTab === 'drafts'
                ? 'ยังไม่มีแบบร่างสัญญาที่บันทึกไว้'
                : 'ยังไม่มีรายการสัญญาที่ตรงกับเงื่อนไข'}
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {roleFilter === 'borrower'
                ? 'ยังไม่มีสัญญาในฐานะผู้กู้ กรุณาเปิดลิงก์เชิญ (?invite=...) จากผู้ให้กู้เพื่อเข้าร่วมสัญญา'
                : 'สร้างสัญญากู้ยืมเงินระหว่างบุคคลโดยตรง หรือปรับตัวกรองสถานะเพื่อดูรายการทั้งหมด'}
            </p>
            {roleFilter !== 'borrower' && (
              <motion.button
                whileTap={{ scale: 0.98 }}
                type="button"
                onClick={onCreateNew}
                className="inline-flex items-center gap-2 px-5 min-h-[44px] royal-btn text-xs font-semibold rounded-2xl cursor-pointer"
              >
                <FilePlus2 className="w-4 h-4" />
                สร้างสัญญาฉบับใหม่
              </motion.button>
            )}
          </div>
        ) : viewMode === 'timeline' ? (
          <div className="space-y-5 pt-1">
            {groupedByDate.map((yGroup, yIdx) => {
              const yearContractCount = yGroup.months.reduce(
                (acc, m) => acc + m.days.reduce((dAcc, d) => dAcc + d.items.length, 0),
                0
              );
              return (
                <motion.section
                  key={yGroup.year}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.24,
                    delay: Math.min(yIdx * 0.05, 0.15),
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  className="space-y-3.5"
                >
                  <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-gradient-to-r from-[#EAF4FF] to-[#F4F9FF] border border-sky-200/70">
                    <div className="flex items-center gap-2 text-xs font-extrabold text-[#062B59]">
                      <span className="w-6 h-6 rounded-lg bg-white/90 border border-sky-200/80 flex items-center justify-center text-[#0866D8] shadow-xs">
                        <Calendar className="w-3.5 h-3.5" />
                      </span>
                      <span>ปี พ.ศ. {yGroup.yearBe}</span>
                    </div>
                    <span className="text-[11px] font-bold text-[#0866D8] bg-white/90 px-2.5 py-1 rounded-lg border border-sky-100 tabular-nums">
                      {yearContractCount} สัญญา
                    </span>
                  </div>

                  <div className="space-y-4">
                    {yGroup.months.map((mGroup) => (
                      <div key={`${yGroup.year}-${mGroup.month}`} className="space-y-3">
                        <div className="flex items-center gap-2.5 px-1">
                          <span className="text-xs font-bold text-[#062B59] whitespace-nowrap">
                            เดือน{mGroup.monthName} {yGroup.yearBe}
                          </span>
                          <div className="h-px flex-1 bg-gradient-to-r from-slate-200/90 to-transparent" />
                        </div>

                        {mGroup.days.map((dGroup) => (
                          <div
                            key={`${yGroup.year}-${mGroup.month}-${dGroup.day}`}
                            className="space-y-2.5"
                          >
                            <div className="flex items-center justify-between gap-2 px-1">
                              <div className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600">
                                <span className="w-2 h-2 rounded-full bg-[#0866D8] ring-4 ring-[#EAF4FF]" />
                                <span>
                                  วันที่ {dGroup.day} {mGroup.monthName} {yGroup.yearBe}
                                </span>
                              </div>
                              <span className="text-[11px] font-mono font-semibold text-slate-500 tabular-nums">
                                {dGroup.items.length} สัญญา
                              </span>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                              {dGroup.items.map(
                                ({ contract: c, isLender, counterpartyName, detailedStatus }, itemIdx) => {
                                  const remaining = Math.max(
                                    0,
                                    round2(c.totalRepayable - (c.verifiedPaidTotal || 0))
                                  );
                                  const isDraft = c.status === 'draft';
                                  const isCompleted = detailedStatus === 'completed';
                                  const isOverdue =
                                    detailedStatus === 'pending_lender' || detailedStatus === 'cancelled';

                                  const avatarToneCls = isOverdue
                                    ? 'bg-amber-50 text-amber-600 border-amber-200/80'
                                    : isCompleted
                                      ? 'bg-emerald-50 text-emerald-600 border-emerald-200/80'
                                      : 'bg-[#EAF4FF] text-[#0866D8] border-sky-200/80';

                                  const showPreview = !isDraft;
                                  const showCancel = isLender && c.status !== 'cancelled' && Boolean(onCancelContract);
                                  const showDelete = isLender && Boolean(onDeleteContract || isDraft);
                                  const lenderActionCount =
                                    1 + (showPreview ? 1 : 0) + (showCancel ? 1 : 0) + (showDelete ? 1 : 0);
                                  const lenderGridCls =
                                    lenderActionCount >= 4
                                      ? 'grid-cols-2 sm:grid-cols-4'
                                      : lenderActionCount === 3
                                        ? 'grid-cols-3'
                                        : lenderActionCount === 2
                                          ? 'grid-cols-2'
                                          : 'grid-cols-1';

                                  return (
                                    <motion.div
                                      key={c.id}
                                      initial={{ opacity: 0, y: 10 }}
                                      animate={{ opacity: 1, y: 0 }}
                                      transition={{
                                        duration: 0.22,
                                        delay: Math.min(itemIdx * 0.04, 0.2),
                                        ease: [0.22, 1, 0.36, 1],
                                      }}
                                      onClick={() =>
                                        isDraft && isLender
                                          ? onEditDraft(c.id)
                                          : onSelectContract(c.id)
                                      }
                                      className="glass-card sanya-card-interactive rounded-3xl p-4 hover:border-[#0866D8]/40 cursor-pointer flex flex-col justify-between gap-3.5"
                                    >
                                      <div className="space-y-3">
                                        {/* Header */}
                                        <div className="flex items-start justify-between gap-2.5">
                                          <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                            <div
                                              className={`w-10 h-10 rounded-2xl border flex items-center justify-center shrink-0 ${avatarToneCls}`}
                                            >
                                              <UserCheck className="w-4 h-4" />
                                            </div>
                                            <div className="min-w-0 flex-1">
                                              <div className="text-[15px] font-extrabold text-[#062B59] leading-snug">
                                                <MarqueeText text={counterpartyName} />
                                              </div>
                                              <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500">
                                                <span className="font-mono font-semibold text-slate-600">
                                                  {c.contractNumber}
                                                </span>
                                                <span aria-hidden="true">·</span>
                                                <span className="font-semibold text-[#0866D8]">
                                                  {isLender ? 'ผู้ให้กู้' : 'ผู้กู้'}
                                                </span>
                                                {c.contractTime && (
                                                  <>
                                                    <span aria-hidden="true">·</span>
                                                    <span className="inline-flex items-center gap-1 tabular-nums">
                                                      <Clock className="w-3 h-3 text-slate-400" />
                                                      {c.contractTime} น.
                                                    </span>
                                                  </>
                                                )}
                                              </div>
                                            </div>
                                          </div>

                                          <span
                                            className={`text-[11px] font-bold px-2.5 py-1 rounded-xl border shrink-0 whitespace-nowrap ${
                                              STATUS_BADGE_CLASSES[detailedStatus]
                                            }`}
                                          >
                                            {DETAILED_CONTRACT_STATUS_LABELS[detailedStatus]}
                                          </span>
                                        </div>

                                        {/* Disbursement Status Banner */}
                                        {c.status === 'active' && c.disbursementStatus && (
                                          <div
                                            className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold ${
                                              c.disbursementStatus === 'transferred'
                                                ? 'bg-emerald-50/85 border-emerald-200/80 text-emerald-700'
                                                : 'bg-amber-50/85 border-amber-200/80 text-amber-800'
                                            }`}
                                          >
                                            <motion.span
                                              animate={
                                                c.disbursementStatus !== 'transferred'
                                                  ? { scale: [1, 1.35, 1], opacity: [0.9, 0.45, 0.9] }
                                                  : undefined
                                              }
                                              transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
                                              className={`w-2 h-2 rounded-full shrink-0 ${
                                                c.disbursementStatus === 'transferred'
                                                  ? 'bg-emerald-500'
                                                  : 'bg-amber-500'
                                              }`}
                                            />
                                            <span className="leading-snug">
                                              {DISBURSEMENT_TRANSFER_LABELS[c.disbursementStatus]}
                                            </span>
                                          </div>
                                        )}

                                        {/* Financial Summary Box */}
                                        <div className="sanya-balance-sheen grid grid-cols-2 rounded-2xl bg-[#F5F8FC]/95 border border-slate-200/80 p-3">
                                          <div className="pr-3">
                                            <span className="text-[11px] font-medium text-slate-500 block">
                                              เงินต้น
                                            </span>
                                            <span className="font-mono text-sm font-extrabold text-[#062B59] tabular-nums">
                                              {formatCurrencyTHB(c.principalAmount)} ฿
                                            </span>
                                          </div>
                                          <div className="text-right pl-3 border-l border-slate-200/80">
                                            <span className="text-[11px] font-medium text-slate-500 block">
                                              คงเหลือจริง
                                            </span>
                                            <span className="font-mono text-sm font-extrabold text-[#0866D8] tabular-nums">
                                              {formatCurrencyTHB(remaining)} ฿
                                            </span>
                                          </div>
                                        </div>
                                      </div>

                                      {/* Footer Actions */}
                                      <div className="pt-2.5 border-t border-slate-100 space-y-2">
                                        {isLender ? (
                                          <>
                                            <div className={`grid ${lenderGridCls} gap-2`}>
                                              {showPreview && (
                                                <motion.button
                                                  type="button"
                                                  whileTap={{ scale: 0.96 }}
                                                  onClick={(e) => {
                                                    e.stopPropagation();
                                                    setPreviewContractId(c.id);
                                                  }}
                                                  className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-2.5 text-xs font-semibold text-slate-700 bg-slate-100/90 hover:bg-slate-200/80 rounded-xl cursor-pointer"
                                                >
                                                  <Eye className="w-3.5 h-3.5 shrink-0" />
                                                  <span>ตัวอย่าง</span>
                                                </motion.button>
                                              )}
                                              <motion.button
                                                type="button"
                                                whileTap={{ scale: 0.96 }}
                                                onClick={(e) => handleEditAction(e, c.id)}
                                                className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-2.5 text-xs font-semibold text-[#0866D8] bg-[#EAF4FF] hover:bg-sky-100 rounded-xl cursor-pointer"
                                              >
                                                <Edit3 className="w-3.5 h-3.5 shrink-0" />
                                                <span>แก้ไข</span>
                                              </motion.button>
                                              {showCancel && (
                                                <motion.button
                                                  type="button"
                                                  whileTap={{ scale: 0.96 }}
                                                  disabled={actionBusyId === c.id}
                                                  onClick={(e) => openCancelModal(e, c)}
                                                  className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-2.5 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 rounded-xl cursor-pointer disabled:opacity-50"
                                                >
                                                  <Ban className="w-3.5 h-3.5 shrink-0" />
                                                  <span>ยกเลิก</span>
                                                </motion.button>
                                              )}
                                              {showDelete && (
                                                <motion.button
                                                  type="button"
                                                  whileTap={{ scale: 0.96 }}
                                                  disabled={
                                                    deletingDraftId === c.id || actionBusyId === c.id
                                                  }
                                                  onClick={(e) =>
                                                    onDeleteContract
                                                      ? openDeleteModal(e, c)
                                                      : void handleDeleteDraftClick(e, c.id)
                                                  }
                                                  className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-2.5 text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 rounded-xl cursor-pointer disabled:opacity-50"
                                                >
                                                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                                                  <span>
                                                    {deletingDraftId === c.id || actionBusyId === c.id
                                                      ? 'กำลังลบ...'
                                                      : 'ลบ'}
                                                  </span>
                                                </motion.button>
                                              )}
                                            </div>

                                            <motion.button
                                              type="button"
                                              whileTap={{ scale: 0.98 }}
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                if (isDraft) {
                                                  onEditDraft(c.id);
                                                } else {
                                                  onSelectContract(c.id);
                                                }
                                              }}
                                              className="w-full min-h-[42px] px-4 rounded-xl bg-gradient-to-r from-[#EAF4FF] to-[#E0EEFF] hover:from-[#DCEEFF] hover:to-[#CFE5FF] border border-[#0866D8]/20 text-xs font-bold text-[#0866D8] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                                            >
                                              <span>
                                                {isDraft ? 'แก้ไขร่างสัญญาต่อ' : 'เปิดดูรายละเอียดสัญญา'}
                                              </span>
                                              <ArrowRight className="w-3.5 h-3.5" />
                                            </motion.button>
                                          </>
                                        ) : (
                                          <div
                                            className={`grid ${showPreview ? 'grid-cols-2' : 'grid-cols-1'} gap-2`}
                                          >
                                            {showPreview && (
                                              <motion.button
                                                type="button"
                                                whileTap={{ scale: 0.96 }}
                                                onClick={(e) => {
                                                  e.stopPropagation();
                                                  setPreviewContractId(c.id);
                                                }}
                                                className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 text-xs font-semibold text-slate-700 bg-slate-100/90 hover:bg-slate-200/80 rounded-xl cursor-pointer"
                                              >
                                                <Eye className="w-3.5 h-3.5 shrink-0" />
                                                <span>ดูตัวอย่าง</span>
                                              </motion.button>
                                            )}
                                            <motion.button
                                              type="button"
                                              whileTap={{ scale: 0.97 }}
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                onSelectContract(c.id);
                                              }}
                                              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 rounded-xl bg-gradient-to-r from-[#EAF4FF] to-[#E0EEFF] hover:from-[#DCEEFF] hover:to-[#CFE5FF] border border-[#0866D8]/20 text-xs font-bold text-[#0866D8] cursor-pointer"
                                            >
                                              <span>เปิดดูรายละเอียด</span>
                                              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                                            </motion.button>
                                          </div>
                                        )}
                                      </div>
                                    </motion.div>
                                  );
                                }
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </motion.section>
              );
            })}
          </div>
        ) : (
          <>
            {/* Mobile Cards matching Mockup Screen 2 */}
            <div className="md:hidden space-y-3">
              {filteredItems.map(
                ({ contract: c, isLender, counterpartyName, detailedStatus }) => {
                  const remaining = Math.max(
                    0,
                    round2(c.totalRepayable - (c.verifiedPaidTotal || 0))
                  );
                  const isDraft = c.status === 'draft';
                  const isCompleted = detailedStatus === 'completed';
                  const isOverdue =
                    detailedStatus === 'pending_lender' || detailedStatus === 'cancelled';

                  const iconWrapCls = isOverdue
                    ? 'bg-amber-50 text-amber-600'
                    : isCompleted
                      ? 'bg-emerald-50 text-emerald-600'
                      : 'bg-[#DCEEFF] text-[#0866D8]';

                  return (
                    <div
                      key={c.id}
                      onClick={() =>
                        isDraft && isLender ? onEditDraft(c.id) : onSelectContract(c.id)
                      }
                      className="glass-card sanya-card-interactive rounded-3xl p-4 hover:border-[#0866D8]/40 space-y-3 cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <div
                            className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${iconWrapCls}`}
                          >
                            <FileText className="w-5 h-5" />
                          </div>
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="text-sm font-extrabold text-[#062B59] tracking-tight">
                              <MarqueeText text={`สัญญาเลขที่ ${c.contractNumber}`} />
                            </div>
                            <div className="text-xs text-slate-600 flex items-center gap-1.5 min-w-0">
                              <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span className="min-w-0 flex-1">
                                <MarqueeText text={counterpartyName} />
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                              <Calendar className="w-3 h-3 text-slate-400 shrink-0" />
                              <span>
                                ครบกำหนด {formatThaiDate(c.maturityDate || c.contractDate)}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <div className="text-right space-y-1">
                            <span
                              className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-lg whitespace-nowrap ${STATUS_BADGE_CLASSES[detailedStatus]}`}
                            >
                              {DETAILED_CONTRACT_STATUS_LABELS[detailedStatus]}
                            </span>
                            <div className="text-sm font-extrabold font-mono text-[#062B59] tabular-nums">
                              {formatCurrencyTHB(remaining)}
                            </div>
                            <div className="text-[10px] text-slate-500">บาท</div>
                          </div>
                          <ChevronRight className="w-4 h-4 text-[#0866D8] shrink-0" />
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[11px]">
                        <span className="text-slate-500 font-mono tabular-nums">
                          ต้น {formatCurrencyTHB(c.principalAmount)} ฿ ·{' '}
                          {isLender ? 'ผู้ให้กู้' : 'ผู้กู้'}
                        </span>
                        {!isDraft && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPreviewContractId(c.id);
                            }}
                            className="inline-flex items-center gap-1 font-bold text-[#0866D8] cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>ดูตัวอย่าง</span>
                          </button>
                        )}
                      </div>

                      {isLender && (
                        <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-slate-100 flex-wrap">
                          <button
                            type="button"
                            onClick={(e) => handleEditAction(e, c.id)}
                            className="inline-flex items-center gap-1 px-3 min-h-[34px] rounded-xl bg-[#EAF4FF] hover:bg-sky-100 text-[#0866D8] text-[11px] font-bold cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>แก้ไข</span>
                          </button>
                          {c.status !== 'cancelled' && onCancelContract && (
                            <button
                              type="button"
                              disabled={actionBusyId === c.id}
                              onClick={(e) => openCancelModal(e, c)}
                              className="inline-flex items-center gap-1 px-3 min-h-[34px] rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              <span>ยกเลิก</span>
                            </button>
                          )}
                          {(onDeleteContract || isDraft) && (
                            <button
                              type="button"
                              disabled={deletingDraftId === c.id || actionBusyId === c.id}
                              onClick={(e) =>
                                onDeleteContract
                                  ? openDeleteModal(e, c)
                                  : void handleDeleteDraftClick(e, c.id)
                              }
                              className="inline-flex items-center gap-1 px-3 min-h-[34px] rounded-xl bg-red-50 hover:bg-red-100 text-red-700 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>
                                {deletingDraftId === c.id || actionBusyId === c.id
                                  ? 'กำลังลบ...'
                                  : 'ลบ'}
                              </span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                }
              )}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 bg-[#F5F8FC]">
                    <th className="py-3 px-3 text-left font-semibold rounded-tl-xl">เลขที่สัญญา</th>
                    <th className="py-3 px-3 text-left font-semibold">บทบาท</th>
                    <th className="py-3 px-3 text-left font-semibold">คู่สัญญา</th>
                    <th className="py-3 px-3 text-left font-semibold">วันที่ทำสัญญา</th>
                    <th className="py-3 px-3 text-right font-semibold">เงินต้น</th>
                    <th className="py-3 px-3 text-right font-semibold">ดอกเบี้ย</th>
                    <th className="py-3 px-3 text-right font-semibold">คงเหลือจริง</th>
                    <th className="py-3 px-3 text-left font-semibold">สถานะ</th>
                    <th className="py-3 px-3 text-right font-semibold rounded-tr-xl">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredItems.map(
                    ({ contract: c, isLender, counterpartyName, detailedStatus }) => {
                      const remaining = Math.max(
                        0,
                        round2(c.totalRepayable - (c.verifiedPaidTotal || 0))
                      );
                      const isDraft = c.status === 'draft';
                      return (
                        <tr
                          key={c.id}
                          onClick={() =>
                            isDraft && isLender ? onEditDraft(c.id) : onSelectContract(c.id)
                          }
                          className="hover:bg-[#F5F8FC] transition-colors cursor-pointer"
                        >
                          <td className="py-3.5 px-3 font-mono font-semibold text-[#062B59]">
                            {c.contractNumber}
                          </td>
                          <td className="py-3.5 px-3">
                            <span
                              className={`text-[11px] font-bold px-2.5 py-0.5 rounded-md whitespace-nowrap ${
                                isLender
                                  ? 'bg-[#062B59] text-[#E8B94F]'
                                  : 'bg-[#0D9488] text-white'
                              }`}
                            >
                              {isLender ? 'ฉันเป็นผู้ให้กู้' : 'ฉันเป็นผู้กู้'}
                            </span>
                          </td>
                          <td className="py-3.5 px-3 text-slate-800 font-medium">
                            {counterpartyName}
                          </td>
                          <td className="py-3.5 px-3 font-mono text-slate-600">
                            {formatThaiDateTime(c.contractDate, c.contractTime)}
                          </td>
                          <td className="py-3.5 px-3 text-right font-mono tabular-nums">
                            {formatCurrencyTHB(c.principalAmount)}
                          </td>
                          <td className="py-3.5 px-3 text-right font-mono tabular-nums">
                            {c.annualInterestRate}%
                          </td>
                          <td className="py-3.5 px-3 text-right font-mono font-semibold tabular-nums text-[#062B59]">
                            {formatCurrencyTHB(remaining)}
                          </td>
                          <td className="py-3.5 px-3">
                            <span
                              className={`text-[11px] font-semibold px-2 py-0.5 rounded-lg border whitespace-nowrap ${
                                STATUS_BADGE_CLASSES[detailedStatus]
                              }`}
                            >
                              {DETAILED_CONTRACT_STATUS_LABELS[detailedStatus]}
                            </span>
                          </td>
                          <td className="py-3.5 px-3 text-right">
                            <div className="inline-flex items-center gap-1.5 justify-end flex-wrap">
                              {!isDraft && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setPreviewContractId(c.id);
                                  }}
                                  className="px-2 py-1 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-[#062B59] font-semibold cursor-pointer"
                                >
                                  ตัวอย่าง
                                </button>
                              )}
                              {isLender && (
                                <>
                                  <button
                                    type="button"
                                    onClick={(e) => handleEditAction(e, c.id)}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[#0866D8] hover:bg-[#EAF4FF] font-semibold cursor-pointer"
                                  >
                                    <Edit3 className="w-3 h-3" />
                                    แก้ไข
                                  </button>
                                  {c.status !== 'cancelled' && onCancelContract && (
                                    <button
                                      type="button"
                                      disabled={actionBusyId === c.id}
                                      onClick={(e) => openCancelModal(e, c)}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-amber-700 hover:bg-amber-50 font-semibold cursor-pointer disabled:opacity-50"
                                    >
                                      <Ban className="w-3 h-3" />
                                      ยกเลิก
                                    </button>
                                  )}
                                  {(onDeleteContract || isDraft) && (
                                    <button
                                      type="button"
                                      disabled={deletingDraftId === c.id || actionBusyId === c.id}
                                      onClick={(e) =>
                                        onDeleteContract
                                          ? openDeleteModal(e, c)
                                          : void handleDeleteDraftClick(e, c.id)
                                      }
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-red-600 hover:bg-red-50 font-semibold cursor-pointer disabled:opacity-50"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                      {deletingDraftId === c.id || actionBusyId === c.id
                                        ? 'กำลังลบ...'
                                        : 'ลบ'}
                                    </button>
                                  )}
                                </>
                              )}
                              <span className="inline-flex items-center gap-0.5 text-[#0866D8] font-semibold pl-1">
                                {isDraft && isLender ? 'แก้ไขร่างต่อ' : 'เปิดดู'}
                                <ChevronRight className="w-3.5 h-3.5" />
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    }
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Cancel Contract Confirmation Modal */}
      {confirmCancelTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => actionBusyId === null && setConfirmCancelTarget(null)}
        >
          <div
            className="glass-panel rounded-3xl max-w-md w-full p-5 sm:p-6 shadow-2xl space-y-4"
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
                  <strong className="font-mono text-[#062B59]">
                    {confirmCancelTarget.contractNumber}
                  </strong>{' '}
                  ({confirmCancelTarget.borrowerSnapshot.fullName || 'ผู้กู้'}) ใช่หรือไม่?
                  ระบบจะปิดคำเชิญที่ค้างอยู่และเปลี่ยนสถานะสัญญาเป็นยกเลิกทันที
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#062B59] mb-1.5">
                เหตุผลในการยกเลิก (ไม่บังคับ)
              </label>
              <input
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="เช่น ผู้กู้ขอเปลี่ยนเงื่อนไข หรือยกเลิกรายการ"
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-xs text-[#062B59] focus:outline-none focus:border-[#0866D8]"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={actionBusyId !== null}
                onClick={() => setConfirmCancelTarget(null)}
                className="px-4 min-h-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                ปิด
              </button>
              <button
                type="button"
                disabled={actionBusyId !== null}
                onClick={() => void confirmCancelAction()}
                className="px-4 min-h-[40px] rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {actionBusyId === confirmCancelTarget.id ? 'กำลังยกเลิก...' : 'ยืนยันยกเลิกสัญญา'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Contract Confirmation Modal */}
      {confirmDeleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => actionBusyId === null && setConfirmDeleteTarget(null)}
        >
          <div
            className="glass-panel rounded-3xl max-w-md w-full p-5 sm:p-6 shadow-2xl space-y-4"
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
                  <strong className="font-mono text-[#062B59]">
                    {confirmDeleteTarget.contractNumber}
                  </strong>{' '}
                  ({confirmDeleteTarget.borrowerSnapshot.fullName || 'ผู้กู้'}) ออกจากระบบใช่หรือไม่?
                  ข้อมูลสัญญา ตารางค่างวด คำเชิญ และประวัติการชำระของสัญญานี้จะถูกลบถาวรและไม่สามารถกู้คืนได้
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={actionBusyId !== null}
                onClick={() => setConfirmDeleteTarget(null)}
                className="px-4 min-h-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                ปิด
              </button>
              <button
                type="button"
                disabled={actionBusyId !== null}
                onClick={() => void confirmDeleteAction()}
                className="px-4 min-h-[40px] rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {actionBusyId === confirmDeleteTarget.id ? 'กำลังลบ...' : 'ยืนยันลบสัญญา'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
