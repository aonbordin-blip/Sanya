import type {
  CustomInstallmentDraft,
  DetailedContractStatus,
  LenderSystemConfig,
  LoanCalculationResult,
  LoanContract,
  LoanInstallment,
  LoanPayment,
  RepaymentType,
  UserRole,
} from '../types/loan';

export const MONTHLY_TERM_PRESETS = [3, 6, 9, 12, 18, 24] as const;

export const PRIMARY_LENDER_BOOTSTRAP_EMAILS = [
  'aon.bordin@gmail.com',
  'thongban1993@gmail.com',
] as const;

export const REGISTERED_LENDER_EMAILS = PRIMARY_LENDER_BOOTSTRAP_EMAILS;

export function isRegisteredLenderEmail(email?: string | null): boolean {
  const normalized = (email || '').trim().toLowerCase();
  if (!normalized) return false;
  return (PRIMARY_LENDER_BOOTSTRAP_EMAILS as readonly string[]).includes(normalized);
}

export function resolveRoleForEmail(
  email?: string | null,
  lenderConfig?: Pick<LenderSystemConfig, 'email'> | null
): UserRole {
  const normalized = (email || '').trim().toLowerCase();
  if (!normalized) return 'borrower';
  if (lenderConfig?.email) {
    return lenderConfig.email.trim().toLowerCase() === normalized ? 'lender' : 'borrower';
  }
  return isRegisteredLenderEmail(normalized) ? 'lender' : 'borrower';
}

const THAI_DIGITS = ['ศูนย์', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
const THAI_SCALES = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน', 'ล้าน'];

function convertIntegerGroupToThai(numStr: string): string {
  if (!numStr || /^0+$/.test(numStr)) return '';
  let result = '';
  const len = numStr.length;
  for (let i = 0; i < len; i++) {
    const digit = parseInt(numStr[i], 10);
    const posFromRight = len - 1 - i;
    const scaleIndex = posFromRight % 6;

    if (posFromRight > 0 && scaleIndex === 0 && result.length > 0 && digit === 0) {
      result += 'ล้าน';
      continue;
    }

    if (digit === 0) continue;

    if (scaleIndex === 1 && digit === 1) {
      result += 'สิบ';
    } else if (scaleIndex === 1 && digit === 2) {
      result += 'ยี่สิบ';
    } else if (scaleIndex === 0 && digit === 1 && len > 1 && numStr[i - 1] !== '0') {
      result += 'เอ็ด';
    } else {
      result += THAI_DIGITS[digit] + THAI_SCALES[scaleIndex];
    }

    if (posFromRight > 0 && scaleIndex === 0) {
      result += 'ล้าน';
    }
  }
  return result;
}

export function numberToThaiBahtText(amount: number): string {
  if (!Number.isFinite(amount) || amount < 0) return 'ศูนย์บาทถ้วน';
  if (amount === 0) return 'ศูนย์บาทถ้วน';

  const fixed = amount.toFixed(2);
  const [intPart, decPart] = fixed.split('.');
  const bahtText = intPart === '0' ? '' : convertIntegerGroupToThai(intPart);
  const satangVal = parseInt(decPart, 10);

  if (satangVal === 0) {
    return `${bahtText || 'ศูนย์'}บาทถ้วน`;
  }
  const satangText = convertIntegerGroupToThai(String(satangVal));
  if (!bahtText) {
    return `${satangText}สตางค์`;
  }
  return `${bahtText}บาท${satangText}สตางค์`;
}

export function normalizeThaiIdInput(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 13);
}

export function validateThaiNationalId(raw: string): boolean {
  const id = normalizeThaiIdInput(raw);
  if (id.length !== 13) return false;
  if (/^(\d)\1{12}$/.test(id)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += parseInt(id[i], 10) * (13 - i);
  }
  const checkDigit = (11 - (sum % 11)) % 10;
  return checkDigit === parseInt(id[12], 10);
}

export function formatThaiNationalId(raw: string): string {
  const id = normalizeThaiIdInput(raw);
  if (id.length !== 13) return raw.trim() || '-';
  return `${id[0]}-${id.slice(1, 5)}-${id.slice(5, 10)}-${id.slice(10, 12)}-${id[12]}`;
}

export function displayPartyNationalId(party?: {
  nationalId?: string;
  nationalIdMasked?: string;
} | null): string {
  if (!party) return '-';
  const directDigits = normalizeThaiIdInput(party.nationalId || '');
  if (directDigits.length === 13) {
    return formatThaiNationalId(directDigits);
  }
  const maskedDigits = normalizeThaiIdInput(party.nationalIdMasked || '');
  if (maskedDigits.length === 13) {
    return formatThaiNationalId(maskedDigits);
  }
  const fallback = (party.nationalId || party.nationalIdMasked || '').trim();
  return fallback || '-';
}

export function maskThaiNationalId(raw: string): string {
  const id = normalizeThaiIdInput(raw);
  if (id.length !== 13) return 'x-xxxx-xxxxx-xx-x';
  return `${id[0]}-xxxx-xxxxx-${id.slice(10, 12)}-${id[12]}`;
}

