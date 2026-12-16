import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
} from 'firebase/auth';
import {
  getDatabase,
  type Database,
} from 'firebase/database';
import {
  doc,
  getDocFromServer,
  getFirestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

const resolvedDatabaseUrl =
  (firebaseConfig as { databaseURL?: string }).databaseURL ||
  import.meta.env.VITE_FIREBASE_DATABASE_URL ||
  (firebaseConfig.projectId === 'sanyatrust-e35aa'
    ? 'https://sanyatrust-e35aa-default-rtdb.asia-southeast1.firebasedatabase.app'
    : undefined);

export const rtdb: Database | null = resolvedDatabaseUrl
  ? getDatabase(app, resolvedDatabaseUrl)
  : null;

export const rtdbUrl = resolvedDatabaseUrl || null;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
  };
  console.error('Database Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function formatFirestoreErrorMessage(error: unknown): string {
  const raw =
    error instanceof Error
      ? error.message
      : String(error || 'เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ');
  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    if (parsed && typeof parsed.error === 'string') {
      const target = parsed.path
        ? ` [เส้นทาง: ${parsed.path} (${parsed.operationType || 'write'})]`
        : '';
      const lower = parsed.error.toLowerCase();
      if (lower.includes('permission_denied') || lower.includes('permission denied')) {
        return `ไม่มีสิทธิ์เข้าถึง Realtime Database (${parsed.error})${target} — กรุณาตรวจสอบกฎใน Firebase Console > Realtime Database > Rules (ใช้ไฟล์ database.rules.json)`;
      }
      if (lower.includes('permission') || lower.includes('insufficient')) {
        return `ไม่มีสิทธิ์เข้าถึงฐานข้อมูล (${parsed.error})${target} — กรุณาตรวจสอบกฎใน Firebase Console ของโปรเจกต์`;
      }
      return `${parsed.error}${target}`;
    }
  } catch {
    // Plain error message
  }
  const lowerRaw = raw.toLowerCase();
  if (lowerRaw.includes('permission_denied') || lowerRaw.includes('permission denied')) {
    return `ไม่มีสิทธิ์เข้าถึง Realtime Database (${raw}) — กรุณาตรวจสอบกฎใน Firebase Console > Realtime Database > Rules (ใช้ไฟล์ database.rules.json)`;
  }
  return raw;
}

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('กรุณาตรวจสอบการตั้งค่าการเชื่อมต่อฐานข้อมูล Firebase');
      return false;
    }
    return true;
  }
}

void testFirestoreConnection();
