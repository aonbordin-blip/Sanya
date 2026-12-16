import express, { type Request, type Response, type NextFunction } from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as {
  projectId: string;
};

const FIREBASE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')
);

interface AuthenticatedRequest extends Request {
  authUid?: string;
  authEmail?: string;
}

async function verifyFirebaseToken(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'ไม่พบข้อมูลยืนยันตัวตน (Bearer Token)' });
    return;
  }

  const token = authHeader.slice(7).trim();
  try {
    const { payload } = await jwtVerify(token, FIREBASE_JWKS, {
      issuer: `https://securetoken.google.com/${firebaseConfig.projectId}`,
      audience: firebaseConfig.projectId,
    });
    const uid = typeof payload.sub === 'string' ? payload.sub : '';
    if (!uid) {
      res.status(401).json({ error: 'โทเค็นยืนยันตัวตนไม่ถูกต้อง' });
      return;
    }
    req.authUid = uid;
    req.authEmail = typeof payload.email === 'string' ? payload.email : undefined;
    next();
  } catch (err) {
    console.error('Token verification failed:', err);
    res.status(401).json({ error: 'โทเค็นหมดอายุหรือไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่' });
  }
}

const FONT_REGULAR = path.resolve(__dirname, 'server', 'fonts', 'Sarabun-Regular.ttf');
const FONT_BOLD = path.resolve(__dirname, 'server', 'fonts', 'Sarabun-Bold.ttf');