export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function computeCanonicalDocumentHash(
  contract: Pick<
    LoanContract,
    | 'contractNumber'
    | 'lenderId'
    | 'borrowerId'
    | 'lenderSnapshot'
    | 'borrowerSnapshot'
    | 'contractDate'
    | 'contractTime'
    | 'contractLocation'
    | 'disbursementDate'
    | 'disbursementMethod'
    | 'repaymentStartDate'
    | 'maturityDate'
    | 'repaymentType'
    | 'principalAmount'
    | 'annualInterestRate'
    | 'durationDays'
    | 'totalInterest'
    | 'totalRepayable'
    | 'additionalTerms'
    | 'version'
  >
): Promise<string> {
  const canonical = JSON.stringify({
    contractNumber: contract.contractNumber,
    lenderId: contract.lenderId,
    borrowerId: contract.borrowerId,
    lenderSnapshot: contract.lenderSnapshot,
    borrowerSnapshot: contract.borrowerSnapshot,
    contractDate: contract.contractDate,
    ...(contract.contractTime ? { contractTime: contract.contractTime } : {}),
    contractLocation: contract.contractLocation,
    disbursementDate: contract.disbursementDate,
    disbursementMethod: contract.disbursementMethod,
    repaymentStartDate: contract.repaymentStartDate,
    maturityDate: contract.maturityDate,
    repaymentType: contract.repaymentType,
    principalAmount: Number(contract.principalAmount.toFixed(2)),
    annualInterestRate: Number(contract.annualInterestRate.toFixed(2)),
    durationDays: contract.durationDays,
    totalInterest: Number(contract.totalInterest.toFixed(2)),
    totalRepayable: Number(contract.totalRepayable.toFixed(2)),
    additionalTerms: contract.additionalTerms || '',
    version: contract.version,
  });
  return sha256Hex(canonical);
}

export function calculateStampDuty(principalAmount: number): number {
  if (!Number.isFinite(principalAmount) || principalAmount <= 0) return 0;
  // ประมวลรัษฎากร บัญชีอัตราอากรแสตมป์ ตราสารกู้ยืมเงิน: 1 บาท ต่อทุก 2,000 บาท หรือเศษของ 2,000 บาท (สูงสุด 10,000 บาท)
  const duty = Math.ceil(principalAmount / 2000) * 1;
  return Math.min(duty, 10000);
}

