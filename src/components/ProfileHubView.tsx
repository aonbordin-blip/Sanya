import React from 'react';
import {
  ArrowLeft,
  Bell,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileText,
  Headphones,
  HelpCircle,
  Info,
  LogOut,
  Settings,
  ShieldAlert,
  User,
} from 'lucide-react';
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
  displayName,
  userEmail,
  photoURL,
  profile,
  pii,
  onBack,
  onNavigateSub,
  onSignOut,
}) => {
  const fullName = pii?.fullName || profile?.displayName || displayName || 'ผู้ใช้งาน';
  const phoneDisplay = pii?.phone || userEmail || '-';
  const hasVerifiedNationalId = Boolean(pii?.nationalIdHash);
  const pdpaAccepted = Boolean(profile?.pdpaAccepted);
  const timeoutMins = profile?.sessionTimeoutMinutes || 30;

  const initials = fullName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0] || '')
    .join('')
    .toUpperCase();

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
      label: 'เกี่ยวกับ SanyaTrust',
      subtitle: 'หลักกฎหมายไทย ป.พ.พ. 653–655 และขั้นตอนทำสัญญาโดยตรง',
      icon: Info,
    },
  ];

  return (
    <div className="max-w-3xl mx-auto space-y-5">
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
          <h2 className="text-lg sm:text-xl font-bold min-w-0 flex-1">
            <MarqueeText text="โปรไฟล์และการตั้งค่า" />
          </h2>
        </div>

        <button
          type="button"
          onClick={() => onNavigateSub('notifications')}
          aria-label="ตั้งค่าการแจ้งเตือน"
          className="min-w-[42px] min-h-[42px] flex items-center justify-center rounded-xl hover:bg-white/15 cursor-pointer shrink-0"
        >
          <Settings className="w-5 h-5 text-white" />
        </button>
      </div>

      {/* Profile Identity Card with Verification & Security Status */}
      <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-xs border border-slate-200/80 space-y-4">
        <div className="flex items-center gap-4">
          {photoURL ? (
            <img
              src={photoURL}
              alt={fullName}
              referrerPolicy="no-referrer"
              className="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-cover border-2 border-[#0866D8]/25 shadow-sm shrink-0"
            />
          ) : (
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-gradient-to-br from-[#0866D8] to-[#062B59] text-white flex items-center justify-center text-xl sm:text-2xl font-extrabold shadow-sm shrink-0">
              {initials || <User className="w-8 h-8" />}
            </div>
          )}

          <div className="min-w-0 flex-1 space-y-1">
            <div className="text-lg sm:text-xl font-extrabold text-[#062B59]">
              <MarqueeText text={fullName} />
            </div>
            <div className="text-xs sm:text-sm font-mono tabular-nums text-slate-600">
              <MarqueeText text={phoneDisplay} />
            </div>
            <div className="text-xs font-bold text-[#0866D8] pt-0.5">
              บัญชีคู่สัญญาส่วนบุคคล (สร้างและรับสัญญาได้)
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-3 border-t border-slate-100 text-xs">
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
      </div>

      {/* Navigation List */}
      <div className="bg-white rounded-3xl shadow-xs border border-slate-200/80 divide-y divide-slate-100 overflow-hidden">
        {menuRows.map((row) => {
          const Icon = row.icon;
          return (
            <button
              key={row.id}
              type="button"
              onClick={() => onNavigateSub(row.id)}
              className="w-full px-5 py-3.5 sm:py-4 min-h-[60px] flex items-center justify-between gap-3 text-left hover:bg-[#F5F8FC] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0 flex-1">
                <div className="w-10 h-10 rounded-xl bg-[#EAF4FF] border border-[#0866D8]/15 flex items-center justify-center shrink-0">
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
              <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
            </button>
          );
        })}
      </div>

      {/* Sign Out CTA */}
      <button
        type="button"
        onClick={onSignOut}
        className="w-full min-h-[50px] bg-white hover:bg-red-50 text-red-600 border-2 border-red-200 hover:border-red-400 rounded-2xl text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-xs"
      >
        <LogOut className="w-4 h-4" />
        <span>ออกจากระบบ</span>
      </button>
    </div>
  );
};
