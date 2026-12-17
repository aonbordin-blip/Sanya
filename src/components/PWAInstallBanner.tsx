import React, { useState } from 'react';
import { Download, Smartphone, WifiOff } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-xl glass-btn-ghost text-[#0284C7] text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5" />
        <span>ติดตั้งแอป</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-xl glass-btn-ghost text-[#0284C7] text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Smartphone className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">เพิ่มลงหน้าจอโฮม</span>
          <span className="sm:hidden">ติดตั้ง</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-md flex items-end sm:items-center justify-center p-3 sm:p-4"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-3xl glass-panel p-6 space-y-4 pb-safe"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-10 h-1.5 bg-slate-400/50 rounded-full mx-auto sm:hidden" />
              <h3 className="text-base font-bold text-[#0F2547]">
                ติดตั้งแอป อุ่นใจ ให้ยืม บน iPhone / iPad
              </h3>
              <ol className="text-xs text-slate-700 space-y-2 list-decimal pl-4 leading-relaxed">
                <li>
                  แตะปุ่ม <strong>แชร์ (Share)</strong> ที่แถบเครื่องมือของ Safari ด้านล่าง
                </li>
                <li>
                  เลื่อนลงแล้วเลือก <strong>เพิ่มไปยังหน้าจอโฮม (Add to Home Screen)</strong>
                </li>
                <li>แตะ <strong>เพิ่ม (Add)</strong> เพื่อใช้งานเหมือนแอปพลิเคชันเต็มหน้าจอ</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full min-h-[44px] glass-btn-navy text-xs font-semibold rounded-2xl cursor-pointer"
              >
                เข้าใจแล้ว
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-20 lg:bottom-5 left-4 right-4 sm:left-auto sm:right-5 z-50 flex items-center gap-2 rounded-2xl bg-amber-600/95 backdrop-blur-lg border border-amber-300/40 text-white px-4 py-2.5 text-xs font-medium shadow-lg">
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>ออฟไลน์อยู่ — กำลังแสดงข้อมูลที่บันทึกไว้ล่าสุด</span>
    </div>
  );
};