export function diffDaysBetween(startIso: string, endIso: string): number {
  const start = new Date(`${startIso}T00:00:00Z`);
  const end = new Date(`${endIso}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0;
  return Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
}

export function addMonthsIso(startIso: string, monthsToAdd: number): string {
  const d = new Date(`${startIso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return startIso;
  const day = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + monthsToAdd);
  if (d.getUTCDate() !== day) {
    d.setUTCDate(0);
  }
  return d.toISOString().slice(0, 10);
}

export function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export interface CalculateLoanInput {
  principalAmount: number;
  annualInterestRate: number;
  repaymentStartDate: string;
  maturityDate: string;
  disbursementDate: string;
  repaymentType: RepaymentType;
  monthlyInstallmentCount: number;
  customInstallments: CustomInstallmentDraft[];
  hasHiddenFeeAttempt?: boolean;
  hasCompoundingAttempt?: boolean;
  activeLenderContractsCount?: number;
}

export function calculateLoanSchedule(input: CalculateLoanInput): LoanCalculationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const principal = round2(Number(input.principalAmount) || 0);
  const rate = round2(Number(input.annualInterestRate) || 0);
  const stampDuty = calculateStampDuty(principal);

  if (principal <= 0) {
    errors.push('จำนวนเงินต้นต้องมากกว่า 0 บาท');
  }
  if (principal > 100000000) {
    errors.push('จำนวนเงินกู้ส่วนบุคคลเกินขอบเขตที่ระบบรองรับ (100,000,000 บาท)');
  }
  if (rate < 0) {
    errors.push('อัตราดอกเบี้ยต้องไม่ติดลบ');
  }
  if (rate > 15) {
    errors.push(
      'อัตราดอกเบี้ยเกินอัตราสูงสุดตามกฎหมายไทย (ป.พ.พ. มาตรา 654 และ พ.ร.บ.ห้ามเรียกดอกเบี้ยเกินอัตรา พ.ศ. 2560 กำหนดไม่เกินร้อยละ 15 ต่อปี)'
    );
  }
  if (input.hasCompoundingAttempt) {
    errors.push('ไม่อนุญาตให้คิดดอกเบี้ยทบต้นโดยอัตโนมัติ (ขัดต่อหลักเกณฑ์ ป.พ.พ. มาตรา 655)');
  }
  if (input.hasHiddenFeeAttempt) {
    errors.push('ห้ามกำหนดค่าธรรมเนียมแฝงเพื่อหลีกเลี่ยงเพดานดอกเบี้ยตามกฎหมาย');
  }

  const durationDays = diffDaysBetween(input.disbursementDate, input.maturityDate);
  if (durationDays <= 0) {
    errors.push('วันครบกำหนดชำระต้องอยู่หลังวันที่ส่งมอบเงินอย่างน้อย 1 วัน');
  }

  if (principal > 2000) {
    warnings.push(
      'กู้ยืมเกิน 2,000 บาท: ต้องมีหลักฐานเป็นหนังสือลงลายมือชื่อผู้กู้ตาม ป.พ.พ. มาตรา 653 จึงจะฟ้องร้องบังคับคดีได้'
    );
  }

  if ((input.activeLenderContractsCount || 0) >= 5) {
    warnings.push(
      'ตรวจพบจำนวนสัญญาที่กำลังดำเนินการหลายรายการ: โปรดตรวจสอบว่าการให้กู้ยืมนี้เป็นการให้กู้ยืมส่วนบุคคลเป็นครั้งคราว ไม่ใช่การประกอบธุรกิจสินเชื่อที่ต้องขออนุญาตตามกฎหมาย'
    );
  }

  const schedule: LoanCalculationResult['schedule'] = [];
  let totalInterest = 0;
  let fixedMonthlyInstallment: number | undefined;
  let formulaDescription = '';

  if (input.repaymentType === 'lump_sum') {
    const safeDays = Math.max(durationDays, 1);
    totalInterest = round2(principal * (rate / 100) * (safeDays / 365));
    const totalDue = round2(principal + totalInterest);
    schedule.push({
      installmentNumber: 1,
      dueDate: input.maturityDate,
      principalDue: principal,
      interestDue: totalInterest,
      totalDue,
      remainingPrincipalAfter: 0,
    });
    formulaDescription = `ดอกเบี้ยแบบธรรมดา (Simple Interest) = เงินต้น ${principal.toLocaleString('th-TH', { minimumFractionDigits: 2 })} × อัตราดอกเบี้ย ${rate}% × (${safeDays} / 365 วัน) = ${totalInterest.toLocaleString('th-TH', { minimumFractionDigits: 2 })} บาท (ปิดบัญชีก่อนกำหนดคิดแบบลดต้นลดดอก ไม่มีค่าปรับ)`;
  } else if (input.repaymentType === 'monthly') {
    const months = Math.max(1, Math.min(360, Math.floor(input.monthlyInstallmentCount || 1)));
    const monthlyRate = rate / 100 / 12;

    if (principal <= 0) {
      fixedMonthlyInstallment = 0;
    } else if (monthlyRate === 0) {
      fixedMonthlyInstallment = round2(principal / months);
    } else {
      const factor = Math.pow(1 + monthlyRate, months);
      fixedMonthlyInstallment = round2((principal * monthlyRate * factor) / (factor - 1));
    }

    let remaining = principal;

    for (let i = 1; i <= months; i++) {
      const isLast = i === months;
      // ดอกเบี้ยลดต้นลดดอกแบบธรรมดาไม่ทบต้น (เงินต้นคงเหลือ × อัตราต่อปี ÷ 12)
      const iDue = round2(remaining * monthlyRate);
      const pDue = isLast
        ? round2(remaining)
        : Math.min(remaining, round2(Math.max(0, (fixedMonthlyInstallment || 0) - iDue)));
      const rowTotal = round2(pDue + iDue);
      remaining = round2(Math.max(0, remaining - pDue));
      totalInterest = round2(totalInterest + iDue);
      const dueDate = addMonthsIso(input.repaymentStartDate, i - 1);
      schedule.push({
        installmentNumber: i,
        dueDate,
        principalDue: pDue,
        interestDue: iDue,
        totalDue: rowTotal,
        remainingPrincipalAfter: remaining,
      });
    }
    formulaDescription = `ค่างวดคงที่รายเดือน (ลดต้นลดดอก ไม่ทบต้น) จำนวน ${months} งวด: ค่างวดปกติงวดละ ${(fixedMonthlyInstallment || 0).toLocaleString('th-TH', { minimumFractionDigits: 2 })} บาท (งวดสุดท้ายปรับยอดตามเงินต้นคงเหลือจริง) และหากปิดบัญชีก่อนกำหนดจะคิดเฉพาะเงินต้นคงเหลือ + ดอกเบี้ยตามวันใช้งานจริงแบบลดต้นลดดอก`;
  } else {
    const drafts = input.customInstallments || [];
    if (drafts.length === 0) {
      errors.push('กรุณาเพิ่มรายการงวดชำระอย่างน้อย 1 งวด');
    } else {
      let sumPrincipal = 0;
      let prevDate = input.disbursementDate;
      let remaining = principal;

      for (let i = 0; i < drafts.length; i++) {
        const item = drafts[i];
        const pDue = round2(Number(item.principalDue) || 0);
        if (pDue <= 0) {
          errors.push(`งวดที่ ${i + 1}: จำนวนเงินต้นต้องมากกว่า 0 บาท`);
        }
        const periodDays = diffDaysBetween(prevDate, item.dueDate);
        if (periodDays <= 0) {
          errors.push(`งวดที่ ${i + 1}: วันครบกำหนดต้องเรียงลำดับถัดจากงวดก่อนหน้า`);
        }
        const safePeriodDays = Math.max(periodDays, 0);
        const iDue = round2(remaining * (rate / 100) * (safePeriodDays / 365));
        remaining = round2(Math.max(0, remaining - pDue));
        sumPrincipal = round2(sumPrincipal + pDue);
        totalInterest = round2(totalInterest + iDue);
        prevDate = item.dueDate;

        schedule.push({
          installmentNumber: i + 1,
          dueDate: item.dueDate,
          principalDue: pDue,
          interestDue: iDue,
          totalDue: round2(pDue + iDue),
          remainingPrincipalAfter: remaining,
        });
      }

      if (Math.abs(sumPrincipal - principal) > 0.05) {
        errors.push(
          `ผลรวมเงินต้นทุกงวด (${sumPrincipal.toLocaleString('th-TH', { minimumFractionDigits: 2 })} บาท) ต้องเท่ากับจำนวนเงินกู้ทั้งหมด (${principal.toLocaleString('th-TH', { minimumFractionDigits: 2 })} บาท)`
        );
      }
      formulaDescription = `ชำระคืนตามงวดที่ตกลงกัน (${drafts.length} งวด): คำนวณดอกเบี้ยแบบธรรมดาไม่ทบต้นจากเงินต้นคงเหลือ × ${rate}% × (จำนวนวันในแต่ละงวด ÷ 365)`;
    }
  }

  return {
    principalAmount: principal,
    principalThaiText: numberToThaiBahtText(principal),
    annualInterestRate: rate,
    durationDays: Math.max(durationDays, 0),
    totalInterest: round2(totalInterest),
    totalRepayable: round2(principal + totalInterest),
    fixedMonthlyInstallment,
    stampDutyAmount: stampDuty,
    formulaDescription,
    legalPassed: errors.length === 0,
    legalErrors: errors,
    legalWarnings: warnings,
    schedule,
  };
}

