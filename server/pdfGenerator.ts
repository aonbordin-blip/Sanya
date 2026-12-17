import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const FONT_REGULAR = path.resolve(__dirname, 'fonts', 'Sarabun-Regular.ttf');
const FONT_BOLD = path.resolve(__dirname, 'fonts', 'Sarabun-Bold.ttf');

const COLOR_NAVY = '#0F2547';
const COLOR_GOLD = '#D4AF37';
const COLOR_INK = '#1E293B';
const COLOR_MUTED = '#475569';
const COLOR_SUBTLE = '#64748B';
const COLOR_BORDER = '#CBD5E1';
const COLOR_ROW_BORDER = '#E2E8F0';
const COLOR_SURFACE = '#F8FAFC';
const COLOR_HEADER_TINY = '#F1F5F9';

const DISBURSEMENT_TH: Record<string, string> = {
  bank_transfer: 'โอนเงินผ่านบัญชีธนาคาร',
  promptpay: 'โอนเงินผ่านพร้อมเพย์ (PromptPay)',
  cash: 'ส่งมอบเงินสดพร้อมหลักฐานรับเงิน',
  cheque: 'สั่งจ่ายเช็คธนาคาร',
};

const REPAYMENT_TH: Record<string, string> = {
  lump_sum: 'ชำระคืนเงินต้นพร้อมดอกเบี้ยครั้งเดียวเมื่อครบกำหนด',
  monthly: 'ผ่อนชำระเป็นรายเดือนแบบค่างวดคงที่ (ปิดบัญชีก่อนกำหนดคิดแบบลดต้นลดดอก ไม่ทบต้น)',
  custom: 'ชำระคืนตามงวดที่ตกลงกัน',
};

const PAYMENT_METHOD_TH: Record<string, string> = {
  promptpay: 'พร้อมเพย์ (PromptPay)',
  bank_transfer: 'โอนเงินผ่านบัญชีธนาคาร',
  cash: 'เงินสด',
  other: 'ช่องทางอื่น',
};

export function formatBaht(n: number): string {
  return (Number(n) || 0).toLocaleString('th-TH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatThaiDateShort(iso?: string): string {
  if (!iso) return '-';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  const months = [
    'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
    'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
  ];
  const year = parseInt(m[1], 10) + 543;
  const month = months[parseInt(m[2], 10) - 1] || m[2];
  const day = parseInt(m[3], 10);
  return `${day} ${month} พ.ศ. ${year}`;
}

export function formatThaiTimestampPdf(isoTimestamp?: string, includeSeconds = true): string {
  const raw = String(isoTimestamp || '').trim();
  if (!raw) return '-';
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return formatThaiDateShort(raw);
  }
  const parsedMs = Date.parse(raw);
  if (Number.isNaN(parsedMs)) {
    return raw;
  }
  const bangkok = new Date(parsedMs + 7 * 60 * 60 * 1000);
  const monthsShort = [
    'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
    'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.',
  ];
  const yearBe = bangkok.getUTCFullYear() + 543;
  const month = monthsShort[bangkok.getUTCMonth()] || String(bangkok.getUTCMonth() + 1).padStart(2, '0');
  const day = bangkok.getUTCDate();
  const hh = String(bangkok.getUTCHours()).padStart(2, '0');
  const mm = String(bangkok.getUTCMinutes()).padStart(2, '0');
  const ss = String(bangkok.getUTCSeconds()).padStart(2, '0');
  return includeSeconds
    ? `${day} ${month} ${yearBe} เวลา ${hh}:${mm}:${ss} น.`
    : `${day} ${month} ${yearBe} เวลา ${hh}:${mm} น.`;
}

export function formatDisplayNationalId(party?: {
  nationalId?: string;
  nationalIdMasked?: string;
} | null): string {
  if (!party) return '-';
  const directDigits = String(party.nationalId || '').replace(/\D/g, '').slice(0, 13);
  if (directDigits.length === 13) {
    return `${directDigits[0]}-${directDigits.slice(1, 5)}-${directDigits.slice(5, 10)}-${directDigits.slice(10, 12)}-${directDigits[12]}`;
  }
  const maskedDigits = String(party.nationalIdMasked || '').replace(/\D/g, '').slice(0, 13);
  if (maskedDigits.length === 13) {
    return `${maskedDigits[0]}-${maskedDigits.slice(1, 5)}-${maskedDigits.slice(5, 10)}-${maskedDigits.slice(10, 12)}-${maskedDigits[12]}`;
  }
  const fallback = String(party.nationalId || party.nationalIdMasked || '').trim();
  return fallback || '-';
}

function formatThaiPdfAddress(raw?: unknown): string {
  const text = String(raw ?? '').trim();
  if (!text) return '-';
  return text.replace(/[ \t]+(\d{5})(?=\s|$)/g, '\u00A0$1');
}

function decodeDataUrlImage(dataUrl?: string): Buffer | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = /^data:image\/(png|jpeg|jpg);base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl.trim());
  if (!match) return null;
  try {
    return Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  } catch {
    return null;
  }
}

function registerThaiFonts(doc: PDFKit.PDFDocument): boolean {
  const hasSarabun = fs.existsSync(FONT_REGULAR) && fs.existsSync(FONT_BOLD);
  if (hasSarabun) {
    doc.registerFont('ThaiRegular', FONT_REGULAR);
    doc.registerFont('ThaiBold', FONT_BOLD);
    doc.font('ThaiRegular');
  }
  return hasSarabun;
}

function collectPdfBuffer(doc: PDFKit.PDFDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
}

function applyFootersToAllPages(
  doc: PDFKit.PDFDocument,
  hasSarabun: boolean,
  leftLabel: string
): void {
  const range = doc.bufferedPageRange();
  const totalPages = range.count;
  const leftMargin = 42;
  const pageWidth = doc.page.width - leftMargin * 2;

  for (let i = 0; i < totalPages; i++) {
    doc.switchToPage(range.start + i);
    const savedBottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;

    const lineY = doc.page.height - 46;
    doc
      .moveTo(leftMargin, lineY)
      .lineTo(leftMargin + pageWidth, lineY)
      .strokeColor(COLOR_BORDER)
      .lineWidth(0.6)
      .stroke();

    if (hasSarabun) doc.font('ThaiRegular');
    doc.fontSize(8).fillColor(COLOR_SUBTLE);
    doc.text(leftLabel, leftMargin, lineY + 8, {
      width: pageWidth - 95,
      align: 'left',
      lineBreak: false,
      ellipsis: true,
    });
    doc.text(`หน้า ${i + 1} / ${totalPages}`, leftMargin, lineY + 8, {
      width: pageWidth,
      align: 'right',
      lineBreak: false,
    });

    doc.page.margins.bottom = savedBottom;
  }
}

export interface ContractPdfInput {
  contract: Record<string, any>;
  installments: Array<Record<string, any>>;
  signatures: Array<Record<string, any>>;
  verifyUrl?: string;
}

