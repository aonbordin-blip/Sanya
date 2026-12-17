import React from 'react';
import { motion } from 'motion/react';
import {
  Calculator,
  ChevronRight,
  LogOut,
  UserCircle,
  X,
} from 'lucide-react';
import type { LenderMenuRoute } from './LenderLayout';

export interface LenderSidebarNavItem {
  id: LenderMenuRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

interface LenderSidebarNavProps {
  variant: 'desktop' | 'mobile';
  route: LenderMenuRoute;
  navItems: LenderSidebarNavItem[];
  lenderName: string;
  userEmail: string;
  photoURL?: string | null;
  glassReady?: boolean;
  onNavigate: (target: LenderMenuRoute) => void;
  onCloseMobile?: () => void;
  onSignOut: () => void;
}

const SECTION_GROUPS: Array<{
  title: string;
  ids: LenderMenuRoute[];
}> = [
  {
    title: 'ภาพรวมและผู้กู้',
    ids: ['dashboard', 'borrowers', 'requests'],
  },
  {
    title: 'สัญญาและการเงิน',
    ids: ['create', 'contracts', 'payments', 'schedules', 'closure', 'reports'],
  },
  {
    title: 'ระบบและบัญชี',
    ids: ['notifications', 'audit', 'settings', 'profile'],
  },
];

export const LenderSidebarNav: React.FC<LenderSidebarNavProps> = ({
  variant,
  route,
  navItems,
  lenderName,
  userEmail,
  photoURL,
  glassReady = true,
  onNavigate,
  onCloseMobile,
  onSignOut,
}) => {
  const byId = new Map(navItems.map((item) => [item.id, item]));

  const isRouteActive = (id: LenderMenuRoute) =>
    route === id ||
    (id === 'profile' &&
      ['personal-info', 'notification-settings', 'faq', 'about', 'contact'].includes(route));

  const renderMenuButton = (item: LenderSidebarNavItem) => {
    const Icon = item.icon;
    const active = isRouteActive(item.id);
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onNavigate(item.id)}
        className={`group relative w-full min-h-[44px] px-2.5 py-1.5 rounded-2xl flex items-center justify-between gap-2 text-xs font-semibold cursor-pointer whitespace-nowrap border transition-transform duration-150 ease-out active:scale-[0.98] ${
          active
            ? variant === 'desktop'
              ? 'text-white border-transparent'
              : 'text-white bg-gradient-to-r from-[#238CFF]/92 via-[#0866D8]/90 to-[#3AA3FF]/82 border-white/40 shadow-[0_10px_22px_-8px_rgba(24,132,255,0.72),inset_0_1px_0_rgba(255,255,255,0.55)]'
            : 'text-sky-100/85 border-transparent hover:bg-white/[0.09] hover:border-white/[0.16] hover:text-white'
        }`}
      >
        {active && variant === 'desktop' && (
          <motion.span
            layoutId="lender-nav-active-desktop"
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="absolute inset-0 rounded-2xl bg-gradient-to-r from-[#238CFF]/92 via-[#0866D8]/88 to-[#3AA3FF]/78 border border-white/40 shadow-[0_10px_22px_-8px_rgba(24,132,255,0.72),inset_0_1px_0_rgba(255,255,255,0.55)]"
          />
        )}

        <span className="relative z-10 flex items-center gap-2.5 min-w-0 flex-1">
          <span
            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border transition-transform duration-150 group-hover:scale-105 ${
              active
                ? 'bg-white/22 border-white/40 text-[#F7CE68] shadow-[inset_0_1px_0_rgba(255,255,255,0.5)]'
                : 'bg-white/[0.08] border-white/[0.12] text-sky-200 group-hover:bg-white/[0.14] group-hover:text-white'
            }`}
          >
            <Icon className="w-4 h-4" />
          </span>

          <span className="min-w-0 flex-1 text-left truncate">{item.label}</span>
        </span>

        <span className="relative z-10 flex items-center gap-1.5 shrink-0">
          {item.badge !== undefined && item.badge > 0 && (
            <span className="px-2 py-0.5 rounded-lg bg-gradient-to-br from-[#F7CE68] to-[#D99B26] text-[#05224A] text-[10px] font-extrabold font-mono tabular-nums shadow-[0_4px_10px_-2px_rgba(232,185,79,0.55)]">
              {item.badge}
            </span>
          )}
          {active && <ChevronRight className="w-3.5 h-3.5 text-white/85" />}
        </span>
      </button>
    );
  };

  return (
    <div
      className={`relative flex flex-col h-full text-white overflow-hidden bg-[linear-gradient(164deg,rgba(9,48,108,0.92)_0%,rgba(6,34,78,0.89)_52%,rgba(4,22,52,0.95)_100%)] border-r border-white/25 shadow-[20px_0_48px_-14px_rgba(3,18,45,0.65),inset_-1px_0_0_rgba(255,255,255,0.22),inset_0_1px_0_rgba(255,255,255,0.34)] ${
        variant === 'desktop'
          ? 'backdrop-blur-xl'
          : `rounded-r-[28px] ${glassReady ? 'backdrop-blur-md' : ''}`
      }`}
    >
      {/* Static Ambient Light Glows (animated only on desktop to avoid mobile drawer slide jank) */}
      <span
        aria-hidden="true"
        className={`${
          variant === 'desktop' ? 'sanya-aurora-orb' : ''
        } pointer-events-none -top-14 -right-12 w-48 h-48 rounded-full bg-[radial-gradient(circle,rgba(56,163,255,0.34)_0%,transparent_70%)] absolute`}
      />
      <span
        aria-hidden="true"
        className={`${
          variant === 'desktop' ? 'sanya-aurora-orb-delayed' : ''
        } pointer-events-none bottom-16 -left-16 w-48 h-48 rounded-full bg-[radial-gradient(circle,rgba(232,185,79,0.22)_0%,transparent_70%)] absolute`}
      />
      {/* Specular Crystal Edge Highlight */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-4 right-0 w-px bg-gradient-to-b from-white/45 via-sky-200/15 to-white/35"
      />

      {/* Frosted Crystal Brand Header (no nested backdrop-filter for 60fps mobile compositing) */}
      <div
        className={`relative z-10 mx-3 mt-3 mb-1 p-3 rounded-2xl bg-[linear-gradient(145deg,rgba(255,255,255,0.14)_0%,rgba(255,255,255,0.06)_100%)] border border-white/22 shadow-[0_10px_24px_-14px_rgba(2,14,38,0.6),inset_0_1px_0_rgba(255,255,255,0.36)] flex items-center justify-between gap-2 ${
          variant === 'desktop' ? 'sanya-hero-shimmer' : ''
        }`}
      >
        <button
          type="button"
          onClick={() => onNavigate('dashboard')}
          className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
        >
          <div className="w-10 h-10 rounded-xl bg-white/14 border border-white/30 p-1 shadow-[0_6px_14px_-4px_rgba(2,16,44,0.5),inset_0_1px_0_rgba(255,255,255,0.45)] shrink-0 flex items-center justify-center">
            <img
              src="/app-icon.png?v=4"
              alt="SanyaTrust"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-extrabold tracking-tight text-white leading-tight truncate">
              SanyaTrust
            </div>
            <div className="text-[11px] text-[#F5C758] font-semibold truncate">
              Lender Admin Portal
            </div>
          </div>
        </button>

        {variant === 'mobile' && onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            className="min-w-[40px] min-h-[40px] rounded-full bg-white/14 hover:bg-white/24 border border-white/25 flex items-center justify-center text-white cursor-pointer shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] transition-transform duration-150 active:scale-90"
            aria-label="ปิดเมนู"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Grouped Glass Navigation */}
      <nav className="relative z-10 flex-1 overflow-y-auto overscroll-contain px-3 py-2.5 space-y-3">
        {SECTION_GROUPS.map((group, groupIdx) => {
          const items = group.ids
            .map((id) => byId.get(id))
            .filter((item): item is LenderSidebarNavItem => Boolean(item));
          if (items.length === 0) return null;

          return (
            <div
              key={group.title}
              className={groupIdx > 0 ? 'pt-2.5 border-t border-white/12 space-y-1' : 'space-y-1'}
            >
              <div className="px-2.5 pb-0.5 text-[10.5px] font-bold text-sky-200/65 tracking-wide">
                {group.title}
              </div>
              {items.map((item) => renderMenuButton(item))}

              {groupIdx === SECTION_GROUPS.length - 1 && (
                <button
                  type="button"
                  onClick={() => onNavigate('calculator')}
                  className={`group relative w-full min-h-[44px] px-2.5 py-1.5 rounded-2xl flex items-center justify-between gap-2 text-xs font-semibold cursor-pointer whitespace-nowrap border transition-transform duration-150 ease-out active:scale-[0.98] ${
                    route === 'calculator'
                      ? variant === 'desktop'
                        ? 'text-white border-transparent'
                        : 'text-white bg-gradient-to-r from-[#238CFF]/92 via-[#0866D8]/90 to-[#3AA3FF]/82 border-white/40 shadow-[0_10px_22px_-8px_rgba(24,132,255,0.72),inset_0_1px_0_rgba(255,255,255,0.55)]'
                      : 'text-sky-100/85 border-transparent hover:bg-white/[0.09] hover:border-white/[0.16] hover:text-white'
                  }`}
                >
                  {route === 'calculator' && variant === 'desktop' && (
                    <motion.span
                      layoutId="lender-nav-active-desktop"
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      className="absolute inset-0 rounded-2xl bg-gradient-to-r from-[#238CFF]/92 via-[#0866D8]/88 to-[#3AA3FF]/78 border border-white/40 shadow-[0_10px_22px_-8px_rgba(24,132,255,0.72),inset_0_1px_0_rgba(255,255,255,0.55)]"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-2.5 min-w-0 flex-1">
                    <span
                      className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border transition-transform duration-150 group-hover:scale-105 ${
                        route === 'calculator'
                          ? 'bg-white/22 border-white/40 text-[#F7CE68] shadow-[inset_0_1px_0_rgba(255,255,255,0.5)]'
                          : 'bg-white/[0.08] border-white/[0.12] text-sky-200 group-hover:bg-white/[0.14] group-hover:text-white'
                      }`}
                    >
                      <Calculator className="w-4 h-4" />
                    </span>
                    <span className="min-w-0 flex-1 text-left truncate">
                      เครื่องมือคำนวณดอกเบี้ย
                    </span>
                  </span>
                  {route === 'calculator' && (
                    <ChevronRight className="relative z-10 w-3.5 h-3.5 text-white/85 shrink-0" />
                  )}
                </button>
              )}
            </div>
          );
        })}
      </nav>

      {/* Frosted Crystal Account Dock */}
      <div className="relative z-10 m-3 p-3 rounded-2xl bg-[linear-gradient(145deg,rgba(255,255,255,0.12)_0%,rgba(255,255,255,0.05)_100%)] border border-white/20 shadow-[0_10px_24px_-14px_rgba(2,14,38,0.6),inset_0_1px_0_rgba(255,255,255,0.28)] space-y-2.5">
        <button
          type="button"
          onClick={() => onNavigate('profile')}
          className="w-full flex items-center gap-2.5 min-w-0 text-left rounded-xl p-1 -m-1 hover:bg-white/10 transition-colors cursor-pointer"
        >
          <div className="w-9 h-9 rounded-full p-[1.5px] bg-gradient-to-br from-[#38BDF8] via-[#0866D8] to-[#F5C758] shrink-0">
            {photoURL ? (
              <img
                src={photoURL}
                alt={lenderName}
                className="w-full h-full rounded-full object-cover bg-white"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="w-full h-full rounded-full bg-[#0A3774] flex items-center justify-center text-sky-100">
                <UserCircle className="w-5 h-5" />
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-white truncate">{lenderName}</div>
            <div className="text-[11px] font-mono text-sky-200/80 truncate">{userEmail}</div>
          </div>
        </button>

        <button
          type="button"
          onClick={onSignOut}
          className="w-full min-h-[42px] px-3 rounded-xl bg-white/12 hover:bg-red-500/25 border border-white/22 hover:border-red-300/45 text-xs font-bold text-white flex items-center justify-center gap-2 cursor-pointer transition-all duration-150 active:scale-[0.975] shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]"
        >
          <LogOut className="w-4 h-4" />
          <span>ออกจากระบบ</span>
        </button>
      </div>
    </div>
  );
};
