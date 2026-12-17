import { sha256Hex } from './thaiLegal';
import type { BiometricVerificationProof, UserRole } from '../types/loan';

const CREDENTIAL_STORAGE_PREFIX = 'sanyatrust_webauthn_cred_v1_';

export interface BiometricSupportStatus {
  supported: boolean;
  platformLabel: string;
  isInIframe: boolean;
  reason?: string;
}

function detectDevicePlatformLabel(): { platformLabel: string; deviceSummary: string } {
  if (typeof navigator === 'undefined') {
    return { platformLabel: 'Biometric บนอุปกรณ์', deviceSummary: 'Unknown Device' };
  }
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) {
    return {
      platformLabel: 'Face ID / Touch ID (iPhone / iPad)',
      deviceSummary: 'iOS Device (Face ID / Touch ID)',
    };
  }
  if (/Android/i.test(ua)) {
    const isSamsung = /SamsungBrowser|SM-/i.test(ua);
    return {
      platformLabel: isSamsung
        ? 'สแกนลายนิ้วมือ / ใบหน้า (Samsung / Android Biometric)'
        : 'สแกนลายนิ้วมือ / ใบหน้า (Android Biometric)',
      deviceSummary: isSamsung
        ? 'Android / Samsung Mobile Biometric'
        : 'Android Mobile Biometric',
    };
  }
  if (/Mac OS X|Macintosh/i.test(ua)) {
    return {
      platformLabel: 'Touch ID / macOS Passkey',
      deviceSummary: 'macOS Platform Authenticator',
    };
  }
  if (/Windows/i.test(ua)) {
    return {
      platformLabel: 'Windows Hello (ใบหน้า / ลายนิ้วมือ / PIN)',
      deviceSummary: 'Windows Hello Platform Authenticator',
    };
  }
  return {
    platformLabel: 'ระบบยืนยันตัวตนทางชีวมิติบนอุปกรณ์',
    deviceSummary: 'WebAuthn Platform Authenticator',
  };
}

function toBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(base64Url: string): Uint8Array<ArrayBuffer> {
  const padded = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const base64 = padded + '='.repeat(padLen);
  const binary = atob(base64);
  const buf = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function maskCredentialId(credId: string): string {
  const clean = credId.trim();
  if (clean.length <= 16) return clean;
  return `${clean.slice(0, 8)}...${clean.slice(-6)}`;
}

function readStoredCredentialId(uid: string): string | null {
  try {
    return window.localStorage.getItem(`${CREDENTIAL_STORAGE_PREFIX}${uid}`);
  } catch {
    return null;
  }
}

function saveStoredCredentialId(uid: string, credentialId: string): void {
  try {
    window.localStorage.setItem(`${CREDENTIAL_STORAGE_PREFIX}${uid}`, credentialId);
  } catch {
    // Ignore storage quota errors
  }
}

function clearStoredCredentialId(uid: string): void {
  try {
    window.localStorage.removeItem(`${CREDENTIAL_STORAGE_PREFIX}${uid}`);
  } catch {
    // Ignore
  }
}

export async function detectBiometricSupport(): Promise<BiometricSupportStatus> {
  const { platformLabel } = detectDevicePlatformLabel();
  let isInIframe = false;
  try {
    isInIframe = typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    isInIframe = true;
  }

  if (
    typeof window === 'undefined' ||
    !window.isSecureContext ||
    typeof window.PublicKeyCredential === 'undefined' ||
    !navigator.credentials
  ) {
    return {
      supported: false,
      platformLabel,
      isInIframe,
      reason:
        'เบราว์เซอร์นี้ไม่รองรับการยืนยันตัวตนทางชีวมิติ (WebAuthn) หรือไม่ได้เปิดผ่านการเชื่อมต่อ HTTPS',
    };
  }

  try {
    const available =
      typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function'
        ? await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
        : false;

    if (!available) {
      return {
        supported: false,
        platformLabel,
        isInIframe,
        reason:
          'อุปกรณ์นี้ยังไม่ได้ตั้งค่าสแกนลายนิ้วมือ ใบหน้า (Face ID) หรือรหัสล็อกหน้าจอ หรือเบราว์เซอร์ไม่เปิดใช้งาน Platform Biometric',
      };
    }

    return {
      supported: true,
      platformLabel,
      isInIframe,
    };
  } catch {
    return {
      supported: false,
      platformLabel,
      isInIframe,
      reason: 'ไม่สามารถตรวจสอบเซ็นเซอร์ชีวมิติของอุปกรณ์ได้',
    };
  }
}

export async function verifySignerWithBiometric(params: {
  uid: string;
  signerName: string;
  role: UserRole;
  contractId: string;
  contractNumber: string;
}): Promise<BiometricVerificationProof> {
  const support = await detectBiometricSupport();
  if (!support.supported) {
    throw new Error(
      support.reason || 'อุปกรณ์นี้ไม่รองรับการยืนยันตัวตนด้วยลายนิ้วมือหรือใบหน้า'
    );
  }

  const { platformLabel, deviceSummary } = detectDevicePlatformLabel();
  const rpId = window.location.hostname;
  const nowIso = new Date().toISOString();

  // Bind cryptographic challenge to this exact contract, signer, and timestamp
  const randomNonce = new Uint8Array(16);
  crypto.getRandomValues(randomNonce);
  const challengeText = `${params.contractId}:${params.contractNumber}:${params.role}:${params.uid}:${nowIso}:${toBase64Url(randomNonce.buffer)}`;
  const challengeDigestHex = await sha256Hex(challengeText);
  const challengeBytes = new TextEncoder().encode(challengeDigestHex.slice(0, 32));

  const existingCredId = readStoredCredentialId(params.uid);

  const performCreate = async (): Promise<PublicKeyCredential> => {
    const uidBytes = new TextEncoder().encode(params.uid.slice(0, 64));
    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge: challengeBytes,
        rp: {
          name: 'อุ่นใจ ให้ยืม',
          id: rpId,
        },
        user: {
          id: uidBytes,
          name: `${params.role}-${params.uid.slice(0, 12)}`,
          displayName: (params.signerName || 'ผู้ลงนาม อุ่นใจ ให้ยืม').slice(0, 64),
        },
        pubKeyCredParams: [
          { alg: -7, type: 'public-key' },
          { alg: -257, type: 'public-key' },
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
          requireResidentKey: false,
        },
        timeout: 60000,
        attestation: 'none',
      },
    })) as PublicKeyCredential | null;

    if (!cred) {
      throw new Error('ไม่ได้รับการตอบกลับจากการสแกนชีวมิติบนอุปกรณ์');
    }
    return cred;
  };

  const performGet = async (credId: string): Promise<PublicKeyCredential> => {
    const cred = (await navigator.credentials.get({
      publicKey: {
        challenge: challengeBytes,
        rpId,
        allowCredentials: [
          {
            id: fromBase64Url(credId),
            type: 'public-key',
            transports: ['internal', 'hybrid'],
          },
        ],
        userVerification: 'required',
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;

    if (!cred) {
      throw new Error('ไม่ได้รับการตอบกลับจากการสแกนชีวมิติบนอุปกรณ์');
    }
    return cred;
  };

  let verifiedCred: PublicKeyCredential;
  try {
    if (existingCredId) {
      try {
        verifiedCred = await performGet(existingCredId);
      } catch (getErr: any) {
        // If user wiped browser passkeys or switched phone, register a fresh passkey cleanly
        if (getErr?.name === 'InvalidStateError' || getErr?.name === 'NotFoundError') {
          clearStoredCredentialId(params.uid);
          verifiedCred = await performCreate();
        } else {
          throw getErr;
        }
      }
    } else {
      verifiedCred = await performCreate();
    }
  } catch (err: any) {
    const errName = err?.name || '';
    if (errName === 'NotAllowedError') {
      throw new Error(
        'ยกเลิกหรือหมดเวลาการสแกนยืนยันตัวตนทางชีวมิติ (Biometric) กรุณากดปุ่มเพื่อสแกนลายนิ้วมือ / ใบหน้าใหม่อีกครั้ง'
      );
    }
    if (errName === 'SecurityError') {
      throw new Error(
        'หน้าต่างที่ฝังอยู่ไม่อนุญาตให้เรียกใช้เซ็นเซอร์ Biometric โดยตรง กรุณาเปิดลิงก์แอปในเบราว์เซอร์หลักของมือถือ (Chrome / Safari) แล้วสแกนยืนยันอีกครั้ง'
      );
    }
    throw new Error(
      err?.message || 'ไม่สามารถยืนยันตัวตนด้วยไบโอเมตริกซ์ของอุปกรณ์ได้ในขณะนี้'
    );
  }

  const credIdB64 = verifiedCred.id || toBase64Url(verifiedCred.rawId);
  saveStoredCredentialId(params.uid, credIdB64);

  const verifiedAt = new Date().toISOString();
  const assertionHash = await sha256Hex(`${challengeDigestHex}:${credIdB64}:${verifiedAt}`);

  return {
    biometricVerified: true,
    biometricMethod: platformLabel.slice(0, 150),
    biometricCredentialId: maskCredentialId(credIdB64).slice(0, 80),
    biometricChallengeHash: assertionHash,
    biometricVerifiedAt: verifiedAt,
    biometricDeviceInfo: deviceSummary.slice(0, 150),
  };
}
