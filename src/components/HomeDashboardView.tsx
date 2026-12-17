import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Bell,
  Calculator,
  Calendar,
  ChevronRight,
  Clock,
  FileCheck2,
  FilePlus2,
  FileText,
  HandCoins,
  KeyRound,
  Landmark,
  PenTool,
  Send,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import heroShieldBannerImg from '../assets/images/hero_shield_banner_1797419211708.jpg';
import {
  DETAILED_CONTRACT_STATUS_LABELS,
  formatCurrencyTHB,
  formatThaiDate,
  getDetailedContractStatus,
  round2,
} from '../lib/thaiLegal';
import type { LoanContract } from '../types/loan';
import { MarqueeText } from './MarqueeText';

interface HomeDashboardViewProps {
  uid: string;
  displayName: string;
  workspaceMode: 'lender' | 'borrower';
  onChangeWorkspaceMode: (mode: 'lender' | 'borrower') => void;
  contracts: LoanContract[];
  onGoCreateContract: () => void;
  onGoContracts: () => void;
  onGoSchedule: () => void;
  onGoCalculator: () => void;
  onGoMessages: () => void;
  onOpenInviteToken: (rawInput: string) => void;
  onSelectContract: (
    contractId: string,
    initialTab?: 'document' | 'payments' | 'amendments' | 'audit'
  ) => void;
}

const LENDER_SLIDES = [
  {
    headline: 'พื้นที่ผู้ให้กู้ (เจ้าหนี้)\nสร้างสัญญาและส่งเชิญโดยตรง',
    caption: 'กำหนดวงเงิน ดอกเบี้ยไม่เกิน 15%/ปี ตารางผ่อนชัดเจน พร้อมส่งลิงก์เชิญผู้กู้ยืนยันตัวตน',
  },
  {
    headline: 'บันทึกโอนเงิน & ตรวจสลิป\nยืนยันรับชำระทุกงวดโปร่งใส',
    caption: 'แนบหลักฐานการโอนเงินให้กู้ อนุมัติหรือปฏิเสธสลิปพร้อมเหตุผล และออกใบรับเงิน PDF',
  },
];

const BORROWER_SLIDES = [
  {
    headline: 'พื้นที่ผู้กู้ (ลูกหนี้)\nตรวจสอบสัญญาและยอดผ่อนชัดเจน',
    caption: 'เปิดอ่านเงื่อนไขสัญญาจากลิงก์เชิญ ยืนยันตัวตนลงนาม และติดตามยอดหนี้คงเหลือรายงวด',
  },
  {
    headline: 'แนบสลิปแจ้งชำระเงิน\nพร้อมคำนวณปิดบัญชีก่อนกำหนด',
    caption: 'ส่งหลักฐานสลิปโอนเงินให้ผู้ให้กู้ตรวจสอบ ดาวน์โหลดใบเสร็จรับเงิน PDF และเช็กยอดปิดบัญชีได้ทันที',
  },
];

