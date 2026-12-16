import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Calculator,
  Calendar,
  ChevronRight,
  Clock,
  FileCheck2,
  FilePlus2,
  FileText,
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

interface HomeDashboardViewProps {
  uid: string;
  displayName: string;
  contracts: LoanContract[];
  onGoCreateContract: () => void;
  onGoContracts: () => void;
  onGoSchedule: () => void;
  onGoCalculator: () => void;
  onSelectContract: (contractId: string) => void;
}

const BANNER_SLIDES = [
  {
    headline: 'จัดการสัญญากู้ยืม\nอย่างมั่นใจ ครบทุกขั้นตอน',
    caption: 'สร้างสัญญา ส่งคำเชิญผู้กู้ ลงนามอิเล็กทรอนิกส์ 2 ฝ่าย และจัดเก็บ PDF อย่างเป็นทางการ',
  },
  {
    headline: 'ดอกเบี้ยเป็นธรรม\nไม่เกิน 15% ต่อปี',
    caption: 'คำนวณถูกต้องตาม ป.พ.พ. มาตรา 653–655 พร้อมปิดบัญชีก่อนกำหนดแบบลดต้นลดดอก',
  },
  {
    headline: 'หลักฐานโปร่งใส\nตรวจสอบได้ทั้งสองฝ่าย',
    caption: 'บันทึกหลักฐานโอนเงิน แนบสลิปชำระ และคำนวณยอดคงเหลืออัตโนมัติทุกงวด',
  },
];

