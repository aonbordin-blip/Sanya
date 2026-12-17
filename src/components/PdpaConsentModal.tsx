import React, { useState } from 'react';
import { motion } from 'motion/react';
import { CheckCircle2, FileText, Lock, ShieldCheck } from 'lucide-react';

interface PdpaConsentModalProps {
  userName: string;
  role: 'lender' | 'borrower';
  saving: boolean;
  error?: string | null;
  onConfirm: (consent: {
    collectionAccepted: boolean;
    disclosureAccepted: boolean;
  }) => Promise<void> | void;
}

export const PDPA_CONSENT_VERSION = 'PDPA-2562-v2';

export const PdpaConsentModal: React.FC<PdpaConsentModalProps> = ({
  userName,
  role,
  saving,
  error,
  onConfirm,
}) => {
  const [collectionChecked, setCollectionChecked] = useState(false);
  const [disclosureChecked, setDisclosureChecked] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!collectionChecked || !disclosureChecked) {
      setLocalError(
        'กรุณาติ๊กยืนยันความยินยอมทั้ง 2 ข้อ (ยินยอมให้เก็บรวบรวมข้อมูลส่วนตัว และยินยอมให้เปิดเผยข้อมูลประกอบสัญญา)'
      );
      return;
    }
    await onConfirm({
      collectionAccepted: true,
      disclosureAccepted: true,
    });
  };

  return (
    <div className="no-print fixed inset-0 z-50 bg-[#061837]/65 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <motion.form
        initial={{ opacity: 0, y: 16, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.24 }}
        onSubmit={handleSubmit}
        className="w-full max-w-xl glass-panel rounded-3xl overflow-hidden shadow-2xl border border-white/60 my-auto"
      >
        <div className="royal-wave-header px-5 sm:px-6 py-5 text-white flex items-center gap-3.5">
          <img
            src="/app-icon.png?v=5"
            alt="อุ่นใจ ให้ยืม"
            className="w-11 h-11 object-contain drop-shadow-[0_4px_12px_rgba(2,18,52,0.45)] shrink-0"
          />
          <div className="min-w-0">
            <div className="text-[11px] uppercase tracking-wider text-amber-200 font-bold">
              PDPA พ.ศ. 2562 · ลงทะเบียนสมาชิกสำเร็จ
            </div>
            <h2 className="text-base sm:text-lg font-bold leading-snug">
              ความยินยอมเก็บรวบรวมและเปิดเผยข้อมูลส่วนบุคคล
            </h2>
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-4 text-xs text-slate-700 leading-relaxed max-h-[75dvh] overflow-y-auto">
          <div className="rounded-2xl bg-[#F4F8FF] border border-sky-200/80 p-3.5 text-[#062B59]">
            ยินดีต้อนรับคุณ <strong>{userName || 'ผู้ใช้งาน'}</strong>{' '}
            {role === 'borrower'
              ? 'ในฐานะผู้กู้รายใหม่ ก่อนเริ่มต้นใช้งานและจัดทำสัญญากู้ยืมเงิน กรุณาอ่านและกดให้ความยินยอมด้านล่าง ระบบจะบันทึกการยินยอมนี้ลงในบัญชีและแนบระบุในสัญญากู้ยืมเงินของท่านโดยอัตโนมัติ'
              : 'กรุณายืนยันความยินยอมตาม พ.ร.บ.คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 เพื่อเริ่มต้นใช้งานระบบจัดทำสัญญา'}
          </div>

          <div className="space-y-3">
            <label
              htmlFor="pdpa-consent-collection"
              className={`flex items-start gap-3 p-3.5 rounded-2xl border transition-all cursor-pointer ${
                collectionChecked
                  ? 'border-[#0866D8] bg-[#EAF4FF]/65'
                  : 'border-slate-200 bg-white/85 hover:border-sky-300'
              }`}
            >
              <input
                id="pdpa-consent-collection"
                type="checkbox"
                checked={collectionChecked}
                onChange={(e) => setCollectionChecked(e.target.checked)}
                className="mt-0.5 w-5 h-5 rounded border-slate-300 text-[#0866D8] shrink-0 cursor-pointer"
              />
              <div className="space-y-1">
                <div className="font-bold text-[#0F2547] flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-[#0866D8] shrink-0" />
                  <span>1. ยินยอมให้เก็บรวบรวมและใช้ข้อมูลส่วนบุคคล</span>
                </div>
                <p className="text-slate-600 leading-relaxed">
                  ข้าพเจ้ายินยอมให้ระบบจัดเก็บและประมวลผลข้อมูลส่วนบุคคลของข้าพเจ้า ได้แก่ ชื่อ-นามสกุล เลขประจำตัวประชาชน 13 หลัก ที่อยู่ เบอร์โทรศัพท์ อีเมล อาชีพ รายได้ บัญชีธนาคาร เอกสารยืนยันตัวตน ลายมือชื่ออิเล็กทรอนิกส์ และหลักฐานการยืนยันตัวตนทางชีวมิติ (Biometric) เพื่อการพิสูจน์ตัวตนและจัดทำสัญญากู้ยืมเงิน
                </p>
              </div>
            </label>

            <label
              htmlFor="pdpa-consent-disclosure"
              className={`flex items-start gap-3 p-3.5 rounded-2xl border transition-all cursor-pointer ${
                disclosureChecked
                  ? 'border-[#0866D8] bg-[#EAF4FF]/65'
                  : 'border-slate-200 bg-white/85 hover:border-sky-300'
              }`}
            >
              <input
                id="pdpa-consent-disclosure"
                type="checkbox"
                checked={disclosureChecked}
                onChange={(e) => setDisclosureChecked(e.target.checked)}
                className="mt-0.5 w-5 h-5 rounded border-slate-300 text-[#0866D8] shrink-0 cursor-pointer"
              />
              <div className="space-y-1">
                <div className="font-bold text-[#0F2547] flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-[#0866D8] shrink-0" />
                  <span>2. ยินยอมให้เปิดเผยข้อมูลส่วนบุคคลและระบุลงในสัญญากู้ยืมเงิน</span>
                </div>
                <p className="text-slate-600 leading-relaxed">
                  ข้าพเจ้ายินยอมให้เปิดเผยข้อมูลส่วนบุคคลที่จำเป็นต่อคู่สัญญา (ผู้ให้กู้) พยาน และหน่วยงานตามกฎหมาย และยินยอมให้บันทึกข้อความการให้ความยินยอมเก็บและเปิดเผยข้อมูลนี้ไว้ในเอกสารสัญญากู้ยืมเงินอิเล็กทรอนิกส์และไฟล์ PDF ของสัญญาทุกฉบับ
                </p>
              </div>
            </label>
          </div>

          <div className="flex items-start gap-2 text-[11px] text-slate-500">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>
              ข้อมูลของท่านได้รับการคุ้มครองและไม่เปิดเผยต่อสาธารณะ ท่านสามารถตรวจสอบหรือใช้สิทธิเจ้าของข้อมูลได้ตลอดเวลาในเมนู &quot;ข้อมูลส่วนตัวและ PDPA&quot;
            </span>
          </div>

          {(localError || error) && (
            <div className="p-3 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-xs font-medium">
              {localError || error}
            </div>
          )}

          <motion.button
            whileTap={{ scale: 0.98 }}
            type="submit"
            disabled={saving}
            className="w-full min-h-[48px] px-4 py-3 royal-btn rounded-2xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-55 leading-snug text-center"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              {saving
                ? 'กำลังบันทึกความยินยอม...'
                : 'ยืนยันให้ความยินยอมข้อมูลส่วนบุคคล (PDPA)'}
            </span>
          </motion.button>
        </div>
      </motion.form>
    </div>
  );
};