export const COLLECTION_FEE_1_INSTALLMENT = 50;
export const COLLECTION_FEE_2_PLUS_INSTALLMENTS = 100;
export const FIELD_VISIT_COLLECTION_FEE = 400;
export const OVERDUE_ALERT_THRESHOLD_DAYS = 7;

export const CONTRACT_COLLECTION_FEE_TEXT =
  'ค่าติดตามทวงถามหนี้ (คิดตามจริงและเป็นธรรม): หากผู้กู้ผิดนัดค้างชำระ 1 งวด คิดค่าติดตามทวงถาม 50.00 บาท; หากค้างชำระตั้งแต่ 2 งวดขึ้นไป คิดค่าติดตามทวงถาม 100.00 บาท; และหากผู้ให้กู้หรือผู้แทนมีความจำเป็นต้องลงพื้นที่ติดตามทวงถาม ณ ภูมิลำเนาหรือสถานที่ทำงานของผู้กู้ จะมีค่าเดินทางและค่าลงพื้นที่ติดตามทวงถามครั้งละ 400.00 บาท';

export const CONTRACT_DEFAULT_LEGAL_CLAUSE_TEXT =
  'หากผู้กู้ผิดนัดไม่ชำระเงินงวดใดงวดหนึ่ง หรือผิดนัดชำระหนี้เกินกว่า 2 เดือน หรือตั้งแต่ 2 งวดติดต่อกันขึ้นไป ผู้ให้กู้ถือว่าผู้กู้มีเจตนาผิดนัดชำระหนี้โดยจงใจ ให้ถือว่าหนี้เงินต้นพร้อมดอกเบี้ยที่คำนวณถึงวันผิดนัดและค่าติดตามทวงถามทั้งหมดถึงกำหนดชำระคืนโดยพลัน (Acceleration Clause) และผู้ให้กู้มีสิทธิบอกเลิกสัญญา แจ้งความร้องทุกข์ดำเนินคดี ฟ้องร้องบังคับคดีต่อศาล รวมถึงขอหมายบังคับคดียึดทรัพย์สินหรืออายัดสิทธิเรียกร้องของผู้กู้เพื่อชำระหนี้ได้ตามกฎหมาย (อ้างอิง: ประมวลกฎหมายแพ่งและพาณิชย์ มาตรา 204, 213–215, 224 และ 653–655, ประมวลกฎหมายวิธีพิจารณาความแพ่ง มาตรา 271 และมาตรา 274, พ.ร.บ.การทวงถามหนี้ พ.ศ. 2558 และประมวลกฎหมายอาญา มาตรา 341 กรณีมีพฤติการณ์ทุจริตหลอกลวงเข้าข่ายฉ้อโกง)';

export interface ContractCollectionFeeSummary {
  overdueInstallmentCount: number;
  baseCollectionFee: number;
  fieldVisitCount: number;
  fieldVisitFee: number;
  totalCollectionFee: number;
  maxOverdueDays: number;
  overdueOver7DaysCount: number;
  isIntentionalDefault: boolean;
  feeBreakdownLabel: string;
}

export function getOverdueDays(
  dueDate?: string,
  todayIso = new Date().toISOString().slice(0, 10)
): number {
  if (!dueDate) return 0;
  const days = diffDaysBetween(dueDate, todayIso);
  return Math.max(0, days);
}