export async function buildContractPdfBuffer(input: ContractPdfInput): Promise<Buffer> {
  const { contract, installments, signatures, verifyUrl } = input;
  const qrTarget =
    verifyUrl ||
    `${process.env.APP_URL || ''}/?verify=${encodeURIComponent(contract.contractNumber)}&hash=${encodeURIComponent(contract.documentHash || '')}`;

  const qrBuffer = await QRCode.toBuffer(qrTarget, {
    width: 160,
    margin: 1,
    color: { dark: COLOR_NAVY, light: '#FFFFFF' },
  });

  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 36, bottom: 54, left: 42, right: 42 },
    bufferPages: true,
    info: {
      Title: `สัญญากู้ยืมเงิน ${contract.contractNumber}`,
      Author: 'อุ่นใจ ให้ยืม',
      Subject: 'สัญญากู้ยืมเงินส่วนบุคคล',
    },
  });

  const bufferPromise = collectPdfBuffer(doc);
  const hasSarabun = registerThaiFonts(doc);

  const leftMargin = 42;
  const pageWidth = doc.page.width - leftMargin * 2;
  const usableBottom = doc.page.height - 58;

  const setFontBold = () => {
    if (hasSarabun) doc.font('ThaiBold');
  };
  const setFontRegular = () => {
    if (hasSarabun) doc.font('ThaiRegular');
  };
  const ensureSpace = (neededHeight: number) => {
    if (doc.y + neededHeight > usableBottom) {
      doc.addPage();
    }
  };

  // --- Institutional Navy & Gold Header Banner ---
  const bannerY = 34;
  const bannerH = 96;
  doc.roundedRect(leftMargin, bannerY, pageWidth, bannerH, 6).fill(COLOR_NAVY);
  doc.rect(leftMargin, bannerY + bannerH - 3, pageWidth, 3).fill(COLOR_GOLD);

  // Framed QR Block on the right
  const qrBoxSize = 74;
  const qrBoxX = leftMargin + pageWidth - qrBoxSize - 11;
  const qrBoxY = bannerY + 10;
  doc.roundedRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 4).fillAndStroke('#FFFFFF', COLOR_GOLD);
  doc.image(qrBuffer, qrBoxX + 9, qrBoxY + 4, { width: 56, height: 56 });
  setFontBold();
  doc.fontSize(6.5).fillColor(COLOR_NAVY).text('สแกนตรวจสอบสัญญา', qrBoxX + 2, qrBoxY + 61, {
    width: qrBoxSize - 4,
    align: 'center',
    lineBreak: false,
  });

  // Banner Left Title & Metadata
  const textAreaW = pageWidth - qrBoxSize - 34;
  setFontBold();
  doc.fontSize(7.5).fillColor(COLOR_GOLD).text('SANYATRUST · DIGITAL LOAN AGREEMENT', leftMargin + 14, bannerY + 11, {
    width: textAreaW,
    lineBreak: false,
  });
  doc.fontSize(17.5).fillColor('#FFFFFF').text('สัญญากู้ยืมเงินส่วนบุคคล', leftMargin + 14, bannerY + 25, {
    width: textAreaW,
  });

  setFontRegular();
  const statusLabel = contract.isLocked ? 'ล็อกเอกสารสมบูรณ์แล้ว' : 'ฉบับร่าง / อยู่ระหว่างดำเนินการ';
  doc.fontSize(9).fillColor('#E2E8F0').text(
    `เลขที่สัญญา: ${contract.contractNumber}   ·   เวอร์ชัน v${contract.version || 1}.0   ·   ${statusLabel}`,
    leftMargin + 14,
    bannerY + 54,
    { width: textAreaW }
  );

  const contractLocation = formatThaiPdfAddress(contract.contractLocation);
  const timeSuffix = contract.contractTime ? ` เวลา ${contract.contractTime} น.` : '';
  doc.fontSize(8.5).fillColor('#CBD5E1').text(
    `วันทำสัญญา: ${formatThaiDateShort(contract.contractDate)}${timeSuffix}   ·   สถานที่: ${contractLocation}`,
    leftMargin + 14,
    bannerY + 71,
    { width: textAreaW }
  );

  doc.y = bannerY + bannerH + 14;

  // --- Intro Paragraph ---
  setFontRegular();
  doc.fontSize(9.5).fillColor(COLOR_INK).text(
    `สัญญาฉบับนี้ทำขึ้น ณ ${contractLocation} เมื่อวันที่ ${formatThaiDateShort(contract.contractDate)}${timeSuffix} ระหว่างคู่สัญญาทั้งสองฝ่ายดังต่อไปนี้`,
    leftMargin,
    doc.y,
    { width: pageWidth, lineGap: 2.6 }
  );
  doc.moveDown(0.6);

  // --- Dual Bordered Party Cards (Unmasked Full 13-Digit National ID) ---
  const lender = contract.lenderSnapshot || {};
  const borrower = contract.borrowerSnapshot || {};
  const partyGap = 12;
  const partyColW = (pageWidth - partyGap) / 2;

  const lenderLines = [
    `ชื่อ-นามสกุล: ${lender.fullName || '-'}`,
    `เลขบัตรประชาชน: ${formatDisplayNationalId(lender)}`,
    `ที่อยู่ตามเอกสาร: ${formatThaiPdfAddress(lender.registeredAddress)}`,
    `โทรศัพท์: ${lender.phone || '-'}${lender.email ? `\nอีเมล: ${lender.email}` : ''}`,
  ].join('\n');

  const borrowerLines = [
    `ชื่อ-นามสกุล: ${borrower.fullName || '-'}`,
    `เลขบัตรประชาชน: ${formatDisplayNationalId(borrower)}`,
    `ที่อยู่ตามเอกสาร: ${formatThaiPdfAddress(borrower.registeredAddress)}`,
    `ที่อยู่ปัจจุบัน: ${formatThaiPdfAddress(borrower.currentAddress || borrower.registeredAddress)}`,
    `โทรศัพท์: ${borrower.phone || '-'}${borrower.email ? `\nอีเมล: ${borrower.email}` : ''}`,
    ...(contract.borrowerReceivingAccount ? [`บัญชีรับเงินโอน: ${contract.borrowerReceivingAccount}`] : []),
  ].join('\n');

  setFontRegular();
  doc.fontSize(8.8);
  const lenderTextH = doc.heightOfString(lenderLines, { width: partyColW - 18, lineGap: 2.2 });
  const borrowerTextH = doc.heightOfString(borrowerLines, { width: partyColW - 18, lineGap: 2.2 });
  const partyCardH = Math.max(lenderTextH, borrowerTextH) + 34;

  ensureSpace(partyCardH + 10);
  const partyTopY = doc.y;

  const drawPartyCard = (x: number, headerTitle: string, bodyText: string) => {
    doc.roundedRect(x, partyTopY, partyColW, partyCardH, 4).fillAndStroke('#FFFFFF', COLOR_BORDER);
    doc.rect(x + 0.5, partyTopY + 0.5, partyColW - 1, 22).fill(COLOR_HEADER_TINY);
    doc
      .moveTo(x, partyTopY + 22.5)
      .lineTo(x + partyColW, partyTopY + 22.5)
      .strokeColor(COLOR_BORDER)
      .lineWidth(0.5)
      .stroke();

    setFontBold();
    doc.fontSize(9.2).fillColor(COLOR_NAVY).text(headerTitle, x + 9, partyTopY + 5.5, {
      width: partyColW - 18,
    });

    setFontRegular();
    doc.fontSize(8.8).fillColor(COLOR_INK).text(bodyText, x + 9, partyTopY + 28, {
      width: partyColW - 18,
      lineGap: 2.2,
    });
  };

  drawPartyCard(leftMargin, 'ฝ่ายที่ 1 · ผู้ให้กู้ (Lender)', lenderLines);
  drawPartyCard(leftMargin + partyColW + partyGap, 'ฝ่ายที่ 2 · ผู้กู้ (Borrower)', borrowerLines);

  doc.y = partyTopY + partyCardH + 12;

  // --- 4-Cell Financial KPI Summary Bar ---
  const kpiCellW = pageWidth / 4;
  const principalWords = `(${contract.principalThaiText || '-'})`;
  setFontRegular();
  doc.fontSize(7.4);
  const wordsH = doc.heightOfString(principalWords, { width: kpiCellW - 14, lineGap: 1.5 });
  const kpiH = Math.max(56, 40 + wordsH + 6);

  ensureSpace(kpiH + 10);
  const kpiTopY = doc.y;

  doc.roundedRect(leftMargin, kpiTopY, pageWidth, kpiH, 4).fillAndStroke(COLOR_SURFACE, COLOR_BORDER);
  doc.rect(leftMargin, kpiTopY, pageWidth, 2.5).fill(COLOR_NAVY);

  const kpiItems = [
    {
      label: 'จำนวนเงินต้น (บาท)',
      value: formatBaht(contract.principalAmount),
      sub: principalWords,
    },
    {
      label: 'อัตราดอกเบี้ยต่อปี',
      value: `${Number(contract.annualInterestRate || 0).toFixed(2)}%`,
      sub: `ระยะเวลารวม ${contract.durationDays || 0} วัน`,
    },
    {
      label: 'ดอกเบี้ยรวม (บาท)',
      value: formatBaht(contract.totalInterest),
      sub: 'คำนวณแบบธรรมดา ไม่ทบต้น',
    },
    {
      label: 'ยอดชำระคืนทั้งสิ้น (บาท)',
      value: formatBaht(contract.totalRepayable),
      sub: 'รวมเงินต้นและดอกเบี้ยตลอดสัญญา',
    },
  ];

  kpiItems.forEach((item, idx) => {
    const cx = leftMargin + idx * kpiCellW;
    if (idx > 0) {
      doc
        .moveTo(cx, kpiTopY + 4)
        .lineTo(cx, kpiTopY + kpiH - 4)
        .strokeColor(COLOR_BORDER)
        .lineWidth(0.5)
        .stroke();
    }
    setFontRegular();
    doc.fontSize(7.8).fillColor(COLOR_MUTED).text(item.label, cx + 8, kpiTopY + 8, {
      width: kpiCellW - 16,
    });
    setFontBold();
    doc.fontSize(12).fillColor(COLOR_NAVY).text(item.value, cx + 8, kpiTopY + 20, {
      width: kpiCellW - 16,
    });
    setFontRegular();
    doc.fontSize(7.4).fillColor(COLOR_SUBTLE).text(item.sub, cx + 8, kpiTopY + 37, {
      width: kpiCellW - 16,
      lineGap: 1.4,
    });
  });

  doc.y = kpiTopY + kpiH + 10;

  // --- Legal Clauses ---
  const sectionTitle = (title: string) => {
    ensureSpace(64);
    doc.moveDown(0.35);
    const y = doc.y;
    doc.rect(leftMargin, y + 2, 3, 13).fill(COLOR_NAVY);
    setFontBold();
    doc.fontSize(11).fillColor(COLOR_NAVY).text(title, leftMargin + 9, y, {
      width: pageWidth - 9,
    });
    setFontRegular();
    doc.fontSize(9.5).fillColor(COLOR_INK);
    doc.moveDown(0.18);
  };

  const bodyLine = (text: string) => {
    setFontRegular();
    doc.fontSize(9.5).fillColor(COLOR_INK).text(text, leftMargin, doc.y, {
      width: pageWidth,
      lineGap: 2.8,
      align: 'left',
    });
  };

  sectionTitle('ข้อ 1. จำนวนเงินกู้และการส่งมอบเงิน');
  const transferSuffix =
    contract.disbursementStatus === 'transferred'
      ? ` (ยืนยันโอนเงินเรียบร้อยแล้วเมื่อ ${contract.disbursementTransferredAt || formatThaiDateShort(contract.disbursementDate)}${contract.disbursementReferenceNo ? ` อ้างอิง ${contract.disbursementReferenceNo}` : ''})`
      : '';
  const receivingSuffix = contract.borrowerReceivingAccount
    ? ` เข้าบัญชีผู้กู้: ${contract.borrowerReceivingAccount}`
    : '';
  bodyLine(
    `ผู้กู้ตกลงกู้ยืมเงินจากผู้ให้กู้เป็นจำนวนเงินต้นทั้งสิ้น ${formatBaht(contract.principalAmount)} บาท (${contract.principalThaiText || '-'}) โดยผู้ให้กู้ส่งมอบเงินกู้ให้แก่ผู้กู้ในวันที่ ${formatThaiDateShort(contract.disbursementDate)} ด้วยวิธี${DISBURSEMENT_TH[contract.disbursementMethod] || contract.disbursementMethod}${receivingSuffix}${transferSuffix}`
  );

  sectionTitle('ข้อ 2. อัตราดอกเบี้ยและหลักเกณฑ์การคำนวณ');
  bodyLine(
    `คู่สัญญาตกลงคิดดอกเบี้ยในอัตราร้อยละ ${Number(contract.annualInterestRate || 0).toFixed(2)} ต่อปี (ไม่เกินอัตราสูงสุดร้อยละ 15 ต่อปี ตามประมวลกฎหมายแพ่งและพาณิชย์ มาตรา 654 และ พ.ร.บ.ห้ามเรียกดอกเบี้ยเกินอัตรา พ.ศ. 2560) คำนวณแบบดอกเบี้ยธรรมดาไม่ทบต้น และไม่มีค่าธรรมเนียมแฝงใดๆ ระยะเวลากู้รวม ${contract.durationDays || 0} วัน คิดเป็นดอกเบี้ยรวม ${formatBaht(contract.totalInterest)} บาท รวมยอดเงินต้นและดอกเบี้ยทั้งสิ้น ${formatBaht(contract.totalRepayable)} บาท`
  );

  sectionTitle('ข้อ 3. วิธีการชำระคืนและตารางกำหนดชำระ');
  bodyLine(
    `รูปแบบการชำระคืน: ${REPAYMENT_TH[contract.repaymentType] || contract.repaymentType} เริ่มชำระวันที่ ${formatThaiDateShort(contract.repaymentStartDate)} และครบกำหนดชำระทั้งหมดภายในวันที่ ${formatThaiDateShort(contract.maturityDate)}`
  );

  // --- Clean 5-Column Zebra-Striped Installment Schedule Table ---
  if (Array.isArray(installments) && installments.length > 0) {
    doc.moveDown(0.45);
    const colWidths = [48, 132, 108, 108, pageWidth - (48 + 132 + 108 + 108)];
    const cols = [
      leftMargin,
      leftMargin + colWidths[0],
      leftMargin + colWidths[0] + colWidths[1],
      leftMargin + colWidths[0] + colWidths[1] + colWidths[2],
      leftMargin + colWidths[0] + colWidths[1] + colWidths[2] + colWidths[3],
    ];

    const drawTableHeader = () => {
      ensureSpace(46);
      const y = doc.y;
      doc.rect(leftMargin, y, pageWidth, 22).fill(COLOR_NAVY);
      doc.rect(leftMargin, y + 21, pageWidth, 1.2).fill(COLOR_GOLD);
      setFontBold();
      doc.fontSize(8.5).fillColor('#FFFFFF');
      doc.text('งวดที่', cols[0] + 5, y + 5.5, { width: colWidths[0] - 10, align: 'center' });
      doc.text('วันครบกำหนด', cols[1] + 6, y + 5.5, { width: colWidths[1] - 12 });
      doc.text('เงินต้น (บาท)', cols[2] + 6, y + 5.5, { width: colWidths[2] - 12, align: 'right' });
      doc.text('ดอกเบี้ย (บาท)', cols[3] + 6, y + 5.5, { width: colWidths[3] - 12, align: 'right' });
      doc.text('รวมชำระ (บาท)', cols[4] + 6, y + 5.5, { width: colWidths[4] - 12, align: 'right' });
      setFontRegular();
      doc.y = y + 22.2;
    };

    drawTableHeader();

    let sumPrincipal = 0;
    let sumInterest = 0;
    let sumTotalDue = 0;

    installments.forEach((inst, idx) => {
      if (doc.y + 20 > usableBottom) {
        doc.addPage();
        drawTableHeader();
      }
      const y = doc.y;
      const rowBg = idx % 2 === 1 ? COLOR_SURFACE : '#FFFFFF';
      doc.rect(leftMargin, y, pageWidth, 19).fill(rowBg);
      doc
        .moveTo(leftMargin, y + 19)
        .lineTo(leftMargin + pageWidth, y + 19)
        .strokeColor(COLOR_ROW_BORDER)
        .lineWidth(0.5)
        .stroke();

      const pDue = Number(inst.principalDue || 0);
      const iDue = Number(inst.interestDue || 0);
      const tDue = Number(inst.totalDue || 0);

      sumPrincipal += pDue;
      sumInterest += iDue;
      sumTotalDue += tDue;

      setFontRegular();
      doc.fontSize(8.5).fillColor(COLOR_INK);
      doc.text(String(inst.installmentNumber), cols[0] + 5, y + 4.4, {
        width: colWidths[0] - 10,
        align: 'center',
      });
      doc.text(formatThaiDateShort(inst.dueDate), cols[1] + 6, y + 4.4, {
        width: colWidths[1] - 12,
      });
      doc.text(formatBaht(pDue), cols[2] + 6, y + 4.4, { width: colWidths[2] - 12, align: 'right' });
      doc.text(formatBaht(iDue), cols[3] + 6, y + 4.4, { width: colWidths[3] - 12, align: 'right' });
      setFontBold();
      doc.text(formatBaht(tDue), cols[4] + 6, y + 4.4, { width: colWidths[4] - 12, align: 'right' });
      setFontRegular();
      doc.y = y + 19;
    });

    // Totals summary row
    if (doc.y + 23 > usableBottom) {
      doc.addPage();
    }
    const totY = doc.y;
    doc.rect(leftMargin, totY, pageWidth, 22).fillAndStroke(COLOR_HEADER_TINY, COLOR_BORDER);
    setFontBold();
    doc.fontSize(8.6).fillColor(COLOR_NAVY);
    doc.text(`รวมทั้งสิ้น (${installments.length} งวด)`, cols[0] + 8, totY + 6, {
      width: colWidths[0] + colWidths[1] - 14,
    });
    doc.text(formatBaht(sumPrincipal), cols[2] + 6, totY + 6, {
      width: colWidths[2] - 12,
      align: 'right',
    });
    doc.text(formatBaht(sumInterest), cols[3] + 6, totY + 6, {
      width: colWidths[3] - 12,
      align: 'right',
    });
    doc.text(formatBaht(sumTotalDue), cols[4] + 6, totY + 6, {
      width: colWidths[4] - 12,
      align: 'right',
    });
    setFontRegular();
    doc.y = totY + 28;
  }

  sectionTitle('ข้อ 4. การผิดนัดชำระหนี้ ค่าติดตามทวงถาม และสิทธิในการดำเนินคดี');
  bodyLine(
    'หากผู้กู้ผิดนัดไม่ชำระหนี้ตามกำหนด คู่สัญญาตกลงให้ผู้ให้กู้มีสิทธิคิดดอกเบี้ยผิดนัดได้ตามอัตราที่กฎหมายกำหนดโดยไม่ทบต้น และตกลงอัตราค่าติดตามทวงถามหนี้ตามจริงและเป็นธรรม ดังนี้: (1) กรณีผิดนัดค้างชำระ 1 งวด คิดค่าติดตามทวงถาม 50.00 บาท (2) กรณีผิดนัดค้างชำระตั้งแต่ 2 งวดขึ้นไป คิดค่าติดตามทวงถาม 100.00 บาท และ (3) กรณีมีความจำเป็นต้องลงพื้นที่ติดตามทวงถาม ณ ภูมิลำเนาหรือสถานที่ทำงานของผู้กู้ คิดค่าเดินทางและค่าลงพื้นที่ติดตามทวงถามครั้งละ 400.00 บาท ทั้งนี้เมื่อค้างชำระเกินกำหนด 7 วัน ระบบจะบันทึกข้อมูลและส่งแจ้งเตือนไปยังทั้งผู้กู้และผู้ให้กู้โดยอัตโนมัติ'
  );
  bodyLine(
    'กรณีที่ผู้กู้ผิดนัดชำระหนี้เกินกว่า 2 เดือน หรือค้างชำระตั้งแต่ 2 งวดติดต่อกันขึ้นไป ผู้ให้กู้ถือว่าผู้กู้มีเจตนาผิดนัดชำระหนี้โดยจงใจ ให้ถือว่าหนี้เงินต้นพร้อมดอกเบี้ยและค่าติดตามทวงถามทั้งหมดถึงกำหนดชำระคืนโดยพลัน และผู้ให้กู้มีสิทธิบอกเลิกสัญญา แจ้งความร้องทุกข์ดำเนินคดี ฟ้องร้องบังคับคดีต่อศาล รวมถึงขอหมายบังคับคดียึดทรัพย์สินหรืออายัดสิทธิเรียกร้องของผู้กู้เพื่อชำระหนี้ได้ตามกฎหมาย (อ้างอิง: ประมวลกฎหมายแพ่งและพาณิชย์ มาตรา 204, 213–215, 224 และ 653–655, ประมวลกฎหมายวิธีพิจารณาความแพ่ง มาตรา 271 และมาตรา 274, พ.ร.บ.การทวงถามหนี้ พ.ศ. 2558 และประมวลกฎหมายอาญา มาตรา 341 กรณีเข้าข่ายทุจริตหลอกลวง)'
  );

  const todayPdfIso = new Date().toISOString().slice(0, 10);
  const pdfOverdueCount =
    contract.status === 'active'
      ? (installments || []).filter(
          (inst) =>
            inst.status !== 'paid' &&
            inst.status !== 'pending_verification' &&
            (inst.status === 'overdue' || (inst.dueDate && String(inst.dueDate) < todayPdfIso))
        ).length
      : 0;
  const pdfBaseFee = pdfOverdueCount === 1 ? 50 : pdfOverdueCount >= 2 ? 100 : 0;
  const pdfVisitCount = Math.max(0, Math.floor(Number(contract.fieldVisitCount) || 0));
  const pdfVisitFee = pdfVisitCount * 400;
  const pdfTotalCollectionFee = pdfBaseFee + pdfVisitFee;
  if (pdfTotalCollectionFee > 0) {
    setFontBold();
    doc.fontSize(8.8).fillColor('#991B1B').text(
      `หมายเหตุสถานะค่าติดตามทวงถาม ณ ปัจจุบัน: ค้างชำระ ${pdfOverdueCount} งวด (ค่าติดตาม ${formatBaht(pdfBaseFee)} บาท) + ลงพื้นที่ ${pdfVisitCount} ครั้ง (${formatBaht(pdfVisitFee)} บาท) = รวมค่าติดตามทวงถาม ${formatBaht(pdfTotalCollectionFee)} บาท`,
      leftMargin,
      doc.y,
      { width: pageWidth, lineGap: 2.4 }
    );
    setFontRegular();
    doc.moveDown(0.35);
  }

  sectionTitle('ข้อ 5. การปิดบัญชีก่อนกำหนด (ลดต้นลดดอก)');
  bodyLine(
    'ผู้กู้มีสิทธิชำระคืนเงินต้นทั้งหมดหรือบางส่วนเพื่อปิดบัญชีก่อนวันครบกำหนดชำระได้ โดยผู้ให้กู้จะไม่เรียกเก็บค่าปรับหรือค่าธรรมเนียมการไถ่ถอนก่อนกำหนด และจะคำนวณยอดปิดบัญชีแบบลดต้นลดดอกตามเงินต้นคงเหลือและจำนวนวันที่ใช้เงินต้นจริงเท่านั้น (รวมค่าติดตามทวงถามค้างชำระตามจริง หากมี)'
  );

  sectionTitle('ข้อ 6. เงื่อนไขการแก้ไขเพิ่มเติมสัญญาและการระงับข้อพิพาท');
  bodyLine(
    'เมื่อคู่สัญญาทั้งสองฝ่ายลงนามครบถ้วนแล้ว เอกสารฉบับนี้จะถูกล็อกเวอร์ชัน หากมีการแก้ไขเปลี่ยนแปลงเงื่อนไขใดๆ จะต้องจัดทำเป็นเอกสารแก้ไขเพิ่มเติม (Addendum) ฉบับใหม่และได้รับการยืนยันลงลายมือชื่ออิเล็กทรอนิกส์จากทั้งสองฝ่าย การตีความและการระงับข้อพิพาทให้อยู่ภายใต้บังคับแห่งกฎหมายไทยและเขตอำนาจศาลไทย'
  );

  sectionTitle('ข้อ 7. การให้ความยินยอมเก็บรวบรวมและเปิดเผยข้อมูลส่วนบุคคล (PDPA พ.ศ. 2562)');
  const pdpaSnap =
    contract.borrowerPdpaConsent && typeof contract.borrowerPdpaConsent === 'object'
      ? (contract.borrowerPdpaConsent as Record<string, any>)
      : null;
  const pdpaCollectionText = pdpaSnap?.collectionAccepted
    ? 'ยินยอมให้เก็บรวบรวมและใช้ข้อมูลส่วนบุคคลแล้ว'
    : 'รอยืนยันความยินยอมเก็บรวบรวมข้อมูล';
  const pdpaDisclosureText = pdpaSnap?.disclosureAccepted
    ? 'ยินยอมให้เปิดเผยข้อมูลและระบุในสัญญาแล้ว'
    : 'รอยืนยันความยินยอมเปิดเผยข้อมูล';
  bodyLine(
    `ผู้กู้ (${borrower.fullName || '-'}) ให้ความยินยอมโดยชัดแจ้งในการเก็บรวบรวม ใช้ และเปิดเผยข้อมูลส่วนบุคคล (ชื่อ-สกุล เลขประจำตัวประชาชน ที่อยู่ หมายเลขโทรศัพท์ ข้อมูลบัญชีรับเงิน เอกสาร KYC และหลักฐานชีวมิติในการลงนาม) แก่ผู้ให้กู้ (${lender.fullName || '-'}) เพื่อระบุลงในสัญญากู้ยืมเงินฉบับนี้และใช้ประกอบการดำเนินการตามกฎหมาย | สถานะ: ${pdpaCollectionText} / ${pdpaDisclosureText}${pdpaSnap?.consentedAt ? ` (บันทึกเมื่อ: ${pdpaSnap.consentedAt} · เวอร์ชัน ${pdpaSnap.consentVersion || 'PDPA-2562-v2'})` : ''}`
  );

  if (contract.additionalTerms) {
    sectionTitle('ข้อ 8. ข้อตกลงและเงื่อนไขเพิ่มเติม');
    bodyLine(String(contract.additionalTerms));
  }

  if (contract.witnessName) {
    sectionTitle('พยานรับรองการทำสัญญา');
    bodyLine(`พยาน: ${contract.witnessName}${contract.witnessRelation ? ` (${contract.witnessRelation})` : ''}`);
  }

  // --- Dual Signature Verification Cards ---
  ensureSpace(226);
  sectionTitle('การลงลายมือชื่ออิเล็กทรอนิกส์และหลักฐานการพิสูจน์ตัวตน');

  const borrowerSig = (signatures || []).find((s) => s.signerRole === 'borrower');
  const lenderSig = (signatures || []).find((s) => s.signerRole === 'lender');

  const boxTop = doc.y + 4;
  const sigGap = 14;
  const boxWidth = (pageWidth - sigGap) / 2;
  const boxHeight = 194;

  const drawSigBox = (
    x: number,
    roleTitle: string,
    party: Record<string, any>,
    sigRecord: Record<string, any> | undefined,
    contractBio: {
      verified?: boolean;
      method?: string;
      credId?: string;
      verifiedAt?: string;
    }
  ) => {
    doc.roundedRect(x, boxTop, boxWidth, boxHeight, 4).fillAndStroke('#FFFFFF', COLOR_BORDER);
    doc.rect(x + 0.5, boxTop + 0.5, boxWidth - 1, 21).fill(COLOR_HEADER_TINY);
    doc
      .moveTo(x, boxTop + 21.5)
      .lineTo(x + boxWidth, boxTop + 21.5)
      .strokeColor(COLOR_BORDER)
      .lineWidth(0.5)
      .stroke();

    setFontBold();
    doc.fontSize(9.2).fillColor(COLOR_NAVY).text(roleTitle, x + 10, boxTop + 5, {
      width: boxWidth - 20,
    });
    setFontRegular();
    doc.fontSize(8.2).fillColor(COLOR_INK).text(
      `ชื่อ: ${party.fullName || '-'}`,
      x + 10,
      boxTop + 25,
      { width: boxWidth - 20, lineBreak: false, ellipsis: true }
    );
    doc.fontSize(8).fillColor(COLOR_MUTED).text(
      `เลขบัตรฯ: ${formatDisplayNationalId(party)}`,
      x + 10,
      boxTop + 37,
      { width: boxWidth - 20, lineBreak: false }
    );

    // Signature Pad Frame
    doc.roundedRect(x + 10, boxTop + 52, boxWidth - 20, 52, 3).fillAndStroke(COLOR_SURFACE, COLOR_ROW_BORDER);

    const imgBuf = decodeDataUrlImage(sigRecord?.signatureDataUrl);
    if (imgBuf) {
      try {
        doc.image(imgBuf, x + 16, boxTop + 55, { fit: [boxWidth - 32, 46], align: 'center', valign: 'center' });
      } catch {
        doc.fontSize(8.2).fillColor(COLOR_SUBTLE).text('[ลายมือชื่ออิเล็กทรอนิกส์ยืนยันแล้ว]', x + 12, boxTop + 72, {
          width: boxWidth - 24,
          align: 'center',
        });
      }
    } else {
      doc.fontSize(8.5).fillColor('#94A3B8').text(
        sigRecord ? '[ลงนามอิเล็กทรอนิกส์แล้ว]' : '[รอการลงนาม]',
        x + 12,
        boxTop + 72,
        { width: boxWidth - 24, align: 'center' }
      );
    }

    const bioVerified = Boolean(sigRecord?.biometricVerified ?? contractBio.verified);
    const bioMethod = String(
      sigRecord?.biometricMethod ||
        contractBio.method ||
        (bioVerified
          ? 'Biometric บนอุปกรณ์มือถือ'
          : 'ไม่ได้สแกน Biometric (ยืนยันด้วยบัญชี + บัตรประชาชน)')
    );
    const bioCred = String(sigRecord?.biometricCredentialId || contractBio.credId || '');
    const bioAt = String(sigRecord?.biometricVerifiedAt || contractBio.verifiedAt || '');

    const sigMetaText = sigRecord
      ? `ยืนยันตัวตน: ${sigRecord.authMethod || 'Firebase + บัตรประชาชน'}\n` +
        `ชีวมิติ (Biometric): ${bioVerified ? `ยืนยันแล้ว (${bioMethod})` : bioMethod}` +
        (bioVerified && bioCred ? `\nรหัสอ้างอิง Biometric: ${bioCred}` : '') +
        (bioVerified && bioAt ? `\nเวลายืนยัน Biometric: ${formatThaiTimestampPdf(bioAt)}` : '') +
        `\nเวลาลงนาม: ${sigRecord.readConfirmedAt ? formatThaiTimestampPdf(sigRecord.readConfirmedAt) : '-'}`
      : 'สถานะ: ยังไม่ลงนาม';

    doc.fontSize(7.1).fillColor(COLOR_MUTED).text(
      sigMetaText,
      x + 10,
      boxTop + 109,
      { width: boxWidth - 20, lineGap: 1.5 }
    );
  };

  drawSigBox(leftMargin, 'ลายมือชื่อผู้กู้ (Borrower)', borrower, borrowerSig, {
    verified: contract.borrowerBiometricVerified,
    method: contract.borrowerBiometricMethod,
    credId: contract.borrowerBiometricCredentialId,
    verifiedAt: contract.borrowerBiometricVerifiedAt,
  });
  drawSigBox(leftMargin + boxWidth + sigGap, 'ลายมือชื่อผู้ให้กู้ (Lender)', lender, lenderSig, {
    verified: contract.lenderBiometricVerified,
    method: contract.lenderBiometricMethod,
    credId: contract.lenderBiometricCredentialId,
    verifiedAt: contract.lenderBiometricVerifiedAt,
  });

  doc.y = boxTop + boxHeight + 12;

  // --- Integrity & Legal Disclaimer Box ---
  const integrityText =
    `Document Hash (SHA-256): ${contract.documentHash || 'ยังไม่ล็อกเอกสาร'}\n` +
    `อากรแสตมป์โดยประมาณตามประมวลรัษฎากร: ${formatBaht(contract.stampDutyAmount || 0)} บาท (1 บาท ต่อทุก 2,000 บาท หรือเศษของ 2,000 บาท)\n` +
    `หมายเหตุทางกฎหมาย: เอกสารนี้จัดทำขึ้นสำหรับสัญญากู้ยืมเงินส่วนบุคคลเป็นครั้งคราว ลายมือชื่ออิเล็กทรอนิกส์และแฮช SHA-256 มีผลใช้ตรวจสอบความถูกต้องของเนื้อหาตาม พ.ร.บ.ธุรกรรมทางอิเล็กทรอนิกส์ พ.ศ. 2544`;

  setFontRegular();
  doc.fontSize(7.7);
  const integrityH = doc.heightOfString(integrityText, { width: pageWidth - 20, lineGap: 2 }) + 16;

  ensureSpace(integrityH + 8);
  const intY = doc.y;
  doc.roundedRect(leftMargin, intY, pageWidth, integrityH, 4).fillAndStroke(COLOR_SURFACE, COLOR_BORDER);
  doc.fontSize(7.7).fillColor(COLOR_INK).text(integrityText, leftMargin + 10, intY + 8, {
    width: pageWidth - 20,
    lineGap: 2,
  });

  // --- Appendix A4 Pages: Borrower KYC Documents & Lender Disbursement Transfer Slip ---
  const rawDocs =
    contract.borrowerDocuments && typeof contract.borrowerDocuments === 'object'
      ? (contract.borrowerDocuments as Record<string, any>)
      : null;

  const docSpecs = [
    {
      key: 'idSelfie',
      title: 'รูปถ่ายคู่บัตรประชาชนของผู้กู้',
      subtitle: 'ภาพถ่ายยืนยันตัวตนผู้กู้คู่กับบัตรประจำตัวประชาชนฉบับจริง',
    },
    {
      key: 'signedIdCopy',
      title: 'สำเนาบัตรประชาชน (เซ็นสำเนาถูกต้อง)',
      subtitle: 'สำเนาบัตรประจำตัวประชาชนพร้อมลงลายมือชื่อและระบุวัตถุประสงค์กู้ยืมเงิน',
    },
    {
      key: 'bankBook',
      title: 'หน้าสมุดบัญชีธนาคารของผู้กู้',
      subtitle: 'หน้าแรกสมุดบัญชีธนาคารสำหรับรับโอนเงินกู้',
    },
    {
      key: 'incomeProof',
      title: 'สลิปเงินเดือน / รายการเดินบัญชี (Statement)',
      subtitle: 'เอกสารแสดงรายได้และความสามารถในการชำระหนี้',
    },
  ];

  const validAttachments: Array<{
    indexLabel: number;
    title: string;
    subtitle: string;
    fileName: string;
    imgBuf: Buffer;
  }> = [];

  if (rawDocs) {
    for (const spec of docSpecs) {
      const entry = rawDocs[spec.key];
      const imgBuf = decodeDataUrlImage(entry?.dataUrl);
      if (imgBuf) {
        validAttachments.push({
          indexLabel: validAttachments.length + 1,
          title: spec.title,
          subtitle: spec.subtitle,
          fileName: String(entry?.fileName || ''),
          imgBuf,
        });
      }
    }
  }

  const disbursementSlipBuf = decodeDataUrlImage(contract.disbursementSlipDataUrl);
  if (disbursementSlipBuf) {
    const methodLabel =
      DISBURSEMENT_TH[contract.disbursementMethod] || String(contract.disbursementMethod || '-');
    const transferDateText = contract.disbursementTransferredAt
      ? String(contract.disbursementTransferredAt)
      : formatThaiDateShort(contract.disbursementDate);
    const refPart = contract.disbursementReferenceNo
      ? ` · เลขอ้างอิง: ${contract.disbursementReferenceNo}`
      : '';
    validAttachments.push({
      indexLabel: validAttachments.length + 1,
      title: 'หลักฐานการโอนเงินกู้ให้ผู้กู้ (สลิปการโอนเงินจากผู้ให้กู้)',
      subtitle: `ช่องทาง: ${methodLabel} · วัน-เวลาโอน: ${transferDateText}${refPart}`,
      fileName: 'disbursement-slip',
      imgBuf: disbursementSlipBuf,
    });
  }

  if (validAttachments.length > 0) {
    const slotGap = 14;
    const slotH = 312;
    const hasKyc = rawDocs && validAttachments.some((a) => a.fileName !== 'disbursement-slip');
    const hasSlip = Boolean(disbursementSlipBuf);
    const baseHeading =
      hasKyc && hasSlip
        ? 'ภาคผนวก: เอกสารยืนยันตัวตนและหลักฐานการโอนเงินกู้'
        : hasSlip
          ? 'ภาคผนวก: หลักฐานการโอนเงินกู้ให้ผู้กู้'
          : 'ภาคผนวก: เอกสารยืนยันตัวตนและประกอบคำขอกู้ของผู้กู้';

    for (let idx = 0; idx < validAttachments.length; idx += 2) {
      doc.addPage();
      const headerY = 36;
      doc.rect(leftMargin, headerY + 2, 3.5, 28).fill(COLOR_NAVY);
      setFontBold();
      doc.fontSize(12.5).fillColor(COLOR_NAVY).text(
        idx === 0 ? baseHeading : `${baseHeading} (ต่อ)`,
        leftMargin + 10,
        headerY,
        { width: pageWidth - 10 }
      );
      setFontRegular();
      doc.fontSize(8.5).fillColor(COLOR_MUTED).text(
        `แนบท้ายสัญญากู้ยืมเงินเลขที่ ${contract.contractNumber}   ·   ผู้กู้: ${borrower.fullName || '-'}`,
        leftMargin + 10,
        headerY + 18,
        { width: pageWidth - 10 }
      );

      const pageItems = validAttachments.slice(idx, idx + 2);
      pageItems.forEach((item, slotIdx) => {
        const cardY = headerY + 46 + slotIdx * (slotH + slotGap);
        doc.roundedRect(leftMargin, cardY, pageWidth, slotH, 5).fillAndStroke('#FFFFFF', COLOR_BORDER);
        doc.rect(leftMargin + 0.5, cardY + 0.5, pageWidth - 1, 32).fill(COLOR_HEADER_TINY);
        doc
          .moveTo(leftMargin, cardY + 32.5)
          .lineTo(leftMargin + pageWidth, cardY + 32.5)
          .strokeColor(COLOR_BORDER)
          .lineWidth(0.5)
          .stroke();

        setFontBold();
        doc.fontSize(9.4).fillColor(COLOR_NAVY).text(
          `เอกสารแนบ ${item.indexLabel}: ${item.title}`,
          leftMargin + 12,
          cardY + 6,
          { width: pageWidth - 24 }
        );
        setFontRegular();
        doc.fontSize(7.6).fillColor(COLOR_SUBTLE).text(
          item.subtitle,
          leftMargin + 12,
          cardY + 19.5,
          { width: pageWidth - 24, lineBreak: false, ellipsis: true }
        );

        const frameX = leftMargin + 12;
        const frameY = cardY + 40;
        const frameW = pageWidth - 24;
        const frameH = slotH - 50;
        doc.roundedRect(frameX, frameY, frameW, frameH, 4).fillAndStroke(COLOR_SURFACE, COLOR_ROW_BORDER);

        try {
          doc.image(item.imgBuf, frameX + 6, frameY + 6, {
            fit: [frameW - 12, frameH - 12],
            align: 'center',
            valign: 'center',
          });
        } catch {
          doc.fontSize(9).fillColor(COLOR_SUBTLE).text(
            '[ไม่สามารถแสดงรูปภาพเอกสารแนบนี้ในไฟล์ PDF ได้]',
            frameX + 10,
            frameY + frameH / 2 - 6,
            { width: frameW - 20, align: 'center' }
          );
        }
      });
    }
  }

  applyFootersToAllPages(doc, hasSarabun, `เอกสารอิเล็กทรอนิกส์ อุ่นใจ ให้ยืม · เลขที่สัญญา ${contract.contractNumber}`);

  doc.end();
  return bufferPromise;
}

