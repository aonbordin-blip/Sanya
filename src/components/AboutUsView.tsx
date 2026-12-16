import React from 'react';
import {
  ArrowLeft,
  BookOpen,
  Info,
  Scale,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { MarqueeText } from './MarqueeText';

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
          <div className="min-w-0 flex-1">
            <h2 className="text-lg sm:text-xl font-bold">
              <MarqueeText text="เกี่ยวกับ SanyaTrust" />
            </h2>
            <p className="text-xs text-sky-100">
              <MarqueeText text="ระบบจัดทำและบริหารสัญญากู้ยืมเงินระหว่างบุคคลโดยตรง" />
            </p>
          </div>
        </div>
        <Info className="w-6 h-6 text-[#E8B94F] shrink-0" />
      </div>

      {/* Brand Identity Summary */}
      <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-xs border border-slate-200/80 flex items-start gap-4">
        <img
          src="/app-icon.png?v=2"
          alt="SanyaTrust"
          className="w-14 h-14 rounded-2xl object-cover shrink-0 border border-slate-200 p-0.5 bg-white"
        />
        <div className="space-y-1.5">
          <h3 className="text-base sm:text-lg font-extrabold text-[#062B59]">
            SanyaTrust · จัดการสัญญากู้ยืมอย่างมั่นใจ
          </h3>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            ระบบจัดทำสัญญากู้ยืมเงินระหว่างบุคคลที่รู้จักกันโดยตรง (Direct P2P Contract Management) ไม่ใช่แพลตฟอร์มนายหน้าหรือตลาดจับคู่สินเชื่อ ออกแบบให้โปร่งใสและตรวจสอบได้ทุกขั้นตอน ตั้งแต่การสร้างสัญญา ส่งลิงก์เชิญผู้กู้ ยืนยันตัวตน ลงนามอิเล็กทรอนิกส์ 2 ฝ่าย บันทึกหลักฐานโอนเงิน แนบสลิปชำระรายงวด จนถึงการปิดบัญชีและดาวน์โหลดเอกสาร PDF ทางการ
          </p>
        </div>
      </div>

      {/* Legal Framework & Direct Workflow */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/80 shadow-xs space-y-3 text-xs text-slate-700 leading-relaxed">
          <div className="flex items-center gap-2 text-[#062B59] pb-2 border-b border-slate-100">
            <Scale className="w-5 h-5 text-[#0866D8]" />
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

        <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/80 shadow-xs space-y-3 text-xs text-slate-700 leading-relaxed">
          <div className="flex items-center gap-2 text-[#062B59] pb-2 border-b border-slate-100">
            <BookOpen className="w-5 h-5 text-[#0866D8]" />
            <h3 className="text-base font-bold">ขั้นตอนการทำสัญญาโดยตรง</h3>
          </div>
          <ol className="list-decimal pl-4 space-y-1.5">
            <li>ผู้ให้กู้เข้าสู่ระบบและสร้างสัญญากู้ยืมเงิน พร้อมระบุข้อมูลคู่สัญญา เงินต้น และดอกเบี้ย (≤15%/ปี)</li>
            <li>ตรวจสอบการคำนวณดอกเบี้ย ตารางผ่อนชำระ และยอดเงินต้นคงเหลือรายงวด</li>
            <li>สร้างลิงก์เชิญเฉพาะสัญญาและรหัสยืนยัน 6 หลักส่งให้ผู้กู้โดยตรง</li>
            <li>ผู้กู้เข้าสู่ระบบ ยืนยันตัวตนด้วยเลขบัตรประชาชน 13 หลัก อ่านเงื่อนไข และลงลายมือชื่ออิเล็กทรอนิกส์</li>
            <li>ผู้ให้กู้ลงนามล็อกสัญญา v1.0 พร้อมค่าแฮช SHA-256 และบันทึกหลักฐานการส่งมอบเงิน</li>
            <li>ผู้กู้บันทึกการชำระเงินพร้อมแนบสลิป และผู้ให้กู้ตรวจสอบเพื่อยืนยันรับชำระและออกใบเสร็จ PDF</li>
            <li>ระบบคำนวณยอดคงเหลืออัตโนมัติ และปิดบัญชีเมื่อชำระครบ หรือคำนวณลดต้นลดดอกเมื่อปิดก่อนกำหนด</li>
          </ol>

          <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 flex items-start gap-2 mt-2">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              <strong>ข้อจำกัดความรับผิดชอบ:</strong> แพลตฟอร์มนี้มีไว้สำหรับการจัดทำและบริหารสัญญากู้ยืมเงินส่วนบุคคลระหว่างคู่สัญญาเป็นครั้งคราวเท่านั้น ไม่ใช่สถาบันการเงินภายใต้การกำกับหรือตลาดจับคู่สินเชื่อ
            </span>
          </div>
        </div>
      </div>

      <div className="bg-[#EAF4FF] rounded-2xl p-4 border border-[#0866D8]/20 flex items-center gap-3 text-xs text-[#062B59]">
        <ShieldCheck className="w-5 h-5 text-[#0866D8] shrink-0" />
        <span>
          ข้อมูลทั้งหมดจัดเก็บแยกหมวดหมู่พร้อมควบคุมสิทธิ์เฉพาะคู่สัญญา และคุ้มครองข้อมูลส่วนบุคคลตาม พ.ร.บ.คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 (PDPA)
        </span>
      </div>
    </div>
  );
};
