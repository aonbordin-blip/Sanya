import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  HelpCircle,
  Search,
} from 'lucide-react';
import { MarqueeText } from './MarqueeText';

interface FaqViewProps {
  onBack: () => void;
  onGoContact?: () => void;
}

const FAQ_ITEMS = [
  {
    q: 'การสร้างสัญญาและเชิญผู้กู้ทำงานอย่างไร?',
    a: 'ผู้ให้กู้สร้างสัญญาระบุข้อมูลคู่สัญญา เงินต้น อัตราดอกเบี้ย (ไม่เกิน 15%/ปี) และตารางชำระ จากนั้นระบบจะสร้างลิงก์เชิญเฉพาะสัญญา (?invite=...) พร้อมรหัส 6 หลักให้ผู้กู้เข้าสู่ระบบ ยืนยันเลขบัตรประชาชน 13 หลัก อ่านสัญญา และลงลายมือชื่ออิเล็กทรอนิกส์',
  },
  {
    q: 'อัตราดอกเบี้ยและค่างวดคำนวณอย่างไร?',
    a: 'คำนวณแบบดอกเบี้ยธรรมดาไม่ทบต้นตามระยะเวลาผ่อนที่คู่สัญญาตกลง โดยอัตราดอกเบี้ยสูงสุดตามกฎหมายไทย (ป.พ.พ. มาตรา 654) ต้องไม่เกินร้อยละ 15 ต่อปี และระบบแสดงเงินต้นคงเหลือหลังชำระแต่ละงวดอย่างโปร่งใส',
  },
  {
    q: 'หากต้องการปิดบัญชีก่อนกำหนด คิดดอกเบี้ยอย่างไร?',
    a: 'หากผู้กู้ต้องการชำระปิดบัญชีก่อนครบกำหนด ระบบจะคำนวณแบบลดต้นลดดอก โดยคิดเฉพาะเงินต้นคงเหลือบวกดอกเบี้ยตามจำนวนวันใช้งานจริงเท่านั้น ไม่มีค่าปรับการปิดบัญชีก่อนกำหนด',
  },
  {
    q: 'อุ่นใจ ให้ยืม เป็นแพลตฟอร์มปล่อยกู้หรือจับคู่ผู้กู้-ผู้ให้กู้หรือไม่?',
    a: 'ไม่ใช่ อุ่นใจ ให้ยืม เป็นระบบจัดทำและบริหารสัญญากู้ยืมเงินระหว่างบุคคลที่รู้จักและตกลงกันเองโดยตรง ไม่มีระบบยื่นคำขอสินเชื่อสาธารณะหรือตลาดจับคู่ผู้กู้กับผู้ให้กู้',
  },
  {
    q: 'ลายมือชื่ออิเล็กทรอนิกส์และเอกสาร PDF มีผลทางกฎหมายหรือไม่?',
    a: 'ลายมือชื่ออิเล็กทรอนิกส์ทั้งสองฝ่ายพร้อมบันทึกเวลา ยืนยันเลขบัตรประชาชน 13 หลัก และรหัสแฮช SHA-256 เป็นไปตาม พ.ร.บ.ธุรกรรมทางอิเล็กทรอนิกส์ พ.ศ. 2544 และสามารถดาวน์โหลดเอกสารสัญญา A4 และใบรับเงิน PDF เก็บไว้เป็นหลักฐานได้ทันที',
  },
  {
    q: 'ข้อมูลส่วนตัวและเลขบัตรประชาชนปลอดภัยหรือไม่?',
    a: 'ข้อมูลทุกอย่างจัดเก็บภายใต้การยืนยันตัวตนด้วย Firebase Authentication และตรวจสอบสิทธิ์เฉพาะคู่สัญญาที่เป็นเจ้าของข้อมูลเท่านั้น โดยท่านสามารถตรวจสอบ แก้ไข หรือขอใช้สิทธิ PDPA ได้ในเมนู "ข้อมูลส่วนตัว"',
  },
];

export const FaqView: React.FC<FaqViewProps> = ({ onBack, onGoContact }) => {
  const [queryText, setQueryText] = useState('');
  const [openIdx, setOpenIdx] = useState<number | null>(0);

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    if (!q) return FAQ_ITEMS;
    return FAQ_ITEMS.filter(
      (item) => item.q.toLowerCase().includes(q) || item.a.toLowerCase().includes(q)
    );
  }, [queryText]);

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
              <MarqueeText text="คำถามที่พบบ่อย" />
            </h2>
            <p className="text-xs text-sky-100">
              <MarqueeText text="รวมคำตอบเกี่ยวกับการสร้างสัญญา ลิงก์เชิญผู้กู้ ดอกเบี้ย และเอกสาร PDF" />
            </p>
          </div>
        </div>
        <HelpCircle className="w-6 h-6 text-[#E8B94F] shrink-0" />
      </div>

      <div className="bg-white rounded-3xl p-4 sm:p-5 border border-slate-200/80 shadow-xs">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5 pointer-events-none" />
          <input
            type="text"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="ค้นหาคำถาม เช่น ลิงก์เชิญ, ปิดบัญชี, ดอกเบี้ย, PDF..."
            className="glass-input !pl-10"
          />
        </div>
      </div>

      <div className="bg-white rounded-3xl shadow-xs border border-slate-200/80 divide-y divide-slate-100 overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            ไม่พบคำถามที่ตรงกับคำค้นหาของคุณ
          </div>
        ) : (
          filtered.map((item, idx) => {
            const isOpen = openIdx === idx;
            return (
              <div key={item.q}>
                <button
                  type="button"
                  onClick={() => setOpenIdx(isOpen ? null : idx)}
                  className="w-full px-5 py-4 text-left flex items-center justify-between gap-3 hover:bg-[#F5F8FC] transition-colors cursor-pointer"
                >
                  <span className="text-sm font-bold text-[#062B59] leading-snug">
                    {item.q}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-[#0866D8] shrink-0 transition-transform ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="px-5 pb-4 text-xs sm:text-sm text-slate-600 leading-relaxed">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {onGoContact && (
        <div className="bg-[#EAF4FF] rounded-3xl p-5 border border-[#0866D8]/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-[#062B59]">
            <strong className="text-sm block">ยังมีข้อสงสัยเพิ่มเติม?</strong>
            สามารถส่งข้อความสอบถามทีมดูแลระบบได้ตลอดเวลา
          </div>
          <button
            type="button"
            onClick={onGoContact}
            className="px-5 min-h-[42px] royal-btn text-xs font-bold rounded-2xl cursor-pointer whitespace-nowrap"
          >
            ติดต่อเจ้าหน้าที่
          </button>
        </div>
      )}
    </div>
  );
};
