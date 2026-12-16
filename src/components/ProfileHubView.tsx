import React from 'react';
import {
  ArrowLeft,
  Bell,
  Calendar,
  ChevronRight,
  FileText,
  Headphones,
  HelpCircle,
  Info,
  LogOut,
  Settings,
  User,
} from 'lucide-react';
import type {
  UserPrivatePII,
  UserPublicProfile,
  UserRole,
} from '../types/loan';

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
  const fullName = pii?.fullName || profile?.displayName || displayName || 'ผู้ใช้งาน';
  const phoneDisplay = pii?.phone || userEmail || '-';
  const roleLabel =
    role === 'lender' ? 'ผู้ให้กู้หลัก (Lender)' : 'ผู้ใช้งานทั่วไป';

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
      label: 'ข้อมูลส่วนตัว',
      subtitle: 'แก้ไขชื่อ เลขบัตรประชาชน ที่อยู่ อาชีพ และ PDPA',
      icon: User,
    },
    {
      id: 'history',
      label: 'ประวัติการขอสินเชื่อ',
      subtitle: 'ติดตามสถานะ 4 ขั้นตอน แบบร่าง และคลังสัญญาทั้งหมด',
      icon: FileText,
    },
    {
      id: 'schedule',
      label: 'ตารางการชำระเงิน',
      subtitle: 'ดูยอดงวดคงเหลือ วันครบกำหนด และแนบสลิปโอนเงิน',
      icon: Calendar,
    },
    {
      id: 'notifications',
      label: 'การตั้งค่าการแจ้งเตือน',
      subtitle: 'แจ้งเตือนในระบบ อีเมล เตือนวันครบกำหนด และเซสชัน',
      icon: Bell,
    },
    {
      id: 'contact',
      label: 'ติดต่อเรา',
      subtitle: 'ส่งข้อความสอบถามเจ้าหน้าที่หรือตรวจสอบช่องทางติดต่อ',
      icon: Headphones,
    },
    {
      id: 'faq',
      label: 'คำถามที่พบบ่อย',
      subtitle: 'รวมข้อสงสัยเรื่องดอกเบี้ย ปิดยอดก่อนกำหนด และเอกสาร PDF',
      icon: HelpCircle,
    },
    {
      id: 'about',
      label: 'เกี่ยวกับเรา',
      subtitle: 'หลักกฎหมายไทย ป.พ.พ. 653–655 และคู่มือการใช้งาน',
      icon: Info,
    },
  ];

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {/* Screen 8 Royal Blue Header */}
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
          <h2 className="text-lg sm:text-xl font-bold truncate">โปรไฟล์ของฉัน</h2>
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

      {/* Screen 8 Profile Identity Header Card */}
      <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-[0_14px_34px_-16px_rgba(13,71,184,0.18)] border border-sky-100 flex items-center gap-4">
        {photoURL ? (
          <img
            src={photoURL}
            alt={fullName}
            referrerPolicy="no-referrer"
            className="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-cover border-2 border-[#0D47B8]/25 shadow-sm shrink-0"
          />
        ) : (
          <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-gradient-to-br from-[#1B66EA] to-[#0B3B9E] text-white flex items-center justify-center text-xl sm:text-2xl font-extrabold shadow-sm shrink-0">
            {initials || <User className="w-8 h-8" />}
          </div>
        )}

        <div className="min-w-0 flex-1 space-y-1">
          <div className="text-lg sm:text-xl font-extrabold text-[#0F2547] truncate">
            {fullName}
          </div>
          <div className="text-xs sm:text-sm font-mono tabular-nums text-slate-600 truncate">
            {phoneDisplay}
          </div>
          <div className="text-xs font-bold text-[#0D47B8] pt-0.5">
            สถานะบัญชี: {roleLabel}
          </div>
        </div>
      </div>

      {/* Screen 8 7-Row Navigation List */}
      <div className="bg-white rounded-3xl shadow-[0_14px_34px_-16px_rgba(13,71,184,0.16)] border border-sky-100 divide-y divide-slate-100 overflow-hidden">
        {menuRows.map((row) => {
          const Icon = row.icon;
          return (
            <button
              key={row.id}
              type="button"
              onClick={() => onNavigateSub(row.id)}
              className="w-full px-5 py-3.5 sm:py-4 min-h-[60px] flex items-center justify-between gap-3 text-left hover:bg-[#F5F9FF] active:bg-[#EAF2FF] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#EEF5FF] border border-sky-100 flex items-center justify-center shrink-0">
                  <Icon className="w-5 h-5 text-[#0D47B8]" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#0F2547] truncate">{row.label}</div>
                  <div className="text-[11px] text-slate-500 truncate">{row.subtitle}</div>
                </div>
              </div>
              <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
            </button>
          );
        })}
      </div>

      {/* Screen 8 Outlined Red Sign-Out CTA */}
      <button
        type="button"
        onClick={onSignOut}
        className="w-full min-h-[50px] bg-white hover:bg-red-50 text-red-600 border-2 border-red-300 hover:border-red-500 rounded-2xl text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-xs"
      >
        <LogOut className="w-4 h-4" />
        <span>ออกจากระบบ</span>
      </button>
    </div>
  );
};
