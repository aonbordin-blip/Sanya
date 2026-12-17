import React from 'react';
import { motion } from 'motion/react';
import { ShieldCheck } from 'lucide-react';

interface RoyalWaveBackdropProps {
  className?: string;
  curvedBottom?: boolean;
  showBubbles?: boolean;
}

const TITLE_BAR_BUBBLES: Array<{
  left: string;
  size: number;
  duration: string;
  delay: string;
  sway: string;
  opacity: number;
  variant: 'a' | 'b';
}> = [
  { left: '6%', size: 10, duration: '5.6s', delay: '-1.2s', sway: '7px', opacity: 0.58, variant: 'a' },
  { left: '14%', size: 16, duration: '7.4s', delay: '-4.6s', sway: '-9px', opacity: 0.52, variant: 'b' },
  { left: '23%', size: 7, duration: '4.9s', delay: '-2.1s', sway: '6px', opacity: 0.66, variant: 'a' },
  { left: '34%', size: 13, duration: '6.8s', delay: '-5.4s', sway: '-7px', opacity: 0.48, variant: 'b' },
  { left: '44%', size: 9, duration: '5.4s', delay: '-0.8s', sway: '8px', opacity: 0.6, variant: 'a' },
  { left: '53%', size: 18, duration: '8.1s', delay: '-3.7s', sway: '-10px', opacity: 0.44, variant: 'b' },
  { left: '62%', size: 8, duration: '5.1s', delay: '-2.9s', sway: '5px', opacity: 0.64, variant: 'a' },
  { left: '72%', size: 14, duration: '6.5s', delay: '-1.6s', sway: '-8px', opacity: 0.54, variant: 'b' },
  { left: '81%', size: 11, duration: '5.9s', delay: '-4.2s', sway: '7px', opacity: 0.58, variant: 'a' },
  { left: '89%', size: 17, duration: '7.8s', delay: '-2.4s', sway: '-9px', opacity: 0.46, variant: 'b' },
  { left: '95%', size: 7, duration: '4.7s', delay: '-3.5s', sway: '5px', opacity: 0.68, variant: 'a' },
];

export const TitleBarBubbles: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div
    className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}
    aria-hidden="true"
  >
    {TITLE_BAR_BUBBLES.map((b, idx) => (
      <span
        key={idx}
        className={`sanya-soap-bubble sanya-soap-bubble--${b.variant}`}
        style={
          {
            left: b.left,
            width: `${b.size}px`,
            height: `${b.size}px`,
            '--bubble-duration': b.duration,
            '--bubble-delay': b.delay,
            '--bubble-sway': b.sway,
            '--bubble-opacity': String(b.opacity),
          } as React.CSSProperties
        }
      />
    ))}
  </div>
);

/**
 * Crisp inline SVG flowing Royal Cobalt & Metallic Gold ribbon wave backdrop
 * with continuous rising soap-bubble shimmer.
 */
