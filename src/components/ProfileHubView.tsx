import React from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  Bell,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  CreditCard,
  FileText,
  Headphones,
  HelpCircle,
  Info,
  LogOut,
  Mail,
  MapPin,
  Phone,
  Settings,
  ShieldAlert,
  ShieldCheck,
  User,
} from 'lucide-react';
import { generateBorrowerCode } from '../lib/thaiLegal';
import type {
  UserPrivatePII,
  UserPublicProfile,
  UserRole,
} from '../types/loan';
import { MarqueeText } from './MarqueeText';

export type ProfileSubRoute =
  | 'personal-info'
  | 'history'
  | 'schedule'
  | 'notifications'
  | 'contact'
  | 'faq'
  | 'about';

interface ProfileHubViewProps {
  uid?: string;
  role: UserRole;
  displayName: string;
  userEmail: string;
  photoURL?: string | null;
  profile: UserPublicProfile | null;
  pii: UserPrivatePII | null;
  onBack?: () => void;
  onNavigateSub: (target: ProfileSubRoute) => void;
  onSignOut: () => void;
}

export const ProfileHubView: React.FC<ProfileHubViewProps> = ({
  uid,
  role,
  displayName,
  userEmail,
  photoURL,
  profile,
  pii,
  onBack,
  onNavigateSub,
  onSignOut,
}) => {
  const resolvedUid = uid || profile?.uid || pii?.uid || '';
  const fullName = pii?.fullName || profile?.displayName || displayName || 'ผู้ใช้งาน';
  const emailDisplay = pii?.email || userEmail || '';
  const phoneDisplay = pii?.phone || '';
  const addressDisplay = pii?.currentAddress || pii?.registeredAddress || '';
  const maskedId = pii?.nationalIdMasked || '';
  const hasVerifiedNationalId = Boolean(pii?.nationalIdHash && maskedId);
  const pdpaAccepted = Boolean(profile?.pdpaAccepted);
  const timeoutMins = profile?.sessionTimeoutMinutes || 30;
  const borrowerCode = role === 'borrower' && resolvedUid ? generateBorrowerCode(resolvedUid) : '';

  const initials = fullName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0] || '')
    .join('')
    .toUpperCase();

  const essentialDetails = [
    {
      label: 'เบอร์โทรศัพท์',
      value: phoneDisplay || 'ยังไม่ระบุเบอร์โทร',
      muted: !phoneDisplay,
      icon: Phone,
      mono: true,
    },
    {
      label: 'อีเมลบัญชี',
      value: emailDisplay || 'ยังไม่ระบุอีเมล',
      muted: !emailDisplay,
      icon: Mail,
      mono: true,
    },
    {
      label: 'เลขบัตรประชาชน',
      value: hasVerifiedNationalId ? maskedId : 'ยังไม่ยืนยันตัวตน',
      muted: !hasVerifiedNationalId,
      icon: hasVerifiedNationalId ? CreditCard : ShieldAlert,
      mono: true,
    },
    {
      label: 'ที่อยู่ติดต่อ',
      value: addressDisplay || 'ยังไม่ระบุที่อยู่',
      muted: !addressDisplay,
      icon: MapPin,
      mono: false,
    },
  ];

  const menuRows: Array<{
    id: ProfileSubRoute;
    label: string;
    subtitle: string;
    icon: React.FC<{ className?: string }>;
  }> = [
    {
      id: 'personal-info',
      label: 'ข้อมูลส่วนตัวและ PDPA',
      subtitle: 'แก้ไขชื่อ เลขบัตรประชาชน 13 หลัก ที่อยู่ และสิทธิเจ้าของข้อมูล',
      icon: User,
    },
    {
      id: 'history',
      label: 'รายการสัญญาทั้งหมด',
      subtitle: 'ตรวจสอบสถานะ 7 ขั้นตอน แบบร่าง และคลังสัญญากู้ยืม',
      icon: FileText,
    },
    {
      id: 'schedule',
      label: 'การชำระเงินและตารางงวด',
      subtitle: 'ดูยอดเงินต้นคงเหลือ แนบสลิป และตรวจสอบใบรับเงิน PDF',
      icon: Calendar,
    },
    {
      id: 'notifications',
      label: 'การตั้งค่าการแจ้งเตือน',
      subtitle: 'แจ้งเตือนในระบบ อีเมล เตือนครบกำหนด และเวลาล็อกเซสชัน',
      icon: Bell,
    },
    {
      id: 'contact',
      label: 'ติดต่อเรา',
      subtitle: 'ส่งข้อความสอบถามทีมดูแลระบบหรือแจ้งปัญหาการใช้งาน',
      icon: Headphones,
    },
    {
      id: 'faq',
      label: 'คำถามที่พบบ่อย',
      subtitle: 'คำตอบเรื่องดอกเบี้ย ≤15%/ปี ปิดบัญชีลดต้นลดดอก และสัญญา PDF',
      icon: HelpCircle,
    },
    {
      id: 'about',
      label: 'เกี่ยวกับ อุ่นใจ ให้ยืม',
      subtitle: 'หลักกฎหมายไทย ป.พ.พ. 653–655 และขั้นตอนทำสัญญาโดยตรง',
      icon: Info,
    },
  ];

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
        className="royal-wave-header rounded-3xl px-5 py-4 text-white flex items-center justify-between gap-3"
      >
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
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold text-white/75">
              {role === 'lender' ? 'บัญชีผู้ให้กู้ (เจ้าหนี้)' : 'บัญชีผู้กู้ (ลูกหนี้)'}
            </div>
            <h2 className="text-lg sm:text-xl font-bold min-w-0">
              <MarqueeText text="โปรไฟล์และการตั้งค่า" />
            </h2>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigateSub('notifications')}
          aria-label="ตั้งค่าการแจ้งเตือน"
          className="min-w-[42px] min-h-[42px] flex items-center justify-center rounded-xl hover:bg-white/15 cursor-pointer shrink-0"
        >
          <Settings className="w-5 h-5 text-white" />
        </button>
      </motion.div>

      {/* Modern Animated Profile Identity Card with Essential Info */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.36, delay: 0.04, ease: [0.16, 1, 0.3, 1] }}
        className="glass-panel sanya-balance-sheen rounded-3xl p-5 sm:p-6 space-y-4 relative overflow-hidden"
      >
        <span
          aria-hidden="true"
          className="sanya-aurora-orb pointer-events-none -top-12 -right-10 w-40 h-40 rounded-full bg-[radial-gradient(circle,rgba(8,102,216,0.16)_0%,transparent_70%)] absolute"
        />
        <span
          aria-hidden="true"
          className="sanya-aurora-orb-delayed pointer-events-none -bottom-12 -left-10 w-36 h-36 rounded-full bg-[radial-gradient(circle,rgba(232,185,79,0.20)_0%,transparent_70%)] absolute"
        />

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <motion.div
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.96 }}
              onClick={() => onNavigateSub('personal-info')}
              className="relative w-16 h-16 sm:w-20 sm:h-20 rounded-full p-[3px] bg-gradient-to-br from-[#0866D8] via-[#38BDF8] to-[#F5C758] shadow-md shrink-0 cursor-pointer"
            >
              {photoURL ? (
                <img
                  src={photoURL}
                  alt={fullName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full rounded-full object-cover bg-white"
                />
              ) : (
                <div className="w-full h-full rounded-full bg-gradient-to-br from-[#0866D8] to-[#062B59] text-white flex items-center justify-center text-xl sm:text-2xl font-extrabold">
                  {initials || <User className="w-8 h-8" />}
                </div>
              )}
              <span
                className={`absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full border-2 border-white flex items-center justify-center shadow-xs ${
                  hasVerifiedNationalId ? 'bg-emerald-500 text-white' : 'bg-amber-500 text-white'
                }`}
              >
                {hasVerifiedNationalId ? (
                  <ShieldCheck className="w-3.5 h-3.5" />
                ) : (
                  <ShieldAlert className="w-3.5 h-3.5" />
                )}
              </span>
            </motion.div>

            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs">
                <span className="font-bold text-[#0866D8]">
                  {role === 'lender'
                    ? 'ผู้ให้กู้ (เจ้าหนี้)'
                    : borrowerCode
                      ? `ผู้กู้ · ${borrowerCode}`
                      : 'ผู้กู้ (ลูกหนี้)'}
                </span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className={hasVerifiedNationalId ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'}>
                  {hasVerifiedNationalId ? 'ยืนยันตัวตนแล้ว' : 'รออัปเดตตัวตน'}
                </span>
              </div>
              <div className="text-lg sm:text-xl font-extrabold text-[#062B59]">
                <MarqueeText text={fullName} />
              </div>
              <div className="text-xs text-slate-500">
                {role === 'lender'
                  ? 'อนุมัติคำขอกู้ สร้างสัญญา และจัดการตารางรับชำระ'
                  : 'ตรวจสอบสัญญากู้ยืม ดูค่างวด และส่งสลิปชำระเงิน'}
              </div>
            </div>
          </div>

          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={() => onNavigateSub('personal-info')}
            className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[42px] rounded-xl bg-[#EAF4FF] hover:bg-[#DCEEFF] border border-[#0866D8]/20 text-[#0866D8] text-xs font-bold whitespace-nowrap cursor-pointer shrink-0"
          >
            <span>แก้ไขข้อมูล</span>
            <ChevronRight className="w-4 h-4" />
          </motion.button>
        </div>

        {/* Essential Contact & KYC Grid */}
        <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-3 border-t border-slate-200/70">
          {essentialDetails.map((item, idx) => {
            const Icon = item.icon;
            return (
              <motion.button
                key={item.label}
                type="button"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.24, delay: 0.08 + idx * 0.04, ease: [0.16, 1, 0.3, 1] }}
                whileTap={{ scale: 0.985 }}
                onClick={() => onNavigateSub('personal-info')}
                className="text-left rounded-2xl bg-[#F5F8FC]/95 hover:bg-[#EAF4FF]/80 border border-slate-200/75 px-3.5 py-2.5 min-w-0 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                  <Icon className={`w-3.5 h-3.5 shrink-0 ${item.muted ? 'text-amber-600' : 'text-[#0866D8]'}`} />
                  <span>{item.label}</span>
                </div>
                <div
                  className={`mt-1 text-xs sm:text-sm font-bold truncate ${
                    item.mono ? 'font-mono tabular-nums' : ''
                  } ${item.muted ? 'text-amber-700' : 'text-[#062B59]'}`}
                >
                  {item.value}
                </div>
              </motion.button>
            );
          })}
        </div>

        {/* Compliance & Security Summary */}
        <div className="relative z-10 grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-xs">
          <div
            className={`px-3 py-2 rounded-xl border flex items-center gap-2 ${
              hasVerifiedNationalId
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-amber-50 border-amber-200 text-amber-800'
            }`}
          >
            {hasVerifiedNationalId ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <ShieldAlert className="w-4 h-4 shrink-0" />
            )}
            <span className="font-semibold">
              {hasVerifiedNationalId ? 'ยืนยันเลขบัตร ปชช. แล้ว' : 'ยังไม่ยืนยันเลขบัตร ปชช.'}
            </span>
          </div>

          <div
            className={`px-3 py-2 rounded-xl border flex items-center gap-2 ${
              pdpaAccepted
                ? 'bg-[#EAF4FF] border-[#0866D8]/20 text-[#062B59]'
                : 'bg-amber-50 border-amber-200 text-amber-800'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 text-[#0866D8]" />
            <span className="font-semibold">
              {pdpaAccepted ? 'ยินยอม PDPA แล้ว' : 'รอยืนยัน PDPA'}
            </span>
          </div>

          <div className="px-3 py-2 rounded-xl border border-slate-200/80 bg-[#F5F8FC] text-[#062B59] flex items-center gap-2">
            <Clock className="w-4 h-4 shrink-0 text-[#0866D8]" />
            <span className="font-semibold">ล็อกอัตโนมัติ {timeoutMins} นาที</span>
          </div>
        </div>
      </motion.section>

      {/* Animated Navigation List */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.34, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
        className="glass-card rounded-3xl divide-y divide-slate-200/50 overflow-hidden"
      >
        {menuRows.map((row, idx) => {
          const Icon = row.icon;
          return (
            <motion.button
              key={row.id}
              type="button"
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.22, delay: 0.12 + idx * 0.03 }}
              whileTap={{ scale: 0.99 }}
              onClick={() => onNavigateSub(row.id)}
              className="group w-full px-5 py-3.5 sm:py-4 min-h-[60px] flex items-center justify-between gap-3 text-left hover:bg-[#EAF4FF]/60 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0 flex-1">
                <div className="w-10 h-10 rounded-xl bg-[#EAF4FF]/90 border border-white/80 flex items-center justify-center shrink-0 transition-transform group-hover:scale-105">
                  <Icon className="w-5 h-5 text-[#0866D8]" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-[#062B59]">
                    <MarqueeText text={row.label} />
                  </div>
                  <div className="text-[11px] text-slate-500">
                    <MarqueeText text={row.subtitle} />
                  </div>
                </div>
              </div>
              <ChevronRight className="w-5 h-5 text-slate-400 shrink-0 transition-transform group-hover:translate-x-0.5" />
            </motion.button>
          );
        })}
      </motion.div>

      {/* Sign Out CTA */}
      <motion.button
        type="button"
        whileTap={{ scale: 0.985 }}
        onClick={onSignOut}
        className="w-full min-h-[50px] glass-card hover:bg-red-50/90 text-red-600 !border-red-200/80 hover:!border-red-400 rounded-2xl text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
      >
        <LogOut className="w-4 h-4" />
        <span>ออกจากระบบ</span>
      </motion.button>
    </div>
  );
};