export const HomeDashboardView: React.FC<HomeDashboardViewProps> = ({
  uid,
  displayName,
  workspaceMode,
  onChangeWorkspaceMode,
  contracts,
  onGoCreateContract,
  onGoContracts,
  onGoSchedule,
  onGoCalculator,
  onGoMessages,
  onOpenInviteToken,
  onSelectContract,
}) => {
  const [bannerIdx, setBannerIdx] = useState(0);
  const [showInviteInput, setShowInviteInput] = useState(false);
  const [inviteInput, setInviteInput] = useState('');

  const isLenderMode = workspaceMode === 'lender';
  const slides = isLenderMode ? LENDER_SLIDES : BORROWER_SLIDES;

  const summary = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const next14 = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);

    const lenderContracts = contracts.filter((c) => c.lenderId === uid);
    const borrowerContracts = contracts.filter((c) => c.borrowerId === uid);
    const scopedContracts = isLenderMode ? lenderContracts : borrowerContracts;

    const totalCount = scopedContracts.length;
    const activeCount = scopedContracts.filter((c) => c.status === 'active').length;
    const awaitingActionCount = scopedContracts.filter((c) =>
      isLenderMode
        ? c.status === 'pending_lender' ||
          c.status === 'pending_borrower' ||
          (c.status === 'active' && c.disbursementStatus !== 'transferred')
        : c.status === 'pending_borrower' || c.status === 'pending_lender'
    ).length;

    const nearMaturityContracts = scopedContracts.filter(
      (c) => c.status === 'active' && c.maturityDate && c.maturityDate <= next14
    );

    const lenderRemainingPrincipal = round2(
      lenderContracts
        .filter((c) => c.status === 'active')
        .reduce(
          (sum, c) =>
            sum + Math.max(0, (c.principalAmount || 0) - (c.verifiedPaidPrincipal || 0)),
          0
        )
    );

    const borrowerRemainingPrincipal = round2(
      borrowerContracts
        .filter((c) => c.status === 'active')
        .reduce(
          (sum, c) =>
            sum + Math.max(0, (c.principalAmount || 0) - (c.verifiedPaidPrincipal || 0)),
          0
        )
    );

    const nextActionContract = isLenderMode
      ? lenderContracts.find(
          (c) =>
            c.status === 'pending_lender' ||
            (c.status === 'active' && c.disbursementStatus !== 'transferred') ||
            c.status === 'pending_borrower'
        ) || null
      : borrowerContracts.find(
          (c) => c.status === 'pending_borrower' || c.status === 'active'
        ) || null;

    const firstInviteCandidate =
      lenderContracts.find(
        (c) => c.status === 'pending_borrower' || c.status === 'draft'
      ) || null;

    const recentActivity = [...scopedContracts]
      .sort((a, b) =>
        String(b.updatedAt || b.createdAt || '').localeCompare(
          String(a.updatedAt || a.createdAt || '')
        )
      )
      .slice(0, 5);

    const overdueCount = nearMaturityContracts.filter((c) => c.maturityDate < today).length;

    return {
      lenderCount: lenderContracts.length,
      borrowerCount: borrowerContracts.length,
      totalCount,
      activeCount,
      awaitingActionCount,
      nearMaturityCount: nearMaturityContracts.length,
      overdueCount,
      lenderRemainingPrincipal,
      borrowerRemainingPrincipal,
      nextActionContract,
      firstInviteCandidate,
      recentActivity,
    };
  }, [contracts, isLenderMode, uid]);

  const handleInviteQuickAction = () => {
    if (summary.firstInviteCandidate) {
      onSelectContract(summary.firstInviteCandidate.id);
    } else {
      onGoCreateContract();
    }
  };

  const handleSubmitInviteInput = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteInput.trim()) return;
    onOpenInviteToken(inviteInput);
  };

  const quickMenu = isLenderMode
    ? [
        {
          id: 'create',
          label: 'สร้างสัญญาใหม่',
          icon: FilePlus2,
          onClick: onGoCreateContract,
        },
        {
          id: 'contracts',
          label: 'สัญญาที่ฉันให้กู้',
          icon: FileText,
          onClick: onGoContracts,
        },
        {
          id: 'schedule',
          label: 'ตรวจสลิป & รับชำระ',
          icon: Calendar,
          onClick: onGoSchedule,
        },
        {
          id: 'invite',
          label: 'ส่งคำเชิญผู้กู้',
          icon: Send,
          onClick: handleInviteQuickAction,
        },
        {
          id: 'calculator',
          label: 'เครื่องคำนวณ',
          icon: Calculator,
          onClick: onGoCalculator,
        },
      ]
    : [
        {
          id: 'schedule',
          label: 'ตารางผ่อน & แนบสลิป',
          icon: Calendar,
          onClick: onGoSchedule,
        },
        {
          id: 'contracts',
          label: 'สัญญาที่ฉันกู้ยืม',
          icon: FileText,
          onClick: onGoContracts,
        },
        {
          id: 'open-invite',
          label: 'กรอกรหัสเชิญสัญญา',
          icon: KeyRound,
          onClick: () => setShowInviteInput((v) => !v),
        },
        {
          id: 'calculator',
          label: 'คำนวณค่างวด',
          icon: Calculator,
          onClick: onGoCalculator,
        },
        {
          id: 'messages',
          label: 'แจ้งเตือนสัญญา',
          icon: Bell,
          onClick: onGoMessages,
        },
      ];

  return (
    <div className="space-y-5">
      {/* Clear Dual-Workspace Explanation Strip */}
      <div
        className={`rounded-3xl p-4 sm:p-5 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          isLenderMode
            ? 'bg-white border-[#062B59]/15 shadow-xs'
            : 'bg-teal-50/70 border-[#0D9488]/25 shadow-xs'
        }`}
      >
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
              isLenderMode ? 'bg-[#062B59] text-[#E8B94F]' : 'bg-[#0D9488] text-white'
            }`}
          >
            {isLenderMode ? <Landmark className="w-5 h-5" /> : <HandCoins className="w-5 h-5" />}
          </div>
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-extrabold text-[#062B59]">
              {isLenderMode
                ? 'คุณกำลังดูส่วนของ: ผู้ให้กู้ (เจ้าหนี้)'
                : 'คุณกำลังดูส่วนของ: ผู้กู้ (ลูกหนี้)'}
            </div>
            <p className="text-[11px] sm:text-xs text-slate-600 leading-relaxed">
              {isLenderMode
                ? 'ส่วนนี้สำหรับสร้างสัญญากู้ยืม ส่งลิงก์เชิญผู้กู้ บันทึกโอนเงินให้กู้ และตรวจสอบสลิปการรับชำระ'
                : 'ส่วนนี้สำหรับรับลิงก์เชิญเข้าอ่านสัญญา ลงนามฝั่งผู้กู้ ตรวจสอบตารางผ่อน และแนบสลิปชำระเงิน'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onChangeWorkspaceMode(isLenderMode ? 'borrower' : 'lender')}
          className={`inline-flex items-center justify-center gap-1.5 px-4 min-h-[40px] rounded-xl text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
            isLenderMode
              ? 'bg-[#0D9488] hover:bg-[#0f766e] text-white'
              : 'bg-[#062B59] hover:bg-[#093b7a] text-[#E8B94F]'
          }`}
        >
          <span>
            {isLenderMode
              ? `สลับไปฝั่งผู้กู้ (${summary.borrowerCount})`
              : `สลับไปฝั่งผู้ให้กู้ (${summary.lenderCount})`}
          </span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Borrower Direct Invite Code Entry (toggleable) */}
      {!isLenderMode && showInviteInput && (
        <form
          onSubmit={handleSubmitInviteInput}
          className="bg-white rounded-3xl p-4 sm:p-5 border-2 border-[#0D9488]/35 shadow-sm space-y-3"
        >
          <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-[#062B59]">
            <KeyRound className="w-4 h-4 text-[#0D9488]" />
            <span>เปิดสัญญาจากลิงก์เชิญหรือรหัสคำเชิญ (สำหรับผู้กู้)</span>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={inviteInput}
              onChange={(e) => setInviteInput(e.target.value)}
              placeholder="วางลิงก์ ?invite=... หรือรหัสคำเชิญที่ได้รับจากผู้ให้กู้"
              className="glass-input flex-1 font-mono text-xs"
            />
            <button
              type="submit"
              className="px-5 min-h-[44px] rounded-2xl bg-[#0D9488] hover:bg-[#0f766e] text-white text-xs font-bold whitespace-nowrap cursor-pointer"
            >
              ตรวจสอบคำเชิญ
            </button>
          </div>
        </form>
      )}

      {/* Hero & Role-Separated Principal Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div
          className={`lg:col-span-8 relative rounded-3xl overflow-hidden shadow-[0_20px_44px_-18px_rgba(6,43,89,0.45)] min-h-[215px] flex flex-col justify-between p-5 sm:p-7 text-white ${
            isLenderMode ? 'bg-[#062B59]' : 'bg-[#0B4F6C]'
          }`}
        >
          <img
            src={heroShieldBannerImg}
            alt="อุ่นใจ ให้ยืม จัดการสัญญากู้ยืมอย่างมั่นใจ"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-right opacity-30"
          />
          <div
            className={`absolute inset-0 ${
              isLenderMode
                ? 'bg-gradient-to-r from-[#062B59]/96 via-[#062B59]/85 to-[#0866D8]/60'
                : 'bg-gradient-to-r from-[#0B4F6C]/96 via-[#0866D8]/85 to-[#0D9488]/75'
            }`}
            aria-hidden="true"
          />

          <div className="relative z-10 max-w-lg space-y-2">
            <div
              className={`inline-flex items-center gap-2 text-xs font-bold ${
                isLenderMode ? 'text-[#E8B94F]' : 'text-teal-200'
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
              <span>
                สวัสดีคุณ {displayName} ·{' '}
                {isLenderMode ? 'Lender Workspace' : 'Borrower Workspace'}
              </span>
            </div>
            <h1 className="text-xl sm:text-3xl font-extrabold leading-snug whitespace-pre-line text-white">
              {slides[bannerIdx % slides.length].headline}
            </h1>
            <p className="text-xs sm:text-sm text-sky-100 leading-relaxed max-w-md">
              {slides[bannerIdx % slides.length].caption}
            </p>
          </div>

          <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 pt-4">
            {isLenderMode ? (
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={onGoCreateContract}
                  className="inline-flex items-center gap-1.5 px-4 min-h-[40px] rounded-xl bg-[#E8B94F] hover:bg-[#dca93a] text-[#062B59] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shadow-sm"
                >
                  <FilePlus2 className="w-4 h-4" />
                  <span>สร้างสัญญาให้กู้ใหม่</span>
                </button>
                <button
                  type="button"
                  onClick={handleInviteQuickAction}
                  className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-xs font-semibold text-white backdrop-blur-md transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5 text-[#E8B94F]" />
                  <span>ส่งคำเชิญผู้กู้</span>
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={onGoSchedule}
                  className="inline-flex items-center gap-1.5 px-4 min-h-[40px] rounded-xl bg-white hover:bg-teal-50 text-[#0B4F6C] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shadow-sm"
                >
                  <Calendar className="w-4 h-4 text-[#0D9488]" />
                  <span>ดูตารางผ่อน & แนบสลิป</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowInviteInput((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-xs font-semibold text-white backdrop-blur-md transition-colors cursor-pointer whitespace-nowrap"
                >
                  <KeyRound className="w-3.5 h-3.5 text-teal-200" />
                  <span>กรอกรหัสคำเชิญสัญญา</span>
                </button>
              </div>
            )}

            <div className="flex items-center gap-2">
              {slides.map((s, idx) => (
                <button
                  key={s.headline}
                  type="button"
                  aria-label={`สไลด์ที่ ${idx + 1}`}
                  onClick={() => setBannerIdx(idx)}
                  className={`h-2 rounded-full transition-all cursor-pointer ${
                    bannerIdx % slides.length === idx
                      ? isLenderMode
                        ? 'w-6 bg-[#E8B94F]'
                        : 'w-6 bg-teal-300'
                      : 'w-2 bg-white/45 hover:bg-white/75'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Role-Focused Balance Card */}
        <div className="lg:col-span-4 bg-white rounded-3xl p-5 sm:p-6 shadow-[0_14px_34px_-16px_rgba(6,43,89,0.16)] border border-slate-200/80 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#062B59]">
              {isLenderMode ? 'ยอดรอรับชำระ (ฝั่งผู้ให้กู้)' : 'ยอดหนี้คงเหลือ (ฝั่งผู้กู้)'}
            </span>
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                isLenderMode ? 'bg-[#EAF4FF] text-[#062B59]' : 'bg-teal-50 text-[#0D9488]'
              }`}
            >
              <Wallet className="w-4 h-4" />
            </div>
          </div>

          <div className="space-y-3">
            {isLenderMode ? (
              <>
                <div className="p-4 rounded-2xl bg-[#062B59] text-white space-y-1">
                  <div className="text-[11px] text-sky-200 font-medium">
                    เงินต้นรอรับชำระคืน ({summary.lenderCount} สัญญา)
                  </div>
                  <div className="text-2xl font-extrabold font-mono tabular-nums text-[#E8B94F]">
                    {formatCurrencyTHB(summary.lenderRemainingPrincipal)}{' '}
                    <span className="text-xs font-bold text-white">บาท</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onChangeWorkspaceMode('borrower')}
                  className="w-full p-3 rounded-2xl bg-[#F5F8FC] hover:bg-teal-50/70 border border-slate-200/80 text-left transition-colors cursor-pointer flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="text-[11px] text-slate-500">
                      ฝั่งผู้กู้ของฉัน ({summary.borrowerCount} สัญญา)
                    </div>
                    <div className="text-sm font-bold font-mono tabular-nums text-[#0D9488]">
                      {formatCurrencyTHB(summary.borrowerRemainingPrincipal)} ฿
                    </div>
                  </div>
                  <span className="text-[11px] font-bold text-[#0D9488]">สลับดู →</span>
                </button>
              </>
            ) : (
              <>
                <div className="p-4 rounded-2xl bg-[#0D9488] text-white space-y-1">
                  <div className="text-[11px] text-teal-100 font-medium">
                    เงินต้นคงเหลือที่ต้องชำระ ({summary.borrowerCount} สัญญา)
                  </div>
                  <div className="text-2xl font-extrabold font-mono tabular-nums text-white">
                    {formatCurrencyTHB(summary.borrowerRemainingPrincipal)}{' '}
                    <span className="text-xs font-bold text-teal-100">บาท</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onChangeWorkspaceMode('lender')}
                  className="w-full p-3 rounded-2xl bg-[#F5F8FC] hover:bg-[#EAF4FF] border border-slate-200/80 text-left transition-colors cursor-pointer flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="text-[11px] text-slate-500">
                      ฝั่งผู้ให้กู้ของฉัน ({summary.lenderCount} สัญญา)
                    </div>
                    <div className="text-sm font-bold font-mono tabular-nums text-[#062B59]">
                      {formatCurrencyTHB(summary.lenderRemainingPrincipal)} ฿
                    </div>
                  </div>
                  <span className="text-[11px] font-bold text-[#062B59]">สลับดู →</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* 4 Role-Scoped Portfolio KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={onGoContracts}
          className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs text-left hover:border-[#0866D8]/40 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              {isLenderMode ? 'สัญญาที่ให้กู้ทั้งหมด' : 'สัญญาที่กู้ทั้งหมด'}
            </span>
            <FileText className="w-4 h-4 text-[#062B59]" />
          </div>
          <div className="text-2xl font-extrabold font-mono tabular-nums text-[#062B59] mt-1.5">
            {summary.totalCount}
          </div>
        </button>

        <button
          type="button"
          onClick={onGoContracts}
          className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs text-left hover:border-[#0866D8]/40 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              {isLenderMode ? 'กำลังรอรับชำระ' : 'กำลังผ่อนชำระ'}
            </span>
            <FileCheck2
              className={`w-4 h-4 ${isLenderMode ? 'text-[#0866D8]' : 'text-[#0D9488]'}`}
            />
          </div>
          <div
            className={`text-2xl font-extrabold font-mono tabular-nums mt-1.5 ${
              isLenderMode ? 'text-[#0866D8]' : 'text-[#0D9488]'
            }`}
          >
            {summary.activeCount}
          </div>
        </button>

        <button
          type="button"
          onClick={onGoContracts}
          className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs text-left hover:border-[#0866D8]/40 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              {isLenderMode ? 'รอลงนาม / รอโอนเงิน' : 'รอตรวจสอบ / ลงนาม'}
            </span>
            <PenTool className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-extrabold font-mono tabular-nums text-amber-700 mt-1.5">
            {summary.awaitingActionCount}
          </div>
        </button>

        <button
          type="button"
          onClick={onGoSchedule}
          className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs text-left hover:border-[#0866D8]/40 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">ใกล้ครบกำหนด (14 วัน)</span>
            <Clock className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="text-2xl font-extrabold font-mono tabular-nums text-[#062B59] mt-1.5">
            {summary.nearMaturityCount}
            {summary.overdueCount > 0 && (
              <span className="text-[11px] font-semibold text-red-600 ml-1.5">
                (เกินกำหนด {summary.overdueCount})
              </span>
            )}
          </div>
        </button>
      </div>

      {/* Role-Specific Quick Menu */}
      <div className="bg-white rounded-3xl p-4 sm:p-5 shadow-xs border border-slate-200/80">
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 sm:gap-3">
          {quickMenu.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                className={`group flex flex-col items-center justify-center gap-2 py-3 px-2 rounded-2xl transition-colors cursor-pointer min-h-[88px] ${
                  isLenderMode ? 'hover:bg-[#EAF4FF]/70' : 'hover:bg-teal-50/80'
                }`}
              >
                <div
                  className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-colors border ${
                    isLenderMode
                      ? 'bg-[#EAF4FF] group-hover:bg-[#DCEBFE] border-[#0866D8]/15'
                      : 'bg-teal-50 group-hover:bg-teal-100 border-[#0D9488]/20'
                  }`}
                >
                  <Icon
                    className={`w-5 h-5 ${isLenderMode ? 'text-[#0866D8]' : 'text-[#0D9488]'}`}
                  />
                </div>
                <span className="text-xs font-semibold text-[#062B59] text-center leading-tight">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Role-Specific Priority Action + Recent Contract Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#062B59]">
              {isLenderMode ? 'งานฝั่งผู้ให้กู้ที่รอดำเนินการ' : 'งานฝั่งผู้กู้ที่รอดำเนินการ'}
            </h2>
            <button
              type="button"
              onClick={onGoContracts}
              className="text-xs font-semibold text-[#0866D8] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>ทั้งหมด</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {summary.nextActionContract ? (
            <div
              className={`p-4 rounded-2xl border space-y-3 ${
                isLenderMode
                  ? 'bg-[#EAF4FF] border-[#0866D8]/25'
                  : 'bg-teal-50/70 border-[#0D9488]/25'
              }`}
            >
              <div className="space-y-1">
                <div
                  className={`text-xs font-bold ${
                    isLenderMode ? 'text-[#0866D8]' : 'text-[#0D9488]'
                  }`}
                >
                  {DETAILED_CONTRACT_STATUS_LABELS[getDetailedContractStatus(summary.nextActionContract)]}
                  {' · '}
                  {summary.nextActionContract.contractNumber}
                </div>
                <div className="text-sm font-bold text-[#062B59]">
                  {isLenderMode
                    ? `ผู้กู้: ${summary.nextActionContract.borrowerSnapshot.fullName}`
                    : `ผู้ให้กู้: ${summary.nextActionContract.lenderSnapshot.fullName}`}
                </div>
                <div className="text-xs text-slate-600 tabular-nums">
                  เงินต้น {formatCurrencyTHB(summary.nextActionContract.principalAmount)} บาท ·{' '}
                  {isLenderMode
                    ? summary.nextActionContract.status === 'pending_lender'
                      ? 'ผู้กู้ลงนามแล้ว — รอท่านลงนามล็อกสัญญา'
                      : summary.nextActionContract.status === 'active'
                        ? 'รอท่านบันทึกหลักฐานส่งมอบเงินให้กู้'
                        : 'รอผู้กู้ตรวจสอบคำเชิญและลงนาม'
                    : summary.nextActionContract.status === 'pending_borrower'
                      ? 'รอท่านตรวจสอบสัญญาและลงนามผู้กู้'
                      : 'ตรวจสอบตารางผ่อนและส่งสลิปชำระงวด'}
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  onSelectContract(
                    summary.nextActionContract!.id,
                    !isLenderMode && summary.nextActionContract!.status === 'active'
                      ? 'payments'
                      : 'document'
                  )
                }
                className={`w-full min-h-[42px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer text-white ${
                  isLenderMode ? 'royal-btn' : 'bg-[#0D9488] hover:bg-[#0f766e]'
                }`}
              >
                <span>
                  {!isLenderMode && summary.nextActionContract.status === 'active'
                    ? 'แจ้งชำระเงิน / แนบสลิป'
                    : 'เปิดดำเนินการทันที'}
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="p-4 rounded-2xl bg-[#F5F8FC] border border-slate-200/80 text-xs text-slate-600 space-y-2.5">
              <p className="leading-relaxed">
                {isLenderMode
                  ? 'ยังไม่มีสัญญาฝั่งผู้ให้กู้ที่รอดำเนินการ ท่านสามารถสร้างสัญญากู้ยืมฉบับใหม่และส่งลิงก์เชิญให้ผู้กู้ได้ทันที'
                  : 'ยังไม่มีสัญญาฝั่งผู้กู้ในบัญชีนี้ หากผู้ให้กู้ส่งลิงก์เชิญให้ท่าน สามารถกดกรอกรหัสคำเชิญเพื่อเข้าดูและลงนามสัญญาได้เลย'}
              </p>
              {isLenderMode ? (
                <button
                  type="button"
                  onClick={onGoCreateContract}
                  className="w-full min-h-[40px] royal-outline-btn rounded-xl text-xs font-bold cursor-pointer"
                >
                  สร้างสัญญาให้กู้ฉบับใหม่
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowInviteInput(true)}
                  className="w-full min-h-[40px] rounded-xl border border-[#0D9488] text-[#0D9488] hover:bg-teal-50 text-xs font-bold cursor-pointer"
                >
                  กรอกลิงก์ / รหัสเชิญจากผู้ให้กู้
                </button>
              )}
            </div>
          )}
        </div>

        {/* Role-Scoped Recent Activity */}
        <div className="lg:col-span-7 bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <h2 className="text-base font-bold text-[#062B59]">
              {isLenderMode ? 'สัญญาล่าสุด (ฝั่งผู้ให้กู้)' : 'สัญญาล่าสุด (ฝั่งผู้กู้)'}
            </h2>
            <button
              type="button"
              onClick={onGoContracts}
              className="text-xs font-semibold text-[#0866D8] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>ดูทั้งหมด</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {summary.recentActivity.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              {isLenderMode
                ? 'ยังไม่มีสัญญาในฐานะผู้ให้กู้ — กด "สร้างสัญญาให้กู้ใหม่" เพื่อเริ่มต้น'
                : 'ยังไม่มีสัญญาในฐานะผู้กู้ — เปิดลิงก์ ?invite=... จากผู้ให้กู้เพื่อเริ่มต้น'}
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {summary.recentActivity.map((c) => {
                const detailedStatus = getDetailedContractStatus(c);
                const remaining = Math.max(0, round2(c.totalRepayable - (c.verifiedPaidTotal || 0)));
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onSelectContract(c.id)}
                    className="w-full py-3 px-2 rounded-2xl hover:bg-[#F5F8FC] transition-colors flex items-center justify-between gap-3 text-left cursor-pointer"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono font-bold text-[#062B59]">
                          {c.contractNumber}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                            isLenderMode
                              ? 'bg-[#062B59] text-[#E8B94F]'
                              : 'bg-[#0D9488] text-white'
                          }`}
                        >
                          {isLenderMode ? 'ฉันเป็นผู้ให้กู้' : 'ฉันเป็นผู้กู้'}
                        </span>
                      </div>
                      <div className="text-xs text-slate-600 min-w-0">
                        <MarqueeText
                          text={`${isLenderMode ? 'ผู้กู้: ' : 'ผู้ให้กู้: '}${
                            isLenderMode
                              ? c.borrowerSnapshot.fullName || 'ยังไม่ระบุ'
                              : c.lenderSnapshot.fullName || 'ผู้ให้กู้'
                          } · ${formatThaiDate(c.contractDate)}`}
                        />
                      </div>
                    </div>

                    <div className="text-right shrink-0 space-y-0.5">
                      <div className="text-xs font-mono font-bold text-[#062B59] tabular-nums">
                        {formatCurrencyTHB(
                          remaining > 0 && c.status === 'active' ? remaining : c.principalAmount
                        )}{' '}
                        ฿
                      </div>
                      <div className="text-[11px] font-semibold text-[#0866D8]">
                        {DETAILED_CONTRACT_STATUS_LABELS[detailedStatus]}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
