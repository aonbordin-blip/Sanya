import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Bell,
  CheckCircle2,
  Clock,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { formatFirestoreErrorMessage } from '../lib/firebase';
import { saveUserProfile } from '../lib/firestoreService';
import { resolveRoleForEmail } from '../lib/thaiLegal';
import type { UserPublicProfile, UserRole } from '../types/loan';
import { MarqueeText } from './MarqueeText';

interface NotificationSettingsViewProps {
  uid: string;
  userEmail: string;
  authoritativeRole?: UserRole;
  profile: UserPublicProfile | null;
  onBack: () => void;
  onRefreshProfile: () => Promise<void>;
}

export const NotificationSettingsView: React.FC<NotificationSettingsViewProps> = ({
  uid,
  userEmail,
  authoritativeRole,
  profile,
  onBack,
  onRefreshProfile,
}) => {
  const [notifyInApp, setNotifyInApp] = useState(profile?.notifyInApp ?? true);
  const [notifyEmail, setNotifyEmail] = useState(profile?.notifyEmail ?? true);
  const [notifyDueReminder, setNotifyDueReminder] = useState(
    profile?.notifyDueReminder ?? true
  );
  const [sessionTimeout, setSessionTimeout] = useState<number>(
    profile?.sessionTimeoutMinutes || 30
  );
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  useEffect(() => {
    if (!profile) return;
    setNotifyInApp(profile.notifyInApp ?? true);
    setNotifyEmail(profile.notifyEmail ?? true);
    setNotifyDueReminder(profile.notifyDueReminder ?? true);
    setSessionTimeout(profile.sessionTimeoutMinutes || 30);
  }, [profile]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    setSaving(true);
    try {
      const role =
        authoritativeRole || profile?.rolePreference || resolveRoleForEmail(userEmail || profile?.email);
      await saveUserProfile(
        uid,
        {
          displayName: profile?.displayName || userEmail.split('@')[0] || 'ผู้ใช้งาน',
          rolePreference: role,
          pdpaAccepted: profile?.pdpaAccepted ?? true,
          pdpaCollectionAccepted: profile?.pdpaCollectionAccepted ?? profile?.pdpaAccepted ?? true,
          pdpaDisclosureAccepted: profile?.pdpaDisclosureAccepted ?? profile?.pdpaAccepted ?? true,
          pdpaConsentVersion: profile?.pdpaConsentVersion || 'PDPA-2562-v2',
          pdpaAcceptedAt: profile?.pdpaAcceptedAt || new Date().toISOString(),
          sessionTimeoutMinutes: sessionTimeout,
          notifyInApp,
          notifyEmail,
          notifyDueReminder,
        },
        !profile
      );
      await onRefreshProfile();
      setStatusMsg({
        type: 'ok',
        text: 'บันทึกการตั้งค่าการแจ้งเตือนและความปลอดภัยเรียบร้อยแล้ว',
      });
    } catch (err: unknown) {
      setStatusMsg({
        type: 'err',
        text: `บันทึกการตั้งค่าไม่สำเร็จ: ${formatFirestoreErrorMessage(err)}`,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div className="royal-wave-header rounded-3xl px-5 py-4 text-white flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="min-w-[42px] min-h-[42px] -ml-1 flex items-center justify-center rounded-xl hover:bg-white/15 cursor-pointer shrink-0"
            aria-label="ย้อนกลับ"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg sm:text-xl font-bold">
              <MarqueeText text="การตั้งค่าการแจ้งเตือน" />
            </h2>
            <p className="text-xs text-sky-100">
              <MarqueeText text="ควบคุมการแจ้งเตือนสถานะคำขอ งวดชำระ และเวลาหมดอายุเซสชัน" />
            </p>
          </div>
        </div>
        <Bell className="w-6 h-6 text-amber-300 shrink-0" />
      </div>

      {statusMsg && (
        <div
          className={`p-4 rounded-2xl border text-xs flex items-start gap-2 ${
            statusMsg.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-900'
          }`}
        >
          {statusMsg.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{statusMsg.text}</span>
        </div>
      )}

      <form
        onSubmit={handleSave}
        className="bg-white rounded-3xl p-5 sm:p-6 shadow-[0_14px_34px_-16px_rgba(13,71,184,0.16)] border border-sky-100 space-y-5"
      >
        <div className="divide-y divide-slate-100">
          <label className="py-4 first:pt-1 flex items-center justify-between gap-4 cursor-pointer">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#EEF5FF] flex items-center justify-center shrink-0">
                <Bell className="w-5 h-5 text-[#0D47B8]" />
              </div>
              <div>
                <div className="text-sm font-bold text-[#062B59]">
                  การแจ้งเตือนแบบเรียลไทม์ในระบบ
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  แจ้งเตือนทันทีเมื่อมีการลงนามสัญญา โอนเงินกู้ หรือส่งสลิปชำระเงิน
                </div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={notifyInApp}
              onChange={(e) => setNotifyInApp(e.target.checked)}
              className="w-5 h-5 rounded text-[#0D47B8] border-slate-300 shrink-0 cursor-pointer"
            />
          </label>

          <label className="py-4 flex items-center justify-between gap-4 cursor-pointer">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#EEF5FF] flex items-center justify-center shrink-0">
                <Mail className="w-5 h-5 text-[#0D47B8]" />
              </div>
              <div>
                <div className="text-sm font-bold text-[#0F2547]">
                  สรุปสถานะสำคัญไปยังอีเมลที่ลงทะเบียน
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  รับสำเนาแจ้งเตือนและสถานะสัญญาไปยัง {userEmail}
                </div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={notifyEmail}
              onChange={(e) => setNotifyEmail(e.target.checked)}
              className="w-5 h-5 rounded text-[#0D47B8] border-slate-300 shrink-0 cursor-pointer"
            />
          </label>

          <label className="py-4 flex items-center justify-between gap-4 cursor-pointer">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#EEF5FF] flex items-center justify-center shrink-0">
                <Clock className="w-5 h-5 text-[#0D47B8]" />
              </div>
              <div>
                <div className="text-sm font-bold text-[#0F2547]">
                  แจ้งเตือนล่วงหน้าก่อนครบกำหนดชำระงวด
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  แสดงรายการแจ้งเตือนงวดที่ใกล้ถึงกำหนดชำระภายใน 14 วัน
                </div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={notifyDueReminder}
              onChange={(e) => setNotifyDueReminder(e.target.checked)}
              className="w-5 h-5 rounded text-[#0D47B8] border-slate-300 shrink-0 cursor-pointer"
            />
          </label>
        </div>

        <div className="pt-3 border-t border-slate-100 space-y-2">
          <div className="flex items-center gap-2 text-sm font-bold text-[#0F2547]">
            <ShieldCheck className="w-4 h-4 text-[#0D47B8]" />
            <span>ความปลอดภัย: หมดอายุเซสชันอัตโนมัติเมื่อไม่ใช้งาน</span>
          </div>
          <select
            value={sessionTimeout}
            onChange={(e) => setSessionTimeout(parseInt(e.target.value, 10))}
            className="glass-input sm:max-w-xs"
          >
            <option value={10}>10 นาที</option>
            <option value={15}>15 นาที</option>
            <option value={30}>30 นาที (แนะนำ)</option>
            <option value={60}>60 นาที</option>
          </select>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full sm:w-auto px-6 min-h-[46px] royal-btn text-sm font-bold rounded-2xl cursor-pointer disabled:opacity-55"
        >
          {saving ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่า'}
        </button>
      </form>
    </div>
  );
};
