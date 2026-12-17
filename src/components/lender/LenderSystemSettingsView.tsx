import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  CheckCircle2,
  Database,
  Lock,
  Plus,
  QrCode,
  Settings,
  ShieldCheck,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import { formatFirestoreErrorMessage } from '../../lib/firebase';
import {
  ensureLenderWipeCodeInFirestore,
  fetchLenderSystemConfig,
  loadUserProfile,
  saveAdminWipeCodeInUsers,
  saveLenderPaymentChannels,
  saveLenderSystemSettings,
  subscribePaymentChannels,
} from '../../lib/firestoreService';
import {
  formatThaiDate,
  generateRandomToken,
  validateImageUploadFile,
} from '../../lib/thaiLegal';
import type {
  LenderPaymentChannel,
  LenderSystemConfig,
  LoanContract,
} from '../../types/loan';
import { MarqueeText } from '../MarqueeText';
import { RtdbPermissionGuide } from '../RtdbPermissionGuide';
import { SystemWipeModal } from './SystemWipeModal';

const COMMON_THAI_BANKS = [
  'พร้อมเพย์ (PromptPay)',
  'ธนาคารกสิกรไทย (KBank)',
  'ธนาคารไทยพาณิชย์ (SCB)',
  'ธนาคารกรุงไทย (Krungthai)',
  'ธนาคารกรุงเทพ (Bangkok Bank)',
  'ธนาคารกรุงศรีอยุธยา (Krungsri)',
  'ธนาคารทหารไทยธนชาต (ttb)',
  'ธนาคารออมสิน (GSB)',
  'ธนาคารเพื่อการเกษตรและสหกรณ์การเกษตร (ธ.ก.ส.)',
];