export const HomeDashboardView: React.FC<HomeDashboardViewProps> = ({
  uid,
  displayName,
  contracts,
  onGoCreateContract,
  onGoContracts,
  onGoSchedule,
  onGoCalculator,
  onSelectContract,
}) => {
  const [bannerIdx, setBannerIdx] = useState(0);

  const summary = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const next14 = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);

    const totalCount = contracts.length;
    const activeCount = contracts.filter((c) => c.status === 'active').length;
    const awaitingSignatureCount = contracts.filter(
      (c) => c.status === 'pending_borrower' || c.status === 'pending_lender'
    ).length;
    const nearMaturityContracts = contracts.filter(
      (c) => c.status === 'active' && c.maturityDate && c.maturityDate <= next14
    );

    const lenderRemainingPrincipal = round2(
      contracts
        .filter((c) => c.lenderId === uid && c.status === 'active')
        .reduce(
          (sum, c) =>
            sum + Math.max(0, (c.principalAmount || 0) - (c.verifiedPaidPrincipal || 0)),
          0
        )
    );

    const borrowerRemainingPrincipal = round2(
      contracts
        .filter((c) => c.borrowerId === uid && c.status === 'active')
        .reduce(
          (sum, c) =>
            sum + Math.max(0, (c.principalAmount || 0) - (c.verifiedPaidPrincipal || 0)),
          0
        )
    );

    const nextActionContract =
      contracts.find(
        (c) =>
          (c.borrowerId === uid && c.status === 'pending_borrower') ||
          (c.lenderId === uid && c.status === 'pending_lender') ||
          (c.lenderId === uid &&
            c.status === 'active' &&
            c.disbursementStatus !== 'transferred')
      ) || null;

    const firstInviteCandidate =
      contracts.find(
        (c) => c.lenderId === uid && (c.status === 'pending_borrower' || c.status === 'draft')
      ) || null;

    const recentActivity = [...contracts]
      .sort((a, b) =>
        String(b.updatedAt || b.createdAt || '').localeCompare(
          String(a.updatedAt || a.createdAt || '')
        )
      )
      .slice(0, 5);

    const overdueCount = nearMaturityContracts.filter((c) => c.maturityDate < today).length;

    return {
      totalCount,
      activeCount,
      awaitingSignatureCount,
      nearMaturityCount: nearMaturityContracts.length,
      overdueCount,
      lenderRemainingPrincipal,
      borrowerRemainingPrincipal,
      nextActionContract,
      firstInviteCandidate,
      recentActivity,
    };
  }, [contracts, uid]);

  const handleInviteQuickAction = () => {
    if (summary.firstInviteCandidate) {
      onSelectContract(summary.firstInviteCandidate.id);
    } else {
      onGoCreateContract();
    }
  };

  const quickMenu = [
    {
      id: 'create',
      label: 'สร้างสัญญาใหม่',
      icon: FilePlus2,
      onClick: onGoCreateContract,
    },
    {
      id: 'contracts',
      label: 'รายการสัญญา',
      icon: FileText,
      onClick: onGoContracts,
    },
    {
      id: 'schedule',
      label: 'ตารางชำระเงิน',
      icon: Calendar,
      onClick: onGoSchedule,
    },
    {
      id: 'calculator',
      label: 'เครื่องคำนวณ',
      icon: Calculator,
      onClick: onGoCalculator,
    },
    {
      id: 'invite',
      label: 'ส่งคำเชิญผู้กู้',
      icon: Send,
      onClick: handleInviteQuickAction,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Greeting & Executive Hero Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-8 relative rounded-3xl overflow-hidden shadow-[0_20px_44px_-18px_rgba(6,43,89,0.45)] min-h-[215px] flex flex-col justify-between p-5 sm:p-7 text-white bg-[#062B59]">
          <img
            src={heroShieldBannerImg}
            alt="SanyaTrust จัดการสัญญากู้ยืมอย่างมั่นใจ"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-right opacity-35"
          />
          <div
            className="absolute inset-0 bg-gradient-to-r from-[#062B59]/96 via-[#062B59]/85 to-[#0866D8]/60"
            aria-hidden="true"
          />

          <div className="relative z-10 max-w-lg space-y-2">
            <div className="inline-flex items-center gap-2 text-xs text-[#E8B94F] font-semibold">
              <ShieldCheck className="w-4 h-4" />
              <span>สวัสดีคุณ {displayName}</span>
            </div>
            <h1 className="text-xl sm:text-3xl font-extrabold leading-snug whitespace-pre-line text-white">
              {BANNER_SLIDES[bannerIdx].headline}
            </h1>
            <p className="text-xs sm:text-sm text-sky-100 leading-relaxed max-w-md">
              {BANNER_SLIDES[bannerIdx].caption}
            </p>
          </div>

          <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 pt-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onGoCreateContract}
                className="inline-flex items-center gap-1.5 px-4 min-h-[40px] rounded-xl bg-[#E8B94F] hover:bg-[#dca93a] text-[#062B59] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shadow-sm"
              >
                <FilePlus2 className="w-4 h-4" />
                <span>สร้างสัญญาใหม่</span>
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

            <div className="flex items-center gap-2">
              {BANNER_SLIDES.map((s, idx) => (
                <button
                  key={s.headline}
                  type="button"
                  aria-label={`สไลด์ที่ ${idx + 1}`}
                  onClick={() => setBannerIdx(idx)}
                  className={`h-2 rounded-full transition-all cursor-pointer ${
                    bannerIdx === idx ? 'w-6 bg-[#E8B94F]' : 'w-2 bg-white/45 hover:bg-white/75'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Role-Separated Remaining Principal Summary Card */}
        <div className="lg:col-span-4 bg-white rounded-3xl p-5 sm:p-6 shadow-[0_14px_34px_-16px_rgba(6,43,89,0.16)] border border-slate-200/80 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#062B59]">สรุปเงินต้นคงเหลือแยกตามบทบาท</span>
            <div className="w-9 h-9 rounded-xl bg-[#EAF4FF] flex items-center justify-center">
              <Wallet className="w-4 h-4 text-[#0866D8]" />
            </div>
          </div>

          <div className="space-y-3">
            <div className="p-3.5 rounded-2xl bg-[#F5F8FC] border border-slate-200/80">
              <div className="text-[11px] font-medium text-slate-500">
                เงินต้นรอรับชำระ (ในฐานะผู้ให้กู้)
              </div>
              <div className="text-xl sm:text-2xl font-extrabold font-mono tabular-nums text-[#062B59] mt-0.5">
                {formatCurrencyTHB(summary.lenderRemainingPrincipal)}{' '}
                <span className="text-xs font-bold text-slate-600">บาท</span>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#EAF4FF]/65 border border-[#0866D8]/20">
              <div className="text-[11px] font-medium text-[#062B59]/80">
                เงินต้นคงเหลือ (ในฐานะผู้กู้)
              </div>
              <div className="text-xl sm:text-2xl font-extrabold font-mono tabular-nums text-[#0866D8] mt-0.5">
                {formatCurrencyTHB(summary.borrowerRemainingPrincipal)}{' '}
                <span className="text-xs font-bold text-[#062B59]">บาท</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 4 Portfolio Status KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={onGoContracts}
          className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs text-left hover:border-[#0866D8]/40 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">สัญญาทั้งหมด</span>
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
            <span className="text-xs font-medium text-slate-500">สัญญาที่มีผลบังคับ</span>
            <FileCheck2 className="w-4 h-4 text-[#0866D8]" />
          </div>
          <div className="text-2xl font-extrabold font-mono tabular-nums text-[#0866D8] mt-1.5">
            {summary.activeCount}
          </div>
        </button>

        <button
          type="button"
          onClick={onGoContracts}
          className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs text-left hover:border-[#0866D8]/40 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">รอลงนาม</span>
            <PenTool className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-extrabold font-mono tabular-nums text-amber-700 mt-1.5">
            {summary.awaitingSignatureCount}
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

      {/* 5-Item Quick Menu */}
      <div className="bg-white rounded-3xl p-4 sm:p-5 shadow-xs border border-slate-200/80">
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 sm:gap-3">
          {quickMenu.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                className="group flex flex-col items-center justify-center gap-2 py-3 px-2 rounded-2xl hover:bg-[#EAF4FF]/70 transition-colors cursor-pointer min-h-[88px]"
              >
                <div className="w-12 h-12 rounded-2xl bg-[#EAF4FF] group-hover:bg-[#DCEBFE] border border-[#0866D8]/15 flex items-center justify-center transition-colors">
                  <Icon className="w-5 h-5 text-[#0866D8]" />
                </div>
                <span className="text-xs font-semibold text-[#062B59] text-center leading-tight">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Priority Action + Recent Contract Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Next Action Required */}
        <div className="lg:col-span-5 bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#062B59]">รายการที่รอดำเนินการ</h2>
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
            <div className="p-4 rounded-2xl bg-[#EAF4FF] border border-[#0866D8]/25 space-y-3">
              <div className="space-y-1">
                <div className="text-xs font-bold text-[#0866D8]">
                  {DETAILED_CONTRACT_STATUS_LABELS[getDetailedContractStatus(summary.nextActionContract)]}
                  {' · '}
                  {summary.nextActionContract.contractNumber}
                </div>
                <div className="text-sm font-bold text-[#062B59]">
                  {summary.nextActionContract.lenderId === uid
                    ? `ผู้กู้: ${summary.nextActionContract.borrowerSnapshot.fullName}`
                    : `ผู้ให้กู้: ${summary.nextActionContract.lenderSnapshot.fullName}`}
                </div>
                <div className="text-xs text-slate-600 tabular-nums">
                  เงินต้น {formatCurrencyTHB(summary.nextActionContract.principalAmount)} บาท ·{' '}
                  {summary.nextActionContract.status === 'pending_borrower'
                    ? 'รอผู้กู้ตรวจสอบและลงนาม'
                    : summary.nextActionContract.status === 'pending_lender'
                      ? 'รอผู้ให้กู้ลงนามล็อกสัญญา'
                      : 'รอผู้ให้กู้บันทึกหลักฐานส่งมอบเงิน'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onSelectContract(summary.nextActionContract!.id)}
                className="w-full min-h-[42px] royal-btn rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>เปิดดำเนินการทันที</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="p-4 rounded-2xl bg-[#F5F8FC] border border-slate-200/80 text-xs text-slate-600 space-y-2.5">
              <p className="leading-relaxed">
                ไม่มีสัญญารอลงนามหรือรอส่งมอบเงินในขณะนี้ ท่านสามารถสร้างสัญญากู้ยืมใหม่หรือคำนวณค่างวดล่วงหน้าได้
              </p>
              <button
                type="button"
                onClick={onGoCreateContract}
                className="w-full min-h-[40px] royal-outline-btn rounded-xl text-xs font-bold cursor-pointer"
              >
                สร้างสัญญาฉบับใหม่
              </button>
            </div>
          )}
        </div>

        {/* Recent Activity */}
        <div className="lg:col-span-7 bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <h2 className="text-base font-bold text-[#062B59]">กิจกรรมสัญญาล่าสุด</h2>
            <button
              type="button"
              onClick={onGoContracts}
              className="text-xs font-semibold text-[#0866D8] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>ดูคลังสัญญา</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {summary.recentActivity.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              ยังไม่มีรายการสัญญาในบัญชีของท่าน — กด &quot;สร้างสัญญาใหม่&quot; เพื่อเริ่มต้น
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {summary.recentActivity.map((c) => {
                const isLender = c.lenderId === uid;
                const detailedStatus = getDetailedContractStatus(c);
                const remaining = Math.max(0, round2(c.totalRepayable - (c.verifiedPaidTotal || 0)));
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onSelectContract(c.id)}
                    className="w-full py-3 px-2 rounded-2xl hover:bg-[#F5F8FC] transition-colors flex items-center justify-between gap-3 text-left cursor-pointer"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono font-bold text-[#062B59]">
                          {c.contractNumber}
                        </span>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-[#EAF4FF] text-[#0866D8]">
                          {isLender ? 'ผู้ให้กู้' : 'ผู้กู้'}
                        </span>
                      </div>
                      <div className="text-xs text-slate-600 truncate">
                        คู่สัญญา:{' '}
                        {isLender
                          ? c.borrowerSnapshot.fullName || 'ยังไม่ระบุ'
                          : c.lenderSnapshot.fullName || 'ผู้ให้กู้'}{' '}
                        · {formatThaiDate(c.contractDate)}
                      </div>
                    </div>

                    <div className="text-right shrink-0 space-y-0.5">
                      <div className="text-xs font-mono font-bold text-[#062B59] tabular-nums">
                        {formatCurrencyTHB(remaining > 0 && c.status === 'active' ? remaining : c.principalAmount)} ฿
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
