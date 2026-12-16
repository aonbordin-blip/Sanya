import express, { type Request, type Response, type NextFunction } from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import dotenv from 'dotenv';
import { buildContractPdfBuffer, buildReceiptPdfBuffer } from './server/pdfGenerator';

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

      const pdfBuffer = await buildContractPdfBuffer({
        contract,
        installments: Array.isArray(installments) ? installments : [],
        signatures: Array.isArray(signatures) ? signatures : [],
        verifyUrl,
      });

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="loan-contract-${contract.contractNumber}-v${contract.version || 1}.pdf"`
      );
      res.send(pdfBuffer);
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

      const pdfBuffer = await buildReceiptPdfBuffer({
        contract,
        payment,
        remainingTotal: Number(remainingTotal) || 0,
      });

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="receipt-${payment.receiptNumber || payment.id}.pdf"`
      );
      res.send(pdfBuffer);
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
