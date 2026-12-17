import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  DatabaseBackup,
  Lock,
  Shield,
  UserCheck,
} from 'lucide-react';
import { formatFirestoreErrorMessage } from '../lib/firebase';
import {
  fetchUserPdpaRequests,
  saveUserPrivatePII,
  saveUserProfile,
  submitPdpaRequest,
} from '../lib/firestoreService';
import {
  displayPartyNationalId,
  normalizeThaiIdInput,
  resolveRoleForEmail,
  validateThaiNationalId,
} from '../lib/thaiLegal';
import type {
  LoanContract,
  PdpaRequest,
  UserPrivatePII,
  UserPublicProfile,
  UserRole,
} from '../types/loan';
import { MarqueeText } from './MarqueeText';

interface ProfileAndPdpaViewProps {
  uid: string;
  userEmail: string;
  authoritativeRole?: UserRole;
  profile: UserPublicProfile | null;
  pii: UserPrivatePII | null;
  contracts: LoanContract[];
  onRefreshProfile: () => Promise<void>;
  onBack?: () => void;
}

const PDPA_REQUEST_LABELS: Record<PdpaRequest['requestType'], string> = {
  access_export: 'ขอเข้าถึงและขอรับสำเนาข้อมูลส่วนบุคคล (มาตรา 30)',
  rectification: 'ขอแก้ไขปรับปรุงข้อมูลส่วนบุคคลให้ถูกต้อง (มาตรา 35)',
  erasure: 'ขอลบหรือทำลายข้อมูลส่วนบุคคล (มาตรา 33)',
  restriction: 'ขอระงับการใช้ข้อมูลส่วนบุคคลชั่วคราว (มาตรา 34)',
};