function formatBaht(n: number): string {
  return (Number(n) || 0).toLocaleString('th-TH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatThaiDateShort(iso?: string): string {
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

function decodeDataUrlImage(dataUrl?: string): Buffer | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = /^data:image\/(png|jpeg|jpg);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) return null;
  try {
    return Buffer.from(match[2], 'base64');
  } catch {
    return null;
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  app.post('/api/pdf/contract', verifyFirebaseToken, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { contract, installments, signatures, verifyUrl } = req.body as {
        contract: Record<string, any>;
        installments: Array<Record<string, any>>;
        signatures: Array<Record<string, any>>;
        verifyUrl?: string;
      };

      if (!contract || !contract.contractNumber) {
        res.status(400).json({ error: 'ไม่พบข้อมูลสัญญา' });
        return;
      }

      if (req.authUid !== contract.lenderId && req.authUid !== contract.borrowerId) {
        res.status(403).json({ error: 'คุณไม่มีสิทธิ์ดาวน์โหลดเอกสารสัญญานี้' });
        return;
      }

      const qrTarget = verifyUrl || `${process.env.APP_URL || ''}/?verify=${encodeURIComponent(contract.contractNumber)}&hash=${encodeURIComponent(contract.documentHash || '')}`;
      const qrBuffer = await QRCode.toBuffer(qrTarget, {
        width: 140,
        margin: 1,
        color: { dark: '#0F2547', light: '#FFFFFF' },
      });

      const doc = new PDFDocument({
        size: 'A4',
        margin: 48,
        info: {
          Title: `สัญญากู้ยืมเงิน ${contract.contractNumber}`,
          Author: 'SanyaTrust Platform',
          Subject: 'สัญญากู้ยืมเงินส่วนบุคคล',
        },
      });

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="loan-contract-${contract.contractNumber}-v${contract.version || 1}.pdf"`
      );

      doc.pipe(res);

      const hasSarabun = fs.existsSync(FONT_REGULAR) && fs.existsSync(FONT_BOLD);
      if (hasSarabun) {
        doc.registerFont('ThaiRegular', FONT_REGULAR);
        doc.registerFont('ThaiBold', FONT_BOLD);
        doc.font('ThaiRegular');
      }

      const pageWidth = doc.page.width - 96;

      // Top Header Band
      doc.rect(48, 42, pageWidth, 4).fill('#0F2547');
      doc.fillColor('#0F2547');
      if (hasSarabun) doc.font('ThaiBold');
      doc.fontSize(18).text('สัญญากู้ยืมเงินส่วนบุคคล', 48, 56, { width: pageWidth - 95, align: 'left' });

      if (hasSarabun) doc.font('ThaiRegular');
      doc.fontSize(10).fillColor('#475569').text(
        `เลขที่สัญญา: ${contract.contractNumber}  |  เวอร์ชันเอกสาร: v${contract.version || 1}.0  |  สถานะ: ${contract.isLocked ? 'ล็อกเอกสารสมบูรณ์แล้ว' : 'ฉบับร่าง / อยู่ระหว่างลงนาม'}`,
        48,
        82,
        { width: pageWidth - 95 }
      );

      // QR Code on top right
      doc.image(qrBuffer, doc.page.width - 48 - 76, 52, { width: 76, height: 76 });
      doc.fontSize(7).fillColor('#64748B').text('สแกนตรวจสอบเอกสาร', doc.page.width - 48 - 82, 130, {
        width: 88,
        align: 'center',
      });

      doc.y = 148;
      doc.moveTo(48, doc.y).lineTo(48 + pageWidth, doc.y).strokeColor('#CBD5E1').lineWidth(0.75).stroke();
      doc.moveDown(0.7);

      const sectionTitle = (title: string) => {
        if (doc.y > 720) doc.addPage();
        doc.moveDown(0.4);
        if (hasSarabun) doc.font('ThaiBold');
        doc.fontSize(11.5).fillColor('#0F2547').text(title);
        if (hasSarabun) doc.font('ThaiRegular');
        doc.fontSize(10).fillColor('#1E293B');
        doc.moveDown(0.2);
      };

      const bodyLine = (text: string) => {
        doc.fontSize(10).fillColor('#1E293B').text(text, { lineGap: 3, align: 'left' });
      };

      bodyLine(
        `สัญญาฉบับนี้ทำขึ้น ณ ${contract.contractLocation || '-'} เมื่อวันที่ ${formatThaiDateShort(contract.contractDate)} ระหว่าง:`
      );
      doc.moveDown(0.3);

      const lender = contract.lenderSnapshot || {};
      const borrower = contract.borrowerSnapshot || {};

      bodyLine(
        `1. ผู้ให้กู้: ${lender.fullName || '-'} เลขประจำตัวประชาชน (ปกปิดเพื่อคุ้มครองข้อมูล): ${lender.nationalIdMasked || '-'} ที่อยู่ตามเอกสาร: ${lender.registeredAddress || '-'} โทรศัพท์: ${lender.phone || '-'}${lender.email ? ` อีเมล: ${lender.email}` : ''}`
      );
      doc.moveDown(0.2);
      bodyLine(
        `2. ผู้กู้: ${borrower.fullName || '-'} เลขประจำตัวประชาชน (ปกปิดเพื่อคุ้มครองข้อมูล): ${borrower.nationalIdMasked || '-'} ที่อยู่ตามเอกสาร: ${borrower.registeredAddress || '-'} ที่อยู่ปัจจุบัน: ${borrower.currentAddress || borrower.registeredAddress || '-'} โทรศัพท์: ${borrower.phone || '-'}${borrower.email ? ` อีเมล: ${borrower.email}` : ''}`
      );

      sectionTitle('ข้อ 1. จำนวนเงินกู้และการส่งมอบเงิน');
      bodyLine(
        `ผู้กู้ตกลงกู้ยืมเงินจากผู้ให้กู้เป็นจำนวนเงินต้นทั้งสิ้น ${formatBaht(contract.principalAmount)} บาท (${contract.principalThaiText || '-'}) โดยผู้ให้กู้ได้ส่งมอบเงินกู้ให้แก่ผู้กู้ในวันที่ ${formatThaiDateShort(contract.disbursementDate)} ด้วยวิธี${DISBURSEMENT_TH[contract.disbursementMethod] || contract.disbursementMethod}`
      );

      sectionTitle('ข้อ 2. อัตราดอกเบี้ยและหลักเกณฑ์การคำนวณ');
      bodyLine(
        `คู่สัญญาตกลงคิดดอกเบี้ยในอัตราร้อยละ ${Number(contract.annualInterestRate || 0).toFixed(2)} ต่อปี (ไม่เกินอัตราสูงสุดร้อยละ 15 ต่อปี ตามประมวลกฎหมายแพ่งและพาณิชย์ มาตรา 654 และ พ.ร.บ.ห้ามเรียกดอกเบี้ยเกินอัตรา พ.ศ. 2560) คำนวณแบบดอกเบี้ยธรรมดาไม่ทบต้น และไม่มีค่าธรรมเนียมแฝงใดๆ ระยะเวลากู้รวม ${contract.durationDays || 0} วัน คิดเป็นดอกเบี้ยรวม ${formatBaht(contract.totalInterest)} บาท รวมยอดเงินต้นและดอกเบี้ยทั้งสิ้น ${formatBaht(contract.totalRepayable)} บาท`
      );

      sectionTitle('ข้อ 3. วิธีการชำระคืนและตารางกำหนดชำระ');
      bodyLine(
        `รูปแบบการชำระคืน: ${REPAYMENT_TH[contract.repaymentType] || contract.repaymentType} เริ่มชำระวันที่ ${formatThaiDateShort(contract.repaymentStartDate)} และครบกำหนดชำระทั้งหมดภายในวันที่ ${formatThaiDateShort(contract.maturityDate)}`
      );

      if (Array.isArray(installments) && installments.length > 0) {
        doc.moveDown(0.3);
        const cols = [48, 92, 192, 286, 376, 466];
        const colWidths = [44, 100, 94, 90, 90, 81];

        const drawTableHeader = () => {
          const y = doc.y;
          doc.rect(48, y, pageWidth, 20).fill('#0F2547');
          if (hasSarabun) doc.font('ThaiBold');
          doc.fontSize(8.5).fillColor('#FFFFFF');
          doc.text('งวดที่', cols[0] + 4, y + 5, { width: colWidths[0] - 8 });
          doc.text('วันครบกำหนด', cols[1] + 4, y + 5, { width: colWidths[1] - 8 });
          doc.text('เงินต้น (บาท)', cols[2] + 4, y + 5, { width: colWidths[2] - 8, align: 'right' });
          doc.text('ดอกเบี้ย (บาท)', cols[3] + 4, y + 5, { width: colWidths[3] - 8, align: 'right' });
          doc.text('ยอดชำระ (บาท)', cols[4] + 4, y + 5, { width: colWidths[4] - 8, align: 'right' });
          doc.text('ชำระแล้ว', cols[5] + 4, y + 5, { width: colWidths[5] - 8, align: 'right' });
          if (hasSarabun) doc.font('ThaiRegular');
          doc.y = y + 20;
        };

        drawTableHeader();
        for (const inst of installments) {
          if (doc.y > 745) {
            doc.addPage();
            drawTableHeader();
          }
          const y = doc.y;
          doc.rect(48, y, pageWidth, 18).strokeColor('#E2E8F0').lineWidth(0.5).stroke();
          doc.fontSize(8.5).fillColor('#1E293B');
          doc.text(String(inst.installmentNumber), cols[0] + 4, y + 4, { width: colWidths[0] - 8 });
          doc.text(formatThaiDateShort(inst.dueDate), cols[1] + 4, y + 4, { width: colWidths[1] - 8 });
          doc.text(formatBaht(inst.principalDue), cols[2] + 4, y + 4, { width: colWidths[2] - 8, align: 'right' });
          doc.text(formatBaht(inst.interestDue), cols[3] + 4, y + 4, { width: colWidths[3] - 8, align: 'right' });
          doc.text(formatBaht(inst.totalDue), cols[4] + 4, y + 4, { width: colWidths[4] - 8, align: 'right' });
          doc.text(formatBaht(inst.paidAmount || 0), cols[5] + 4, y + 4, { width: colWidths[5] - 8, align: 'right' });
          doc.y = y + 18;
        }
        doc.moveDown(0.5);
      }

      sectionTitle('ข้อ 4. การผิดนัดชำระหนี้');
      bodyLine(
        'หากผู้กู้ผิดนัดไม่ชำระหนี้ตามกำหนด คู่สัญญาตกลงให้ผู้ให้กู้มีสิทธิทวงถามโดยสุจริตและเป็นธรรมตามกฎหมายว่าด้วยการทวงถามหนี้ และคิดดอกเบี้ยผิดนัดได้ไม่เกินอัตราที่ประมวลกฎหมายแพ่งและพาณิชย์กำหนด (ร้อยละ 5 ต่อปี หรืออัตราดอกเบี้ยตามสัญญาบวกส่วนเพิ่มตามกฎหมาย) โดยไม่คิดดอกเบี้ยทบต้น'
      );

      sectionTitle('ข้อ 5. การปิดบัญชีก่อนกำหนด (ลดต้นลดดอก)');
      bodyLine(
        'ผู้กู้มีสิทธิชำระคืนเงินต้นทั้งหมดหรือบางส่วนเพื่อปิดบัญชีก่อนวันครบกำหนดชำระได้ โดยผู้ให้กู้จะไม่เรียกเก็บค่าปรับหรือค่าธรรมเนียมการไถ่ถอนก่อนกำหนด และจะคำนวณยอดปิดบัญชีแบบลดต้นลดดอกตามเงินต้นคงเหลือและจำนวนวันที่ใช้เงินต้นจริงเท่านั้น'
      );

      sectionTitle('ข้อ 6. เงื่อนไขการแก้ไขเพิ่มเติมสัญญาและการระงับข้อพิพาท');
      bodyLine(
        'เมื่อคู่สัญญาทั้งสองฝ่ายลงนามครบถ้วนแล้ว เอกสารฉบับนี้จะถูกล็อกเวอร์ชัน หากมีการแก้ไขเปลี่ยนแปลงเงื่อนไขใดๆ จะต้องจัดทำเป็นเอกสารแก้ไขเพิ่มเติม (Addendum) ฉบับใหม่และได้รับการยืนยันลงลายมือชื่ออิเล็กทรอนิกส์จากทั้งสองฝ่าย การตีความและการระงับข้อพิพาทให้อยู่ภายใต้บังคับแห่งกฎหมายไทยและเขตอำนาจศาลไทย'
      );

      if (contract.additionalTerms) {
        sectionTitle('ข้อ 7. ข้อตกลงและเงื่อนไขเพิ่มเติม');
        bodyLine(String(contract.additionalTerms));
      }

      if (contract.witnessName) {
        sectionTitle('พยานรับรองการทำสัญญา');
        bodyLine(`พยาน: ${contract.witnessName}${contract.witnessRelation ? ` (${contract.witnessRelation})` : ''}`);
      }

      // Signature Section
      if (doc.y > 580) doc.addPage();
      sectionTitle('การลงลายมือชื่ออิเล็กทรอนิกส์และหลักฐานการพิสูจน์ตัวตน');

      const borrowerSig = (signatures || []).find((s) => s.signerRole === 'borrower');
      const lenderSig = (signatures || []).find((s) => s.signerRole === 'lender');

      const boxTop = doc.y + 4;
      const boxWidth = (pageWidth - 16) / 2;

      const drawSigBox = (
        x: number,
        roleTitle: string,
        name: string,
        sigRecord?: Record<string, any>
      ) => {
        doc.rect(x, boxTop, boxWidth, 128).strokeColor('#CBD5E1').lineWidth(0.75).stroke();
        if (hasSarabun) doc.font('ThaiBold');
        doc.fontSize(9.5).fillColor('#0F2547').text(roleTitle, x + 10, boxTop + 8, { width: boxWidth - 20 });
        if (hasSarabun) doc.font('ThaiRegular');
        doc.fontSize(9).fillColor('#334155').text(`ชื่อ: ${name || '-'}`, x + 10, boxTop + 24, { width: boxWidth - 20 });

        const imgBuf = decodeDataUrlImage(sigRecord?.signatureDataUrl);
        if (imgBuf) {
          try {
            doc.image(imgBuf, x + 18, boxTop + 42, { fit: [boxWidth - 36, 44], align: 'center' });
          } catch {
            doc.fontSize(8).fillColor('#64748B').text('[ลายมือชื่ออิเล็กทรอนิกส์ยืนยันแล้ว]', x + 10, boxTop + 56);
          }
        } else {
          doc.fontSize(8.5).fillColor('#94A3B8').text(
            sigRecord ? '[ลงนามอิเล็กทรอนิกส์แล้ว]' : '[รอการลงนาม]',
            x + 10,
            boxTop + 56,
            { width: boxWidth - 20, align: 'center' }
          );
        }

        doc.fontSize(7.5).fillColor('#475569').text(
          sigRecord
            ? `ยืนยันตัวตน: ${sigRecord.authMethod || 'Firebase + บัตรประชาชน'}\nเวลาลงนาม: ${sigRecord.readConfirmedAt || '-'}`
            : 'สถานะ: ยังไม่ลงนาม',
          x + 10,
          boxTop + 94,
          { width: boxWidth - 20 }
        );
      };

      drawSigBox(48, 'ลายมือชื่อผู้กู้ (Borrower)', borrower.fullName, borrowerSig);
      drawSigBox(48 + boxWidth + 16, 'ลายมือชื่อผู้ให้กู้ (Lender)', lender.fullName, lenderSig);

      doc.y = boxTop + 142;

      // Integrity & Legal Disclaimer Box
      if (doc.y > 710) doc.addPage();
      doc.rect(48, doc.y, pageWidth, 64).fill('#F8FAFC').strokeColor('#E2E8F0').lineWidth(0.75).stroke();
      doc.fontSize(7.8).fillColor('#334155').text(
        `Document Hash (SHA-256): ${contract.documentHash || 'ยังไม่ล็อกเอกสาร'}\n` +
          `อากรแสตมป์โดยประมาณตามประมวลรัษฎากร: ${formatBaht(contract.stampDutyAmount || 0)} บาท (1 บาท ต่อทุก 2,000 บาท หรือเศษของ 2,000 บาท)\n` +
          `หมายเหตุทางกฎหมาย: เอกสารนี้จัดทำขึ้นสำหรับสัญญากู้ยืมเงินส่วนบุคคลเป็นครั้งคราว ควรให้ผู้เชี่ยวชาญด้านกฎหมายตรวจสอบก่อนนำไปใช้จริง และลายมือชื่ออิเล็กทรอนิกส์แต่ละระดับมีผลทางกฎหมายขึ้นอยู่กับระดับความน่าเชื่อถือตาม พ.ร.บ.ธุรกรรมทางอิเล็กทรอนิกส์ พ.ศ. 2544`,
        56,
        doc.y + 8,
        { width: pageWidth - 16, lineGap: 2 }
      );

      doc.end();
    } catch (error) {
      console.error('Error generating contract PDF:', error);
      if (!res.headersSent) {
        res.status(500).json({ error: 'เกิดข้อผิดพลาดในการสร้างไฟล์ PDF สัญญา' });
      }
    }
  });

  app.post('/api/pdf/receipt', verifyFirebaseToken, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { contract, payment, remainingTotal } = req.body as {
        contract: Record<string, any>;
        payment: Record<string, any>;
        remainingTotal: number;
      };

      if (!contract || !payment) {
        res.status(400).json({ error: 'ข้อมูลไม่ครบถ้วนสำหรับออกใบรับเงิน' });
        return;
      }

      if (req.authUid !== contract.lenderId && req.authUid !== contract.borrowerId) {
        res.status(403).json({ error: 'คุณไม่มีสิทธิ์ดาวน์โหลดใบรับเงินนี้' });
        return;
      }

      const qrBuffer = await QRCode.toBuffer(
        `RECEIPT:${payment.receiptNumber || payment.id}|CONTRACT:${contract.contractNumber}|AMOUNT:${payment.amount}`,
        { width: 110, margin: 1, color: { dark: '#0F2547', light: '#FFFFFF' } }
      );

      const doc = new PDFDocument({
        size: 'A4',
        margin: 48,
        info: {
          Title: `ใบรับเงิน ${payment.receiptNumber || payment.id}`,
          Author: 'SanyaTrust Platform',
        },
      });

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="receipt-${payment.receiptNumber || payment.id}.pdf"`
      );
      doc.pipe(res);

      const hasSarabun = fs.existsSync(FONT_REGULAR) && fs.existsSync(FONT_BOLD);
      if (hasSarabun) {
        doc.registerFont('ThaiRegular', FONT_REGULAR);
        doc.registerFont('ThaiBold', FONT_BOLD);
        doc.font('ThaiRegular');
      }

      const pageWidth = doc.page.width - 96;
      doc.rect(48, 48, pageWidth, 4).fill('#0F2547');

      if (hasSarabun) doc.font('ThaiBold');
      doc.fontSize(18).fillColor('#0F2547').text('ใบรับเงินชำระหนี้เงินกู้', 48, 66);
      if (hasSarabun) doc.font('ThaiRegular');
      doc.fontSize(10).fillColor('#475569').text(
        `เลขที่ใบรับเงิน: ${payment.receiptNumber || '-'}\nอ้างอิงเลขที่สัญญา: ${contract.contractNumber}`,
        48,
        94
      );

      doc.image(qrBuffer, doc.page.width - 48 - 70, 60, { width: 70, height: 70 });

      doc.y = 148;
      doc.moveTo(48, doc.y).lineTo(48 + pageWidth, doc.y).strokeColor('#CBD5E1').lineWidth(0.75).stroke();
      doc.moveDown(1);

      const lender = contract.lenderSnapshot || {};
      const borrower = contract.borrowerSnapshot || {};

      doc.fontSize(10.5).fillColor('#1E293B');
      doc.text(`ผู้รับเงิน (ผู้ให้กู้): ${lender.fullName || '-'}`);
      doc.text(`ผู้ชำระเงิน (ผู้กู้): ${borrower.fullName || '-'}`);
      doc.text(`วันที่โอน/ชำระเงิน: ${formatThaiDateShort(payment.paymentDate)}`);
      doc.text(`วันที่ผู้ให้กู้ตรวจสอบและยืนยัน: ${payment.reviewedAt || '-'}`);
      doc.moveDown(0.8);

      const boxY = doc.y;
      doc.rect(48, boxY, pageWidth, 86).fill('#F8FAFC').strokeColor('#CBD5E1').lineWidth(0.75).stroke();
      if (hasSarabun) doc.font('ThaiBold');
      doc.fontSize(11).fillColor('#0F2547').text(`ชำระงวดที่ ${payment.installmentNumber}`, 64, boxY + 14);
      doc.fontSize(14).text(`จำนวนเงินที่ยืนยันรับชำระ: ${formatBaht(payment.amount)} บาท`, 64, boxY + 34);
      if (hasSarabun) doc.font('ThaiRegular');
      doc.fontSize(10).fillColor('#334155').text(
        `ยอดหนี้คงเหลือรวมที่คำนวณจากหลักฐานอนุมัติแล้ว: ${formatBaht(remainingTotal)} บาท`,
        64,
        boxY + 58
      );

      doc.y = boxY + 110;
      if (payment.referenceNo) {
        doc.text(`เลขอ้างอิงการโอน: ${payment.referenceNo}`);
      }
      if (payment.slipHash) {
        doc.fontSize(8.5).fillColor('#64748B').text(`Slip Evidence Hash (SHA-256): ${payment.slipHash}`);
      }

      doc.end();
    } catch (error) {
      console.error('Error generating receipt PDF:', error);
      if (!res.headersSent) {
        res.status(500).json({ error: 'เกิดข้อผิดพลาดในการสร้างใบรับเงิน PDF' });
      }
    }
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        allowedHosts: true,
        ws: {
          server: httpServer,
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = 3000;
  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`SanyaTrust server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
