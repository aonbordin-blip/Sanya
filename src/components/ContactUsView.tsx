import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Headphones,
  Link2,
  Mail,
  MessageSquare,
  Phone,
  Send,
} from 'lucide-react';
import { formatFirestoreErrorMessage } from '../lib/firebase';
import {
  fetchUserSupportInquiries,
  submitSupportInquiry,
} from '../lib/firestoreService';
import type {
  SupportInquiry,
  UserPrivatePII,
  UserRole,
} from '../types/loan';

interface ContactUsViewProps {
  uid: string;
  role: UserRole;
  displayName: string;
  userEmail: string;
  pii: UserPrivatePII | null;
  onBack?: () => void;
}

const INQUIRY_TOPICS = [
  'สอบถามสถานะคำขอสินเชื่อ',
  'การลงลายมือชื่ออิเล็กทรอนิกส์',
  'การแจ้งชำระเงิน / ตรวจสอบสลิป',
  'การดาวน์โหลดเอกสารสัญญา PDF',
  'แก้ไขข้อมูลส่วนตัว / สิทธิ PDPA',
  'แจ้งปัญหาการใช้งานระบบ',
];

export const ContactUsView: React.FC<ContactUsViewProps> = ({
  uid,
  role,
  displayName,
  userEmail,
  pii,
  onBack,
}) => {
  const [name, setName] = useState(pii?.fullName || displayName || '');
  const [phone, setPhone] = useState(pii?.phone || '');
  const [email, setEmail] = useState(pii?.email || userEmail || '');
  const [topic, setTopic] = useState(INQUIRY_TOPICS[0]);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [inquiries, setInquiries] = useState<SupportInquiry[]>([]);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    void fetchUserSupportInquiries(uid).then(setInquiries).catch(() => {});
  }, [uid]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    if (!name.trim() || !message.trim()) {
      setStatusMsg({ type: 'err', text: 'กรุณากรอกชื่อผู้ติดต่อและรายละเอียดที่ต้องการสอบถาม' });
      return;
    }

    setSubmitting(true);
    try {
      const saved = await submitSupportInquiry({
        uid,
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim(),
        topic,
        message: message.trim(),
      });
      setInquiries((prev) => [saved, ...prev]);
      setMessage('');
      setStatusMsg({
        type: 'ok',
        text: 'ส่งข้อความติดต่อเจ้าหน้าที่เรียบร้อยแล้ว ระบบบันทึกข้อมูลไว้ให้ท่านเรียบร้อยครับ',
      });
    } catch (err: unknown) {
      setStatusMsg({
        type: 'err',
        text: `ส่งข้อความไม่สำเร็จ: ${formatFirestoreErrorMessage(err)}`,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyInvitePortal = async () => {
    const link = `${window.location.origin}/?lender=${encodeURIComponent(uid)}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 3000);
    } catch {
      setStatusMsg({ type: 'ok', text: `ลิงก์ยื่นคำขอกู้: ${link}` });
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
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold truncate">ติดต่อเรา</h2>
            <p className="text-xs text-sky-100 truncate">
              ศูนย์ช่วยเหลือและติดต่อเจ้าหน้าที่ SanyaTrust
            </p>
          </div>
        </div>
        <Headphones className="w-6 h-6 text-amber-300 shrink-0" />
      </div>

      {/* Contact Channels */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-white rounded-2xl p-4 border border-sky-100 shadow-xs space-y-1">
          <div className="flex items-center gap-2 text-xs font-bold text-[#0D47B8]">
            <Mail className="w-4 h-4" />
            <span>อีเมลฝ่ายบริการลูกค้า</span>
          </div>
          <div className="text-sm font-bold text-[#0F2547] break-all">aon.bordin@gmail.com</div>
          <div className="text-[11px] text-slate-500">ตอบกลับภายใน 24 ชั่วโมงทำการ</div>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-sky-100 shadow-xs space-y-1">
          <div className="flex items-center gap-2 text-xs font-bold text-[#0D47B8]">
            <Clock className="w-4 h-4" />
            <span>เวลาทำการเจ้าหน้าที่</span>
          </div>
          <div className="text-sm font-bold text-[#0F2547]">จันทร์ – อาทิตย์ · 09:00 – 20:00 น.</div>
          <div className="text-[11px] text-slate-500">ยื่นคำขอและดูสถานะออนไลน์ได้ 24 ชม.</div>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-sky-100 shadow-xs space-y-1">
          <div className="flex items-center gap-2 text-xs font-bold text-[#0D47B8]">
            <Phone className="w-4 h-4" />
            <span>การแจ้งผลดำเนินการ</span>
          </div>
          <div className="text-sm font-bold text-[#0F2547]">SMS และกระดิ่งแจ้งเตือนในระบบ</div>
          <div className="text-[11px] text-slate-500">อัปเดตทันทีเมื่ออนุมัติหรือโอนเงิน</div>
        </div>
      </div>

      {/* Lender Quick Invite Link Tool */}
      {role === 'lender' && (
        <div className="bg-[#EEF5FF] rounded-3xl p-5 border border-sky-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="text-sm font-bold text-[#0F2547]">
              ลิงก์สำหรับส่งให้ผู้กู้ลงทะเบียนและยื่นคำขอกู้ถึงท่านโดยตรง
            </div>
            <div className="text-xs text-slate-600">
              ผู้กู้ที่สมัครผ่านลิงก์นี้จะถูกพาไปหน้ากรอกข้อมูลขอกู้ทันที
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyInvitePortal()}
            className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] royal-btn text-xs font-bold rounded-2xl cursor-pointer whitespace-nowrap shrink-0"
          >
            {copiedLink ? <Check className="w-4 h-4" /> : <Link2 className="w-4 h-4" />}
            <span>{copiedLink ? 'คัดลอกลิงก์แล้ว' : 'คัดลอกลิงก์รับคำขอกู้'}</span>
          </button>
        </div>
      )}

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

      {/* Direct Support Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-3xl p-5 sm:p-6 shadow-[0_14px_34px_-16px_rgba(13,71,184,0.16)] border border-sky-100 space-y-4"
      >
        <div className="flex items-center gap-2 text-[#0F2547] pb-2 border-b border-slate-100">
          <MessageSquare className="w-5 h-5 text-[#0D47B8]" />
          <h3 className="text-base font-bold">ส่งข้อความถึงเจ้าหน้าที่</h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              ชื่อ-นามสกุล *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="glass-input"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              เบอร์โทรศัพท์ติดต่อกลับ
            </label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="08x-xxx-xxxx"
              className="glass-input font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              อีเมล
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="glass-input"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              หัวข้อที่ต้องการติดต่อ *
            </label>
            <select
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              className="glass-input"
            >
              {INQUIRY_TOPICS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              รายละเอียดข้อความ *
            </label>
            <textarea
              rows={3}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="ระบุเลขที่คำขอ/สัญญา หรือคำถามที่ต้องการให้เจ้าหน้าที่ช่วยตรวจสอบ..."
              className="glass-input min-h-[92px]"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full sm:w-auto px-6 min-h-[46px] royal-btn text-sm font-bold rounded-2xl inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-55"
        >
          <Send className="w-4 h-4" />
          <span>{submitting ? 'กำลังส่งข้อความ...' : 'ส่งข้อความถึงเจ้าหน้าที่'}</span>
        </button>
      </form>

      {inquiries.length > 0 && (
        <div className="bg-white rounded-3xl p-5 sm:p-6 border border-sky-100 space-y-3">
          <h3 className="text-sm font-bold text-[#0F2547]">ประวัติการติดต่อของคุณ</h3>
          <div className="space-y-2.5">
            {inquiries.map((inq) => (
              <div
                key={inq.id}
                className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70 text-xs space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#0F2547]">{inq.topic}</span>
                  <span className="text-[#0D47B8] font-semibold">
                    {inq.status === 'resolved' ? 'ดำเนินการแล้ว' : 'รับเรื่องแล้ว'}
                  </span>
                </div>
                <p className="text-slate-600 leading-relaxed">{inq.message}</p>
                <div className="text-[11px] text-slate-400 font-mono">
                  {inq.createdAt.slice(0, 16).replace('T', ' ')}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