export interface ReceiptPdfInput {
  contract: Record<string, any>;
  payment: Record<string, any>;
  remainingTotal: number;
}

export async function buildReceiptPdfBuffer(input: ReceiptPdfInput): Promise<Buffer> {
  const { contract, payment, remainingTotal } = input;

  const qrBuffer = await QRCode.toBuffer(
    `RECEIPT:${payment.receiptNumber || payment.id}|CONTRACT:${contract.contractNumber}|AMOUNT:${payment.amount}`,
    { width: 130, margin: 1, color: { dark: COLOR_NAVY, light: '#FFFFFF' } }
  );

  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 38, bottom: 54, left: 42, right: 42 },
    bufferPages: true,
    info: {
      Title: `ใบรับเงิน ${payment.receiptNumber || payment.id}`,
      Author: 'อุ่นใจ ให้ยืม',
    },
  });

  const bufferPromise = collectPdfBuffer(doc);
  const hasSarabun = registerThaiFonts(doc);

  const leftMargin = 42;
  const pageWidth = doc.page.width - leftMargin * 2;
  const setFontBold = () => {
    if (hasSarabun) doc.font('ThaiBold');
  };
  const setFontRegular = () => {
    if (hasSarabun) doc.font('ThaiRegular');
  };

  // --- Institutional Header ---
  const bannerY = 36;
  const bannerH = 104;
  doc.roundedRect(leftMargin, bannerY, pageWidth, bannerH, 6).fill(COLOR_NAVY);
  doc.rect(leftMargin, bannerY + bannerH - 3, pageWidth, 3).fill(COLOR_GOLD);

  const qrSize = 74;
  const qrX = leftMargin + pageWidth - qrSize - 12;
  const qrY = bannerY + 14;
  doc.roundedRect(qrX, qrY, qrSize, qrSize, 4).fillAndStroke('#FFFFFF', COLOR_GOLD);
  doc.image(qrBuffer, qrX + 9, qrY + 5, { width: 56, height: 56 });
  setFontBold();
  doc.fontSize(6.2).fillColor(COLOR_NAVY).text('VERIFY RECEIPT', qrX + 2, qrY + 62, {
    width: qrSize - 4,
    align: 'center',
    lineBreak: false,
  });

  const leftW = pageWidth - qrSize - 34;
  setFontBold();
  doc.fontSize(7.6).fillColor(COLOR_GOLD).text('อุ่นใจ ให้ยืม · OFFICIAL PAYMENT RECEIPT', leftMargin + 15, bannerY + 13, {
    width: leftW,
    lineBreak: false,
  });
  doc.fontSize(17.5).fillColor('#FFFFFF').text('ใบรับเงินชำระหนี้เงินกู้', leftMargin + 15, bannerY + 28, {
    width: leftW,
    lineBreak: false,
  });
  setFontRegular();
  doc.fontSize(9).fillColor('#E2E8F0').text(
    `เลขที่ใบรับเงิน: ${payment.receiptNumber || '-'}   ·   อ้างอิงสัญญา: ${contract.contractNumber}`,
    leftMargin + 15,
    bannerY + 59,
    { width: leftW, lineBreak: false, ellipsis: true }
  );
  const reviewedThaiDate = formatThaiDateShort(
    String(payment.reviewedAt || payment.paymentDate || '').slice(0, 10)
  );
  doc.fontSize(8.6).fillColor('#CBD5E1').text(
    `วันที่ยืนยันรับชำระ: ${reviewedThaiDate}`,
    leftMargin + 15,
    bannerY + 76,
    { width: leftW, lineBreak: false }
  );

  doc.y = bannerY + bannerH + 16;

  // --- Payer / Payee Card (Unmasked National IDs) ---
  const lender = contract.lenderSnapshot || {};
  const borrower = contract.borrowerSnapshot || {};
  const colGap = 10;
  const colW = (pageWidth - colGap) / 2;

  const payeeLines = [
    `ชื่อ-นามสกุล: ${lender.fullName || '-'}`,
    `เลขบัตรประชาชน: ${formatDisplayNationalId(lender)}`,
    `โทรศัพท์: ${lender.phone || '-'}`,
  ].join('\n');

  const payerLines = [
    `ชื่อ-นามสกุล: ${borrower.fullName || '-'}`,
    `เลขบัตรประชาชน: ${formatDisplayNationalId(borrower)}`,
    `โทรศัพท์: ${borrower.phone || '-'}`,
  ].join('\n');

  setFontRegular();
  doc.fontSize(9);
  const cardH = Math.max(
    doc.heightOfString(payeeLines, { width: colW - 18, lineGap: 2.5 }),
    doc.heightOfString(payerLines, { width: colW - 18, lineGap: 2.5 })
  ) + 38;

  const cardY = doc.y;
  const drawPartyBox = (x: number, title: string, content: string) => {
    doc.roundedRect(x, cardY, colW, cardH, 4).fillAndStroke('#FFFFFF', COLOR_BORDER);
    doc.rect(x + 0.5, cardY + 0.5, colW - 1, 22).fill(COLOR_HEADER_TINY);
    setFontBold();
    doc.fontSize(9).fillColor(COLOR_NAVY).text(title, x + 10, cardY + 5.5, { width: colW - 20 });
    setFontRegular();
    doc.fontSize(9).fillColor(COLOR_INK).text(content, x + 10, cardY + 28, {
      width: colW - 20,
      lineGap: 2.5,
    });
  };

  drawPartyBox(leftMargin, 'ผู้รับเงิน (ผู้ให้กู้)', payeeLines);
  drawPartyBox(leftMargin + colW + colGap, 'ผู้ชำระเงิน (ผู้กู้)', payerLines);

  doc.y = cardY + cardH + 16;

  // --- Bordered Payment Detail Table ---
  const tblY = doc.y;
  const tblH = 136;
  const halfW = (pageWidth - 28) / 2;
  doc.roundedRect(leftMargin, tblY, pageWidth, tblH, 4).fillAndStroke(COLOR_SURFACE, COLOR_BORDER);
  doc.rect(leftMargin + 0.5, tblY + 0.5, pageWidth - 1, 24).fill(COLOR_NAVY);
  setFontBold();
  doc.fontSize(9.4).fillColor('#FFFFFF').text(
    `รายละเอียดการรับชำระ · งวดที่ ${payment.installmentNumber}`,
    leftMargin + 12,
    tblY + 6,
    { width: pageWidth - 24 }
  );

  setFontRegular();
  doc.fontSize(9.2).fillColor(COLOR_MUTED);
  doc.text(`วันที่โอน/ชำระเงิน: ${formatThaiDateShort(payment.paymentDate)}`, leftMargin + 14, tblY + 34, {
    width: halfW - 6,
    lineBreak: false,
    ellipsis: true,
  });
  doc.text(`เลขอ้างอิงการโอน: ${payment.referenceNo || '-'}`, leftMargin + 14 + halfW, tblY + 34, {
    width: halfW,
    lineBreak: false,
    ellipsis: true,
  });

  const payMethodLabel = PAYMENT_METHOD_TH[String(payment.paymentMethod || '')] || String(payment.paymentMethod || '-');
  doc.text(`ช่องทางการชำระ: ${payMethodLabel}`, leftMargin + 14, tblY + 53, {
    width: halfW - 6,
    lineBreak: false,
    ellipsis: true,
  });
  doc.text(`วันที่ยืนยันรับชำระ: ${reviewedThaiDate}`, leftMargin + 14 + halfW, tblY + 53, {
    width: halfW,
    lineBreak: false,
    ellipsis: true,
  });

  doc
    .moveTo(leftMargin + 12, tblY + 75)
    .lineTo(leftMargin + pageWidth - 12, tblY + 75)
    .strokeColor(COLOR_ROW_BORDER)
    .lineWidth(0.75)
    .stroke();

  setFontBold();
  doc.fontSize(13.5).fillColor(COLOR_NAVY).text(
    `จำนวนเงินที่ยืนยันรับชำระ: ${formatBaht(payment.amount)} บาท`,
    leftMargin + 14,
    tblY + 83,
    { width: pageWidth - 28 }
  );
  setFontRegular();
  doc.fontSize(9.3).fillColor(COLOR_INK).text(
    `ยอดหนี้คงเหลือรวมที่คำนวณจากหลักฐานอนุมัติแล้ว: ${formatBaht(remainingTotal)} บาท`,
    leftMargin + 14,
    tblY + 109,
    { width: pageWidth - 28 }
  );

  doc.y = tblY + tblH + 14;

  if (payment.slipHash) {
    const hashBoxY = doc.y;
    doc.roundedRect(leftMargin, hashBoxY, pageWidth, 42, 4).fillAndStroke('#FFFFFF', COLOR_BORDER);
    setFontBold();
    doc.fontSize(8.4).fillColor(COLOR_NAVY).text('หลักฐานความถูกต้องของสลิป (SHA-256)', leftMargin + 12, hashBoxY + 7);
    setFontRegular();
    doc.fontSize(8).fillColor(COLOR_SUBTLE).text(String(payment.slipHash), leftMargin + 12, hashBoxY + 22, {
      width: pageWidth - 24,
      lineBreak: false,
      ellipsis: true,
    });
    doc.y = hashBoxY + 52;
  }

  // Formal Electronic Receipt Attestation Note
  const noteBoxY = doc.y;
  doc.roundedRect(leftMargin, noteBoxY, pageWidth, 46, 4).fillAndStroke('#F1F5F9', COLOR_BORDER);
  setFontBold();
  doc.fontSize(8.5).fillColor(COLOR_NAVY).text('คำรับรองเอกสารอิเล็กทรอนิกส์', leftMargin + 12, noteBoxY + 7);
  setFontRegular();
  doc.fontSize(8.2).fillColor(COLOR_MUTED).text(
    `ใบรับเงินอิเล็กทรอนิกส์ฉบับนี้ออกโดยระบบ อุ่นใจ ให้ยืม เพื่อเป็นหลักฐานยืนยันว่าผู้ให้กู้ได้ตรวจสอบและได้รับชำระเงินตามสัญญากู้ยืมเงินเลขที่ ${contract.contractNumber} เรียบร้อยแล้ว`,
    leftMargin + 12,
    noteBoxY + 21,
    { width: pageWidth - 24, lineGap: 2 }
  );
  doc.y = noteBoxY + 56;

  applyFootersToAllPages(
    doc,
    hasSarabun,
    `ใบรับเงินอิเล็กทรอนิกส์ อุ่นใจ ให้ยืม · ${payment.receiptNumber || payment.id}`
  );

  doc.end();
  return bufferPromise;
}
