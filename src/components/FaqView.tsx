import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  HelpCircle,
  Search,
} from 'lucide-react';

interface FaqViewProps {
  onBack: () => void;
  onGoContact?: () => void;
}

const FAQ_ITEMS = [
  {
    q: 'สามารถขอกู้ได้สูงสุดกี่บาท และผ่อนได้นานเท่าไร?',
    a: 'วงเงินมาตรฐานในหน้าสมัครสินเชื่ออยู่ที่ 5,000 – 100,000 บาท (หรือกำหนดวงเงินตามที่ผู้ให้กู้พิจารณาอนุมัติ) โดยมีระยะเวลาผ่อนรายเดือนให้เลือกทั้ง 3, 6, 9, 12, 18, 24 เดือน หรือกำหนดจำนวนเดือนเองได้',
  },
  {
    q: 'อัตราดอกเบี้ยและค่างวดคำนวณอย่างไร?',
    a: 'ค่างวดรายเดือนคำนวณแบบคงที่ต่อเดือนตามระยะเวลาผ่อนที่ตกลงไว้ โดยอัตราดอกเบี้ยสูงสุดตามกฎหมายไทย (ป.พ.พ. มาตรา 654) ไม่เกินร้อยละ 15 ต่อปี และไม่มีการคิดดอกเบี้ยทบต้น',
  },
  {
    q: 'หากต้องการปิดบัญชีก่อนกำหนด คิดดอกเบี้ยอย่างไร?',
    a: 'หากผู้กู้ต้องการชำระปิดบัญชีก่อนครบกำหนด ระบบจะคำนวณแบบลดต้นลดดอก โดยคิดเฉพาะเงินต้นคงเหลือบวกดอกเบี้ยตามจำนวนวันใช้งานจริงเท่านั้น ไม่มีค่าปรับการปิดบัญชีก่อนกำหนด',
  },
  {
    q: 'ทำไมหน้าสมัครสินเชื่อของผู้กู้จึงไม่ให้กรอกอัตราดอกเบี้ย?',
    a: 'เพื่อให้ผู้กู้ยื่นคำขอได้สะดวกรวดเร็ว ผู้กู้ระบุเฉพาะยอดเงินที่ต้องการกู้และระยะเวลาผ่อน จากนั้นระบบจะส่งคำขอให้ผู้ให้กู้เป็นผู้พิจารณาอนุมัติวงเงิน อัตราดอกเบี้ย และรูปแบบการผ่อน ก่อนส่งสัญญากลับมาให้ผู้กู้ตรวจสอบและลงนาม',
  },
  {
    q: 'ลายมือชื่ออิเล็กทรอนิกส์และเอกสาร PDF มีผลทางกฎหมายหรือไม่?',
    a: 'ลายมือชื่ออิเล็กทรอนิกส์พร้อมบันทึกเวลา ยืนยันเลขบัตรประชาชน 13 หลัก และรหัสแฮช SHA-256 เป็นไปตาม พ.ร.บ.ธุรกรรมทางอิเล็กทรอนิกส์ พ.ศ. 2544 และสามารถดาวน์โหลดเอกสารสัญญา A4 และใบรับเงิน PDF เก็บไว้ในเครื่องได้ทันที',
  },
  {
    q: 'ข้อมูลส่วนตัวและเลขบัตรประชาชนปลอดภัยหรือไม่?',
    a: 'ข้อมูลทุกอย่างจัดเก็บในบัญชีที่ผ่านการยืนยันตัวตนด้วย Firebase Authentication และแยกหมวดหมู่ใน Realtime Database ตามสิทธิของคู่สัญญาเท่านั้น โดยท่านสามารถตรวจสอบ แก้ไข หรือขอใช้สิทธิ PDPA ได้ในเมนู "ข้อมูลส่วนตัว"',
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
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold truncate">คำถามที่พบบ่อย</h2>
            <p className="text-xs text-sky-100 truncate">
              รวมคำตอบเกี่ยวกับการยื่นกู้ ดอกเบี้ย ปิดบัญชีก่อนกำหนด และสัญญา PDF
            </p>
          </div>
        </div>
        <HelpCircle className="w-6 h-6 text-amber-300 shrink-0" />
      </div>

      <div className="bg-white rounded-3xl p-4 sm:p-5 border border-sky-100 shadow-xs">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5 pointer-events-none" />
          <input
            type="text"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="ค้นหาคำถาม เช่น ปิดบัญชี, ดอกเบี้ย, PDF..."
            className="glass-input !pl-10"
          />
        </div>
      </div>

      <div className="bg-white rounded-3xl shadow-[0_14px_34px_-16px_rgba(13,71,184,0.16)] border border-sky-100 divide-y divide-slate-100 overflow-hidden">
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
                  className="w-full px-5 py-4 text-left flex items-center justify-between gap-3 hover:bg-[#F5F9FF] transition-colors cursor-pointer"
                >
                  <span className="text-sm font-bold text-[#0F2547] leading-snug">
                    {item.q}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-[#0D47B8] shrink-0 transition-transform ${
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
        <div className="bg-[#EEF5FF] rounded-3xl p-5 border border-sky-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-[#0F2547]">
            <strong className="text-sm block">ยังมีข้อสงสัยเพิ่มเติม?</strong>
            สามารถส่งข้อความสอบถามเจ้าหน้าที่โดยตรงได้ตลอดเวลา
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
