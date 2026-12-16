import React from 'react';
import {
  ArrowLeft,
  BookOpen,
  Info,
  Scale,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';

interface AboutUsViewProps {
  onBack: () => void;
}

export const AboutUsView: React.FC<AboutUsViewProps> = ({ onBack }) => {
  return (
    <div className="max-w-4xl mx-auto space-y-5">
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
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold truncate">เกี่ยวกับเรา</h2>
            <p className="text-xs text-sky-100 truncate">
              SanyaTrust — แพลตฟอร์มสินเชื่อส่วนบุคคลและสัญญากู้ยืมเงินดิจิทัล
            </p>
          </div>
        </div>
        <Info className="w-6 h-6 text-amber-300 shrink-0" />
      </div>

      {/* Brand Identity Summary */}
      <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-[0_14px_34px_-16px_rgba(13,71,184,0.16)] border border-sky-100 flex items-start gap-4">
        <img
          src="/app-icon.png?v=2"
          alt="SanyaTrust"
          className="w-14 h-14 rounded-2xl object-cover shrink-0 border border-sky-100 p-0.5 bg-white"
        />
        <div className="space-y-1.5">
          <h3 className="text-base sm:text-lg font-extrabold text-[#0F2547]">
            SanyaTrust · เชื่อมั่นได้...ในทุกการเงิน
          </h3>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            ระบบจัดทำสัญญากู้ยืมเงินระหว่างบุคคลที่ออกแบบให้โปร่งใส ยุติธรรม และตรวจสอบได้ทุกขั้นตอน ตั้งแต่การยื่นคำขอ พิจารณาอนุมัติ ลงนามอิเล็กทรอนิกส์ ยืนยันการโอนเงิน แนบสลิปชำระรายงวด จนถึงการดาวน์โหลดสัญญาและใบรับเงิน PDF
          </p>
        </div>
      </div>

      {/* Legal Framework & 8 Steps */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-3xl p-5 sm:p-6 border border-sky-100 shadow-xs space-y-3 text-xs text-slate-700 leading-relaxed">
          <div className="flex items-center gap-2 text-[#0F2547] pb-2 border-b border-slate-100">
            <Scale className="w-5 h-5 text-[#0D47B8]" />
            <h3 className="text-base font-bold">หลักกฎหมายไทยที่ใช้อ้างอิง</h3>
          </div>
          <p>
            <strong>1. ประมวลกฎหมายแพ่งและพาณิชย์ มาตรา 653–655:</strong> การกู้ยืมเงินกว่า 2,000 บาทขึ้นไป ต้องมีหลักฐานเป็นหนังสือลงลายมือชื่อผู้ยืมเป็นสำคัญ และห้ามคิดดอกเบี้ยทบต้นโดยอัตโนมัติ (มาตรา 655)
          </p>
          <p>
            <strong>2. เพดานดอกเบี้ย (มาตรา 654 และ พ.ร.บ.ห้ามเรียกดอกเบี้ยเกินอัตรา พ.ศ. 2560):</strong> บุคคลทั่วไปห้ามเรียกดอกเบี้ยเกินร้อยละ 15 ต่อปี ระบบตรวจสอบและจำกัดอัตราดอกเบี้ยให้อยู่ภายใต้เพดานกฎหมายทุกสัญญา
          </p>
          <p>
            <strong>3. พ.ร.บ.ธุรกรรมทางอิเล็กทรอนิกส์ พ.ศ. 2544:</strong> ลายมือชื่ออิเล็กทรอนิกส์และเอกสารสัญญาที่มีการยืนยันตัวตน แสดงเจตนา และบันทึกค่าแฮช SHA-256 มีผลสมบูรณ์ตามกฎหมาย
          </p>
          <p>
            <strong>4. กฎหมายอากรแสตมป์:</strong> คำนวณอัตรา 1 บาท ต่อทุกจำนวนเงิน 2,000 บาท หรือเศษของ 2,000 บาท (สูงสุดไม่เกิน 10,000 บาท) แสดงชัดเจนในสัญญา
          </p>
        </div>

        <div className="bg-white rounded-3xl p-5 sm:p-6 border border-sky-100 shadow-xs space-y-3 text-xs text-slate-700 leading-relaxed">
          <div className="flex items-center gap-2 text-[#0F2547] pb-2 border-b border-slate-100">
            <BookOpen className="w-5 h-5 text-[#0D47B8]" />
            <h3 className="text-base font-bold">ขั้นตอนการทำงานของระบบ (8 ขั้นตอน)</h3>
          </div>
          <ol className="list-decimal pl-4 space-y-1.5">
            <li>ผู้กู้ลงทะเบียนด้วยอีเมลหรือบัญชี Google พร้อมกรอกชื่อ-นามสกุลและเบอร์โทรศัพท์</li>
            <li>ยื่นคำขอสินเชื่อโดยระบุข้อมูลส่วนตัว บัญชีรับโอน ยอดกู้ และระยะเวลาผ่อน (3–24 เดือน)</li>
            <li>ระบบส่งแจ้งเตือนแบบเรียลไทม์ไปยังหน้าผู้ให้กู้เพื่อพิจารณาอนุมัติ</li>
            <li>ผู้ให้กู้กำหนดอัตราดอกเบี้ย (ไม่เกิน 15%/ปี) และวันเวลาทำสัญญา</li>
            <li>ผู้กู้ตรวจสอบรายละเอียดสัญญาและวาดลายมือชื่ออิเล็กทรอนิกส์</li>
            <li>ผู้ให้กู้ลงนามล็อกสัญญา v1.0 พร้อมค่าแฮช SHA-256 และบันทึกหลักฐานการโอนเงินกู้</li>
            <li>เมื่อชำระรายงวด ผู้กู้แนบสลิปโอนเงิน ผู้ให้กู้ตรวจสอบเพื่อออกใบรับเงิน PDF</li>
            <li>ปิดบัญชีก่อนกำหนดคำนวณลดต้นลดดอกตามจำนวนวันใช้งานจริง ไม่มีค่าปรับ</li>
          </ol>

          <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 flex items-start gap-2 mt-2">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              <strong>ข้อจำกัดความรับผิดชอบ:</strong> แพลตฟอร์มนี้มีไว้สำหรับการกู้ยืมเงินส่วนบุคคลระหว่างคู่สัญญาเป็นครั้งคราวเท่านั้น ไม่ใช่สถาบันการเงินภายใต้การกำกับ และควรให้ผู้เชี่ยวชาญตรวจสอบก่อนนำไปใช้บังคับคดี
            </span>
          </div>
        </div>
      </div>

      <div className="bg-[#EEF5FF] rounded-2xl p-4 border border-sky-200 flex items-center gap-3 text-xs text-[#0F2547]">
        <ShieldCheck className="w-5 h-5 text-[#0D47B8] shrink-0" />
        <span>
          ข้อมูลทั้งหมดจัดเก็บแยกหมวดหมู่ใน Firebase Realtime Database (วันเดือนปี · แบบร่าง · สัญญา · ข้อมูลบุคคล) พร้อมคุ้มครองข้อมูลตาม พ.ร.บ.คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 (PDPA)
        </span>
      </div>
    </div>
  );
};