export const ProfileAndPdpaView: React.FC<ProfileAndPdpaViewProps> = ({
  uid,
  userEmail,
  authoritativeRole,
  profile,
  pii,
  contracts,
  onRefreshProfile,
  onBack,
}) => {
  const accountRole =
    authoritativeRole || profile?.rolePreference || resolveRoleForEmail(userEmail || profile?.email);
  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [sessionTimeout, setSessionTimeout] = useState<number>(
    profile?.sessionTimeoutMinutes || 30
  );

  const [fullName, setFullName] = useState(pii?.fullName || '');
  const [rawNationalId, setRawNationalId] = useState(() => {
    const digits = normalizeThaiIdInput(pii?.nationalId || pii?.nationalIdMasked || '');
    return digits.length === 13 ? digits : '';
  });
  const [registeredAddress, setRegisteredAddress] = useState(pii?.registeredAddress || '');
  const [currentAddress, setCurrentAddress] = useState(pii?.currentAddress || '');
  const [phone, setPhone] = useState(pii?.phone || '');
  const [email, setEmail] = useState(pii?.email || userEmail || '');
  const [occupation, setOccupation] = useState(pii?.occupation || '');
  const [monthlyIncomeInput, setMonthlyIncomeInput] = useState(
    pii?.monthlyIncome ? String(pii.monthlyIncome) : ''
  );

  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // PDPA Rights Request
  const [reqType, setReqType] = useState<PdpaRequest['requestType']>('access_export');
  const [reqReason, setReqReason] = useState('');
  const [pdpaRequests, setPdpaRequests] = useState<PdpaRequest[]>([]);
  const [submittingPdpa, setSubmittingPdpa] = useState(false);

  useEffect(() => {
    setDisplayName(profile?.displayName || '');
    setSessionTimeout(profile?.sessionTimeoutMinutes || 30);
    setFullName(pii?.fullName || '');
    const digits = normalizeThaiIdInput(pii?.nationalId || pii?.nationalIdMasked || '');
    if (digits.length === 13) {
      setRawNationalId((prev) => prev || digits);
    }
    setRegisteredAddress(pii?.registeredAddress || '');
    setCurrentAddress(pii?.currentAddress || '');
    setPhone(pii?.phone || '');
    setEmail(pii?.email || userEmail || '');
    setOccupation(pii?.occupation || '');
    setMonthlyIncomeInput(pii?.monthlyIncome ? String(pii.monthlyIncome) : '');
  }, [profile, pii, userEmail]);

  useEffect(() => {
    void fetchUserPdpaRequests(uid).then(setPdpaRequests).catch(() => {});
  }, [uid]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);

    if (
      !displayName.trim() ||
      !fullName.trim() ||
      !registeredAddress.trim() ||
      phone.trim().length < 8
    ) {
      setMsg({ type: 'err', text: 'กรุณากรอกชื่อ-นามสกุล ที่อยู่ และเบอร์โทรศัพท์ให้ครบถ้วน' });
      return;
    }

    const cleanId = normalizeThaiIdInput(rawNationalId);
    if (!pii && !validateThaiNationalId(cleanId)) {
      setMsg({
        type: 'err',
        text: 'กรุณากรอกเลขประจำตัวประชาชน 13 หลักที่ถูกต้องสำหรับการตั้งค่าครั้งแรก',
      });
      return;
    }
    if (cleanId.length > 0 && !validateThaiNationalId(cleanId)) {
      setMsg({
        type: 'err',
        text: 'เลขประจำตัวประชาชนใหม่ไม่ถูกต้อง (ต้องครบ 13 หลักและผ่านรหัสตรวจสอบ)',
      });
      return;
    }

    setSaving(true);
    try {
      await saveUserProfile(
        uid,
        {
          displayName: displayName.trim(),
          rolePreference: accountRole,
          pdpaAccepted: profile?.pdpaAccepted ?? true,
          pdpaCollectionAccepted: profile?.pdpaCollectionAccepted ?? profile?.pdpaAccepted ?? true,
          pdpaDisclosureAccepted: profile?.pdpaDisclosureAccepted ?? profile?.pdpaAccepted ?? true,
          pdpaConsentVersion: profile?.pdpaConsentVersion || 'PDPA-2562-v2',
          pdpaAcceptedAt: profile?.pdpaAcceptedAt || new Date().toISOString(),
          sessionTimeoutMinutes: sessionTimeout,
        },
        !profile
      );

      const parsedIncome = parseFloat(monthlyIncomeInput.replace(/,/g, ''));
      await saveUserPrivatePII(
        uid,
        {
          fullName: fullName.trim(),
          rawNationalId: cleanId,
          existingNationalId: pii?.nationalId,
          existingNationalIdMasked: pii?.nationalIdMasked,
          existingNationalIdHash: pii?.nationalIdHash,
          registeredAddress: registeredAddress.trim(),
          currentAddress: currentAddress.trim(),
          phone: phone.trim(),
          email: email.trim(),
          ...(occupation.trim() ? { occupation: occupation.trim() } : {}),
          ...(!Number.isNaN(parsedIncome) && parsedIncome > 0
            ? { monthlyIncome: parsedIncome }
            : {}),
          authoritativeRole: accountRole,
        },
        !pii
      );

      await onRefreshProfile();
      setMsg({ type: 'ok', text: 'บันทึกข้อมูลส่วนตัวและการตั้งค่าความปลอดภัยสำเร็จ' });
    } catch (err: any) {
      setMsg({ type: 'err', text: `บันทึกข้อมูลไม่สำเร็จ: ${formatFirestoreErrorMessage(err)}` });
    } finally {
      setSaving(false);
    }
  };

  const handleExportBackupJson = () => {
    const backup = {
      exportedAt: new Date().toISOString(),
      platform: 'อุ่นใจ ให้ยืม',
      profile,
      privatePiiMasked: pii,
      contracts,
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sanyatrust-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  const handleSubmitPdpaRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reqReason.trim()) return;
    setSubmittingPdpa(true);
    try {
      await submitPdpaRequest(uid, reqType, reqReason);
      setReqReason('');
      const updated = await fetchUserPdpaRequests(uid);
      setPdpaRequests(updated);
      setMsg({
        type: 'ok',
        text: 'ส่งคำร้องขอใช้สิทธิตาม พ.ร.บ.คุ้มครองข้อมูลส่วนบุคคล เรียบร้อยแล้ว',
      });
    } catch (err: any) {
      setMsg({ type: 'err', text: `ไม่สามารถส่งคำร้องได้: ${formatFirestoreErrorMessage(err)}` });
    } finally {
      setSubmittingPdpa(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-5">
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
          <div className="min-w-0 flex-1">
            <h2 className="text-lg sm:text-xl font-bold">
              <MarqueeText text="ข้อมูลส่วนตัวและ PDPA" />
            </h2>
            <p className="text-xs text-sky-100">
              <MarqueeText text="แก้ไขข้อมูลประจำตัว อาชีพ รายได้ และใช้สิทธิตาม พ.ร.บ.คุ้มครองข้อมูลส่วนบุคคล" />
            </p>
          </div>
        </div>
        <Shield className="w-6 h-6 text-amber-300 shrink-0" />
      </div>

      {msg && (
        <div
          className={`p-4 rounded-2xl border text-xs flex items-start gap-2 backdrop-blur-md overflow-hidden ${
            msg.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50/90 text-emerald-900'
              : 'border-red-200 bg-red-50/90 text-red-900'
          }`}
        >
          {msg.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span className="min-w-0 flex-1 break-words">{msg.text}</span>
        </div>
      )}

      {/* Profile & Isolated PII Form */}
      <form
        onSubmit={handleSaveProfile}
        className="glass-panel rounded-3xl p-5 sm:p-6 space-y-5"
      >
        <div className="flex items-start gap-3 pb-3 border-b border-slate-200/60">
          <div className="w-10 h-10 rounded-2xl glass-inset flex items-center justify-center shrink-0">
            <UserCheck className="w-5 h-5 text-[#0284C7]" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-bold text-[#0F2547]">
              ข้อมูลส่วนตัวและความปลอดภัยบัญชี
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              ข้อมูลส่วนบุคคลถูกแยกจัดเก็บเฉพาะบัญชีของท่าน เพื่อนำไปใช้อ้างอิงในสัญญากู้ยืมเงินอย่างถูกต้องครบถ้วน
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              ชื่อที่แสดงในระบบ *
            </label>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="glass-input"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              ประเภทบัญชี
            </label>
            <div className="glass-input flex items-center justify-between gap-2 bg-slate-50/80 text-[#062B59] font-semibold">
              <span className="whitespace-nowrap shrink-0">
                บัญชีคู่สัญญาส่วนบุคคล ({accountRole === 'lender' ? 'สร้างและรับสัญญาได้' : 'ผู้กู้'})
              </span>
              <span className="text-[11px] font-mono text-slate-500 min-w-0 flex-1 text-right">
                <MarqueeText text={userEmail} />
              </span>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              หมดอายุเซสชันอัตโนมัติเมื่อไม่ใช้งาน
            </label>
            <select
              value={sessionTimeout}
              onChange={(e) => setSessionTimeout(parseInt(e.target.value, 10))}
              className="glass-input"
            >
              <option value={10}>10 นาที</option>
              <option value={15}>15 นาที</option>
              <option value={30}>30 นาที (แนะนำ)</option>
              <option value={60}>60 นาที</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-200/60">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              ชื่อและนามสกุลตามบัตรประชาชน *
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="glass-input"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              เลขประจำตัวประชาชน 13 หลัก{' '}
              {pii ? `(บันทึกไว้: ${displayPartyNationalId(pii)})` : '*'}
            </label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={13}
              value={rawNationalId}
              onChange={(e) => setRawNationalId(normalizeThaiIdInput(e.target.value))}
              placeholder={
                pii ? 'กรอก 13 หลัก (แก้ไขได้หากต้องการเปลี่ยน)' : 'กรอกเลขบัตรประชาชน 13 หลัก'
              }
              className="glass-input font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              ที่อยู่ตามเอกสาร *
            </label>
            <textarea
              rows={2}
              required
              value={registeredAddress}
              onChange={(e) => setRegisteredAddress(e.target.value)}
              className="glass-input min-h-[76px]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              ที่อยู่ปัจจุบัน
            </label>
            <textarea
              rows={2}
              value={currentAddress}
              onChange={(e) => setCurrentAddress(e.target.value)}
              className="glass-input min-h-[76px]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              เบอร์โทรศัพท์ *
            </label>
            <input
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="glass-input font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              อีเมลติดต่อ
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="glass-input"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              อาชีพ
            </label>
            <input
              type="text"
              value={occupation}
              onChange={(e) => setOccupation(e.target.value)}
              placeholder="เช่น พนักงานบริษัท, ค้าขาย"
              className="glass-input"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              รายได้ต่อเดือน (บาท)
            </label>
            <input
              type="number"
              min={0}
              step="any"
              value={monthlyIncomeInput}
              onChange={(e) => setMonthlyIncomeInput(e.target.value)}
              placeholder="เช่น 25000"
              className="glass-input font-mono tabular-nums"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full sm:w-auto px-6 min-h-[46px] glass-btn-navy text-sm font-semibold rounded-2xl transition-all disabled:opacity-50 cursor-pointer"
        >
          {saving ? 'กำลังบันทึกข้อมูล...' : 'บันทึกข้อมูลส่วนตัว'}
        </button>
      </form>

      {/* PDPA Privacy Notice & Data Retention */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="glass-panel rounded-3xl p-5 sm:p-6 space-y-3 text-xs text-slate-700 leading-relaxed">
          <div className="flex items-center gap-2 text-[#0F2547] pb-2 border-b border-slate-200/60">
            <Shield className="w-5 h-5 text-[#0284C7]" />
            <h3 className="text-base font-bold">
              ประกาศความเป็นส่วนตัว (PDPA พ.ศ. 2562)
            </h3>
          </div>
          <p>
            <strong>1. ข้อมูลที่เก็บรวบรวม:</strong> ชื่อ-นามสกุล เลขประจำตัวประชาชน (แสดงครบถ้วนในสัญญากฎหมายพร้อมยืนยัน Hash SHA-256) ที่อยู่ เบอร์โทรศัพท์ อีเมล ลายมือชื่ออิเล็กทรอนิกส์ และภาพหลักฐานการชำระเงิน เพื่อวัตถุประสงค์ในการจัดทำและบังคับใช้สัญญากู้ยืมเงินระหว่างคู่สัญญาเท่านั้น
          </p>
          <p>
            <strong>2. การจำกัดสิทธิ์และไม่เปิดเผยต่อสาธารณะ:</strong> ข้อมูลสัญญาและหลักฐานไม่สามารถเข้าถึงผ่าน URL สาธารณะได้ ต้องผ่านการยืนยันตัวตนด้วย Firebase Authentication และการตรวจสอบสิทธิ์ระดับเอกสารทุกครั้ง
          </p>
          <p>
            <strong>3. นโยบายการเก็บรักษาและลบข้อมูล:</strong> ข้อมูลสัญญาระหว่างคู่สัญญาจะถูกเก็บรักษาตลอดอายุสัญญาและระยะเวลาอายุความตามกฎหมายแพ่ง (ไม่เกิน 10 ปีหลังสัญญาสิ้นสุด) หลังจากนั้นเจ้าของข้อมูลสามารถยื่นขอลบหรือทำลายข้อมูลได้ทันที
          </p>
          <div className="mt-2 rounded-2xl border border-emerald-200 bg-emerald-50/80 p-3 text-emerald-950 space-y-1">
            <div className="font-bold flex items-center gap-1.5 text-emerald-800">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>สถานะความยินยอมของบัญชีท่าน</span>
            </div>
            <div>
              • ยินยอมให้เก็บรวบรวมข้อมูลส่วนบุคคล:{' '}
              <strong>
                {profile?.pdpaCollectionAccepted || profile?.pdpaAccepted ? 'ยินยอมแล้ว' : 'รอยืนยัน'}
              </strong>
            </div>
            <div>
              • ยินยอมให้เปิดเผยข้อมูลแก่คู่สัญญาและระบุในสัญญา:{' '}
              <strong>
                {profile?.pdpaDisclosureAccepted || profile?.pdpaAccepted ? 'ยินยอมแล้ว' : 'รอยืนยัน'}
              </strong>
            </div>
            {profile?.pdpaAcceptedAt && (
              <div className="text-[11px] font-mono text-emerald-800">
                บันทึกเมื่อ: {new Date(profile.pdpaAcceptedAt).toLocaleString('th-TH')}
              </div>
            )}
          </div>
        </div>

        <div className="glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/60">
            <div className="flex items-center gap-2 text-[#0F2547]">
              <Lock className="w-5 h-5 text-[#0284C7]" />
              <h3 className="text-base font-bold">
                สำรองข้อมูลและใช้สิทธิเจ้าของข้อมูล
              </h3>
            </div>
            <button
              type="button"
              onClick={handleExportBackupJson}
              className="inline-flex items-center gap-1.5 px-3 min-h-[40px] glass-btn-ghost rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              <DatabaseBackup className="w-4 h-4 text-[#0284C7]" />
              สำรองข้อมูล (JSON)
            </button>
          </div>

          <form onSubmit={handleSubmitPdpaRequest} className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                ประเภทคำร้องขอใช้สิทธิตามกฎหมาย PDPA
              </label>
              <select
                value={reqType}
                onChange={(e) => setReqType(e.target.value as PdpaRequest['requestType'])}
                className="glass-input"
              >
                {Object.entries(PDPA_REQUEST_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                รายละเอียดคำร้อง *
              </label>
              <textarea
                rows={2}
                required
                value={reqReason}
                onChange={(e) => setReqReason(e.target.value)}
                placeholder="ระบุเหตุผลหรือขอบเขตข้อมูลที่ต้องการดำเนินการ"
                className="glass-input min-h-[76px]"
              />
            </div>
            <button
              type="submit"
              disabled={submittingPdpa}
              className="w-full sm:w-auto px-5 min-h-[44px] glass-btn-primary text-xs font-semibold rounded-2xl cursor-pointer"
            >
              {submittingPdpa ? 'กำลังส่งคำร้อง...' : 'ยื่นคำร้องขอใช้สิทธิ PDPA'}
            </button>
          </form>

          {pdpaRequests.length > 0 && (
            <div className="pt-3 border-t border-slate-200/60 space-y-2">
              <div className="text-xs font-semibold text-slate-600">ประวัติคำร้องของคุณ</div>
              {pdpaRequests.map((r) => (
                <div
                  key={r.id}
                  className="p-3 glass-inset rounded-2xl text-xs flex justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[#0F2547]">
                      {PDPA_REQUEST_LABELS[r.requestType]}
                    </div>
                    <div className="text-slate-600">{r.reason}</div>
                  </div>
                  <span className="text-[#0284C7] font-semibold shrink-0 whitespace-nowrap">
                    {r.status === 'completed' ? 'ดำเนินการแล้ว' : 'รับคำร้องแล้ว'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
