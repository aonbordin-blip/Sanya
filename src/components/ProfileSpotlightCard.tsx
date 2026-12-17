import React from 'react';
import { motion } from 'motion/react';
import {
  CheckCircle2,
  ChevronRight,
  Clock,
  CreditCard,
  MapPin,
  Phone,
  ShieldAlert,
  ShieldCheck,
  UserCircle2,
} from 'lucide-react';
import { generateBorrowerCode } from '../lib/thaiLegal';
import type { UserPrivatePII, UserPublicProfile, UserRole } from '../types/loan';
import { MarqueeText } from './MarqueeText';

interface ProfileSpotlightCardProps {
  uid: string;
  role: UserRole;
  displayName: string;
  email?: string | null;
  photoURL?: string | null;
  profile?: UserPublicProfile | null;
  pii?: UserPrivatePII | null;
  onEditProfile: () => void;
  actionSlot?: React.ReactNode;
}

export const ProfileSpotlightCard: React.FC<ProfileSpotlightCardProps> = ({
  uid,
  role,
  displayName,
  email,
  photoURL,
  profile,
  pii,
  onEditProfile,
  actionSlot,
}) => {
  const fullName = pii?.fullName || profile?.displayName || displayName || 'ผู้ใช้งาน';
  const emailDisplay = pii?.email || email || '';
  const phoneDisplay = pii?.phone || '';
  const addressDisplay = pii?.currentAddress || pii?.registeredAddress || '';
  const maskedId = pii?.nationalIdMasked || '';
  const hasVerifiedId = Boolean(pii?.nationalIdHash && maskedId);
  const pdpaAccepted = Boolean(profile?.pdpaAccepted);
  const timeoutMins = profile?.sessionTimeoutMinutes || 30;
  const borrowerCode = role === 'borrower' ? generateBorrowerCode(uid) : '';

  const infoItems = [
    {
      label: 'เบอร์โทรศัพท์',
      value: phoneDisplay || 'ยังไม่ระบุเบอร์โทร',
      muted: !phoneDisplay,
      icon: Phone,
      iconColor: phoneDisplay ? 'text-[#0866D8]' : 'text-amber-600',
      mono: true,
    },
    {
      label: 'เลขบัตรประชาชน',
      value: hasVerifiedId ? maskedId : 'ยังไม่ยืนยันตัวตน',
      muted: !hasVerifiedId,
      icon: hasVerifiedId ? CreditCard : ShieldAlert,
      iconColor: hasVerifiedId ? 'text-emerald-600' : 'text-amber-600',
      mono: true,
    },
    {
      label: 'ที่อยู่ติดต่อ',
      value: addressDisplay || 'ยังไม่ระบุที่อยู่',
      muted: !addressDisplay,
      icon: MapPin,
      iconColor: addressDisplay ? 'text-[#0866D8]' : 'text-slate-400',
      mono: false,
    },
    {
      label: 'PDPA & เซสชัน',
      value: `${pdpaAccepted ? 'ยินยอมแล้ว' : 'รอยืนยัน'} · ${timeoutMins} นาที`,
      muted: !pdpaAccepted,
      icon: Clock,
      iconColor: pdpaAccepted ? 'text-emerald-600' : 'text-amber-600',
      mono: false,
    },
  ];

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.34, ease: [0.16, 1, 0.3, 1] }}
      className="glass-panel sanya-balance-sheen rounded-3xl p-4 sm:p-5 relative overflow-hidden space-y-3.5"
    >
      {/* Subtle Ambient Drift Orbs */}
      <span
        aria-hidden="true"
        className="sanya-aurora-orb pointer-events-none -top-12 -right-10 w-36 h-36 rounded-full bg-[radial-gradient(circle,rgba(8,102,216,0.16)_0%,transparent_70%)] absolute"
      />
      <span
        aria-hidden="true"
        className="sanya-aurora-orb-delayed pointer-events-none -bottom-12 -left-10 w-32 h-32 rounded-full bg-[radial-gradient(circle,rgba(232,185,79,0.20)_0%,transparent_70%)] absolute"
      />

      {/* Identity Header Row */}
      <div className="relative z-10 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0 flex-1">
          <motion.div
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.96 }}
            onClick={onEditProfile}
            className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-full p-[2.5px] bg-gradient-to-br from-[#0866D8] via-[#38BDF8] to-[#F5C758] shadow-md shrink-0 cursor-pointer"
          >
            {photoURL ? (
              <img
                src={photoURL}
                alt={fullName}
                className="w-full h-full rounded-full object-cover bg-white"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="w-full h-full rounded-full bg-gradient-to-br from-[#EAF4FF] to-white flex items-center justify-center text-[#0866D8]">
                <UserCircle2 className="w-8 h-8" />
              </div>
            )}
            <span
              className={`absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full border-2 border-white flex items-center justify-center shadow-xs ${
                hasVerifiedId ? 'bg-emerald-500 text-white' : 'bg-amber-500 text-white'
              }`}
              title={hasVerifiedId ? 'ยืนยันตัวตนแล้ว' : 'รออัปเดตข้อมูลตัวตน'}
            >
              {hasVerifiedId ? (
                <ShieldCheck className="w-3 h-3" />
              ) : (
                <ShieldAlert className="w-3 h-3" />
              )}
            </span>
          </motion.div>

          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500">
              <span className="font-medium">สวัสดี</span>
              <span aria-hidden="true">·</span>
              <span className="font-bold text-[#0866D8]">
                {role === 'lender' ? 'ผู้ให้กู้' : `ผู้กู้ · ${borrowerCode}`}
              </span>
              {hasVerifiedId && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-0.5 font-semibold text-emerald-700">
                    <CheckCircle2 className="w-3 h-3" />
                    ยืนยันตัวตนแล้ว
                  </span>
                </>
              )}
            </div>

            <h1 className="text-base sm:text-xl font-extrabold text-[#062B59] tracking-tight leading-snug">
              <MarqueeText text={`คุณ ${fullName}`} />
            </h1>

            {emailDisplay && (
              <div className="text-[11px] font-mono text-slate-500 truncate">{emailDisplay}</div>
            )}
          </div>
        </div>

        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          onClick={onEditProfile}
          className="inline-flex items-center gap-1 px-3 min-h-[38px] rounded-xl bg-[#EAF4FF] hover:bg-[#DCEEFF] border border-[#0866D8]/20 text-[#0866D8] text-[11px] font-bold whitespace-nowrap cursor-pointer shrink-0"
        >
          <span>ข้อมูลส่วนตัว</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </motion.button>
      </div>

      {/* Essential Profile Details Grid */}
      <div className="relative z-10 grid grid-cols-2 sm:grid-cols-4 gap-2 pt-3 border-t border-slate-200/70">
        {infoItems.map((item, idx) => {
          const Icon = item.icon;
          return (
            <motion.button
              key={item.label}
              type="button"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.24, delay: 0.06 + idx * 0.04, ease: [0.16, 1, 0.3, 1] }}
              whileTap={{ scale: 0.98 }}
              onClick={onEditProfile}
              className="text-left rounded-2xl bg-[#F5F8FC]/95 hover:bg-[#EAF4FF]/80 border border-slate-200/75 px-3 py-2.5 min-w-0 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-500">
                <Icon className={`w-3.5 h-3.5 shrink-0 ${item.iconColor}`} />
                <span className="truncate">{item.label}</span>
              </div>
              <div
                className={`mt-1 text-xs font-bold truncate ${
                  item.mono ? 'font-mono tabular-nums' : ''
                } ${item.muted ? 'text-amber-700' : 'text-[#062B59]'}`}
              >
                {item.value}
              </div>
            </motion.button>
          );
        })}
      </div>

      {actionSlot && <div className="relative z-10 pt-1">{actionSlot}</div>}
    </motion.section>
  );
};