export function calculateContractCollectionFees(
  contract: Pick<LoanContract, 'status' | 'fieldVisitCount'>,
  installments: Array<Pick<LoanInstallment, 'status' | 'dueDate'>>,
  todayIso = new Date().toISOString().slice(0, 10)
): ContractCollectionFeeSummary {
  const fieldVisitCount = Math.max(0, Math.floor(Number(contract.fieldVisitCount) || 0));
  const fieldVisitFee = round2(fieldVisitCount * FIELD_VISIT_COLLECTION_FEE);

  if (contract.status !== 'active') {
    return {
      overdueInstallmentCount: 0,
      baseCollectionFee: 0,
      fieldVisitCount,
      fieldVisitFee,
      totalCollectionFee: contract.status === 'cancelled' ? 0 : fieldVisitFee,
      maxOverdueDays: 0,
      overdueOver7DaysCount: 0,
      isIntentionalDefault: false,
      feeBreakdownLabel:
        fieldVisitCount > 0 && contract.status !== 'cancelled'
          ? `ค่าลงพื้นที่ติดตาม ${fieldVisitCount} ครั้ง (${formatCurrencyTHB(fieldVisitFee)} บาท)`
          : 'ไม่มีค่าติดตามทวงถามค้างชำระ',
    };
  }

  let overdueInstallmentCount = 0;
  let maxOverdueDays = 0;
  let overdueOver7DaysCount = 0;

  for (const inst of installments) {
    if (isInstallmentOverdue(inst, todayIso)) {
      overdueInstallmentCount += 1;
      const days = getOverdueDays(inst.dueDate, todayIso);
      if (days > maxOverdueDays) maxOverdueDays = days;
      if (days > OVERDUE_ALERT_THRESHOLD_DAYS) {
        overdueOver7DaysCount += 1;
      }
    }
  }

  let baseCollectionFee = 0;
  if (overdueInstallmentCount === 1) {
    baseCollectionFee = COLLECTION_FEE_1_INSTALLMENT;
  } else if (overdueInstallmentCount >= 2) {
    baseCollectionFee = COLLECTION_FEE_2_PLUS_INSTALLMENTS;
  }

  const totalCollectionFee = round2(baseCollectionFee + fieldVisitFee);
  const isIntentionalDefault = overdueInstallmentCount >= 2 || maxOverdueDays > 60;

  const parts: string[] = [];
  if (overdueInstallmentCount === 1) {
    parts.push(`ค้างชำระ 1 งวด (${COLLECTION_FEE_1_INSTALLMENT} บาท)`);
  } else if (overdueInstallmentCount >= 2) {
    parts.push(`ค้างชำระ ${overdueInstallmentCount} งวด (${COLLECTION_FEE_2_PLUS_INSTALLMENTS} บาท)`);
  }
  if (fieldVisitCount > 0) {
    parts.push(`ลงพื้นที่ ${fieldVisitCount} ครั้ง (${formatCurrencyTHB(fieldVisitFee)} บาท)`);
  }

  return {
    overdueInstallmentCount,
    baseCollectionFee,
    fieldVisitCount,
    fieldVisitFee,
    totalCollectionFee,
    maxOverdueDays,
    overdueOver7DaysCount,
    isIntentionalDefault,
    feeBreakdownLabel: parts.length > 0 ? parts.join(' + ') : 'ไม่มีค่าติดตามทวงถามค้างชำระ',
  };
}

export interface OverdueAlertCandidate {
  contract: LoanContract;
  installment: LoanInstallment;
  overdueDays: number;
}

export function findOverdueOver7DaysInstallments(
  contracts: LoanContract[],
  installmentsMap: Record<string, LoanInstallment[]>,
  todayIso = new Date().toISOString().slice(0, 10)
): OverdueAlertCandidate[] {
  const results: OverdueAlertCandidate[] = [];
  for (const contract of contracts) {
    if (contract.status !== 'active') continue;
    const insts = installmentsMap[contract.id] || [];
    for (const installment of insts) {
      if (!isInstallmentOverdue(installment, todayIso)) continue;
      const overdueDays = getOverdueDays(installment.dueDate, todayIso);
      if (overdueDays > OVERDUE_ALERT_THRESHOLD_DAYS) {
        results.push({ contract, installment, overdueDays });
      }
    }
  }
  return results;
}

export interface EarlyPayoffSummary {
  remainingPrincipal: number;
  interestStartDate: string;
  payoffDate: string;
  elapsedDays: number;
  accruedInterest: number;
  collectionFee: number;
  earlyPayoffTotal: number;
  scheduledRemainingTotal: number;
  interestSaved: number;
}

export function calculateEarlyPayoff(params: {
  contract: Pick<
    LoanContract,
    | 'principalAmount'
    | 'verifiedPaidPrincipal'
    | 'verifiedPaidTotal'
    | 'annualInterestRate'
    | 'disbursementDate'
    | 'totalRepayable'
    | 'status'
    | 'fieldVisitCount'
  >;
  installments: Array<Pick<LoanInstallment, 'installmentNumber' | 'dueDate' | 'status'>>;
  payoffDate: string;
}): EarlyPayoffSummary {
  const remainingPrincipal = round2(
    Math.max(0, (params.contract.principalAmount || 0) - (params.contract.verifiedPaidPrincipal || 0))
  );

  const paidDueDates = params.installments
    .filter((i) => i.status === 'paid' && i.dueDate)
    .sort((a, b) => a.installmentNumber - b.installmentNumber)
    .map((i) => i.dueDate);

  const interestStartDate =
    paidDueDates.length > 0
      ? paidDueDates[paidDueDates.length - 1]
      : params.contract.disbursementDate;

  const elapsedDays = Math.max(0, diffDaysBetween(interestStartDate, params.payoffDate));
  const rate = Math.max(0, params.contract.annualInterestRate || 0);
  const accruedInterest =
    remainingPrincipal > 0
      ? round2(remainingPrincipal * (rate / 100) * (elapsedDays / 365))
      : 0;
  const feeSummary = calculateContractCollectionFees(
    {
      status: params.contract.status || 'active',
      fieldVisitCount: params.contract.fieldVisitCount || 0,
    },
    params.installments,
    params.payoffDate
  );
  const collectionFee = feeSummary.totalCollectionFee;
  const earlyPayoffTotal = round2(remainingPrincipal + accruedInterest + collectionFee);
  const scheduledRemainingTotal = round2(
    Math.max(0, (params.contract.totalRepayable || 0) - (params.contract.verifiedPaidTotal || 0)) +
      collectionFee
  );
  const interestSaved = round2(Math.max(0, scheduledRemainingTotal - earlyPayoffTotal));

  return {
    remainingPrincipal,
    interestStartDate,
    payoffDate: params.payoffDate,
    elapsedDays,
    accruedInterest,
    collectionFee,
    earlyPayoffTotal,
    scheduledRemainingTotal,
    interestSaved,
  };
}

