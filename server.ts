import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'crypto';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import dotenv from 'dotenv';
import { buildContractPdfBuffer, buildReceiptPdfBuffer } from './server/pdfGenerator';

const DEFAULT_WIPE_CODE_SHA256 =
  '927ac43675f96f116be5ed0a1af8c88482be48bcd54144b09cb2727a15e294f7';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as {
  projectId: string;
  firestoreDatabaseId?: string;
  databaseURL?: string;
};

const RTDB_BASE_URL = (
  process.env.VITE_FIREBASE_DATABASE_URL ||
  firebaseConfig.databaseURL ||
  (firebaseConfig.projectId === 'unjai-68d90'
    ? 'https://unjai-68d90-default-rtdb.asia-southeast1.firebasedatabase.app'
    : firebaseConfig.projectId === 'sanyatrust-e35aa'
      ? 'https://sanyatrust-e35aa-default-rtdb.asia-southeast1.firebasedatabase.app'
      : '')
).replace(/\/+$/, '');

const FIRESTORE_DB_ID = firebaseConfig.firestoreDatabaseId || '(default)';

const FIREBASE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')
);

interface AuthenticatedRequest extends Request {
  authUid?: string;
  authEmail?: string;
  authEmailVerified?: boolean;
  authName?: string;
  authToken?: string;
}

const PRIMARY_LENDER_BOOTSTRAP_EMAILS = new Set(
  [
    'aon.bordin@gmail.com',
    'thongban1993@gmail.com',
    (process.env.LENDER_EMAIL || '').trim().toLowerCase(),
  ].filter(Boolean)
);

function isValidFirebaseId(id: unknown): id is string {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id);
}

function decodeFirestoreValue(val: Record<string, any> | undefined): any {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('nullValue' in val) return null;
  if ('timestampValue' in val) return val.timestampValue;
  if ('mapValue' in val) {
    const out: Record<string, any> = {};
    const fields = val.mapValue?.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(v as Record<string, any>);
    }
    return out;
  }
  if ('arrayValue' in val) {
    const values = val.arrayValue?.values || [];
    return Array.isArray(values) ? values.map((v) => decodeFirestoreValue(v)) : [];
  }
  return undefined;
}

function decodeFirestoreDocument(docJson: Record<string, any> | null | undefined): Record<string, any> | null {
  if (!docJson || typeof docJson !== 'object' || !docJson.fields) return null;
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(docJson.fields)) {
    out[k] = decodeFirestoreValue(v as Record<string, any>);
  }
  if (typeof docJson.name === 'string') {
    const segments = docJson.name.split('/');
    out.id = out.id || segments[segments.length - 1];
  }
  return out;
}

async function fetchRtdbJson(dbPath: string, idToken: string): Promise<any | null> {
  if (!RTDB_BASE_URL) return null;
  const encodedPath = dbPath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  const url = `${RTDB_BASE_URL}/${encodedPath}.json?auth=${encodeURIComponent(idToken)}`;
  const resp = await fetch(url);
  if (!resp.ok) return null;
  const data = await resp.json();
  return data === null ? null : data;
}

