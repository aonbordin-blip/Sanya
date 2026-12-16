import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  Bell,
  Calendar,
  ChevronRight,
  Edit3,
  FilePlus2,
  FileText,
  FolderKanban,
  Search,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { formatFirestoreErrorMessage } from '../lib/firebase';
import {
  CONTRACT_STATUS_LABELS,
  formatCurrencyTHB,
  formatThaiDate,
  round2,
} from '../lib/thaiLegal';
import type { LoanContract, UserContractRecord, UserRole } from '../types/loan';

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
  onRoleChange: (role: UserRole) => void;
  contracts: LoanContract[];
  contractRecords: UserContractRecord[];
  loading: boolean;
  onCreateNew: () => void;
  onEditDraft: (contractId: string) => void;
  onDeleteDraft: (contractId: string) => Promise<void>;
  onSelectContract: (contractId: string) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  uid,
  role,
  onRoleChange,
  contracts,
  contractRecords,
  loading,
  onCreateNew,
  onEditDraft,
  onDeleteDraft,
  onSelectContract,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [dayFilter, setDayFilter] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'timeline' | 'list'>('timeline');
  const [deletingDraftId, setDeletingDraftId] = useState<string | null>(null);
  const [draftActionError, setDraftActionError] = useState<string | null>(null);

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
    return {
      total,
      drafts,
      awaitingSignature,
      active,
      completed,
      outstandingPrincipal,
    };
  }, [roleContracts]);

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
      const matchesStatus =
        statusFilter === 'all'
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

      return matchesStatus && matchesYear && matchesMonth && matchesDay && matchesSearch;
    });
  }, [enrichedContracts, statusFilter, yearFilter, monthFilter, dayFilter, searchQuery]);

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
    setDraftActionError(null);
    setDeletingDraftId(contractId);
    try {
      await onDeleteDraft(contractId);
    } catch (err: unknown) {
      setDraftActionError(
        `ไม่สามารถลบแบบร่างได้: ${formatFirestoreErrorMessage(err)}`
      );
    } finally {
      setDeletingDraftId(null);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {draftActionError && (
        <div className="glass-card border-red-200/80 bg-red-50/85 rounded-2xl p-3.5 text-xs text-red-800 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
          <span className="min-w-0 flex-1 break-words leading-relaxed">{draftActionError}</span>
          <button
            type="button"
            onClick={() => setDraftActionError(null)}
            aria-label="ปิดการแจ้งเตือน"
            className="p-0.5 text-red-600 hover:text-red-800 shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {/* Role Switcher & Always-Accessible Create CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="grid grid-cols-2 sm:flex items-center gap-1 p-1 glass-card rounded-2xl">
          <button
            type="button"
            onClick={() => onRoleChange('lender')}
            className={`px-3.5 min-h-[42px] text-xs font-semibold rounded-xl transition-all whitespace-nowrap shrink-0 cursor-pointer ${
              role === 'lender'
                ? 'glass-btn-navy'
                : 'text-slate-600 hover:text-[#0F2547]'
            }`}
          >
            โหมดผู้ให้กู้ (Lender)
          </button>
          <button
            type="button"
            onClick={() => onRoleChange('borrower')}
            className={`px-3.5 min-h-[42px] text-xs font-semibold rounded-xl transition-all whitespace-nowrap shrink-0 cursor-pointer ${
              role === 'borrower'
                ? 'glass-btn-navy'
                : 'text-slate-600 hover:text-[#0F2547]'
            }`}
          >
            โหมดผู้กู้ (Borrower)
          </button>
        </div>

        <motion.button
          whileTap={{ scale: 0.97 }}
          type="button"
          onClick={onCreateNew}
          className="inline-flex items-center justify-center gap-2 px-5 min-h-[46px] glass-btn-primary text-xs sm:text-sm font-semibold rounded-2xl transition-all whitespace-nowrap shrink-0 cursor-pointer"
        >
          <FilePlus2 className="w-4 h-4" />
          สร้างสัญญากู้ยืมเงินใหม่
        </motion.button>
      </div>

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
              <FolderKanban className="w-4 h-4 text-[#0284C7]" />
              {role === 'lender'
                ? 'แฟ้มสัญญารายบุคคลและแบบร่าง (ซิงค์เรียลไทม์)'
                : 'แฟ้มสัญญาที่ท่านเป็นผู้กู้ (ซิงค์เรียลไทม์)'}
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              จัดเก็บและแบ่งแยกข้อมูลรายบุคคล รายสัญญา ตามปี พ.ศ. · เดือน · วัน อัตโนมัติ
            </p>
          </div>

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
                placeholder="ค้นหาชื่อคู่สัญญา หรือเลขที่สัญญา..."
                className="glass-input !pl-10 sm:!w-56"
              />
            </div>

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
          </div>

          <div className="flex items-center gap-1 p-1 glass-inset rounded-2xl overflow-x-auto max-w-full">
            {[
              { id: 'all', label: 'ทั้งหมด' },
              { id: 'draft', label: 'แบบร่าง' },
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
        </div>

        {loading ? (
          <div className="space-y-2.5 py-4">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-16 glass-inset rounded-2xl animate-pulse" />
            ))}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="py-10 text-center space-y-3">
            <FileText className="w-10 h-10 text-slate-400/70 mx-auto" />
            <div className="text-sm font-semibold text-slate-700">
              {role === 'lender'
                ? 'ยังไม่มีรายการสัญญาหรือแบบร่างในช่วงเวลาที่เลือก'
                : 'ยังไม่มีสัญญากู้ยืมในบทบาทผู้กู้'}
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {role === 'lender'
                ? 'เริ่มต้นสร้างสัญญากู้ยืมเงินหรือบันทึกแบบร่าง เพื่อจัดเก็บแยกตามรายบุคคลและวันเดือนปีได้ทันที'
                : 'เมื่อผู้ให้กู้ส่งลิงก์เชิญให้ท่านและท่านยืนยันตัวตนสำเร็จ สัญญาจะปรากฏในรายการนี้แบบเรียลไทม์'}
            </p>
            <motion.button
              whileTap={{ scale: 0.98 }}
              type="button"
              onClick={onCreateNew}
              className="inline-flex items-center gap-2 px-5 min-h-[44px] glass-btn-primary text-xs font-semibold rounded-2xl cursor-pointer"
            >
              <FilePlus2 className="w-4 h-4" />
              สร้างสัญญาฉบับใหม่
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
                                      <div className="text-xs font-mono text-slate-500 mt-0.5">
                                        {c.contractNumber}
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
                          {c.contractNumber} · {formatThaiDate(c.contractDate)}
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
                          {formatThaiDate(c.contractDate)}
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
    </div>
  );
};
