import React from 'react';
import { motion } from 'motion/react';
import { ArrowRight, ShieldCheck } from 'lucide-react';

interface SanyaBrandSplashProps {
  mode?: 'splash' | 'loading' | 'google-auth';
  statusText?: string;
  subText?: string;
  onContinue?: () => void;
  onCancel?: () => void;
  overlay?: boolean;
}

const ORBIT_SPARKLES = [
  { top: '12%', left: '16%', size: 6, delay: 0, dur: 3.4, gold: true },
  { top: '20%', left: '84%', size: 5, delay: 0.7, dur: 4.1, gold: false },
  { top: '76%', left: '14%', size: 5, delay: 1.2, dur: 3.8, gold: false },
  { top: '72%', left: '82%', size: 7, delay: 0.4, dur: 4.3, gold: true },
  { top: '38%', left: '6%', size: 4, delay: 1.6, dur: 3.2, gold: true },
  { top: '42%', left: '92%', size: 4, delay: 0.9, dur: 3.6, gold: false },
];

export const SanyaBrandSplash: React.FC<SanyaBrandSplashProps> = ({
  mode = 'splash',
  statusText,
  subText,
  onContinue,
  onCancel,
  overlay = false,
}) => {
  const headline =
    statusText ||
    (mode === 'google-auth'
      ? 'กำลังเชื่อมต่อบัญชี Google'
      : mode === 'loading'
        ? 'กำลังเตรียมพื้นที่ปลอดภัยของคุณ'
        : 'สัญญาชัดเจน อุ่นใจทุกการยืม');

  const description =
    subText ||
    (mode === 'google-auth'
      ? 'กรุณาเลือกบัญชี Google ในหน้าต่างยืนยันตัวตนเพื่อเข้าสู่ระบบ อุ่นใจ ให้ยืม'
      : mode === 'loading'
        ? 'กำลังตรวจสอบสิทธิ์และซิงค์ข้อมูลสัญญาล่าสุดแบบเรียลไทม์'
        : 'ระบบจัดทำ ลงนาม และบริหารสัญญากู้ยืมเงินระหว่างบุคคลโดยตรง');

  return (
    <div
      className={`${
        overlay ? 'fixed inset-0 z-50' : 'min-h-dvh'
      } flex flex-col items-center justify-center p-6 text-white relative overflow-hidden select-none`}
      style={{
        background:
          'linear-gradient(148deg, #021638 0%, #05285A 46%, #0856D0 84%, #1076F2 100%)',
      }}
    >
      {/* Animated Aurora Mesh Orbs */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div
          className="sanya-aurora-orb absolute -top-24 -left-20 w-80 h-80 rounded-full"
          style={{
            background:
              'radial-gradient(circle, rgba(56, 178, 255, 0.42) 0%, rgba(14, 118, 245, 0.08) 55%, transparent 72%)',
          }}
        />
        <div
          className="sanya-aurora-orb-delayed absolute -bottom-28 -right-16 w-96 h-96 rounded-full"
          style={{
            background:
              'radial-gradient(circle, rgba(246, 200, 95, 0.28) 0%, rgba(216, 155, 37, 0.06) 55%, transparent 72%)',
          }}
        />
        <div
          className="sanya-aurora-orb absolute top-1/3 left-1/2 -translate-x-1/2 w-[30rem] h-[30rem] rounded-full"
          style={{
            background:
              'radial-gradient(circle, rgba(26, 140, 255, 0.24) 0%, transparent 65%)',
          }}
        />

        {/* Subtle Architectural Grid Mesh */}
        <div
          className="absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(255,255,255,0.4) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.4) 1px, transparent 1px)',
            backgroundSize: '42px 42px',
            maskImage: 'radial-gradient(circle at center, #000 18%, transparent 76%)',
            WebkitMaskImage: 'radial-gradient(circle at center, #000 18%, transparent 76%)',
          }}
        />

        {/* Flowing Royal Satin Gold + Translucent Wave Ribbons */}
        <svg
          viewBox="0 0 430 220"
          preserveAspectRatio="none"
          className="absolute bottom-0 inset-x-0 w-full h-44 sm:h-56 opacity-90"
        >
          <defs>
            <linearGradient id="splash-gold-wave" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#F8D477" stopOpacity="0.06" />
              <stop offset="45%" stopColor="#F6C85F" stopOpacity="0.55" />
              <stop offset="82%" stopColor="#D89B25" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#FFF0BD" stopOpacity="0.18" />
            </linearGradient>
          </defs>
          <path
            d="M0,130 C115,65 255,185 430,90 L430,220 L0,220 Z"
            fill="#FFFFFF"
            fillOpacity="0.05"
          />
          <path
            d="M0,164 C130,118 270,192 430,116 L430,134 C272,208 132,134 0,176 Z"
            fill="url(#splash-gold-wave)"
          />
        </svg>
      </div>

      {/* Main Content Stage */}
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 flex flex-col items-center text-center max-w-sm w-full space-y-6"
      >
        {/* Luminous Orbital Stage Behind Icon */}
        <div className="relative w-48 h-48 sm:w-52 sm:h-52 flex items-center justify-center">
          {/* Expanding Sonar Pulse Rings */}
          <span
            className="sanya-pulse-ring absolute inset-4 rounded-full border border-sky-200/35"
            aria-hidden="true"
          />
          <span
            className="sanya-pulse-ring sanya-pulse-ring-delayed absolute inset-4 rounded-full border border-[#F6C85F]/35"
            aria-hidden="true"
          />

          {/* Outer Conic Gradient Rotating Ring */}
          <div
            className="sanya-orbit-cw absolute inset-5 rounded-full p-[1.5px] opacity-85"
            style={{
              background:
                'conic-gradient(from 0deg, rgba(246, 200, 95, 0.85), rgba(90, 178, 255, 0.25) 35%, rgba(255, 255, 255, 0.75) 62%, rgba(246, 200, 95, 0.08) 86%, rgba(246, 200, 95, 0.85))',
              WebkitMask:
                'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
              WebkitMaskComposite: 'xor',
              maskComposite: 'exclude',
            }}
            aria-hidden="true"
          />

          {/* Counter-Rotating Inner Dashed Ring */}
          <div
            className="sanya-orbit-ccw absolute inset-8 rounded-full border border-dashed border-sky-200/35"
            aria-hidden="true"
          />

          {/* Glowing Soft Frosted Halo Disc Behind Emblem */}
          <div
            className="absolute inset-9 rounded-full bg-gradient-to-br from-white/18 via-sky-300/10 to-[#F6C85F]/12 backdrop-blur-xl border border-white/25 shadow-[0_0_54px_rgba(45,156,255,0.45),inset_0_1px_0_rgba(255,255,255,0.45)]"
            aria-hidden="true"
          />

          {/* Floating Sparkle Motes */}
          {ORBIT_SPARKLES.map((sp, i) => (
            <motion.span
              key={i}
              aria-hidden="true"
              animate={{
                y: [0, -8, 0],
                opacity: [0.35, 0.95, 0.35],
                scale: [0.85, 1.2, 0.85],
              }}
              transition={{
                duration: sp.dur,
                delay: sp.delay,
                repeat: Infinity,
                ease: 'easeInOut',
              }}
              style={{
                top: sp.top,
                left: sp.left,
                width: sp.size,
                height: sp.size,
              }}
              className={`absolute rounded-full pointer-events-none ${
                sp.gold
                  ? 'bg-[#F8D477] shadow-[0_0_12px_rgba(248,212,119,0.9)]'
                  : 'bg-sky-200 shadow-[0_0_10px_rgba(186,230,253,0.9)]'
              }`}
            />
          ))}

          {/* Floating App Emblem (Zero Border) */}
          <motion.img
            src="/app-icon.png?v=5"
            alt="อุ่นใจ ให้ยืม"
            animate={{ y: [0, -6, 0] }}
            transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
            className="relative z-10 w-28 h-28 sm:w-32 sm:h-32 object-contain drop-shadow-[0_18px_36px_rgba(2,14,42,0.58)]"
          />
        </div>

        {/* Brand Wordmark & Contextual Copy */}
        <div className="space-y-2.5">
          <div className="font-display text-4xl font-extrabold tracking-tight drop-shadow-xs">
            <span className="text-white">อุ่นใจ </span>
            <span className="text-[#F6C85F]">ให้ยืม</span>
          </div>
          <div className="w-20 h-1 bg-gradient-to-r from-transparent via-[#F6C85F] to-transparent rounded-full mx-auto" />
          <p className="text-base font-bold text-white/95">{headline}</p>
          <p className="text-xs text-sky-100/85 leading-relaxed max-w-xs mx-auto">
            {description}
          </p>
        </div>

        {/* Mode-specific Action or Shimmer Progress Bar */}
        {mode === 'splash' && onContinue ? (
          <motion.button
            type="button"
            onClick={onContinue}
            whileHover={{ y: -1.5 }}
            whileTap={{ scale: 0.97 }}
            className="px-7 min-h-[48px] rounded-full bg-white/92 hover:bg-white text-[#062B59] text-sm font-extrabold inline-flex items-center gap-2.5 shadow-[0_16px_34px_-10px_rgba(2,14,42,0.6),inset_0_1px_0_#ffffff] cursor-pointer"
          >
            <span>เริ่มต้นใช้งาน</span>
            <ArrowRight className="w-4 h-4 text-[#0866D8]" />
          </motion.button>
        ) : (
          <div className="w-full max-w-[240px] space-y-3 pt-1">
            <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden p-[1px] border border-white/15">
              <div className="sanya-loading-bar h-full w-2/5 rounded-full bg-gradient-to-r from-sky-300 via-[#F6C85F] to-white" />
            </div>
            <div className="inline-flex items-center justify-center gap-1.5 text-[11px] font-medium text-sky-100/85">
              <ShieldCheck className="w-3.5 h-3.5 text-[#F6C85F]" />
              <span>เข้ารหัสความปลอดภัยมาตรฐาน Firebase Auth</span>
            </div>
            {mode === 'google-auth' && onCancel && (
              <div>
                <button
                  type="button"
                  onClick={onCancel}
                  className="px-4 min-h-[36px] rounded-full bg-white/12 hover:bg-white/22 border border-white/20 text-[11px] font-semibold text-white/90 cursor-pointer"
                >
                  ยกเลิกการเชื่อมต่อ
                </button>
              </div>
            )}
          </div>
        )}
      </motion.div>
    </div>
  );
};
