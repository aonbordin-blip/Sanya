import React, { useMemo, useState } from 'react';
import { BookOpen, Calculator, Scale, ShieldAlert } from 'lucide-react';
import {
  addMonthsIso,
  calculateLoanSchedule,
  CONTRACT_COLLECTION_FEE_TEXT,
  CONTRACT_DEFAULT_LEGAL_CLAUSE_TEXT,
  formatCurrencyTHB,
  MONTHLY_TERM_PRESETS,
  OVERDUE_ALERT_THRESHOLD_DAYS,
} from '../lib/thaiLegal';
import type { RepaymentType } from '../types/loan';

export const LegalAndGuideView: React.FC = () => {
  const today = new Date().toISOString().slice(0, 10);
  const [principal, setPrincipal] = useState('100000');
  const [rate, setRate] = useState('12');
  const [monthsInput, setMonthsInput] = useState('12');
  const [repayType, setRepayType] = useState<RepaymentType>('monthly');

  const months = useMemo(() => {
    const parsed = parseInt(monthsInput, 10);
    if (Number.isNaN(parsed) || parsed < 1) return 1;
    return Math.min(120, parsed);
  }, [monthsInput]);

  const sim = useMemo(
    () =>
      calculateLoanSchedule({
        principalAmount: parseFloat(principal) || 0,
        annualInterestRate: parseFloat(rate) || 0,
        disbursementDate: today,
        repaymentStartDate: addMonthsIso(today, 1),
        maturityDate: addMonthsIso(today, months),
        repaymentType: repayType,
        monthlyInstallmentCount: months,
        customInstallments: [
          { dueDate: addMonthsIso(today, months), principalDue: parseFloat(principal) || 0 },
        ],
      }),
    [principal, rate, months, repayType, today]
  );

  return (
    <div className="space-y-5">
      {/* Standalone Interest & Legal Calculator */}
      <div className="glass-panel rounded-3xl p-5 sm:p-6 space-y-5">
        <div className="flex items-start gap-3 pb-3 border-b border-slate-200/60">
          <div className="w-10 h-10 rounded-2xl glass-inset flex items-center justify-center shrink-0">
            <Calculator className="w-5 h-5 text-[#0284C7]" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-bold text-[#0F2547]">
              เครื่องมือคำนวณดอกเบี้ยและอากรแสตมป์ตามกฎหมายไทย
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              ทดลองคำนวณค่างวดคงที่ ปิดก่อนกำหนดแบบลดต้นลดดอก และตรวจสอบเพดานดอกเบี้ยไม่เกิน 15% ต่อปี
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">เงินต้น (บาท)</label>
            <input
              type="number"
              min={1}
              value={principal}
              onChange={(e) => setPrincipal(e.target.value)}
              className="glass-input font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              อัตราดอกเบี้ย (%/ปี)
            </label>
            <input
              type="number"
              min={0}
              max={30}
              step="0.5"
              value={rate}
              onChange={(e) => setRate(e.target.value)}
              className="glass-input font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              ระยะเวลา (เดือน) (1–120)
            </label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={3}
              value={monthsInput}
              onChange={(e) => setMonthsInput(e.target.value.replace(/\D/g, '').slice(0, 3))}
              onBlur={() => {
                const parsed = parseInt(monthsInput, 10);
                setMonthsInput(String(Math.max(1, Math.min(120, Number.isNaN(parsed) ? 1 : parsed))));
              }}
              placeholder="เช่น 6 หรือ 12"
              className="glass-input font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">รูปแบบชำระ</label>
            <select
              value={repayType}
              onChange={(e) => setRepayType(e.target.value as RepaymentType)}
              className="glass-input"
            >
              <option value="monthly">ผ่อนชำระรายเดือน (ค่างวดคงที่)</option>
              <option value="lump_sum">ชำระครั้งเดียว</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-600 mr-1">เลือกระยะเวลาด่วน:</span>
          {MONTHLY_TERM_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setMonthsInput(String(preset))}
              className={`min-h-[36px] px-3 text-xs font-semibold rounded-xl transition-all cursor-pointer whitespace-nowrap ${
                months === preset && monthsInput !== ''
                  ? 'glass-btn-navy'
                  : 'glass-btn-ghost'
              }`}
            >
              {preset} เดือน
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 pt-1">
          {repayType === 'monthly' && (
            <div className="p-3.5 rounded-2xl bg-gradient-to-br from-sky-50/90 to-white/80 border border-sky-200/80 col-span-2 lg:col-span-1">
              <div className="text-xs text-sky-900 font-medium">ค่างวดคงที่ / เดือน</div>
              <div className="text-base font-bold font-mono tabular-nums text-[#0F2547] mt-0.5">
                {formatCurrencyTHB(sim.fixedMonthlyInstallment || 0)} ฿
              </div>
            </div>
          )}
          <div className="p-3.5 glass-inset rounded-2xl">
            <div className="text-xs text-slate-500">ดอกเบี้ยรวม</div>
            <div className="text-base font-bold font-mono tabular-nums text-[#0F2547] mt-0.5">
              {formatCurrencyTHB(sim.totalInterest)} ฿
            </div>
          </div>
          <div className="p-3.5 glass-inset rounded-2xl">
            <div className="text-xs text-slate-500">ยอดชำระรวมทั้งหมด</div>
            <div className="text-base font-bold font-mono tabular-nums text-[#0284C7] mt-0.5">
              {formatCurrencyTHB(sim.totalRepayable)} ฿
            </div>
          </div>
          <div className="p-3.5 glass-inset rounded-2xl">
            <div className="text-xs text-slate-500">อากรแสตมป์</div>
            <div className="text-base font-bold font-mono tabular-nums text-[#0F2547] mt-0.5">
              {formatCurrencyTHB(sim.stampDutyAmount)} ฿
            </div>
          </div>
          <div className="p-3.5 glass-inset rounded-2xl">
            <div className="text-xs text-slate-500">สถานะกฎหมาย</div>
            <div
              className={`text-sm font-bold mt-0.5 ${
                sim.legalPassed ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {sim.legalPassed ? 'ผ่านเงื่อนไข (<= 15%/ปี)' : 'เกินเพดานกฎหมาย'}
            </div>
          </div>
        </div>
        <p className="text-xs text-slate-600 leading-relaxed">{sim.formulaDescription}</p>
      </div>

      {/* Thai Legal Framework */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="glass-panel rounded-3xl p-5 sm:p-6 space-y-3 text-xs text-slate-700 leading-relaxed">
          <div className="flex items-center gap-2 text-[#0F2547] pb-2 border-b border-slate-200/60">
            <Scale className="w-5 h-5 text-[#0284C7]" />
            <h3 className="text-base font-bold">หลักกฎหมายไทยที่เกี่ยวข้อง</h3>
          </div>
          <p>
            <strong>1. ประมวลกฎหมายแพ่งและพาณิชย์ มาตรา 653–655:</strong> การกู้ยืมเงินกว่า 2,000 บาทขึ้นไป ต้องมีหลักฐานเป็นหนังสือลงลายมือชื่อผู้ยืมเป็นสำคัญจึงจะฟ้องร้องบังคับคดีได้ และห้ามคิดดอกเบี้ยทบต้นโดยอัตโนมัติ (มาตรา 655)
          </p>
          <p>
            <strong>2. เพดานดอกเบี้ย (มาตรา 654 และ พ.ร.บ.ห้ามเรียกดอกเบี้ยเกินอัตรา พ.ศ. 2560):</strong> บุคคลทั่วไปห้ามเรียกดอกเบี้ยเกินร้อยละ 15 ต่อปี หากฝ่าฝืนดอกเบี้ยอาจตกเป็นโมฆะและมีความผิดทางอาญา
          </p>
          <p>
            <strong>3. พ.ร.บ.ธุรกรรมทางอิเล็กทรอนิกส์ พ.ศ. 2544:</strong> ข้อมูลอิเล็กทรอนิกส์และลายมือชื่ออิเล็กทรอนิกส์มีผลผูกพันทางกฎหมายเมื่อมีการระบุตัวตนผู้ลงนาม แสดงเจตนา และรักษาความครบถ้วนของเอกสาร (Document Hash)
          </p>
          <p>
            <strong>4. กฎหมายอากรแสตมป์:</strong> ตราสารกู้ยืมเงินต้องปิดอากรแสตมป์ในอัตรา 1 บาท ต่อทุกจำนวนเงิน 2,000 บาท หรือเศษของ 2,000 บาท (สูงสุดไม่เกิน 10,000 บาท) จึงจะใช้เป็นพยานหลักฐานในคดีแพ่งได้
          </p>
          <p>
            <strong>5. การผิดนัดชำระหนี้เกิน 2 เดือน / 2 งวดขึ้นไป และสิทธิบังคับคดี:</strong>{' '}
            {CONTRACT_DEFAULT_LEGAL_CLAUSE_TEXT}
          </p>
          <p>
            <strong>6. ค่าติดตามทวงถามหนี้และการแจ้งเตือนค้างชำระเกิน {OVERDUE_ALERT_THRESHOLD_DAYS} วัน:</strong>{' '}
            {CONTRACT_COLLECTION_FEE_TEXT} ทั้งนี้เมื่อค้างชำระเกิน {OVERDUE_ALERT_THRESHOLD_DAYS} วัน ระบบจะส่งการแจ้งเตือนทั้งฝั่งผู้กู้และผู้ให้กู้พร้อมบันทึกเหตุการณ์ลงในระบบโดยอัตโนมัติ
          </p>
        </div>

        <div className="glass-panel rounded-3xl p-5 sm:p-6 space-y-3 text-xs text-slate-700 leading-relaxed">
          <div className="flex items-center gap-2 text-[#0F2547] pb-2 border-b border-slate-200/60">
            <BookOpen className="w-5 h-5 text-[#0284C7]" />
            <h3 className="text-base font-bold">คู่มือการใช้งานแพลตฟอร์ม (8 ขั้นตอน)</h3>
          </div>
          <ol className="list-decimal pl-4 space-y-1.5">
            <li>ผู้ให้กู้เข้าสู่ระบบ ตั้งค่าข้อมูลส่วนตัวและเลขบัตรประชาชนในหน้าตั้งค่า PDPA</li>
            <li>กดสร้างสัญญา กรอกข้อมูลผู้ให้กู้-ผู้กู้ วงเงิน ดอกเบี้ย (ไม่เกิน 15%/ปี) และตรวจสอบตารางชำระ</li>
            <li>ระบบสร้างลิงก์เชิญเฉพาะพร้อมวันหมดอายุและรหัสยืนยัน 6 หลักสำหรับส่งให้ผู้กู้</li>
            <li>ผู้กู้เปิดลิงก์ เข้าสู่ระบบ ยืนยันตัวตนด้วยเลขบัตรประชาชน 13 หลักและรหัส 6 หลัก</li>
            <li>ผู้กู้อ่านสัญญาฉบับเต็ม ติ๊กยืนยันความเข้าใจและเจตนา แล้ววาดลายมือชื่ออิเล็กทรอนิกส์</li>
            <li>ผู้ให้กู้ตรวจสอบและลงลายมือชื่ออิเล็กทรอนิกส์เพื่อล็อกเอกสารเวอร์ชัน v1.0 และสร้าง SHA-256 Hash</li>
            <li>เมื่อถึงกำหนดชำระ ผู้กู้แนบสลิปโอนเงินและรหัสอ้างอิง ผู้ให้กู้ตรวจสอบและกดยืนยันรับชำระเพื่อออกใบรับเงิน PDF</li>
            <li>หากต้องแก้ไขสัญญาล็อกแล้ว ให้ใช้ฟังก์ชันสัญญาแก้ไขเพิ่มเติม (Addendum) เพื่อความสมบูรณ์ทางกฎหมาย</li>
          </ol>

          <div className="p-3.5 rounded-2xl bg-amber-50/90 border border-amber-200 text-amber-950 flex items-start gap-2 mt-3">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              <strong>ข้อจำกัดความรับผิดชอบ:</strong> แพลตฟอร์มนี้มีไว้สำหรับการกู้ยืมเงินส่วนบุคคลเป็นครั้งคราวเท่านั้น ไม่ใช่ระบบสำหรับผู้ประกอบธุรกิจสินเชื่อ ระบบไม่ได้รับการรับรองจากหน่วยงานรัฐ และควรให้ทนายความหรือผู้เชี่ยวชาญตรวจสอบร่างสัญญาก่อนนำไปใช้จริง
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