async function fetchFirestoreJson(docOrCollectionPath: string, idToken: string): Promise<any | null> {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseConfig.projectId
  )}/databases/${encodeURIComponent(FIRESTORE_DB_ID)}/documents/${docOrCollectionPath}`;
  const resp = await fetch(url, {
    headers: { Authorization: `Bearer ${idToken}` },
  });
  if (!resp.ok) return null;
  return resp.json();
}

interface AuthoritativeContractData {
  contract: Record<string, any>;
  installments: Array<Record<string, any>>;
  signatures: Array<Record<string, any>>;
  paymentsById: Record<string, Record<string, any>>;
}

async function loadAuthoritativeContract(
  contractId: string,
  requesterUid: string,
  idToken: string
): Promise<AuthoritativeContractData | null> {
  // 1. Primary RTDB node: สัญญา/{contractId}
  const rtdbContractNode = await fetchRtdbJson(`สัญญา/${contractId}`, idToken);
  if (rtdbContractNode && typeof rtdbContractNode === 'object' && rtdbContractNode.info) {
    const info = { ...rtdbContractNode.info, id: rtdbContractNode.info.id || contractId };
    const installmentsObj = (rtdbContractNode.installments || {}) as Record<string, Record<string, any>>;
    const signaturesObj = (rtdbContractNode.signatures || {}) as Record<string, Record<string, any>>;
    const paymentsObj = (rtdbContractNode.payments || {}) as Record<string, Record<string, any>>;

    const installments: Array<Record<string, any>> = Object.entries(installmentsObj)
      .map(([id, item]): Record<string, any> => ({ ...item, id: item?.id || id }))
      .sort((a, b) => (Number(a.installmentNumber) || 0) - (Number(b.installmentNumber) || 0));
    const signatures: Array<Record<string, any>> = Object.entries(signaturesObj).map(
      ([id, item]): Record<string, any> => ({
        ...item,
        id: item?.id || id,
      })
    );
    const paymentsById: Record<string, Record<string, any>> = {};
    for (const [id, item] of Object.entries(paymentsObj)) {
      if (item && typeof item === 'object') {
        paymentsById[id] = { ...item, id: item.id || id };
      }
    }

    return { contract: info, installments, signatures, paymentsById };
  }

  // 2. Draft RTDB node: แบบร่าง/{uid}/{contractId}
  const rtdbDraftNode = await fetchRtdbJson(`แบบร่าง/${requesterUid}/${contractId}`, idToken);
  if (rtdbDraftNode && typeof rtdbDraftNode === 'object' && rtdbDraftNode.info) {
    const info = { ...rtdbDraftNode.info, id: rtdbDraftNode.info.id || contractId };
    const installmentsObj = (rtdbDraftNode.installments || {}) as Record<string, Record<string, any>>;
    const installments: Array<Record<string, any>> = Object.entries(installmentsObj)
      .map(([id, item]): Record<string, any> => ({ ...item, id: item?.id || id }))
      .sort((a, b) => (Number(a.installmentNumber) || 0) - (Number(b.installmentNumber) || 0));
    return { contract: info, installments, signatures: [], paymentsById: {} };
  }

  // 3. Fallback Firestore mirror: contracts/{contractId}
  const fsDoc = await fetchFirestoreJson(`contracts/${encodeURIComponent(contractId)}`, idToken);
  const decodedContract = decodeFirestoreDocument(fsDoc);
  if (!decodedContract) return null;

  const [fsInst, fsSig, fsPay] = await Promise.all([
    fetchFirestoreJson(`contracts/${encodeURIComponent(contractId)}/installments?pageSize=200`, idToken),
    fetchFirestoreJson(`contracts/${encodeURIComponent(contractId)}/signatures?pageSize=10`, idToken),
    fetchFirestoreJson(`contracts/${encodeURIComponent(contractId)}/payments?pageSize=200`, idToken),
  ]);

  const installments = Array.isArray(fsInst?.documents)
    ? fsInst.documents
        .map((d: Record<string, any>) => decodeFirestoreDocument(d))
        .filter((d: Record<string, any> | null): d is Record<string, any> => Boolean(d))
        .sort((a: Record<string, any>, b: Record<string, any>) =>
          (Number(a.installmentNumber) || 0) - (Number(b.installmentNumber) || 0)
        )
    : [];

  const signatures = Array.isArray(fsSig?.documents)
    ? fsSig.documents
        .map((d: Record<string, any>) => decodeFirestoreDocument(d))
        .filter((d: Record<string, any> | null): d is Record<string, any> => Boolean(d))
    : [];

  const paymentsById: Record<string, Record<string, any>> = {};
  if (Array.isArray(fsPay?.documents)) {
    for (const d of fsPay.documents) {
      const decoded = decodeFirestoreDocument(d);
      if (decoded && decoded.id) {
        paymentsById[decoded.id] = decoded;
      }
    }
  }

  return { contract: decodedContract, installments, signatures, paymentsById };
}

function sanitizeVerifyUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return undefined;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return undefined;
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
    req.authEmailVerified = payload.email_verified === true;
    req.authName = typeof payload.name === 'string' ? payload.name : undefined;
    req.authToken = token;
    next();
  } catch (err) {
    console.error('Token verification failed:', err);
    res.status(401).json({ error: 'โทเค็นหมดอายุหรือไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่' });
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  app.get('/api/auth/role', verifyFirebaseToken, async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.authUid || !req.authToken) {
        res.status(401).json({ error: 'ไม่พบข้อมูลยืนยันตัวตน' });
        return;
      }
      if (!req.authEmailVerified) {
        res.status(403).json({ error: 'กรุณายืนยันอีเมลก่อนเข้าใช้งานระบบ' });
        return;
      }

      const rtdbLenderConfig = await fetchRtdbJson('system/lenderConfig', req.authToken);
      let lenderConfig: Record<string, any> | null =
        rtdbLenderConfig && typeof rtdbLenderConfig === 'object' && rtdbLenderConfig.uid
          ? rtdbLenderConfig
          : null;

      if (!lenderConfig) {
        const fsDoc = await fetchFirestoreJson('system/lenderConfig', req.authToken);
        const decoded = decodeFirestoreDocument(fsDoc);
        if (decoded && decoded.uid) {
          lenderConfig = decoded;
        }
      }

      const normalizedEmail = (req.authEmail || '').trim().toLowerCase();
      const primaryLenderUid = lenderConfig?.uid ? String(lenderConfig.uid) : null;
      const lenderConfigured = Boolean(primaryLenderUid);

      let role: 'lender' | 'borrower' = 'borrower';
      let bootstrapEligible = false;

      if (lenderConfigured) {
        role = req.authUid === primaryLenderUid ? 'lender' : 'borrower';
      } else if (normalizedEmail && PRIMARY_LENDER_BOOTSTRAP_EMAILS.has(normalizedEmail)) {
        role = 'lender';
        bootstrapEligible = true;
      }

      res.json({
        uid: req.authUid,
        email: req.authEmail || '',
        emailVerified: true,
        role,
        lenderConfigured,
        primaryLenderUid,
        bootstrapEligible,
      });
    } catch (error) {
      console.error('Error resolving authoritative role:', error);
      if (!res.headersSent) {
        res.status(500).json({ error: 'ไม่สามารถตรวจสอบสิทธิ์ผู้ใช้งานได้' });
      }
    }
  });

  app.post('/api/admin/verify-wipe-code', verifyFirebaseToken, async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.authUid || !req.authToken) {
        res.status(401).json({ error: 'ไม่พบข้อมูลยืนยันตัวตน' });
        return;
      }
      if (!req.authEmailVerified) {
        res.status(403).json({
          authorized: false,
          reason: 'not_lender',
          error: 'กรุณายืนยันอีเมลก่อนดำเนินการ',
        });
        return;
      }

      const rtdbLenderConfig = await fetchRtdbJson('system/lenderConfig', req.authToken);
      let lenderConfig: Record<string, any> | null =
        rtdbLenderConfig && typeof rtdbLenderConfig === 'object' && rtdbLenderConfig.uid
          ? rtdbLenderConfig
          : null;

      if (!lenderConfig) {
        const fsDoc = await fetchFirestoreJson('system/lenderConfig', req.authToken);
        const decoded = decodeFirestoreDocument(fsDoc);
        if (decoded && decoded.uid) {
          lenderConfig = decoded;
        }
      }

      const normalizedEmail = (req.authEmail || '').trim().toLowerCase();
      const isAuthorizedLender = lenderConfig?.uid
        ? String(lenderConfig.uid) === req.authUid
        : normalizedEmail !== '' && PRIMARY_LENDER_BOOTSTRAP_EMAILS.has(normalizedEmail);

      if (!isAuthorizedLender) {
        res.status(403).json({
          authorized: false,
          reason: 'not_lender',
          error: 'เฉพาะผู้ให้กู้หลักเท่านั้นที่มีสิทธิ์ล้างข้อมูลระบบ',
        });
        return;
      }

      const submittedCode = String((req.body as { code?: unknown })?.code || '').trim();
      const submittedHash = crypto.createHash('sha256').update(submittedCode, 'utf8').digest('hex');

      const isSha256Hex = (val: unknown): val is string =>
        typeof val === 'string' && /^[a-f0-9]{64}$/i.test(val.trim());

      // Resolve expected hash priority: Firestore users/{uid} -> RTDB profile -> .env -> default Aonbordin hash
      const [fsUserDoc, rtdbProfile] = await Promise.all([
        fetchFirestoreJson(`users/${encodeURIComponent(req.authUid)}`, req.authToken).catch(() => null),
        fetchRtdbJson(`ข้อมูลบุคคล/${req.authUid}/profile`, req.authToken).catch(() => null),
      ]);
      const decodedFsUser = decodeFirestoreDocument(fsUserDoc);
      const fsHash = isSha256Hex(decodedFsUser?.adminWipeCodeHash)
        ? decodedFsUser.adminWipeCodeHash.trim().toLowerCase()
        : null;
      const rtdbHash =
        rtdbProfile && typeof rtdbProfile === 'object' && isSha256Hex(rtdbProfile.adminWipeCodeHash)
          ? String(rtdbProfile.adminWipeCodeHash).trim().toLowerCase()
          : null;
      const envHash = isSha256Hex(process.env.ADMIN_WIPE_CODE_HASH)
        ? process.env.ADMIN_WIPE_CODE_HASH!.trim().toLowerCase()
        : null;

      const expectedHash = fsHash || rtdbHash || envHash || DEFAULT_WIPE_CODE_SHA256;

      const a = Buffer.from(submittedHash, 'hex');
      const b = Buffer.from(expectedHash, 'hex');
      const matched = a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);

      if (!matched) {
        res.status(403).json({
          authorized: false,
          reason: 'invalid_code',
          error: 'รหัสยืนยันการล้างข้อมูลไม่ถูกต้อง',
        });
        return;
      }

      res.json({ authorized: true });
    } catch (error) {
      console.error('Error verifying wipe code:', error);
      if (!res.headersSent) {
        res.status(500).json({ error: 'ไม่สามารถตรวจสอบรหัสยืนยันได้' });
      }
    }
  });

  app.post('/api/pdf/contract', verifyFirebaseToken, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { contract, verifyUrl } = req.body as {
        contract?: { id?: string };
        verifyUrl?: string;
      };

      const contractId = contract?.id;
      if (!isValidFirebaseId(contractId) || !req.authUid || !req.authToken) {
        res.status(400).json({ error: 'รหัสสัญญาไม่ถูกต้องหรือไม่สมบูรณ์' });
        return;
      }

      const authData = await loadAuthoritativeContract(contractId, req.authUid, req.authToken);
      if (!authData) {
        res.status(404).json({ error: 'ไม่พบข้อมูลสัญญาในฐานข้อมูล หรือไม่มีสิทธิ์เข้าถึง' });
        return;
      }

      const dbContract = authData.contract;
      if (req.authUid !== dbContract.lenderId && req.authUid !== dbContract.borrowerId) {
        res.status(403).json({ error: 'คุณไม่มีสิทธิ์ดาวน์โหลดเอกสารสัญญานี้' });
        return;
      }

      const pdfBuffer = await buildContractPdfBuffer({
        contract: dbContract,
        installments: authData.installments,
        signatures: authData.signatures,
        verifyUrl: sanitizeVerifyUrl(verifyUrl),
      });

      const safeFileNumber = String(dbContract.contractNumber || contractId).replace(/[^a-zA-Z0-9_-]/g, '');
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="loan-contract-${safeFileNumber}-v${Number(dbContract.version) || 1}.pdf"`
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
      const { contract, payment } = req.body as {
        contract?: { id?: string };
        payment?: { id?: string };
      };

      const contractId = contract?.id;
      const paymentId = payment?.id;
      if (!isValidFirebaseId(contractId) || !isValidFirebaseId(paymentId) || !req.authUid || !req.authToken) {
        res.status(400).json({ error: 'ข้อมูลสัญญาหรือรายการรับชำระไม่ถูกต้อง' });
        return;
      }

      const authData = await loadAuthoritativeContract(contractId, req.authUid, req.authToken);
      if (!authData) {
        res.status(404).json({ error: 'ไม่พบข้อมูลสัญญาในฐานข้อมูล หรือไม่มีสิทธิ์เข้าถึง' });
        return;
      }

      const dbContract = authData.contract;
      if (req.authUid !== dbContract.lenderId && req.authUid !== dbContract.borrowerId) {
        res.status(403).json({ error: 'คุณไม่มีสิทธิ์ดาวน์โหลดใบรับเงินนี้' });
        return;
      }

      const dbPayment = authData.paymentsById[paymentId];
      if (!dbPayment) {
        res.status(404).json({ error: 'ไม่พบรายการรับชำระในฐานข้อมูล' });
        return;
      }

      if (dbPayment.status !== 'approved') {
        res.status(403).json({ error: 'สามารถออกใบรับเงินได้เฉพาะรายการที่ผู้ให้กู้ยืนยันแล้วเท่านั้น' });
        return;
      }

      const authoritativeRemainingTotal = Math.max(
        0,
        (Number(dbContract.totalRepayable) || 0) - (Number(dbContract.verifiedPaidTotal) || 0)
      );

      const pdfBuffer = await buildReceiptPdfBuffer({
        contract: dbContract,
        payment: dbPayment,
        remainingTotal: authoritativeRemainingTotal,
      });

      const safeReceiptNo = String(dbPayment.receiptNumber || dbPayment.id || paymentId).replace(
        /[^a-zA-Z0-9_-]/g,
        ''
      );
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="receipt-${safeReceiptNo}.pdf"`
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
