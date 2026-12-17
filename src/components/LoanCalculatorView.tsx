import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calculator,
  CheckCircle2,
  FilePlus2,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import {
  addMonthsIso,
  calculateLoanSchedule,
  COLLECTION_FEE_1_INSTALLMENT,
  COLLECTION_FEE_2_PLUS_INSTALLMENTS,
  FIELD_VISIT_COLLECTION_FEE,
  formatCurrencyTHB,
  MONTHLY_TERM_PRESETS,
} from '../lib/thaiLegal';
import { MarqueeText } from './MarqueeText';

interface LoanCalculatorViewProps {
  onBack?: () => void;
  onApplyWithPlan?: (principalAmount: number, months: number) => void;
}

export const LoanCalculatorView: React.FC<LoanCalculatorViewProps> = ({
  onBack,
  onApplyWithPlan,
}) => {
  const today = new Date().toISOString().slice(0, 10);
  const [principal, setPrincipal] = useState(50000);
  const [months, setMonths] = useState(12);
  const [rate, setRate] = useState(15);
  const [simOverdueTier, setSimOverdueTier] = useState<0 | 1 | 2>(0);
  const [simFieldVisits, setSimFieldVisits] = useState(0);

  const simCollectionFee =
    (simOverdueTier === 1
      ? COLLECTION_FEE_1_INSTALLMENT
      : simOverdueTier === 2
        ? COLLECTION_FEE_2_PLUS_INSTALLMENTS
        : 0) +
    simFieldVisits * FIELD_VISIT_COLLECTION_FEE;

  const sim = useMemo(
    () =>
      calculateLoanSchedule({
        principalAmount: principal,
        annualInterestRate: rate,
        disbursementDate: today,
        repaymentStartDate: addMonthsIso(today, 1),
        maturityDate: addMonthsIso(today, Math.max(1, months)),
        repaymentType: 'monthly',
        monthlyInstallmentCount: Math.max(1, months),
        customInstallments: [],
      }),
    [principal, rate, months, today]
  );

  const handleReset = () => {
    setPrincipal(50000);
    setMonths(12);
    setRate(15);
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {/* Screen 6 Royal Blue Header */}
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
              <MarqueeText text="เครื่องคำนวณค่างวด" />
            </h2>
            <p className="text-xs text-sky-100">
              <MarqueeText text="คำนวณค่างวดคงที่ ปิดก่อนกำหนดลดต้นลดดอก ตามกฎหมายไทย" />
            </p>
          </div>
        </div>
        <Calculator className="w-6 h-6 text-amber-300 shrink-0" />
      </div>

      {/* Main Interactive Calculator Card (Screen 6) */}
      <div className="bg-white rounded-3xl p-5 sm:p-7 shadow-[0_18px_40px_-18px_rgba(13,71,184,0.22)] border border-sky-100 space-y-6">
        {/* Principal Slider + Direct Input */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <label
              htmlFor="calc-principal-input"
              className="text-sm font-bold text-[#0F2547]"
            >
              จำนวนเงินกู้
            </label>
            <div className="flex items-baseline gap-1.5">
              <input
                id="calc-principal-input"
                type="number"
                min={1}
                max={10000000}
                step="any"
                value={principal}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  setPrincipal(Number.isNaN(val) ? 0 : Math.max(0, val));
                }}
                className="w-36 text-right text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-[#0D47B8] bg-sky-50/70 border border-sky-200 rounded-xl px-3 py-1 focus:outline-none focus:border-[#0D47B8]"
              />
              <span className="text-base sm:text-lg font-bold text-[#0F2547]">บาท</span>
            </div>
          </div>

          <input
            type="range"
            min={5000}
            max={100000}
            step={1000}
            value={Math.min(100000, Math.max(5000, principal))}
            onChange={(e) => setPrincipal(Number(e.target.value))}
            aria-label="สไลเดอร์จำนวนเงินกู้"
            className="royal-range"
          />
          <div className="flex justify-between text-xs font-mono tabular-nums text-slate-500">
            <span>5,000</span>
            <span>50,000</span>
            <span>100,000 บาท</span>
          </div>
        </div>

        {/* Duration Presets + Editable Months */}
        <div className="space-y-2.5 pt-2 border-t border-slate-100">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-[#0F2547]">ระยะเวลาผ่อน</span>
            <div className="flex items-center gap-1.5 text-xs text-slate-600">
              <span>กำหนดเอง:</span>
              <input
                type="number"
                min={1}
                max={120}
                value={months}
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10);
                  if (!Number.isNaN(val)) setMonths(Math.max(1, Math.min(120, val)));
                }}
                aria-label="กำหนดจำนวนเดือนเอง"
                className="w-16 text-center font-mono tabular-nums font-bold text-[#0F2547] bg-slate-50 border border-slate-200 rounded-lg py-1"
              />
              <span>เดือน</span>
            </div>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {MONTHLY_TERM_PRESETS.map((preset) => {
              const active = months === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setMonths(preset)}
                  className={`min-h-[42px] rounded-2xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                    active
                      ? 'royal-btn'
                      : 'bg-[#F1F6FF] text-[#0F2547] hover:bg-[#E1ECFF] border border-sky-100'
                  }`}
                >
                  {preset} เดือน
                </button>
              );
            })}
          </div>
        </div>

        {/* Annual Interest Rate Slider */}
        <div className="space-y-3 pt-2 border-t border-slate-100">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-sm font-bold text-[#0F2547]">อัตราดอกเบี้ยต่อปี</span>
            <span
              className={`text-2xl sm:text-3xl font-extrabold font-mono tabular-nums ${
                rate > 15 ? 'text-red-600' : 'text-[#0F2547]'
              }`}
            >
              {rate}%
            </span>
          </div>

          <input
            type="range"
            min={5}
            max={30}
            step={0.5}
            value={rate}
            onChange={(e) => setRate(Number(e.target.value))}
            aria-label="สไลเดอร์อัตราดอกเบี้ยต่อปี"
            className="royal-range"
          />
          <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-500">
            <span>5%</span>
            <span className="font-sans text-[11px] font-semibold text-emerald-700">
              เพดานกฎหมาย ≤ 15%/ปี
            </span>
            <span>30%</span>
          </div>

          {rate <= 15 ? (
            <div className="flex items-center gap-1.5 text-xs text-emerald-700 font-medium">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>ถูกต้องตาม ป.พ.พ. มาตรา 654 (ไม่เกินร้อยละ 15 ต่อปี)</span>
            </div>
          ) : (
            <div className="p-3 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                อัตราดอกเบี้ยเกินร้อยละ 15 ต่อปี ไม่สามารถใช้ทำสัญญากู้ยืมส่วนบุคคลในระบบได้ตามกฎหมายไทย
              </span>
            </div>
          )}
        </div>

        {/* Estimated Installment Summary Box (Screen 6) */}
        <div className="rounded-3xl bg-gradient-to-b from-[#EFF6FF] to-[#F8FAFF] border border-sky-200/80 p-5 space-y-4 text-center">
          <div>
            <div className="text-xs sm:text-sm font-semibold text-slate-600">ค่างวดประมาณ</div>
            <div className="text-3xl sm:text-4xl font-extrabold font-mono tabular-nums text-[#0F2547] mt-1">
              {formatCurrencyTHB(sim.fixedMonthlyInstallment || 0)}{' '}
              <span className="text-base sm:text-lg font-bold text-slate-700">บาท/เดือน</span>
            </div>
          </div>

          <div className="pt-3 border-t border-sky-200/70 space-y-2 text-xs sm:text-sm">
            <div className="flex items-center justify-between">
              <span className="text-slate-600">ยอดรวมทั้งหมด</span>
              <span className="font-bold font-mono tabular-nums text-[#0F2547]">
                {formatCurrencyTHB(sim.totalRepayable)} บาท
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">ดอกเบี้ยรวม</span>
              <span className="font-bold font-mono tabular-nums text-[#0D47B8]">
                {formatCurrencyTHB(sim.totalInterest)} บาท
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">อากรแสตมป์โดยประมาณ</span>
              <span className="font-bold font-mono tabular-nums text-slate-700">
                {formatCurrencyTHB(sim.stampDutyAmount)} บาท
              </span>
            </div>
            {simCollectionFee > 0 && (
              <>
                <div className="flex items-center justify-between text-red-700">
                  <span>ค่าติดตามทวงถามจำลอง (50 / 100 / ลงพื้นที่ 400)</span>
                  <span className="font-bold font-mono tabular-nums">
                    +{formatCurrencyTHB(simCollectionFee)} บาท
                  </span>
                </div>
                <div className="flex items-center justify-between pt-1.5 border-t border-sky-200/70">
                  <span className="font-bold text-[#0F2547]">ยอดรวมทั้งหมดรวมค่าติดตาม</span>
                  <span className="font-extrabold font-mono tabular-nums text-red-700">
                    {formatCurrencyTHB(sim.totalRepayable + simCollectionFee)} บาท
                  </span>
                </div>
              </>
            )}
          </div>

          {/* Overdue & Field Visit Collection Fee Simulator */}
          <div className="pt-3 border-t border-sky-200/70 text-left space-y-2.5">
            <div className="text-xs font-bold text-[#0F2547]">
              จำลองค่าติดตามทวงถามกรณีค้างชำระ (ระบุในสัญญา)
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 0, label: 'ชำระตรงเวลา (0 ฿)' },
                  { id: 1, label: 'ค้าง 1 งวด (+50 ฿)' },
                  { id: 2, label: 'ค้าง 2+ งวด (+100 ฿)' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSimOverdueTier(opt.id)}
                  className={`min-h-[36px] px-2 rounded-xl text-[11px] font-bold border cursor-pointer transition-colors ${
                    simOverdueTier === opt.id
                      ? 'bg-[#062B59] text-white border-[#062B59]'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-[#0866D8]/40'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-600">จำนวนครั้งลงพื้นที่ติดตาม (400 ฿/ครั้ง):</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSimFieldVisits((v) => Math.max(0, v - 1))}
                  className="w-8 h-8 rounded-lg border border-slate-200 bg-white font-bold text-slate-700 cursor-pointer"
                >
                  -
                </button>
                <span className="w-8 text-center font-mono font-bold text-[#0F2547]">
                  {simFieldVisits}
                </span>
                <button
                  type="button"
                  onClick={() => setSimFieldVisits((v) => Math.min(20, v + 1))}
                  className="w-8 h-8 rounded-lg border border-slate-200 bg-white font-bold text-slate-700 cursor-pointer"
                >
                  +
                </button>
              </div>
            </div>
            {simOverdueTier === 2 && (
              <p className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                หมายเหตุ: การผิดนัดชำระเกิน 2 เดือน หรือ 2 งวดขึ้นไป ถือว่ามีเจตนาผิดนัดชำระ ผู้ให้กู้มีสิทธิแจ้งความ ฟ้องร้อง และบังคับคดียึดทรัพย์ตามสัญญา
              </p>
            )}
          </div>

          <p className="text-[11px] text-slate-500 leading-relaxed text-left pt-1">
            คำนวณแบบค่างวดคงที่ ไม่ทบต้น หากผู้กู้ปิดบัญชีก่อนกำหนดจะคิดเฉพาะเงินต้นคงเหลือ + ดอกเบี้ยตามจำนวนวันใช้งานจริง (ลดต้นลดดอก ไม่มีค่าปรับ)
          </p>
        </div>

        {/* Actions */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={handleReset}
            className="min-h-[48px] royal-outline-btn rounded-2xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>คำนวณใหม่</span>
          </button>

          {onApplyWithPlan && (
            <button
              type="button"
              onClick={() => onApplyWithPlan(principal, months)}
              className="min-h-[48px] royal-btn rounded-2xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <FilePlus2 className="w-4 h-4" />
              <span>นำแผนนี้ไปสร้างสัญญา</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
