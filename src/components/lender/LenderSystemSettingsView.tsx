import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Database,
  Lock,
  Settings,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { formatFirestoreErrorMessage } from '../../lib/firebase';
import {
  ensureLenderWipeCodeInFirestore,
  fetchLenderSystemConfig,
  loadUserProfile,
  saveAdminWipeCodeInUsers,
  saveLenderSystemSettings,
} from '../../lib/firestoreService';
import { formatThaiDate } from '../../lib/thaiLegal';
import type { LenderSystemConfig, LoanContract } from '../../types/loan';
import { MarqueeText } from '../MarqueeText';
import { RtdbPermissionGuide } from '../RtdbPermissionGuide';
import { SystemWipeModal } from './SystemWipeModal';

interface LenderSystemSettingsViewProps {
  lenderUid: string;
  userEmail: string;
  lenderDisplayName: string;
  contracts: LoanContract[];
}

export const LenderSystemSettingsView: React.FC<LenderSystemSettingsViewProps> = ({
  lenderUid,
  userEmail,
  lenderDisplayName,
  contracts,
}) => {
  const [config, setConfig] = useState<LenderSystemConfig | null>(null);
  const [displayName, setDisplayName] = useState(lenderDisplayName);
  const [maxInterestRate, setMaxInterestRate] = useState(15);
  const [sessionTimeout, setSessionTimeout] = useState(30);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [wipeOpen, setWipeOpen] = useState(false);
  const [wipeBanner, setWipeBanner] = useState<string | null>(null);
  const [wipeCodeHash, setWipeCodeHash] = useState<string | null>(null);
  const [newWipeCode, setNewWipeCode] = useState('');
  const [savingWipeCode, setSavingWipeCode] = useState(false);
  const [wipeCodeMsg, setWipeCodeMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    void fetchLenderSystemConfig().then((cfg) => {
      if (cfg) {
        setConfig(cfg);
        setDisplayName(cfg.displayName || lenderDisplayName);
        setMaxInterestRate(cfg.defaultMaxInterestRate ?? 15);
        setSessionTimeout(cfg.defaultSessionTimeoutMinutes ?? 30);
      }
    });
    if (lenderUid) {
      void ensureLenderWipeCodeInFirestore(lenderUid).then((syncedHash) => {
        if (syncedHash) setWipeCodeHash(syncedHash);
      });
      void loadUserProfile(lenderUid).then((prof) => {
        if (prof?.adminWipeCodeHash) {
          setWipeCodeHash(prof.adminWipeCodeHash);
        }
      });
    }
  }, [lenderDisplayName, lenderUid]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      await saveLenderSystemSettings(lenderUid, {
        displayName,
        defaultMaxInterestRate: maxInterestRate,
        defaultSessionTimeoutMinutes: sessionTimeout,
      });
      const fresh = await fetchLenderSystemConfig();
      if (fresh) setConfig(fresh);
      setMsg({ type: 'ok', text: 'บันทึกการตั้งค่าระบบผู้ให้กู้เรียบร้อยแล้ว' });
    } catch (err) {
      setMsg({
        type: 'err',
        text: `บันทึกไม่สำเร็จ: ${formatFirestoreErrorMessage(err)}`,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <SystemWipeModal
        open={wipeOpen}
        lenderUid={lenderUid}
        contracts={contracts}
        onClose={() => setWipeOpen(false)}
        onSuccess={(res) => {
          setWipeOpen(false);
          setWipeBanner(
            `ล้างข้อมูลระบบทั้งหมดสำเร็จ: ลบสัญญา ${res.deletedContracts} รายการ, ผู้กู้ ${res.deletedBorrowers} ราย และคำเชิญ ${res.deletedInvites} รายการเรียบร้อยแล้ว`
          );
        }}
      />

      <div className="royal-wave-header rounded-3xl p-5 text-white flex items-center gap-3 min-w-0">
        <div className="w-11 h-11 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
          <Settings className="w-5 h-5 text-[#E8B94F]" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg sm:text-xl font-bold">ตั้งค่าระบบผู้ให้กู้ (System Settings)</h2>
          <p className="text-xs text-sky-100 leading-relaxed mt-0.5">
            การผูกสิทธิ์ผู้ให้กู้บัญชีเดียว นโยบายเพดานดอกเบี้ยตามกฎหมายไทย และการล้างข้อมูลระบบ
          </p>
        </div>
      </div>

      {wipeBanner && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-start justify-between gap-3">
          <div className="flex items-start gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <span className="leading-relaxed break-words">{wipeBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setWipeBanner(null)}
            className="font-bold underline cursor-pointer shrink-0"
          >
            ปิด
          </button>
        </div>
      )}

      {/* Single-Lender Lock Status Card */}
      <div className="bg-white rounded-3xl p-5 border border-slate-200 space-y-3">
        <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100 text-[#062B59]">
          <Lock className="w-4 h-4 text-[#0866D8]" />
          <h3 className="text-sm font-bold">สถานะบัญชีผู้ให้กู้หลัก (Single-Lender Lock)</h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3.5 rounded-2xl bg-[#F5F8FC] border border-slate-200 min-w-0">
            <div className="text-slate-500">อีเมลผู้ให้กู้ที่ล็อกสิทธิ์</div>
            <div className="font-mono font-bold text-[#062B59] mt-0.5">
              <MarqueeText text={config?.email || userEmail} />
            </div>
          </div>
          <div className="p-3.5 rounded-2xl bg-[#F5F8FC] border border-slate-200 min-w-0">
            <div className="text-slate-500">Firebase UID เจ้าของระบบ</div>
            <div className="font-mono text-[#062B59] mt-0.5">
              <MarqueeText text={config?.uid || lenderUid} />
            </div>
          </div>
          <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 min-w-0">
            <div className="text-emerald-800 font-semibold">วันที่ผูกสิทธิ์ระบบ</div>
            <div className="font-bold text-emerald-900 mt-0.5">
              {config?.lockedAt ? formatThaiDate(config.lockedAt.slice(0, 10)) : 'ผูกสิทธิ์อัตโนมัติ'}
            </div>
          </div>
        </div>
        <p className="text-[11px] text-slate-500 leading-relaxed">
          เพื่อป้องกันการสวมสิทธิ์ ผู้ใช้ใหม่ที่ลงทะเบียนทุกคนจะถูกกำหนดเป็น <strong>ผู้กู้ (Borrower)</strong> โดยอัตโนมัติ และถูกบังคับสิทธิ์ทั้งในระดับ API (`/api/auth/role`), Firestore Rules และ Realtime Database Rules
        </p>
      </div>

      {/* Policy Settings Form */}
      <form
        onSubmit={handleSave}
        className="bg-white rounded-3xl p-5 border border-slate-200 space-y-4"
      >
        <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100 text-[#062B59]">
          <ShieldCheck className="w-4 h-4 text-[#0866D8]" />
          <h3 className="text-sm font-bold">นโยบายสัญญาและความปลอดภัยเริ่มต้น</h3>
        </div>

        {msg && (
          <div
            className={`p-3.5 rounded-2xl border text-xs flex items-start gap-2 ${
              msg.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {msg.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{msg.text}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              ชื่อผู้ให้กู้หลักในระบบ
            </label>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="glass-input text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              เพดานดอกเบี้ยสูงสุด (ไม่เกิน 15% ต่อปี)
            </label>
            <input
              type="number"
              min={0}
              max={15}
              step={0.5}
              value={maxInterestRate}
              onChange={(e) => setMaxInterestRate(Math.min(15, Math.max(0, Number(e.target.value) || 0)))}
              className="glass-input text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              เวลาหมดอายุเซสชัน (นาที)
            </label>
            <select
              value={sessionTimeout}
              onChange={(e) => setSessionTimeout(Number(e.target.value))}
              className="glass-input text-xs font-semibold"
            >
              <option value={15}>15 นาที</option>
              <option value={30}>30 นาที</option>
              <option value={60}>60 นาที</option>
              <option value={120}>120 นาที</option>
            </select>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="px-5 min-h-[44px] royal-btn rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
        >
          {saving ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่าระบบ'}
        </button>
      </form>

      {/* Danger Zone: Passcode-Protected Full System Data Wipe */}
      <div className="bg-white rounded-3xl p-5 border border-red-200 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 text-red-900">
              <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
              <h3 className="text-sm font-bold">การจัดการข้อมูลระดับระบบ (Danger Zone)</h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              ล้างข้อมูลสัญญา แบบร่าง รายชื่อผู้กู้ ตารางผ่อน และสลิปชำระเงินทั้งหมดเพื่อเริ่มต้นพอร์ตใหม่ โดยเก็บรักษาบัญชีผู้ให้กู้หลักของคุณไว้ (รหัสยืนยันถูกบันทึกแบบเข้ารหัส SHA-256 ไว้ใน Firestore <code className="text-[11px] bg-slate-100 px-1 rounded">users</code> แล้ว)
            </p>
            {wipeCodeHash && (
              <div className="text-[11px] text-emerald-700 font-medium">
                สถานะรหัสล้างข้อมูลใน Firestore users: บันทึกแฮชพร้อมใช้งานแล้ว ({wipeCodeHash.slice(0, 12)}…)
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setWipeOpen(true)}
            className="inline-flex items-center justify-center gap-2 px-4 min-h-[44px] rounded-2xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            <span>ล้างข้อมูลทั้งหมด</span>
          </button>
        </div>

        <div className="pt-3 border-t border-red-100 space-y-2.5">
          <div className="text-xs font-bold text-[#062B59]">
            ตั้งค่า / เปลี่ยนรหัสยืนยันการล้างข้อมูล (บันทึกลง Firestore users)
          </div>
          {wipeCodeMsg && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                wipeCodeMsg.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              {wipeCodeMsg.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{wipeCodeMsg.text}</span>
            </div>
          )}
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="password"
              autoComplete="new-password"
              value={newWipeCode}
              onChange={(e) => setNewWipeCode(e.target.value)}
              placeholder="กำหนดรหัสยืนยันใหม่ (ค่าเริ่มต้นคือ Aonbordin)"
              className="glass-input text-xs font-mono flex-1"
            />
            <button
              type="button"
              disabled={savingWipeCode || !newWipeCode.trim()}
              onClick={async () => {
                setSavingWipeCode(true);
                setWipeCodeMsg(null);
                try {
                  const res = await saveAdminWipeCodeInUsers(lenderUid, newWipeCode);
                  setWipeCodeHash(res.hash);
                  setNewWipeCode('');
                  setWipeCodeMsg({
                    type: 'ok',
                    text: 'บันทึกรหัสยืนยันการล้างข้อมูลลงใน Firestore users เรียบร้อยแล้ว',
                  });
                } catch (err) {
                  setWipeCodeMsg({
                    type: 'err',
                    text: `บันทึกไม่สำเร็จ: ${formatFirestoreErrorMessage(err)}`,
                  });
                } finally {
                  setSavingWipeCode(false);
                }
              }}
              className="px-4 min-h-[42px] rounded-xl bg-[#062B59] hover:bg-[#08448C] text-white text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              {savingWipeCode ? 'กำลังบันทึก...' : 'บันทึกรหัสลง Firestore'}
            </button>
          </div>
        </div>
      </div>

      {/* Database Rules Guide */}
      <div className="bg-white rounded-3xl p-5 border border-slate-200 space-y-3">
        <div className="flex items-center gap-2 text-[#062B59]">
          <Database className="w-4 h-4 text-[#0866D8]" />
          <h3 className="text-sm font-bold">โครงสร้างกฎความปลอดภัย Firebase Realtime Database</h3>
        </div>
        <RtdbPermissionGuide />
      </div>
    </div>
  );
};
