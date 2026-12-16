import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Calculator,
  Calendar,
  ChevronRight,
  ClipboardList,
  FilePlus2,
  FileText,
  HandCoins,
  Headphones,
  Send,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import heroShieldBannerImg from '../assets/images/hero_shield_banner_1797419211708.jpg';
import { formatCurrencyTHB } from '../lib/thaiLegal';
import type {
  LoanContract,
  LoanRequest,
  UserRole,
} from '../types/loan';

interface HomeDashboardViewProps {
  uid: string;
  role: UserRole;
  displayName: string;
  contracts: LoanContract[];
  loanRequests: LoanRequest[];
  onGoApply: () => void;
  onGoCreateContract: () => void;
  onGoCalculator: () => void;
  onGoHistoryStatus: () => void;
  onGoSchedule: () => void;
  onGoContact: () => void;
  onSelectContract: (contractId: string) => void;
}

const BANNER_SLIDES = [
  {
    headline: 'เงินกู้ระหว่างบุคคล\nง่าย สะดวก ปลอดภัย',
    caption: 'ทำสัญญาชัดเจน โปร่งใส พร้อมตารางผ่อนและเอกสาร PDF ทางการ',
  },
  {
    headline: 'ดอกเบี้ยเป็นธรรม\nไม่เกิน 15% ต่อปี',
    caption: 'ตรวจสอบเงื่อนไขตาม ป.พ.พ. มาตรา 653–655 ปิดบัญชีก่อนกำหนดลดต้นลดดอก',
  },
  {
    headline: 'ลงนามอิเล็กทรอนิกส์\nยืนยันตัวตนครบถ้วน',
    caption: 'จัดเก็บประวัติและหลักฐาน SHA-256 ปลอดภัยใน Realtime Database',
  },
];