export function formatCurrencyTHB(amount: number): string {
  return (Number(amount) || 0).toLocaleString('th-TH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

const THAI_MONTHS_SHORT = [
  'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
  'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.',
];

export function formatThaiDate(isoDate?: string): string {
  if (!isoDate) return '-';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!match) return isoDate;
  const yearBe = parseInt(match[1], 10) + 543;
  const monthIdx = parseInt(match[2], 10) - 1;
  const day = parseInt(match[3], 10);
  return `${day} ${THAI_MONTHS_SHORT[monthIdx] || match[2]} ${yearBe}`;
}

export function getCurrentTimeHHMM(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

export function formatThaiDateTime(isoDate?: string, timeHHMM?: string): string {
  const dateStr = formatThaiDate(isoDate);
  if (!timeHHMM || !/^\d{2}:\d{2}$/.test(timeHHMM.trim())) {
    return dateStr;
  }
  return `${dateStr} เวลา ${timeHHMM.trim()} น.`;
}

export function formatThaiTimestamp(isoTimestamp?: string, includeSeconds = true): string {
  const raw = (isoTimestamp || '').trim();
  if (!raw) return '-';
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return formatThaiDate(raw);
  }
  const parsedMs = Date.parse(raw);
  if (Number.isNaN(parsedMs)) {
    return raw;
  }
  // Convert to Thailand local time (UTC+7 / Asia/Bangkok) consistently across environments
  const bangkok = new Date(parsedMs + 7 * 60 * 60 * 1000);
  const yearBe = bangkok.getUTCFullYear() + 543;
  const monthLabel =
    THAI_MONTHS_SHORT[bangkok.getUTCMonth()] ||
    String(bangkok.getUTCMonth() + 1).padStart(2, '0');
  const day = bangkok.getUTCDate();
  const hh = String(bangkok.getUTCHours()).padStart(2, '0');
  const mm = String(bangkok.getUTCMinutes()).padStart(2, '0');
  const ss = String(bangkok.getUTCSeconds()).padStart(2, '0');
  return includeSeconds
    ? `${day} ${monthLabel} ${yearBe} เวลา ${hh}:${mm}:${ss} น.`
    : `${day} ${monthLabel} ${yearBe} เวลา ${hh}:${mm} น.`;
}

export function canBorrowerSubmitLoanRequest(params: {
  borrowerUid: string;
  contracts: Array<{
    borrowerId?: string;
    status?: string;
    allowAdditionalLoanRequest?: boolean;
    additionalLoanAllowedAt?: string;
  }>;
  myLoanRequests: Array<{ createdAt?: unknown }>;
}): boolean {
  const { borrowerUid, contracts, myLoanRequests } = params;
  if (!myLoanRequests || myLoanRequests.length === 0) {
    return true;
  }

  let latestRequestMs = 0;
  for (const req of myLoanRequests) {
    const raw = typeof req.createdAt === 'string' ? req.createdAt : '';
    const ms = raw ? Date.parse(raw) : 0;
    if (!Number.isNaN(ms) && ms > latestRequestMs) {
      latestRequestMs = ms;
    }
  }

  for (const c of contracts) {
    if (c.borrowerId !== borrowerUid) continue;
    if (!c.allowAdditionalLoanRequest) continue;
    const allowedAt = c.additionalLoanAllowedAt || '';
    if (!allowedAt) return true;
    const allowedMs = Date.parse(allowedAt);
    if (Number.isNaN(allowedMs) || allowedMs > latestRequestMs) {
      return true;
    }
  }

  return false;
}

export function generateContractNumber(): string {
  const now = new Date();
  const ym = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars[bytes[i] % chars.length];
  }
  return `LN-${ym}-${suffix}`;
}

export function generateRequestNumber(): string {
  const now = new Date();
  const ym = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars[bytes[i] % chars.length];
  }
  return `REQ-${ym}-${suffix}`;
}

