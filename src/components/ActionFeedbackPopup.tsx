import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  PartyPopper,
  Sparkles,
  X,
} from 'lucide-react';

export interface ActionFeedbackPopupData {
  variant: 'next_step' | 'celebration';
  badgeText?: string;
  title: string;
  message: string;
  nextStepTitle?: string;
  nextStepText?: string;
  primaryActionLabel?: string;
  onPrimaryAction?: () => void;
  dismissLabel?: string;
}

interface ActionFeedbackPopupProps {
  popup: ActionFeedbackPopupData | null;
  onClose: () => void;
}

const CELEBRATION_PARTICLES = [
  { x: -78, y: -44, delay: 0.05, color: 'bg-amber-400', size: 'w-2.5 h-2.5' },
  { x: 76, y: -48, delay: 0.08, color: 'bg-emerald-400', size: 'w-2 h-2' },
  { x: -56, y: 42, delay: 0.12, color: 'bg-sky-400', size: 'w-2 h-2' },
  { x: 64, y: 38, delay: 0.1, color: 'bg-yellow-300', size: 'w-2.5 h-2.5' },
  { x: -94, y: 4, delay: 0.15, color: 'bg-emerald-300', size: 'w-1.5 h-1.5' },
  { x: 92, y: -6, delay: 0.14, color: 'bg-amber-300', size: 'w-2 h-2' },
  { x: 0, y: -64, delay: 0.04, color: 'bg-yellow-400', size: 'w-2 h-2' },
  { x: -34, y: -68, delay: 0.11, color: 'bg-sky-300', size: 'w-1.5 h-1.5' },
  { x: 38, y: -64, delay: 0.09, color: 'bg-emerald-400', size: 'w-1.5 h-1.5' },
];

export const ActionFeedbackPopup: React.FC<ActionFeedbackPopupProps> = ({
  popup,
  onClose,
}) => {
  const isCelebration = popup?.variant === 'celebration';

  return (
    <AnimatePresence>
      {popup && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="no-print fixed inset-0 z-[70] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 12 }}
            transition={{ type: 'spring', stiffness: 360, damping: 26 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white rounded-3xl overflow-hidden shadow-[0_28px_70px_-15px_rgba(3,29,78,0.48)] border border-sky-100"
          >
            {/* Header Banner */}
            <div
              className={`relative px-5 pt-6 pb-5 text-white overflow-hidden ${
                isCelebration
                  ? 'bg-gradient-to-br from-[#064E3B] via-[#047857] to-[#065F46]'
                  : 'royal-wave-header'
              }`}
            >
              <button
                type="button"
                onClick={onClose}
                aria-label="ปิดหน้าต่าง"
                className="absolute top-3.5 right-3.5 z-10 w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="relative flex flex-col items-center text-center gap-2.5">
                {/* Animated Celebration Burst Particles */}
                {isCelebration && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    {CELEBRATION_PARTICLES.map((p, idx) => (
                      <motion.span
                        key={idx}
                        initial={{ opacity: 0, scale: 0, x: 0, y: 0 }}
                        animate={{
                          opacity: [0, 1, 1, 0],
                          scale: [0.3, 1.25, 1, 0.6],
                          x: p.x,
                          y: p.y,
                        }}
                        transition={{
                          duration: 1.5,
                          delay: p.delay,
                          repeat: Infinity,
                          repeatDelay: 1.6,
                          ease: 'easeOut',
                        }}
                        className={`absolute rounded-full ${p.color} ${p.size}`}
                      />
                    ))}
                  </div>
                )}

                <motion.div
                  initial={{ scale: 0.45, rotate: -14 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 18, delay: 0.06 }}
                  className={`relative w-14 h-14 rounded-2xl flex items-center justify-center border shadow-lg ${
                    isCelebration
                      ? 'bg-amber-400/20 border-amber-300/60 text-amber-200'
                      : 'bg-white/15 border-white/30 text-[#F5C758]'
                  }`}
                >
                  {isCelebration ? (
                    <PartyPopper className="w-7 h-7" />
                  ) : (
                    <CheckCircle2 className="w-7 h-7 text-emerald-300" />
                  )}
                  <motion.span
                    animate={{ scale: [1, 1.35, 1], opacity: [0.55, 0, 0.55] }}
                    transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
                    className={`absolute inset-0 rounded-2xl border-2 ${
                      isCelebration ? 'border-amber-300/60' : 'border-emerald-300/50'
                    }`}
                  />
                </motion.div>

                {popup.badgeText && (
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold tracking-wide ${
                      isCelebration
                        ? 'bg-amber-300 text-emerald-950'
                        : 'bg-white/20 text-sky-50 border border-white/25'
                    }`}
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>{popup.badgeText}</span>
                  </span>
                )}

                <h3 className="text-base sm:text-lg font-extrabold leading-snug px-4">
                  {popup.title}
                </h3>
              </div>
            </div>

            {/* Body */}
            <div className="p-5 space-y-4">
              <p className="text-xs sm:text-sm text-slate-700 leading-relaxed text-center">
                {popup.message}
              </p>

              {popup.nextStepText && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.14 }}
                  className={`rounded-2xl border p-3.5 space-y-1.5 text-xs ${
                    isCelebration
                      ? 'bg-emerald-50/80 border-emerald-200 text-emerald-950'
                      : 'bg-[#F4F8FF] border-sky-200/80 text-[#062B59]'
                  }`}
                >
                  <div className="flex items-center gap-2 font-extrabold">
                    <span className="relative flex h-2.5 w-2.5 shrink-0">
                      <span
                        className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                          isCelebration ? 'bg-emerald-500' : 'bg-[#0866D8]'
                        }`}
                      />
                      <span
                        className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                          isCelebration ? 'bg-emerald-600' : 'bg-[#0866D8]'
                        }`}
                      />
                    </span>
                    <Clock className="w-3.5 h-3.5 shrink-0 opacity-80" />
                    <span>{popup.nextStepTitle || 'สถานะและขั้นตอนถัดไป'}</span>
                  </div>
                  <p className="text-slate-600 leading-relaxed pl-4">
                    {popup.nextStepText}
                  </p>
                </motion.div>
              )}

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                {popup.primaryActionLabel && popup.onPrimaryAction && (
                  <button
                    type="button"
                    onClick={() => {
                      const act = popup.onPrimaryAction;
                      onClose();
                      act?.();
                    }}
                    className={`flex-1 min-h-[44px] px-4 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-transform active:scale-95 ${
                      isCelebration
                        ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                        : 'royal-btn text-white'
                    }`}
                  >
                    <span>{popup.primaryActionLabel}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={onClose}
                  className={`min-h-[44px] px-4 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                    popup.primaryActionLabel
                      ? 'border border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                      : isCelebration
                        ? 'w-full bg-emerald-700 hover:bg-emerald-800 text-white'
                        : 'w-full royal-btn text-white'
                  }`}
                >
                  {popup.dismissLabel || (popup.primaryActionLabel ? 'ปิด' : 'รับทราบ')}
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