export const HomeDashboardView: React.FC<HomeDashboardViewProps> = ({
  uid,
  role,
  displayName,
  contracts,
  loanRequests,
  onGoApply,
  onGoCreateContract,
  onGoCalculator,
  onGoHistoryStatus,
  onGoSchedule,
  onGoContact,
  onSelectContract,
}) => {
  const [bannerIdx, setBannerIdx] = useState(0);

  const myBorrowerContracts = useMemo(
    () => contracts.filter((c) => c.borrowerId === uid),
    [contracts, uid]
  );

  const myActiveBalance = useMemo(
    () =>
      myBorrowerContracts
        .filter((c) => c.status === 'active')
        .reduce(
          (sum, c) =>
            sum + Math.max(0, (c.principalAmount || 0) - (c.verifiedPaidPrincipal || 0)),
          0
        ),
    [myBorrowerContracts]
  );

  const myLatestRequest = useMemo(
    () => loanRequests.find((r) => r.borrowerUid === uid),
    [loanRequests, uid]
  );

  const pendingSignatureContract = useMemo(
    () =>
      contracts.find(
        (c) =>
          (c.borrowerId === uid && c.status === 'pending_borrower') ||
          (c.lenderId === uid && c.status === 'pending_lender')
      ),
    [contracts, uid]
  );

  const pendingIncomingRequests = useMemo(
    () => loanRequests.filter((r) => r.status === 'pending_review' && r.borrowerUid !== uid),
    [loanRequests, uid]
  );

  const lenderActivePortfolio = useMemo(
    () =>
      contracts
        .filter((c) => c.lenderId === uid && (c.status === 'active' || c.status === 'pending_lender'))
        .reduce((sum, c) => sum + (c.principalAmount || 0), 0),
    [contracts, uid]
  );

  const maxLimit = 100000;
  const availableCredit = Math.max(0, maxLimit - myActiveBalance);

  const quickActions =
    role === 'borrower'
      ? [
          {
            id: 'apply',
            label: 'ขอสินเชื่อ',
            icon: HandCoins,
            onClick: onGoApply,
          },
          {
            id: 'history',
            label: 'ประวัติ',
            icon: FileText,
            onClick: onGoHistoryStatus,
          },
          {
            id: 'schedule',
            label: 'ตารางผ่อน',
            icon: Calendar,
            onClick: onGoSchedule,
          },
          {
            id: 'contact',
            label: 'ติดต่อเรา',
            icon: Headphones,
            onClick: onGoContact,
          },
        ]
      : [
          {
            id: 'create',
            label: 'สร้างสัญญา',
            icon: FilePlus2,
            onClick: onGoCreateContract,
          },
          {
            id: 'requests',
            label: `คำขอกู้ (${pendingIncomingRequests.length})`,
            icon: ClipboardList,
            onClick: onGoHistoryStatus,
          },
          {
            id: 'schedule',
            label: 'ตารางรับเงิน',
            icon: Calendar,
            onClick: onGoSchedule,
          },
          {
            id: 'contact',
            label: 'ติดต่อ/ลิงก์',
            icon: Headphones,
            onClick: onGoContact,
          },
        ];

  return (
    <div className="space-y-5">
      {/* Brand Welcome Bar & Hero Banner Carousel (Screen 4) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-8 relative rounded-3xl overflow-hidden shadow-[0_20px_44px_-18px_rgba(13,71,184,0.45)] min-h-[205px] sm:min-h-[235px] flex flex-col justify-between p-5 sm:p-7 text-white bg-[#0B3B9E]">
          <img
            src={heroShieldBannerImg}
            alt="SanyaTrust เงินกู้ระหว่างบุคคล ง่าย สะดวก ปลอดภัย"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-right"
          />
          <div
            className="absolute inset-0 bg-gradient-to-r from-[#071D4E]/95 via-[#0D47B8]/75 to-transparent"
            aria-hidden="true"
          />

          <div className="relative z-10 max-w-md space-y-2">
            <div className="text-xs text-amber-300 font-semibold">
              สวัสดีคุณ {displayName}
            </div>
            <h1 className="text-xl sm:text-3xl font-extrabold leading-snug whitespace-pre-line text-white">
              {BANNER_SLIDES[bannerIdx].headline}
            </h1>
            <p className="text-xs sm:text-sm text-sky-100 leading-relaxed max-w-sm">
              {BANNER_SLIDES[bannerIdx].caption}
            </p>
          </div>

          <div className="relative z-10 flex items-center justify-between pt-4">
            <button
              type="button"
              onClick={onGoCalculator}
              className="inline-flex items-center gap-1.5 px-3.5 min-h-[38px] rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-xs font-semibold text-white backdrop-blur-md transition-colors cursor-pointer whitespace-nowrap"
            >
              <Calculator className="w-3.5 h-3.5 text-amber-300" />
              ทดลองคำนวณค่างวด
            </button>

            <div className="flex items-center gap-2">
              {BANNER_SLIDES.map((s, idx) => (
                <button
                  key={s.headline}
                  type="button"
                  aria-label={`แบนเนอร์ที่ ${idx + 1}`}
                  onClick={() => setBannerIdx(idx)}
                  className={`h-2 rounded-full transition-all cursor-pointer ${
                    bannerIdx === idx ? 'w-6 bg-white' : 'w-2 bg-white/45 hover:bg-white/75'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Right Hero Credit Limit / Lender Portfolio Card (Screen 4) */}
        <div className="lg:col-span-4 bg-white rounded-3xl p-5 sm:p-6 shadow-[0_14px_34px_-16px_rgba(13,71,184,0.2)] border border-sky-100 flex flex-col justify-between gap-4">
          {role === 'borrower' ? (
            <>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs sm:text-sm font-semibold text-slate-600">
                    วงเงินที่คุณขอได้สูงสุด
                  </div>
                  <div className="text-3xl sm:text-4xl font-extrabold font-mono tabular-nums text-[#0F2547] mt-1">
                    {availableCredit.toLocaleString('th-TH')}{' '}
                    <span className="text-lg sm:text-xl font-bold text-[#0F2547]">บาท</span>
                  </div>
                  {myActiveBalance > 0 && (
                    <div className="text-xs text-slate-500 mt-1 tabular-nums">
                      ยอดเงินต้นคงค้างปัจจุบัน {formatCurrencyTHB(myActiveBalance)} บาท
                    </div>
                  )}
                </div>
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-50 to-amber-100 border border-amber-200/70 flex items-center justify-center shrink-0">
                  <TrendingUp className="w-6 h-6 text-[#D97706]" />
                </div>
              </div>

              <button
                type="button"
                onClick={onGoApply}
                className="w-full min-h-[48px] royal-btn rounded-2xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>ขอสินเชื่อเลย</span>
              </button>
            </>
          ) : (
            <>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs sm:text-sm font-semibold text-slate-600">
                    พอร์ตปล่อยสินเชื่อส่วนบุคคล
                  </div>
                  <div className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-[#0F2547] mt-1">
                    {formatCurrencyTHB(lenderActivePortfolio)}{' '}
                    <span className="text-base font-bold">บาท</span>
                  </div>
                  <div className="text-xs text-[#0D47B8] font-semibold mt-1 tabular-nums">
                    คำขอกู้รอพิจารณา {pendingIncomingRequests.length} รายการ
                  </div>
                </div>
                <div className="w-12 h-12 rounded-2xl bg-sky-50 border border-sky-200 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-6 h-6 text-[#0D47B8]" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={onGoHistoryStatus}
                  className="min-h-[46px] royal-btn rounded-2xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer px-3"
                >
                  <ClipboardList className="w-4 h-4 shrink-0" />
                  <span>พิจารณาคำขอ</span>
                </button>
                <button
                  type="button"
                  onClick={onGoCreateContract}
                  className="min-h-[46px] royal-outline-btn rounded-2xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer px-3"
                >
                  <FilePlus2 className="w-4 h-4 shrink-0" />
                  <span>สร้างสัญญา</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* 4 Quick Action Tiles (Matching Screen 4 Exact 4-Tile Row) */}
      <div className="bg-white rounded-3xl p-4 sm:p-5 shadow-[0_12px_28px_-16px_rgba(13,71,184,0.16)] border border-sky-100">
        <div className="grid grid-cols-4 gap-2 sm:gap-4">
          {quickActions.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                className="group flex flex-col items-center justify-center gap-2 py-2 rounded-2xl hover:bg-sky-50/70 transition-colors cursor-pointer min-h-[82px]"
              >
                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-[#EEF5FF] group-hover:bg-[#DCEAFE] border border-sky-100 flex items-center justify-center transition-colors shadow-xs">
                  <Icon className="w-6 h-6 text-[#0D47B8]" />
                </div>
                <span className="text-[11px] sm:text-xs font-semibold text-[#0F2547] text-center leading-tight whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Pending Action & Quick Calculator Preview Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Live Status / Next Step Card */}
        <div className="bg-white rounded-3xl p-5 shadow-[0_12px_28px_-16px_rgba(13,71,184,0.16)] border border-sky-100 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#0F2547]">
              {role === 'lender' ? 'รายการรอผู้ให้กู้ดำเนินการ' : 'ติดตามสถานะสินเชื่อของคุณ'}
            </h2>
            <button
              type="button"
              onClick={onGoHistoryStatus}
              className="text-xs font-semibold text-[#0D47B8] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>ดูทั้งหมด</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {pendingSignatureContract ? (
            <div className="p-4 rounded-2xl bg-sky-50 border border-sky-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="text-xs font-bold text-[#0D47B8]">
                  มีสัญญารอลงนาม · {pendingSignatureContract.contractNumber}
                </div>
                <div className="text-sm font-bold text-[#0F2547] tabular-nums">
                  วงเงิน {formatCurrencyTHB(pendingSignatureContract.principalAmount)} บาท
                </div>
              </div>
              <button
                type="button"
                onClick={() => onSelectContract(pendingSignatureContract.id)}
                className="px-4 min-h-[42px] royal-btn rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer"
              >
                เปิดลงนามทันที
              </button>
            </div>
          ) : role === 'lender' && pendingIncomingRequests.length > 0 ? (
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="text-xs font-bold text-amber-800">
                  คำขอกู้ล่าสุด · {pendingIncomingRequests[0].requestNumber}
                </div>
                <div className="text-sm font-bold text-[#0F2547]">
                  {pendingIncomingRequests[0].borrowerSnapshot.fullName} ขอ{' '}
                  <span className="tabular-nums">
                    {formatCurrencyTHB(pendingIncomingRequests[0].principalAmount)}
                  </span>{' '}
                  บาท
                </div>
              </div>
              <button
                type="button"
                onClick={onGoHistoryStatus}
                className="px-4 min-h-[42px] royal-btn rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer"
              >
                พิจารณาคำขอ
              </button>
            </div>
          ) : myLatestRequest ? (
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="text-xs font-semibold text-slate-500">
                  คำขอล่าสุด · {myLatestRequest.requestNumber} · {myLatestRequest.requestDate}
                </div>
                <div className="text-sm font-bold text-[#0F2547] tabular-nums">
                  {formatCurrencyTHB(myLatestRequest.principalAmount)} บาท (
                  {myLatestRequest.monthlyCount || 6} เดือน)
                </div>
              </div>
              <button
                type="button"
                onClick={onGoHistoryStatus}
                className="px-4 min-h-[40px] royal-outline-btn rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer"
              >
                ดูสถานะคำขอ
              </button>
            </div>
          ) : (
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 text-xs text-slate-600 flex items-center justify-between gap-3">
              <span>
                {role === 'borrower'
                  ? 'ยังไม่มีคำขอสินเชื่อในระบบ ท่านสามารถคำนวณค่างวดหรือยื่นคำขอสินเชื่อได้ทันที'
                  : 'ยังไม่มีคำขอกู้ใหม่รอพิจารณา ท่านสามารถสร้างสัญญาใหม่หรือแชร์ลิงก์ยื่นกู้ได้'}
              </span>
              <ArrowRight className="w-4 h-4 text-[#0D47B8] shrink-0" />
            </div>
          )}
        </div>

        {/* Calculator Spotlight Card */}
        <div className="bg-white rounded-3xl p-5 shadow-[0_12px_28px_-16px_rgba(13,71,184,0.16)] border border-sky-100 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#0F2547]">
                เครื่องคำนวณค่างวดและดอกเบี้ย
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                วางแผนวงเงินและระยะเวลาผ่อน 3–24 เดือน พร้อมคำนวณดอกเบี้ยแบบลดต้นลดดอกเมื่อปิดบัญชีก่อนกำหนด
              </p>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-[#EEF5FF] flex items-center justify-center shrink-0">
              <Calculator className="w-5 h-5 text-[#0D47B8]" />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="p-2.5 rounded-2xl bg-slate-50 border border-slate-100">
              <div className="text-[11px] text-slate-500">ผ่อนได้นาน</div>
              <div className="text-xs sm:text-sm font-bold text-[#0F2547] mt-0.5 tabular-nums">
                3 – 24 เดือน
              </div>
            </div>
            <div className="p-2.5 rounded-2xl bg-slate-50 border border-slate-100">
              <div className="text-[11px] text-slate-500">ดอกเบี้ยสูงสุด</div>
              <div className="text-xs sm:text-sm font-bold text-[#0D47B8] mt-0.5 tabular-nums">
                ไม่เกิน 15%/ปี
              </div>
            </div>
            <div className="p-2.5 rounded-2xl bg-slate-50 border border-slate-100">
              <div className="text-[11px] text-slate-500">ปิดบัญชีล่วงหน้า</div>
              <div className="text-xs sm:text-sm font-bold text-emerald-700 mt-0.5">
                ลดต้นลดดอก
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onGoCalculator}
            className="w-full min-h-[44px] royal-outline-btn rounded-2xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Calculator className="w-4 h-4" />
            <span>เปิดเครื่องคำนวณค่างวด</span>
          </button>
        </div>
      </div>
    </div>
  );
};