export function generateRandomToken(length = 28): string {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

export function generateSixDigitPin(): string {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  return String(bytes[0] % 1000000).padStart(6, '0');
}

export const DISBURSEMENT_METHOD_LABELS: Record<string, string> = {
  bank_transfer: 'โอนเงินผ่านบัญชีธนาคาร',
  promptpay: 'โอนเงินผ่านพร้อมเพย์ (PromptPay)',
  cash: 'ส่งมอบเงินสดพร้อมหลักฐานรับเงิน',
  cheque: 'สั่งจ่ายเช็คธนาคาร',
};

export const REPAYMENT_TYPE_LABELS: Record<string, string> = {
  lump_sum: 'ชำระคืนเงินต้นพร้อมดอกเบี้ยครั้งเดียว',
  monthly: 'ผ่อนชำระเป็นรายเดือน (ค่างวดคงที่ / ปิดก่อนกำหนดลดต้นลดดอก)',
  custom: 'ชำระคืนตามงวดที่ตกลงกัน',
};

export const CONTRACT_STATUS_LABELS: Record<string, string> = {
  draft: 'ฉบับร่าง',
  pending_borrower: 'รอผู้กู้ยืนยันและลงนาม',
  pending_lender: 'รอผู้ให้กู้ลงนามล็อกสัญญา',
  active: 'มีผลบังคับใช้ / อยู่ระหว่างชำระ',
  completed: 'ชำระครบถ้วนแล้ว',
  cancelled: 'ยกเลิกแล้ว',
};

export const LOAN_REQUEST_STATUS_LABELS: Record<string, string> = {
  pending_review: 'รอผู้ให้กู้พิจารณา',
  approved: 'อนุมัติแล้ว — รอลงนามสัญญา',
  rejected: 'ไม่ผ่านการอนุมัติ',
  cancelled: 'ยกเลิกคำขอแล้ว',
};

export const DISBURSEMENT_TRANSFER_LABELS: Record<string, string> = {
  not_ready: 'รอลงนามสัญญาให้ครบถ้วน',
  awaiting_transfer: 'ลงนามแล้ว — รอผู้ให้กู้โอนเงิน',
  transferred: 'ผู้ให้กู้โอนเงินเรียบร้อยแล้ว',
};

export const INSTALLMENT_STATUS_LABELS: Record<string, string> = {
  unpaid: 'ยังไม่ชำระ',
  pending_verification: 'รอผู้ให้กู้ตรวจสอบ',
  paid: 'ชำระแล้ว (ยืนยันแล้ว)',
  partial: 'ชำระบางส่วน',
  overdue: 'เกินกำหนดชำระ',
};

export const PAYMENT_STATUS_LABELS: Record<string, string> = {
  pending_verification: 'รอตรวจสอบสลิป',
  approved: 'ยืนยันรับชำระแล้ว',
  rejected: 'ปฏิเสธหลักฐาน',
};

export const DETAILED_CONTRACT_STATUS_LABELS: Record<DetailedContractStatus, string> = {
  draft: 'ฉบับร่าง',
  pending_borrower: 'รอผู้กู้ลงนาม',
  pending_lender: 'รอผู้ให้กู้ลงนาม',
  signed_ready: 'ลงนามครบแล้ว',
  repaying: 'กำลังชำระ',
  completed: 'ชำระครบแล้ว',
  cancelled: 'ยกเลิก',
};

export function getDetailedContractStatus(
  contract: Pick<LoanContract, 'status' | 'verifiedPaidTotal' | 'disbursementStatus'>
): DetailedContractStatus {
  if (contract.status === 'draft') return 'draft';
  if (contract.status === 'pending_borrower') return 'pending_borrower';
  if (contract.status === 'pending_lender') return 'pending_lender';
  if (contract.status === 'completed') return 'completed';
  if (contract.status === 'cancelled') return 'cancelled';
  const hasStartedRepayment =
    (Number(contract.verifiedPaidTotal) || 0) > 0 ||
    contract.disbursementStatus === 'transferred';
  return hasStartedRepayment ? 'repaying' : 'signed_ready';
}

export interface InstallmentWithRemaining extends LoanInstallment {
  remainingPrincipalAfter: number;
}

export function computeInstallmentsWithRemainingPrincipal(
  principalAmount: number,
  installments: LoanInstallment[]
): InstallmentWithRemaining[] {
  const sorted = [...installments].sort((a, b) => a.installmentNumber - b.installmentNumber);
  let remaining = round2(Math.max(0, Number(principalAmount) || 0));
  return sorted.map((inst) => {
    remaining = round2(Math.max(0, remaining - (Number(inst.principalDue) || 0)));
    return {
      ...inst,
      remainingPrincipalAfter: remaining,
    };
  });
}

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

export function validateImageUploadFile(
  file: File,
  maxBytes = 10 * 1024 * 1024
): { valid: boolean; error?: string } {
  const mime = (file.type || '').toLowerCase().trim();
  if (!ALLOWED_IMAGE_MIME_TYPES.has(mime)) {
    return {
      valid: false,
      error: 'รองรับเฉพาะไฟล์รูปภาพ JPEG, PNG หรือ WebP เท่านั้น',
    };
  }
  if (file.size <= 0 || file.size > maxBytes) {
    return {
      valid: false,
      error: `ขนาดไฟล์รูปภาพต้องไม่เกิน ${Math.round(maxBytes / (1024 * 1024))} MB`,
    };
  }
  return { valid: true };
}

export function validateImageDataUrl(
  dataUrl: string,
  maxChars = 480000
): { valid: boolean; error?: string } {
  const trimmed = (dataUrl || '').trim();
  if (!trimmed) {
    return { valid: false, error: 'ไม่พบข้อมูลรูปภาพหลักฐาน' };
  }
  const match = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.exec(trimmed);
  if (!match) {
    return { valid: false, error: 'รูปแบบข้อมูลรูปภาพไม่ถูกต้องหรือไม่ได้รับอนุญาต' };
  }
  if (trimmed.length > maxChars) {
    return { valid: false, error: 'ขนาดรูปภาพหลังบีบอัดเกินขีดจำกัดที่กำหนด' };
  }
  return { valid: true };
}

export function validateRejectionReason(reason: string): { valid: boolean; error?: string } {
  const trimmed = (reason || '').trim();
  if (trimmed.length < 3) {
    return {
      valid: false,
      error: 'กรุณาระบุเหตุผลการปฏิเสธหลักฐานการชำระเงินอย่างน้อย 3 ตัวอักษร',
    };
  }
  return { valid: true };
}

export function generateBorrowerCode(uid: string): string {
  const clean = (uid || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const short = clean.slice(0, 6).padEnd(6, '0');
  return `BRW-${short}`;
}

export function isInstallmentOverdue(
  inst: Pick<LoanInstallment, 'status' | 'dueDate'>,
  todayIso = new Date().toISOString().slice(0, 10)
): boolean {
  if (inst.status === 'paid' || inst.status === 'pending_verification') return false;
  if (inst.status === 'overdue') return true;
  if ((inst.status === 'unpaid' || inst.status === 'partial') && inst.dueDate) {
    return inst.dueDate < todayIso;
  }
  return false;
}

export function isInstallmentNearDue(
  inst: Pick<LoanInstallment, 'status' | 'dueDate'>,
  withinDays = 7,
  todayIso = new Date().toISOString().slice(0, 10)
): boolean {
  if (inst.status === 'paid' || inst.status === 'pending_verification') return false;
  if (!inst.dueDate) return false;
  const days = diffDaysBetween(todayIso, inst.dueDate);
  return days >= 0 && days <= withinDays;
}

export interface FinancialPortfolioSummary {
  totalContracts: number;
  activeContractsCount: number;
  awaitingSignatureCount: number;
  completedContractsCount: number;
  cancelledContractsCount: number;
  disbursedPrincipalTotal: number;
  activeRemainingPrincipal: number;
  scheduledInterestTotal: number;
  verifiedPaidPrincipal: number;
  verifiedPaidInterest: number;
  verifiedPaidTotal: number;
  totalStampDuty: number;
  overdueInstallmentsCount: number;
  overdueOver7DaysCount: number;
  totalCollectionFees: number;
  overduePrincipalExposure: number;
  nearDueInstallmentsCount: number;
  pendingReviewPaymentsCount: number;
  pendingReviewAmount: number;
}

export function computeFinancialPortfolioSummary(
  contracts: LoanContract[],
  installmentsMap: Record<string, LoanInstallment[]>,
  paymentsMap: Record<string, LoanPayment[]>,
  todayIso = new Date().toISOString().slice(0, 10)
): FinancialPortfolioSummary {
  let activeContractsCount = 0;
  let awaitingSignatureCount = 0;
  let completedContractsCount = 0;
  let cancelledContractsCount = 0;
  let disbursedPrincipalTotal = 0;
  let activeRemainingPrincipal = 0;
  let scheduledInterestTotal = 0;
  let verifiedPaidPrincipal = 0;
  let verifiedPaidInterest = 0;
  let verifiedPaidTotal = 0;
  let totalStampDuty = 0;
  let overdueInstallmentsCount = 0;
  let overdueOver7DaysCount = 0;
  let totalCollectionFees = 0;
  let overduePrincipalExposure = 0;
  let nearDueInstallmentsCount = 0;
  let pendingReviewPaymentsCount = 0;
  let pendingReviewAmount = 0;

  for (const c of contracts) {
    if (c.status === 'draft') continue;
    if (c.status === 'cancelled') {
      cancelledContractsCount += 1;
      continue;
    }

    if (c.status === 'pending_borrower' || c.status === 'pending_lender') {
      awaitingSignatureCount += 1;
    } else if (c.status === 'active') {
      activeContractsCount += 1;
    } else if (c.status === 'completed') {
      completedContractsCount += 1;
    }

    if (c.status === 'active' || c.status === 'completed') {
      const principal = Number(c.principalAmount) || 0;
      const paidP = Number(c.verifiedPaidPrincipal) || 0;
      const paidI = Number(c.verifiedPaidInterest) || 0;
      const paidT = Number(c.verifiedPaidTotal) || 0;

      disbursedPrincipalTotal = round2(disbursedPrincipalTotal + principal);
      scheduledInterestTotal = round2(scheduledInterestTotal + (Number(c.totalInterest) || 0));
      verifiedPaidPrincipal = round2(verifiedPaidPrincipal + paidP);
      verifiedPaidInterest = round2(verifiedPaidInterest + paidI);
      verifiedPaidTotal = round2(verifiedPaidTotal + paidT);
      totalStampDuty = round2(totalStampDuty + (Number(c.stampDutyAmount) || 0));

      if (c.status === 'active') {
        activeRemainingPrincipal = round2(
          activeRemainingPrincipal + Math.max(0, principal - paidP)
        );
      }
    }

    const insts = installmentsMap[c.id] || [];
    if (c.status === 'active') {
      const feeSummary = calculateContractCollectionFees(c, insts, todayIso);
      totalCollectionFees = round2(totalCollectionFees + feeSummary.totalCollectionFee);
      overdueOver7DaysCount += feeSummary.overdueOver7DaysCount;

      for (const inst of insts) {
        if (isInstallmentOverdue(inst, todayIso)) {
          overdueInstallmentsCount += 1;
          overduePrincipalExposure = round2(
            overduePrincipalExposure + Math.max(0, (Number(inst.totalDue) || 0) - (Number(inst.paidAmount) || 0))
          );
        } else if (isInstallmentNearDue(inst, 7, todayIso)) {
          nearDueInstallmentsCount += 1;
        }
      }
    }

    const pays = paymentsMap[c.id] || [];
    for (const p of pays) {
      if (p.status === 'pending_verification') {
        pendingReviewPaymentsCount += 1;
        pendingReviewAmount = round2(pendingReviewAmount + (Number(p.amount) || 0));
      }
    }
  }

  return {
    totalContracts: contracts.filter((c) => c.status !== 'draft').length,
    activeContractsCount,
    awaitingSignatureCount,
    completedContractsCount,
    cancelledContractsCount,
    disbursedPrincipalTotal,
    activeRemainingPrincipal,
    scheduledInterestTotal,
    verifiedPaidPrincipal,
    verifiedPaidInterest,
    verifiedPaidTotal,
    totalStampDuty,
    overdueInstallmentsCount,
    overdueOver7DaysCount,
    totalCollectionFees,
    overduePrincipalExposure,
    nearDueInstallmentsCount,
    pendingReviewPaymentsCount,
    pendingReviewAmount,
  };
}