export const RoyalWaveBackdrop: React.FC<RoyalWaveBackdropProps> = ({
  className = '',
  curvedBottom = true,
  showBubbles = true,
}) => {
  const uid = React.useId().replace(/:/g, '');
  const bgGradId = `royal-bg-${uid}`;
  const goldGradId = `royal-gold-${uid}`;
  const sheenGradId = `royal-sheen-${uid}`;

  return (
    <div
      className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 430 160"
        preserveAspectRatio="none"
        className="w-full h-full block"
      >
        <defs>
          <linearGradient id={bgGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#031D4E" />
            <stop offset="48%" stopColor="#0856D0" />
            <stop offset="100%" stopColor="#147BF6" />
          </linearGradient>
          <linearGradient id={goldGradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#E6B64B" stopOpacity="0.18" />
            <stop offset="42%" stopColor="#F8D477" stopOpacity="0.95" />
            <stop offset="78%" stopColor="#D89B25" stopOpacity="0.88" />
            <stop offset="100%" stopColor="#FFF0BD" stopOpacity="0.5" />
          </linearGradient>
          <radialGradient id={sheenGradId} cx="78%" cy="18%" r="55%">
            <stop offset="0%" stopColor="#5AA9FF" stopOpacity="0.38" />
            <stop offset="100%" stopColor="#0856D0" stopOpacity="0" />
          </radialGradient>
        </defs>

        <rect width="430" height="160" fill={`url(#${bgGradId})`} />
        <rect width="430" height="160" fill={`url(#${sheenGradId})`} />

        {/* Soft translucent cobalt wave layer */}
        <path
          d="M0,104 C105,62 240,148 430,74 L430,160 L0,160 Z"
          fill="#FFFFFF"
          fillOpacity="0.08"
        />

        {/* Metallic satin gold ribbon wave */}
        <path
          d="M0,136 C115,108 265,152 430,88 L430,112 C270,166 115,126 0,148 Z"
          fill={`url(#${goldGradId})`}
        />
      </svg>

      {/* Continuous Floating Soap Bubbles */}
      {showBubbles && <TitleBarBubbles />}

      {/* Curved bottom cutout sits above bubbles so bubbles emerge cleanly from behind the wave */}
      {curvedBottom && (
        <svg
          viewBox="0 0 430 160"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 w-full h-full block"
        >
          <path
            d="M0,138 C128,116 290,162 430,116 L430,160 L0,160 Z"
            fill="#EFF5FE"
          />
        </svg>
      )}
    </div>
  );
};

interface BrandHeroShieldCardProps {
  title?: string;
  subtitle?: string;
  ctaLabel?: string;
  onCtaClick?: () => void;
  rightSlot?: React.ReactNode;
}

/**
 * Signature Royal Blue + Gold Wave Hero Card matching the mobile executive aesthetic.
 */
export const BrandHeroShieldCard: React.FC<BrandHeroShieldCardProps> = ({
  title = 'จัดการสัญญากู้ยืม\nอย่างมั่นใจ ปลอดภัย',
  subtitle,
  ctaLabel,
  onCtaClick,
  rightSlot,
}) => {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.36, ease: [0.16, 1, 0.3, 1] }}
      className="relative overflow-hidden rounded-3xl p-5 sm:p-6 text-white backdrop-blur-md shadow-[0_22px_50px_-16px_rgba(6,43,89,0.48),inset_0_1px_0_rgba(255,255,255,0.34)] border border-white/25 sanya-hero-shimmer"
      style={{
        background:
          'linear-gradient(128deg, rgba(4, 33, 88, 0.96) 0%, rgba(8, 86, 208, 0.92) 54%, rgba(26, 131, 250, 0.9) 100%)',
      }}
    >
      {/* Sweeping Gold & Translucent Satin Wave SVG */}
      <svg
        viewBox="0 0 400 180"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 w-full h-full"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="hero-card-gold-wave" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#F8D477" stopOpacity="0.1" />
            <stop offset="50%" stopColor="#F5C758" stopOpacity="0.82" />
            <stop offset="100%" stopColor="#D1931D" stopOpacity="0.92" />
          </linearGradient>
        </defs>
        <path
          d="M-10,145 C90,95 215,180 410,98 L410,185 L-10,185 Z"
          fill="#FFFFFF"
          fillOpacity="0.09"
        />
        <path
          d="M-10,164 C115,124 250,182 410,118 L410,144 C265,192 115,146 -10,174 Z"
          fill="url(#hero-card-gold-wave)"
        />
      </svg>

      <div className="relative z-10 flex items-center justify-between gap-4">
        <div className="space-y-2 min-w-0 flex-1">
          <h2 className="text-lg sm:text-2xl font-extrabold leading-snug whitespace-pre-line tracking-tight text-white drop-shadow-xs">
            {title}
          </h2>
          {subtitle && (
            <p className="text-xs sm:text-sm text-sky-100/95 leading-relaxed max-w-xl">
              {subtitle}
            </p>
          )}
          {ctaLabel && onCtaClick && (
            <button
              type="button"
              onClick={onCtaClick}
              className="mt-1 inline-flex items-center justify-center px-4 min-h-[40px] rounded-full bg-[#E8B94F] hover:bg-[#dfb043] text-[#062B59] text-xs font-extrabold shadow-sm cursor-pointer transition-transform active:scale-95"
            >
              {ctaLabel}
            </button>
          )}
        </div>

        {/* Glowing Shield Emblem on Right */}
        <div className="shrink-0 flex items-center justify-center">
          {rightSlot || (
            <div className="relative w-16 h-16 sm:w-20 sm:h-20 flex items-center justify-center">
              <div
                className="absolute inset-0 rounded-full bg-sky-300/30 blur-lg"
                aria-hidden="true"
              />
              <div className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-white/15 backdrop-blur-md border border-white/35 shadow-[0_12px_28px_rgba(0,0,0,0.22)] flex items-center justify-center">
                <ShieldCheck className="w-8 h-8 sm:w-9 sm:h-9 text-white drop-shadow" />
              </div>
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
};