async function compressQrImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 900;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('ไม่สามารถประมวลผลรูปภาพ QR Code ได้'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const pngUrl = canvas.toDataURL('image/png');
        if (pngUrl.length <= 280000) {
          resolve(pngUrl);
          return;
        }
        resolve(canvas.toDataURL('image/jpeg', 0.86));
      };
      img.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('ไม่สามารถเปิดไฟล์รูปภาพได้'));
    reader.readAsDataURL(file);
  });
}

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

  // Payment Channels Manager State
  const [channels, setChannels] = useState<LenderPaymentChannel[]>([]);
  const [editingChannelId, setEditingChannelId] = useState<string | null>(null);
  const [bankName, setBankName] = useState('');
  const [accountName, setAccountName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [channelNote, setChannelNote] = useState('');
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState('');
  const [isDefaultChannel, setIsDefaultChannel] = useState(true);
  const [savingChannels, setSavingChannels] = useState(false);
  const [channelMsg, setChannelMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    void fetchLenderSystemConfig().then((cfg) => {
      if (cfg) {
        setConfig(cfg);
        setDisplayName(cfg.displayName || lenderDisplayName);
        setMaxInterestRate(cfg.defaultMaxInterestRate ?? 15);
        setSessionTimeout(cfg.defaultSessionTimeoutMinutes ?? 30);
        if (cfg.paymentChannels) {
          setChannels(cfg.paymentChannels);
        }
      }
    });
    const unsubChannels = subscribePaymentChannels((list) => {
      setChannels(list);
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
    return () => {
      unsubChannels();
    };
  }, [lenderDisplayName, lenderUid]);

  const resetChannelForm = () => {
    setEditingChannelId(null);
    setBankName('');
    setAccountName('');
    setAccountNumber('');
    setChannelNote('');
    setQrCodeDataUrl('');
    setIsDefaultChannel(channels.length === 0);
  };

  const handleQrFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setChannelMsg(null);
    const check = validateImageUploadFile(file, 10 * 1024 * 1024);
    if (!check.valid) {
      setChannelMsg({ type: 'err', text: check.error || 'ไฟล์รูปภาพไม่ถูกต้อง' });
      return;
    }
    try {
      const compressed = await compressQrImageToDataUrl(file);
      if (compressed.length > 350000) {
        setChannelMsg({
          type: 'err',
          text: 'รูปภาพ QR Code มีขนาดใหญ่เกินไป กรุณาเลือกภาพที่เล็กลง',
        });
        return;
      }
      setQrCodeDataUrl(compressed);
    } catch (err: unknown) {
      setChannelMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'ไม่สามารถอ่านไฟล์ QR Code ได้',
      });
    }
  };

  const handleSaveChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bankName.trim() || !accountName.trim() || !accountNumber.trim()) {
      setChannelMsg({
        type: 'err',
        text: 'กรุณากรอกชื่อธนาคาร ชื่อบัญชี และเลขบัญชีให้ครบถ้วน',
      });
      return;
    }
    setSavingChannels(true);
    setChannelMsg(null);
    try {
      const targetId = editingChannelId || `ch_${generateRandomToken(10)}`;
      const entry: LenderPaymentChannel = {
        id: targetId,
        bankName: bankName.trim(),
        accountName: accountName.trim(),
        accountNumber: accountNumber.trim(),
        ...(qrCodeDataUrl ? { qrCodeDataUrl } : {}),
        ...(channelNote.trim() ? { note: channelNote.trim() } : {}),
        isDefault: isDefaultChannel || channels.length === 0,
        updatedAt: new Date().toISOString(),
      };

      let nextList: LenderPaymentChannel[];
      if (editingChannelId) {
        nextList = channels.map((c) => {
          if (c.id === editingChannelId) return entry;
          return entry.isDefault ? { ...c, isDefault: false } : c;
        });
      } else {
        const base = entry.isDefault
          ? channels.map((c) => ({ ...c, isDefault: false }))
          : [...channels];
        nextList = [...base, entry];
      }

      const saved = await saveLenderPaymentChannels(lenderUid, nextList);
      setChannels(saved);
      resetChannelForm();
      setChannelMsg({
        type: 'ok',
        text: 'บันทึกช่องทางการชำระเงินเรียบร้อยแล้ว ระบบแสดงให้ผู้กู้ใช้งานได้ทันที',
      });
    } catch (err) {
      setChannelMsg({
        type: 'err',
        text: `บันทึกไม่สำเร็จ: ${formatFirestoreErrorMessage(err)}`,
      });
    } finally {
      setSavingChannels(false);
    }
  };

  const handleDeleteChannel = async (channelId: string) => {
    setSavingChannels(true);
    setChannelMsg(null);
    try {
      const nextList = channels.filter((c) => c.id !== channelId);
      const saved = await saveLenderPaymentChannels(lenderUid, nextList);
      setChannels(saved);
      if (editingChannelId === channelId) {
        resetChannelForm();
      }
      setChannelMsg({ type: 'ok', text: 'ลบช่องทางการชำระเงินเรียบร้อยแล้ว' });
    } catch (err) {
      setChannelMsg({
        type: 'err',
        text: `ลบไม่สำเร็จ: ${formatFirestoreErrorMessage(err)}`,
      });
    } finally {
      setSavingChannels(false);
    }
  };

  const handleSetDefaultChannel = async (channelId: string) => {
    setSavingChannels(true);
    setChannelMsg(null);
    try {
      const nextList = channels.map((c) => ({ ...c, isDefault: c.id === channelId }));
      const saved = await saveLenderPaymentChannels(lenderUid, nextList);
      setChannels(saved);
      setChannelMsg({ type: 'ok', text: 'ตั้งเป็นช่องทางรับชำระหลักเรียบร้อยแล้ว' });
    } catch (err) {
      setChannelMsg({
        type: 'err',
        text: `บันทึกไม่สำเร็จ: ${formatFirestoreErrorMessage(err)}`,
      });
    } finally {
      setSavingChannels(false);
    }
  };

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

      {/* Lender Payment Channels & QR Code Manager */}
      <div className="bg-white rounded-3xl p-5 border border-slate-200 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
          <div className="flex items-center gap-2 text-[#062B59]">
            <QrCode className="w-4 h-4 text-[#0866D8]" />
            <h3 className="text-sm font-bold">
              ช่องทางการชำระเงินรับคืนสำหรับผู้กู้ (ธนาคาร & QR Code)
            </h3>
          </div>
          <span className="text-[11px] font-semibold text-slate-500">
            บันทึกแล้วแสดงในหน้าผู้กู้อัตโนมัติ ({channels.length} ช่องทาง)
          </span>
        </div>

        {channelMsg && (
          <div
            className={`p-3.5 rounded-2xl border text-xs flex items-start gap-2 ${
              channelMsg.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {channelMsg.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{channelMsg.text}</span>
          </div>
        )}

        {/* Saved Channels List */}
        {channels.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {channels.map((ch) => (
              <div
                key={ch.id}
                className="rounded-2xl border border-slate-200 bg-[#F7FAFF] p-3.5 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0 text-[#0866D8]">
                      <Building2 className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 space-y-0.5 text-xs">
                      <div className="font-extrabold text-[#062B59] break-words">
                        {ch.bankName}
                      </div>
                      <div className="text-slate-600 break-words">
                        ชื่อบัญชี: <strong>{ch.accountName}</strong>
                      </div>
                      <div className="font-mono font-bold text-[#0866D8] break-all">
                        {ch.accountNumber}
                      </div>
                      {ch.note && (
                        <div className="text-[11px] text-slate-500">{ch.note}</div>
                      )}
                    </div>
                  </div>
                  {ch.qrCodeDataUrl && (
                    <img
                      src={ch.qrCodeDataUrl}
                      alt={`QR ${ch.bankName}`}
                      className="w-16 h-16 rounded-xl object-contain border border-slate-200 bg-white p-0.5 shrink-0"
                    />
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70">
                  {ch.isDefault ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#062B59] text-[#E8B94F] text-[10px] font-bold">
                      <Star className="w-3 h-3" />
                      ช่องทางหลัก
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={savingChannels}
                      onClick={() => void handleSetDefaultChannel(ch.id)}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:border-[#0866D8] text-[11px] font-semibold text-slate-600 cursor-pointer"
                    >
                      ตั้งเป็นหลัก
                    </button>
                  )}

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={savingChannels}
                      onClick={() => {
                        setEditingChannelId(ch.id);
                        setBankName(ch.bankName);
                        setAccountName(ch.accountName);
                        setAccountNumber(ch.accountNumber);
                        setChannelNote(ch.note || '');
                        setQrCodeDataUrl(ch.qrCodeDataUrl || '');
                        setIsDefaultChannel(Boolean(ch.isDefault));
                      }}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-bold text-[#062B59] cursor-pointer"
                    >
                      แก้ไข
                    </button>
                    <button
                      type="button"
                      disabled={savingChannels}
                      onClick={() => void handleDeleteChannel(ch.id)}
                      className="px-2.5 py-1 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-[11px] font-bold text-red-700 cursor-pointer"
                    >
                      ลบ
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Add / Edit Payment Channel Form */}
        <form
          onSubmit={handleSaveChannel}
          className="rounded-2xl border border-slate-200 bg-[#F5F8FC]/70 p-4 space-y-3.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-extrabold text-[#062B59]">
              {editingChannelId ? 'แก้ไขช่องทางการชำระเงิน' : 'เพิ่มช่องทางการชำระเงินใหม่'}
            </div>
            {editingChannelId && (
              <button
                type="button"
                onClick={resetChannelForm}
                className="text-[11px] font-semibold text-slate-500 hover:underline cursor-pointer"
              >
                ยกเลิกการแก้ไข
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                ชื่อธนาคาร / ช่องทาง *
              </label>
              <input
                type="text"
                required
                list="thai-bank-suggestions"
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                placeholder="เช่น ธนาคารกสิกรไทย หรือ พร้อมเพย์"
                className="glass-input text-xs"
              />
              <datalist id="thai-bank-suggestions">
                {COMMON_THAI_BANKS.map((b) => (
                  <option key={b} value={b} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                ชื่อบัญชี *
              </label>
              <input
                type="text"
                required
                value={accountName}
                onChange={(e) => setAccountName(e.target.value)}
                placeholder="ชื่อ-นามสกุล เจ้าของบัญชี"
                className="glass-input text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                เลขบัญชี / เบอร์พร้อมเพย์ *
              </label>
              <input
                type="text"
                required
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value)}
                placeholder="เช่น 123-4-56789-0 หรือ 08XXXXXXXX"
                className="glass-input text-xs font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-600">
                แนบภาพ QR Code รับเงิน (ผู้กู้ดาวน์โหลดได้)
              </label>
              <div className="flex flex-wrap items-center gap-2.5">
                <label className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-xl border border-[#0866D8]/30 bg-white hover:bg-[#EAF4FF] text-[#0866D8] text-xs font-bold cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{qrCodeDataUrl ? 'เปลี่ยนรูป QR Code' : 'เลือกรูป QR Code'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => void handleQrFileChange(e)}
                    className="hidden"
                  />
                </label>
                {qrCodeDataUrl && (
                  <button
                    type="button"
                    onClick={() => setQrCodeDataUrl('')}
                    className="px-3 min-h-[38px] rounded-xl border border-red-200 bg-red-50 text-red-700 text-[11px] font-bold cursor-pointer"
                  >
                    ลบรูป QR
                  </button>
                )}
              </div>
              {qrCodeDataUrl && (
                <div className="p-2 rounded-xl border border-slate-200 bg-white w-fit">
                  <img
                    src={qrCodeDataUrl}
                    alt="ตัวอย่าง QR Code"
                    className="w-28 h-28 object-contain rounded-lg"
                  />
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  หมายเหตุเพิ่มเติม (ถ้ามี)
                </label>
                <input
                  type="text"
                  value={channelNote}
                  onChange={(e) => setChannelNote(e.target.value)}
                  placeholder="เช่น โอนแล้วกรุณาแนบสลิปทุกครั้ง"
                  className="glass-input text-xs"
                />
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold text-[#062B59] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isDefaultChannel}
                  onChange={(e) => setIsDefaultChannel(e.target.checked)}
                  className="w-4 h-4 accent-[#0866D8] cursor-pointer"
                />
                <span>ตั้งเป็นช่องทางรับชำระหลัก</span>
              </label>
            </div>
          </div>

          <button
            type="submit"
            disabled={savingChannels}
            className="inline-flex items-center gap-1.5 px-5 min-h-[42px] royal-btn rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            <span>
              {savingChannels
                ? 'กำลังบันทึก...'
                : editingChannelId
                  ? 'อัปเดตช่องทางชำระเงิน'
                  : 'บันทึกช่องทางชำระเงิน'}
            </span>
          </button>
        </form>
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
