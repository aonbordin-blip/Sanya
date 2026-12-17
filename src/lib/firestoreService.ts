import {
  equalTo,
  get as rtdbGet,
  onValue,
  orderByChild,
  query as rtdbQuery,
  ref,
  remove as rtdbRemove,
  set as rtdbSet,
  update as rtdbUpdate,
} from 'firebase/database';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  rtdb,
} from './firebase';
import {
  calculateContractCollectionFees,
  calculateEarlyPayoff,
  computeCanonicalDocumentHash,
  FIELD_VISIT_COLLECTION_FEE,
  findOverdueOver7DaysInstallments,
  formatCurrencyTHB,
  formatThaiNationalId,
  generateBorrowerCode,
  generateContractNumber,
  generateRandomToken,
  generateRequestNumber,
  generateSixDigitPin,
  getCurrentTimeHHMM,
  isRegisteredLenderEmail,
  normalizeThaiIdInput,
  numberToThaiBahtText,
  OVERDUE_ALERT_THRESHOLD_DAYS,
  resolveRoleForEmail,
  round2,
  sha256Hex,
  validateImageDataUrl,
  validateRejectionReason,
} from './thaiLegal';
import type {
  AppNotification,
  AppNotificationType,
  AuditLogEntry,
  AuthoritativeRoleResponse,
  BiometricVerificationProof,
  BorrowerAccountStatus,
  BorrowerKycAttachment,
  BorrowerKycDocuments,
  BorrowerPdpaConsentSnapshot,
  BorrowerRegistryRecord,
  ContractAmendment,
  ContractSignature,
  ContractStatus,
  DateCategoryEntry,
  DisbursementMethod,
  LenderPaymentChannel,
  LenderSystemConfig,
  LoanCalculationResult,
  LoanContract,
  LoanInstallment,
  LoanInvite,
  LoanPayment,
  LoanRequest,
  PdpaRequest,
  PersonDirectoryEntry,
  RepaymentType,
  SupportInquiry,
  UserContractRecord,
  UserPrivatePII,
  UserPublicProfile,
  UserRole,
} from '../types/loan';

// ---------------------------------------------------------------------------
// Realtime Database Structured Category Helpers
// Categories:
//   - วันเดือนปี/{uid}/{YYYY}/{MM}/{DD}/{contractId}
//   - แบบร่าง/{uid}/{contractId}
//   - สัญญา/{contractId}  (+ สัญญาตามผู้ใช้/{uid}/{contractId})
//   - ข้อมูลบุคคล/{uid}/profile | privatePii | directory/{personKey}
// ---------------------------------------------------------------------------

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

function sanitizeRtdbKey(raw: string): string {
  const cleaned = (raw || '')
    .trim()
    .replace(/[.#$[\]/\s]+/g, '_')
    .replace(/[^a-zA-Z0-9_\-\u0E00-\u0E7F]/g, '')
    .slice(0, 80);
  return cleaned || `person_${generateRandomToken(8)}`;
}

function parseDateParts(isoDate: string): {
  contractDate: string;
  contractYear: number;
  contractMonth: number;
  contractDay: number;
  yearStr: string;
  monthStr: string;
  dayStr: string;
} {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((isoDate || '').trim());
  const now = new Date();
  const year = match ? Math.min(2200, Math.max(2000, parseInt(match[1], 10))) : now.getFullYear();
  const month = match ? Math.min(12, Math.max(1, parseInt(match[2], 10))) : now.getMonth() + 1;
  const day = match ? Math.min(31, Math.max(1, parseInt(match[3], 10))) : now.getDate();
  const yearStr = String(year).padStart(4, '0');
  const monthStr = String(month).padStart(2, '0');
  const dayStr = String(day).padStart(2, '0');
  return {
    contractDate: `${yearStr}-${monthStr}-${dayStr}`,
    contractYear: year,
    contractMonth: month,
    contractDay: day,
    yearStr,
    monthStr,
    dayStr,
  };
}

function normalizeTimeHHMM(rawTime?: string): string {
  const trimmed = (rawTime || '').trim();
  if (/^\d{2}:\d{2}$/.test(trimmed)) return trimmed;
  return getCurrentTimeHHMM();
}

function buildPersonDirectoryPayload(params: {
  uid: string;
  counterpartyUid?: string;
  roleTag: 'borrower' | 'lender';
  snapshot: {
    fullName: string;
    nationalId?: string;
    nationalIdMasked: string;
    nationalIdHash: string;
    registeredAddress: string;
    currentAddress?: string;
    phone: string;
    email?: string;
  };
  occupation?: string;
  monthlyIncome?: number;
  contractId: string;
  contractNumber: string;
  contractDate: string;
  contractTime: string;
}): { key: string; entry: PersonDirectoryEntry } | null {
  const name = params.snapshot.fullName.trim();
  if (!name && !params.snapshot.nationalIdHash && !params.snapshot.phone) {
    return null;
  }
  const key = params.snapshot.nationalIdHash
    ? `${params.roleTag}_${params.snapshot.nationalIdHash.slice(0, 16)}`
    : `${params.roleTag}_${sanitizeRtdbKey(name || params.snapshot.phone)}`;
  const rawDigits = normalizeThaiIdInput(
    params.snapshot.nationalId || params.snapshot.nationalIdMasked || ''
  );
  const formattedId =
    rawDigits.length === 13
      ? formatThaiNationalId(rawDigits)
      : params.snapshot.nationalId || params.snapshot.nationalIdMasked || '';
  return {
    key,
    entry: stripUndefined({
      id: key,
      uid: params.counterpartyUid ?? (params.roleTag === 'borrower' ? '' : params.uid),
      roleTag: params.roleTag,
      fullName: name || 'ไม่ระบุชื่อ',
      nationalId: formattedId,
      nationalIdMasked: formattedId,
      nationalIdHash: params.snapshot.nationalIdHash || '',
      registeredAddress: params.snapshot.registeredAddress || '',
      currentAddress: params.snapshot.currentAddress || params.snapshot.registeredAddress || '',
      phone: params.snapshot.phone || '',
      email: params.snapshot.email || '',
      ...(params.occupation ? { occupation: params.occupation.trim().slice(0, 120) } : {}),
      ...(params.monthlyIncome !== undefined && Number.isFinite(params.monthlyIncome)
        ? { monthlyIncome: Math.max(0, round2(params.monthlyIncome)) }
        : {}),
      lastContractId: params.contractId,
      lastContractNumber: params.contractNumber,
      lastContractDate: params.contractDate,
      lastContractTime: params.contractTime,
      updatedAt: new Date().toISOString(),
    }),
  };
}

function buildDateEntry(params: {
  contractId: string;
  contractNumber: string;
  contractDate: string;
  contractTime: string;
  role: UserRole;
  status: ContractStatus;
  lenderName: string;
  borrowerName: string;
  principalAmount: number;
  annualInterestRate: number;
  totalInterest: number;
  totalRepayable: number;
}): { pathSuffix: string; entry: DateCategoryEntry } {
  const d = parseDateParts(params.contractDate);
  const entry: DateCategoryEntry = {
    contractId: params.contractId,
    contractNumber: params.contractNumber,
    contractDate: d.contractDate,
    contractTime: normalizeTimeHHMM(params.contractTime),
    contractYear: d.contractYear,
    contractMonth: d.contractMonth,
    contractDay: d.contractDay,
    role: params.role,
    status: params.status,
    isDraft: params.status === 'draft',
    lenderName: params.lenderName || 'ผู้ให้กู้',
    borrowerName: params.borrowerName || 'ยังไม่ระบุชื่อผู้กู้',
    principalAmount: Math.max(0, round2(params.principalAmount || 0)),
    annualInterestRate: Math.max(0, round2(params.annualInterestRate || 0)),
    totalInterest: Math.max(0, round2(params.totalInterest || 0)),
    totalRepayable: Math.max(0, round2(params.totalRepayable || 0)),
    updatedAt: new Date().toISOString(),
  };
  return {
    pathSuffix: `${d.yearStr}/${d.monthStr}/${d.dayStr}/${params.contractId}`,
    entry,
  };
}

async function runFirestoreMirror(task: () => Promise<void>): Promise<void> {
  try {
    await task();
  } catch {
    // Non-blocking Firestore mirror when Realtime Database is primary
  }
}

export async function syncUserContractRecord(
  uid: string,
  params: {
    contractId: string;
    contractNumber: string;
    role: UserRole;
    counterpartyName: string;
    contractDate: string;
    contractTime?: string;
    principalAmount: number;
    status: ContractStatus;
  }
): Promise<void> {
  const path = `users/${uid}/contractRecords/${params.contractId}`;
  const { contractDate, contractYear, contractMonth, contractDay } = parseDateParts(
    params.contractDate
  );
  try {
    await setDoc(doc(db, 'users', uid, 'contractRecords', params.contractId), {
      uid,
      contractId: params.contractId,
      contractNumber: params.contractNumber.slice(0, 30),
      role: params.role,
      counterpartyName: (params.counterpartyName || '').trim().slice(0, 150),
      contractDate,
      contractTime: normalizeTimeHHMM(params.contractTime),
      contractYear,
      contractMonth,
      contractDay,
      principalAmount: Math.max(0, round2(params.principalAmount || 0)),
      status: params.status,
      isDraft: params.status === 'draft',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

async function syncUserContractRecordSafe(
  uid: string,
  params: Parameters<typeof syncUserContractRecord>[1]
): Promise<void> {
  await runFirestoreMirror(() => syncUserContractRecord(uid, params));
}

// ---------------------------------------------------------------------------
// Category 4: ข้อมูลบุคคล (Profile, Private PII, Person Directory)
// ---------------------------------------------------------------------------

export async function loadUserProfile(uid: string): Promise<UserPublicProfile | null> {
  if (rtdb) {
    const rtdbPath = `ข้อมูลบุคคล/${uid}/profile`;
    try {
      const snap = await rtdbGet(ref(rtdb, rtdbPath));
      if (snap.exists()) {
        return snap.val() as UserPublicProfile;
      }
    } catch (error) {
      // Fallback check to Firestore below unless permission denied on both
      console.warn('RTDB profile read warning:', error);
    }
  }

  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (snap.exists()) {
      const data = snap.data() as UserPublicProfile;
      if (rtdb) {
        try {
          await rtdbSet(ref(rtdb, `ข้อมูลบุคคล/${uid}/profile`), stripUndefined(data));
        } catch {
          // Ignore migration failure
        }
      }
      return data;
    }
    return null;
  } catch (error) {
    if (rtdb) return null;
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }
}

async function resolveBorrowerPdpaConsentSnapshot(params: {
  borrowerUid?: string;
  borrowerNationalIdHash?: string;
  fallbackName?: string;
}): Promise<BorrowerPdpaConsentSnapshot | undefined> {
  if (!rtdb) return undefined;
  try {
    let profileData: Partial<UserPublicProfile> | null = null;
    let brwData: Partial<BorrowerRegistryRecord> | null = null;

    if (params.borrowerUid) {
      const [profSnap, brwSnap] = await Promise.all([
        rtdbGet(ref(rtdb, `ข้อมูลบุคคล/${params.borrowerUid}/profile`)).catch(() => null),
        rtdbGet(ref(rtdb, `borrowers/${params.borrowerUid}`)).catch(() => null),
      ]);
      if (profSnap?.exists()) profileData = profSnap.val() as Partial<UserPublicProfile>;
      if (brwSnap?.exists()) brwData = brwSnap.val() as Partial<BorrowerRegistryRecord>;
    } else if (params.borrowerNationalIdHash && /^[a-f0-9]{64}$/.test(params.borrowerNationalIdHash)) {
      const allBrwSnap = await rtdbGet(ref(rtdb, 'borrowers')).catch(() => null);
      if (allBrwSnap?.exists()) {
        const raw = allBrwSnap.val() as Record<string, Partial<BorrowerRegistryRecord>>;
        const matched = Object.values(raw || {}).find(
          (b) => b && b.nationalIdHash === params.borrowerNationalIdHash
        );
        if (matched) brwData = matched;
      }
    }

    const collectionAccepted = Boolean(
      profileData?.pdpaCollectionAccepted ??
        brwData?.pdpaCollectionAccepted ??
        profileData?.pdpaAccepted ??
        brwData?.pdpaAccepted
    );
    const disclosureAccepted = Boolean(
      profileData?.pdpaDisclosureAccepted ??
        brwData?.pdpaDisclosureAccepted ??
        profileData?.pdpaAccepted ??
        brwData?.pdpaAccepted
    );
    if (!collectionAccepted && !disclosureAccepted) {
      return undefined;
    }

    return stripUndefined({
      collectionAccepted,
      disclosureAccepted,
      consentedAt:
        String(
          profileData?.pdpaAcceptedAt || brwData?.pdpaAcceptedAt || new Date().toISOString()
        ).slice(0, 40),
      consentVersion: String(
        profileData?.pdpaConsentVersion || brwData?.pdpaConsentVersion || 'PDPA-2562-v2'
      ).slice(0, 40),
      ...((params.fallbackName || brwData?.fullName || profileData?.displayName)
        ? {
            consentedByName: String(
              params.fallbackName || brwData?.fullName || profileData?.displayName || ''
            )
              .trim()
              .slice(0, 150),
          }
        : {}),
    });
  } catch {
    return undefined;
  }
}

export async function saveUserProfile(
  uid: string,
  data: {
    displayName: string;
    rolePreference: UserRole;
    pdpaAccepted: boolean;
    pdpaCollectionAccepted?: boolean;
    pdpaDisclosureAccepted?: boolean;
    pdpaConsentVersion?: string;
    pdpaAcceptedAt?: string;
    sessionTimeoutMinutes: number;
    notifyInApp?: boolean;
    notifyEmail?: boolean;
    notifyDueReminder?: boolean;
  },
  isNew: boolean
): Promise<void> {
  const nowIso = new Date().toISOString();
  const resolvedRole: UserRole =
    data.rolePreference === 'lender' && isRegisteredLenderEmail(auth.currentUser?.email)
      ? 'lender'
      : 'borrower';

  // If system/lenderConfig already exists, strictly honor its UID
  let safeRole = resolvedRole;
  if (rtdb) {
    try {
      const cfgSnap = await rtdbGet(ref(rtdb, 'system/lenderConfig'));
      if (cfgSnap.exists()) {
        const cfg = cfgSnap.val() as LenderSystemConfig;
        safeRole = cfg.uid === uid ? 'lender' : 'borrower';
      }
    } catch {
      // keep resolvedRole
    }
  }

  const profilePayload: UserPublicProfile = stripUndefined({
    uid,
    displayName: data.displayName.slice(0, 120),
    rolePreference: safeRole,
    pdpaAccepted: data.pdpaAccepted,
    ...(data.pdpaCollectionAccepted !== undefined
      ? { pdpaCollectionAccepted: data.pdpaCollectionAccepted }
      : {}),
    ...(data.pdpaDisclosureAccepted !== undefined
      ? { pdpaDisclosureAccepted: data.pdpaDisclosureAccepted }
      : {}),
    ...(data.pdpaConsentVersion
      ? { pdpaConsentVersion: data.pdpaConsentVersion.slice(0, 40) }
      : {}),
    ...(data.pdpaAcceptedAt ? { pdpaAcceptedAt: data.pdpaAcceptedAt } : {}),
    sessionTimeoutMinutes: Math.max(5, Math.min(120, data.sessionTimeoutMinutes)),
    ...(data.notifyInApp !== undefined ? { notifyInApp: data.notifyInApp } : {}),
    ...(data.notifyEmail !== undefined ? { notifyEmail: data.notifyEmail } : {}),
    ...(data.notifyDueReminder !== undefined ? { notifyDueReminder: data.notifyDueReminder } : {}),
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  if (rtdb) {
    const rtdbPath = `ข้อมูลบุคคล/${uid}/profile`;
    try {
      const existingSnap = isNew ? null : await rtdbGet(ref(rtdb, rtdbPath));
      const existingVal = existingSnap?.exists() ? (existingSnap.val() as Partial<UserPublicProfile>) : null;
      const existingCreated =
        existingVal && typeof existingVal.createdAt === 'string' ? existingVal.createdAt : nowIso;
      const mergedProfile = stripUndefined({
        ...(existingVal || {}),
        ...profilePayload,
        createdAt: existingCreated,
      });
      await rtdbSet(ref(rtdb, rtdbPath), mergedProfile);

      if (safeRole === 'borrower') {
        try {
          const brwRef = ref(rtdb, `borrowers/${uid}`);
          const brwSnap = await rtdbGet(brwRef);
          if (brwSnap.exists()) {
            await rtdbUpdate(ref(rtdb), {
              [`borrowers/${uid}/pdpaAccepted`]: data.pdpaAccepted,
              ...(data.pdpaCollectionAccepted !== undefined
                ? { [`borrowers/${uid}/pdpaCollectionAccepted`]: data.pdpaCollectionAccepted }
                : {}),
              ...(data.pdpaDisclosureAccepted !== undefined
                ? { [`borrowers/${uid}/pdpaDisclosureAccepted`]: data.pdpaDisclosureAccepted }
                : {}),
              ...(data.pdpaConsentVersion
                ? { [`borrowers/${uid}/pdpaConsentVersion`]: data.pdpaConsentVersion.slice(0, 40) }
                : {}),
              ...(data.pdpaAcceptedAt
                ? { [`borrowers/${uid}/pdpaAcceptedAt`]: data.pdpaAcceptedAt }
                : {}),
              [`borrowers/${uid}/updatedAt`]: nowIso,
            });
          }
        } catch {
          // Non-fatal borrower registry consent sync
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, rtdbPath);
    }
  }

  await runFirestoreMirror(async () => {
    const fsFields = {
      displayName: data.displayName.slice(0, 120),
      rolePreference: safeRole,
      pdpaAccepted: data.pdpaAccepted,
      ...(data.pdpaCollectionAccepted !== undefined
        ? { pdpaCollectionAccepted: data.pdpaCollectionAccepted }
        : {}),
      ...(data.pdpaDisclosureAccepted !== undefined
        ? { pdpaDisclosureAccepted: data.pdpaDisclosureAccepted }
        : {}),
      ...(data.pdpaConsentVersion
        ? { pdpaConsentVersion: data.pdpaConsentVersion.slice(0, 40) }
        : {}),
      ...(data.pdpaAcceptedAt ? { pdpaAcceptedAt: data.pdpaAcceptedAt } : {}),
      sessionTimeoutMinutes: Math.max(5, Math.min(120, data.sessionTimeoutMinutes)),
      updatedAt: serverTimestamp(),
    };
    if (isNew) {
      await setDoc(doc(db, 'users', uid), {
        uid,
        ...fsFields,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'users', uid), fsFields);
    }
    if (safeRole === 'borrower') {
      try {
        await updateDoc(doc(db, 'borrowers', uid), {
          pdpaAccepted: data.pdpaAccepted,
          ...(data.pdpaCollectionAccepted !== undefined
            ? { pdpaCollectionAccepted: data.pdpaCollectionAccepted }
            : {}),
          ...(data.pdpaDisclosureAccepted !== undefined
            ? { pdpaDisclosureAccepted: data.pdpaDisclosureAccepted }
            : {}),
          ...(data.pdpaConsentVersion
            ? { pdpaConsentVersion: data.pdpaConsentVersion.slice(0, 40) }
            : {}),
          ...(data.pdpaAcceptedAt ? { pdpaAcceptedAt: data.pdpaAcceptedAt } : {}),
          updatedAt: nowIso,
        });
      } catch {
        // Ignore if borrower doc hasn't been created in Firestore yet
      }
    }
  });
}

export async function ensureUserAccountInRtdb(params: {
  uid: string;
  email: string;
  displayName: string;
  authProvider?: string;
  authoritativeRole?: UserRole;
  bootstrapAsPrimaryLender?: boolean;
}): Promise<UserPublicProfile | null> {
  const activeRtdb = rtdb;
  if (!activeRtdb) return null;

  const profilePath = `ข้อมูลบุคคล/${params.uid}/profile`;
  const nowIso = new Date().toISOString();
  const fallbackName =
    params.displayName.trim() || params.email.split('@')[0] || 'ผู้ใช้งาน';
  const cfg = params.authoritativeRole ? null : await fetchLenderSystemConfig();
  const assignedRole: UserRole =
    params.authoritativeRole ||
    (cfg?.uid
      ? cfg.uid === params.uid
        ? 'lender'
        : 'borrower'
      : resolveRoleForEmail(params.email, cfg));

  try {
    // Lock single-lender system config on initial bootstrap lender login (or backfill Firestore if only RTDB existed)
    if (
      assignedRole === 'lender' &&
      (params.bootstrapAsPrimaryLender || isRegisteredLenderEmail(params.email))
    ) {
      try {
        const cfgSnap = await rtdbGet(ref(activeRtdb, 'system/lenderConfig'));
        if (!cfgSnap.exists()) {
          const cfgPayload: LenderSystemConfig = {
            uid: params.uid,
            email: params.email.trim().toLowerCase(),
            displayName: fallbackName.slice(0, 150),
            lockedAt: nowIso,
            defaultMaxInterestRate: 15,
            defaultSessionTimeoutMinutes: 30,
          };
          await rtdbSet(ref(activeRtdb, 'system/lenderConfig'), cfgPayload);
          await runFirestoreMirror(async () => {
            await setDoc(doc(db, 'system', 'lenderConfig'), cfgPayload, { merge: true });
          });
        } else {
          const existingCfg = cfgSnap.val() as LenderSystemConfig;
          await runFirestoreMirror(async () => {
            await setDoc(doc(db, 'system', 'lenderConfig'), stripUndefined(existingCfg), { merge: true });
          });
        }
      } catch (cfgErr) {
        console.warn('Unable to bootstrap system/lenderConfig:', cfgErr);
      }
    }

    const existingSnap = await rtdbGet(ref(activeRtdb, profilePath));
    let resolvedProfile: UserPublicProfile;

    if (existingSnap.exists()) {
      const existing = existingSnap.val() as UserPublicProfile;
      // Preserve PDPA consent from Firestore users/{uid} if RTDB copy lacked it
      let firestorePdpa: Partial<UserPublicProfile> | null = null;
      if (!existing.pdpaAccepted) {
        try {
          const fsSnap = await getDoc(doc(db, 'users', params.uid));
          if (fsSnap.exists()) {
            const fsData = fsSnap.data() as Partial<UserPublicProfile>;
            if (fsData?.pdpaAccepted) {
              firestorePdpa = fsData;
            }
          }
        } catch {
          // Ignore Firestore fallback error
        }
      }

      if (
        existing.rolePreference !== assignedRole ||
        (params.email && !existing.email) ||
        Boolean(firestorePdpa)
      ) {
        const updatedProfile: UserPublicProfile = stripUndefined({
          ...existing,
          email: existing.email || params.email || undefined,
          authProvider: existing.authProvider || params.authProvider || undefined,
          rolePreference: assignedRole,
          ...(firestorePdpa
            ? {
                pdpaAccepted: true,
                pdpaCollectionAccepted:
                  firestorePdpa.pdpaCollectionAccepted ?? firestorePdpa.pdpaAccepted ?? true,
                pdpaDisclosureAccepted:
                  firestorePdpa.pdpaDisclosureAccepted ?? firestorePdpa.pdpaAccepted ?? true,
                ...(firestorePdpa.pdpaConsentVersion
                  ? { pdpaConsentVersion: firestorePdpa.pdpaConsentVersion }
                  : {}),
                ...(firestorePdpa.pdpaAcceptedAt
                  ? { pdpaAcceptedAt: firestorePdpa.pdpaAcceptedAt }
                  : {}),
              }
            : {}),
          updatedAt: nowIso,
        });
        await rtdbUpdate(ref(activeRtdb), {
          [profilePath]: updatedProfile,
          [`ข้อมูลบุคคล/${params.uid}/directory/self_account/roleTag`]: assignedRole,
        });
        resolvedProfile = updatedProfile;
      } else {
        resolvedProfile = existing;
      }
    } else {
      // Check Firestore users/{uid} and borrowers/{uid} first so existing accounts keep their PDPA status
      let existingFsProfile: Partial<UserPublicProfile> | null = null;
      try {
        const fsSnap = await getDoc(doc(db, 'users', params.uid));
        if (fsSnap.exists()) {
          existingFsProfile = fsSnap.data() as Partial<UserPublicProfile>;
        }
      } catch {
        // Ignore if unreadable
      }
      let existingBorrowerPdpa: Partial<BorrowerRegistryRecord> | null = null;
      try {
        const brwExistingSnap = await rtdbGet(ref(activeRtdb, `borrowers/${params.uid}`));
        if (brwExistingSnap.exists()) {
          existingBorrowerPdpa = brwExistingSnap.val() as Partial<BorrowerRegistryRecord>;
        }
      } catch {
        // Ignore
      }

      const inheritedPdpaAccepted = Boolean(
        existingFsProfile?.pdpaAccepted || existingBorrowerPdpa?.pdpaAccepted
      );
      const inheritedCollectionAccepted =
        existingFsProfile?.pdpaCollectionAccepted ??
        existingBorrowerPdpa?.pdpaCollectionAccepted ??
        (inheritedPdpaAccepted ? true : undefined);
      const inheritedDisclosureAccepted =
        existingFsProfile?.pdpaDisclosureAccepted ??
        existingBorrowerPdpa?.pdpaDisclosureAccepted ??
        (inheritedPdpaAccepted ? true : undefined);
      const inheritedPdpaAt =
        existingFsProfile?.pdpaAcceptedAt || existingBorrowerPdpa?.pdpaAcceptedAt;
      const inheritedPdpaVersion =
        existingFsProfile?.pdpaConsentVersion || existingBorrowerPdpa?.pdpaConsentVersion;

      const newProfile: UserPublicProfile = stripUndefined({
        uid: params.uid,
        displayName: (existingFsProfile?.displayName || fallbackName).slice(0, 120),
        email: params.email.slice(0, 150),
        authProvider: (params.authProvider || 'email').slice(0, 50),
        rolePreference: assignedRole,
        pdpaAccepted: inheritedPdpaAccepted,
        ...(inheritedCollectionAccepted !== undefined
          ? { pdpaCollectionAccepted: inheritedCollectionAccepted }
          : {}),
        ...(inheritedDisclosureAccepted !== undefined
          ? { pdpaDisclosureAccepted: inheritedDisclosureAccepted }
          : {}),
        ...(inheritedPdpaVersion ? { pdpaConsentVersion: inheritedPdpaVersion } : {}),
        ...(inheritedPdpaAt ? { pdpaAcceptedAt: inheritedPdpaAt } : {}),
        sessionTimeoutMinutes: existingFsProfile?.sessionTimeoutMinutes || 30,
        ...(assignedRole === 'lender'
          ? {
              adminWipeCodeHash: existingFsProfile?.adminWipeCodeHash || ADMIN_WIPE_CODE_SHA256,
              adminWipeCodeUpdatedAt: existingFsProfile?.adminWipeCodeUpdatedAt || nowIso,
            }
          : {}),
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      const updates: Record<string, unknown> = {
        [profilePath]: newProfile,
        [`ข้อมูลบุคคล/${params.uid}/directory/self_account`]: {
          id: 'self_account',
          uid: params.uid,
          roleTag: assignedRole,
          fullName: newProfile.displayName,
          nationalId: '',
          nationalIdMasked: '',
          nationalIdHash: '',
          registeredAddress: '',
          currentAddress: '',
          phone: '',
          email: params.email.slice(0, 150),
          updatedAt: nowIso,
        },
      };
      await rtdbUpdate(ref(activeRtdb), updates);

      if (!existingFsProfile) {
        await runFirestoreMirror(async () => {
          await setDoc(doc(db, 'users', params.uid), {
            uid: params.uid,
            displayName: newProfile.displayName,
            rolePreference: assignedRole,
            pdpaAccepted: inheritedPdpaAccepted,
            ...(inheritedCollectionAccepted !== undefined
              ? { pdpaCollectionAccepted: inheritedCollectionAccepted }
              : {}),
            ...(inheritedDisclosureAccepted !== undefined
              ? { pdpaDisclosureAccepted: inheritedDisclosureAccepted }
              : {}),
            ...(inheritedPdpaVersion ? { pdpaConsentVersion: inheritedPdpaVersion } : {}),
            ...(inheritedPdpaAt ? { pdpaAcceptedAt: inheritedPdpaAt } : {}),
            sessionTimeoutMinutes: 30,
            ...(assignedRole === 'lender'
              ? {
                  adminWipeCodeHash: ADMIN_WIPE_CODE_SHA256,
                  adminWipeCodeUpdatedAt: nowIso,
                }
              : {}),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
      }
      resolvedProfile = newProfile;
    }

    // Always ensure the lender's wipe code hash is recorded in Firestore users/{uid} & RTDB profile
    if (assignedRole === 'lender') {
      const syncedHash = await ensureLenderWipeCodeInFirestore(params.uid, resolvedProfile);
      if (syncedHash) {
        resolvedProfile = {
          ...resolvedProfile,
          adminWipeCodeHash: syncedHash,
        };
      }
    }

    // Ensure Borrower Registry entry exists when role is 'borrower'
    if (assignedRole === 'borrower') {
      try {
        const brwPath = `borrowers/${params.uid}`;
        const brwSnap = await rtdbGet(ref(activeRtdb, brwPath));
        if (!brwSnap.exists()) {
          const piiSnap = await rtdbGet(ref(activeRtdb, `ข้อมูลบุคคล/${params.uid}/privatePii`));
          const pii = piiSnap.exists() ? (piiSnap.val() as Partial<UserPrivatePII>) : {};
          const hasKyc = Boolean(pii.fullName && pii.phone && pii.nationalIdHash);
          const borrowerRecord: BorrowerRegistryRecord = stripUndefined({
            uid: params.uid,
            borrowerCode: generateBorrowerCode(params.uid),
            fullName: (pii.fullName || resolvedProfile.displayName || fallbackName).slice(0, 150),
            phone: (pii.phone || '').slice(0, 20),
            email: params.email.slice(0, 150),
            nationalIdMasked: (pii.nationalIdMasked || '').slice(0, 20),
            nationalIdHash: (pii.nationalIdHash || '').slice(0, 64),
            registeredAddress: (pii.registeredAddress || '').slice(0, 500),
            currentAddress: (pii.currentAddress || '').slice(0, 500),
            ...(pii.occupation ? { occupation: pii.occupation } : {}),
            ...(pii.monthlyIncome !== undefined ? { monthlyIncome: pii.monthlyIncome } : {}),
            accountStatus: hasKyc ? 'active' : 'pending_kyc',
            createdAt: nowIso,
            updatedAt: nowIso,
          });
          await rtdbSet(ref(activeRtdb, brwPath), borrowerRecord);
          await runFirestoreMirror(async () => {
            await setDoc(doc(db, 'borrowers', params.uid), borrowerRecord);
          });
        }
      } catch (brwErr) {
        console.warn('Borrower registry sync warning:', brwErr);
      }
    }

    return resolvedProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, profilePath);
  }
}

export async function loadUserPrivatePII(uid: string): Promise<UserPrivatePII | null> {
  if (rtdb) {
    try {
      const snap = await rtdbGet(ref(rtdb, `ข้อมูลบุคคล/${uid}/privatePii`));
      if (snap.exists()) {
        return snap.val() as UserPrivatePII;
      }
    } catch (error) {
      console.warn('RTDB PII read warning:', error);
    }
  }

  try {
    const snap = await getDoc(doc(db, 'users', uid, 'private', 'pii'));
    if (snap.exists()) {
      const data = snap.data() as UserPrivatePII;
      if (rtdb) {
        try {
          await rtdbSet(ref(rtdb, `ข้อมูลบุคคล/${uid}/privatePii`), stripUndefined(data));
        } catch {
          // Ignore migration failure
        }
      }
      return data;
    }
    return null;
  } catch (error) {
    if (rtdb) return null;
    handleFirestoreError(error, OperationType.GET, `users/${uid}/private/pii`);
  }
}

export async function saveUserPrivatePII(
  uid: string,
  input: {
    fullName: string;
    firstName?: string;
    lastName?: string;
    rawNationalId: string;
    existingNationalId?: string;
    existingNationalIdMasked?: string;
    existingNationalIdHash?: string;
    registeredAddress: string;
    currentAddress?: string;
    phone: string;
    email?: string;
    occupation?: string;
    monthlyIncome?: number;
    bankName?: string;
    bankAccountNo?: string;
    bankAccountName?: string;
    authoritativeRole?: UserRole;
  },
  isNew: boolean
): Promise<void> {
  const cleanId = normalizeThaiIdInput(input.rawNationalId);
  const existingDigits = normalizeThaiIdInput(
    input.existingNationalId || input.existingNationalIdMasked || ''
  );
  const nationalId =
    cleanId.length === 13
      ? formatThaiNationalId(cleanId)
      : existingDigits.length === 13
        ? formatThaiNationalId(existingDigits)
        : input.existingNationalId || input.existingNationalIdMasked || '';
  const nationalIdMasked =
    nationalId || input.existingNationalIdMasked || 'x-xxxx-xxxxx-xx-x';
  const nationalIdHash =
    cleanId.length === 13
      ? await sha256Hex(cleanId)
      : existingDigits.length === 13 && !input.existingNationalIdHash
        ? await sha256Hex(existingDigits)
        : input.existingNationalIdHash || '';

  const nowIso = new Date().toISOString();
  const cfg = input.authoritativeRole ? null : await fetchLenderSystemConfig();
  const resolvedRole: UserRole =
    input.authoritativeRole ||
    (cfg?.uid
      ? cfg.uid === uid
        ? 'lender'
        : 'borrower'
      : resolveRoleForEmail(input.email || auth.currentUser?.email, cfg));
  const payloadBase = stripUndefined({
    uid,
    fullName: input.fullName.trim().slice(0, 150),
    ...(input.firstName !== undefined ? { firstName: input.firstName.trim().slice(0, 80) } : {}),
    ...(input.lastName !== undefined ? { lastName: input.lastName.trim().slice(0, 80) } : {}),
    ...(nationalId ? { nationalId } : {}),
    nationalIdMasked,
    nationalIdHash,
    registeredAddress: input.registeredAddress.trim().slice(0, 500),
    currentAddress: (input.currentAddress || '').trim().slice(0, 500),
    phone: input.phone.trim().slice(0, 20),
    email: (input.email || '').trim().slice(0, 150),
    ...(input.occupation !== undefined ? { occupation: input.occupation.trim().slice(0, 120) } : {}),
    ...(input.monthlyIncome !== undefined && Number.isFinite(input.monthlyIncome)
      ? { monthlyIncome: Math.max(0, round2(input.monthlyIncome)) }
      : {}),
    ...(input.bankName !== undefined ? { bankName: input.bankName.trim().slice(0, 120) } : {}),
    ...(input.bankAccountNo !== undefined
      ? { bankAccountNo: input.bankAccountNo.trim().slice(0, 60) }
      : {}),
    ...(input.bankAccountName !== undefined
      ? { bankAccountName: input.bankAccountName.trim().slice(0, 150) }
      : {}),
  });

  let borrowerMirrorRecord: BorrowerRegistryRecord | null = null;

  if (rtdb) {
    const rtdbPath = `ข้อมูลบุคคล/${uid}/privatePii`;
    try {
      const existingSnap = await rtdbGet(ref(rtdb, rtdbPath));
      const existingPii = existingSnap.exists() ? (existingSnap.val() as Partial<UserPrivatePII>) : {};
      const mergedPii = stripUndefined({ ...existingPii, ...payloadBase, updatedAt: nowIso });
      const updates: Record<string, unknown> = {
        [rtdbPath]: mergedPii,
        [`ข้อมูลบุคคล/${uid}/directory/self_owner`]: stripUndefined({
          id: 'self_owner',
          uid,
          roleTag: resolvedRole,
          fullName: payloadBase.fullName,
          nationalId: nationalId || nationalIdMasked,
          nationalIdMasked,
          nationalIdHash: payloadBase.nationalIdHash,
          registeredAddress: payloadBase.registeredAddress,
          currentAddress: payloadBase.currentAddress || payloadBase.registeredAddress,
          phone: payloadBase.phone,
          email: payloadBase.email,
          ...(mergedPii.occupation ? { occupation: mergedPii.occupation } : {}),
          ...(mergedPii.monthlyIncome !== undefined ? { monthlyIncome: mergedPii.monthlyIncome } : {}),
          updatedAt: nowIso,
        }),
      };

      if (resolvedRole === 'borrower') {
        const brwSnap = await rtdbGet(ref(rtdb, `borrowers/${uid}`));
        const existingBrw = brwSnap.exists() ? (brwSnap.val() as Partial<BorrowerRegistryRecord>) : {};
        const mergedHash = payloadBase.nationalIdHash || existingBrw.nationalIdHash || '';
        const mergedMasked =
          nationalId || payloadBase.nationalIdMasked || existingBrw.nationalIdMasked || '';
        const mergedOccupation = payloadBase.occupation ?? existingBrw.occupation;
        const mergedMonthlyIncome = payloadBase.monthlyIncome ?? existingBrw.monthlyIncome;
        const nextStatus: BorrowerAccountStatus =
          existingBrw.accountStatus === 'suspended'
            ? 'suspended'
            : payloadBase.fullName && payloadBase.phone && /^[a-f0-9]{64}$/.test(mergedHash)
              ? 'active'
              : existingBrw.accountStatus || 'pending_kyc';
        borrowerMirrorRecord = stripUndefined({
          uid,
          borrowerCode: existingBrw.borrowerCode || generateBorrowerCode(uid),
          fullName: payloadBase.fullName || existingBrw.fullName || '',
          phone: payloadBase.phone || existingBrw.phone || '',
          email: payloadBase.email || existingBrw.email || '',
          nationalIdMasked: mergedMasked,
          nationalIdHash: mergedHash,
          registeredAddress: payloadBase.registeredAddress || existingBrw.registeredAddress || '',
          currentAddress:
            payloadBase.currentAddress ||
            payloadBase.registeredAddress ||
            existingBrw.currentAddress ||
            existingBrw.registeredAddress ||
            '',
          ...(mergedOccupation ? { occupation: mergedOccupation } : {}),
          ...(mergedMonthlyIncome !== undefined ? { monthlyIncome: mergedMonthlyIncome } : {}),
          accountStatus: nextStatus,
          ...(existingBrw.lenderNote ? { lenderNote: existingBrw.lenderNote } : {}),
          createdAt: existingBrw.createdAt || nowIso,
          updatedAt: nowIso,
        });
        updates[`borrowers/${uid}`] = borrowerMirrorRecord;
      }

      await rtdbUpdate(ref(rtdb), updates);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, rtdbPath);
    }
  }

  if (
    payloadBase.registeredAddress &&
    /^[a-f0-9]{64}$/.test(nationalIdHash) &&
    payloadBase.phone.length >= 8
  ) {
    await runFirestoreMirror(async () => {
      const fsPayload = stripUndefined({
        uid,
        fullName: payloadBase.fullName,
        nationalIdMasked,
        nationalIdHash,
        registeredAddress: payloadBase.registeredAddress,
        currentAddress: payloadBase.currentAddress,
        phone: payloadBase.phone,
        email: payloadBase.email,
        updatedAt: serverTimestamp(),
      });
      if (isNew) {
        await setDoc(doc(db, 'users', uid, 'private', 'pii'), fsPayload);
      } else {
        await updateDoc(doc(db, 'users', uid, 'private', 'pii'), fsPayload);
      }
      if (borrowerMirrorRecord) {
        await setDoc(doc(db, 'borrowers', uid), borrowerMirrorRecord, { merge: true });
      }
    });
  }
}

export function subscribePersonDirectory(
  uid: string,
  onUpdate: (people: PersonDirectoryEntry[]) => void,
  onError?: (err: unknown) => void
): () => void {
  if (!rtdb) {
    onUpdate([]);
    return () => {};
  }
  const path = `ข้อมูลบุคคล/${uid}/directory`;
  return onValue(
    ref(rtdb, path),
    (snap) => {
      if (!snap.exists()) {
        onUpdate([]);
        return;
      }
      const raw = snap.val() as Record<string, PersonDirectoryEntry>;
      const list = Object.entries(raw)
        .map(([key, item]) => ({ ...item, id: item?.id || key }))
        .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
      onUpdate(list);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

// ---------------------------------------------------------------------------
// Subscriptions: สัญญา + แบบร่าง + วันเดือนปี
// ---------------------------------------------------------------------------

export async function fetchUserContracts(uid: string): Promise<LoanContract[]> {
  const merged = new Map<string, LoanContract>();

  const activeRtdb = rtdb;
  if (activeRtdb) {
    try {
      const [draftSnap, idxSnap] = await Promise.all([
        rtdbGet(ref(activeRtdb, `แบบร่าง/${uid}`)),
        rtdbGet(ref(activeRtdb, `สัญญาตามผู้ใช้/${uid}`)),
      ]);
      if (draftSnap.exists()) {
        const draftsObj = draftSnap.val() as Record<string, { info?: LoanContract }>;
        for (const [id, entry] of Object.entries(draftsObj)) {
          if (entry?.info) {
            merged.set(id, { ...entry.info, id });
          }
        }
      }
      if (idxSnap.exists()) {
        const idxObj = idxSnap.val() as Record<string, unknown>;
        await Promise.all(
          Object.keys(idxObj).map(async (cid) => {
            try {
              const cSnap = await rtdbGet(ref(activeRtdb, `สัญญา/${cid}/info`));
              if (cSnap.exists()) {
                merged.set(cid, { ...(cSnap.val() as Omit<LoanContract, 'id'>), id: cid } as LoanContract);
              }
            } catch {
              // Ignore single entry error
            }
          })
        );
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, `สัญญาตามผู้ใช้/${uid}`);
    }
  }

  try {
    const [lenderSnap, borrowerSnap] = await Promise.all([
      getDocs(query(collection(db, 'contracts'), where('lenderId', '==', uid), limit(100))),
      getDocs(query(collection(db, 'contracts'), where('borrowerId', '==', uid), limit(100))),
    ]);
    const fsCandidates = [...lenderSnap.docs, ...borrowerSnap.docs];
    await Promise.all(
      fsCandidates.map(async (d) => {
        if (merged.has(d.id)) return;
        const data = d.data() as Omit<LoanContract, 'id'>;
        if (activeRtdb) {
          // Verify against RTDB so deleted contracts in RTDB never reappear via orphaned Firestore mirror docs
          try {
            const pathToCheck =
              data.status === 'draft' ? `แบบร่าง/${uid}/${d.id}/info` : `สัญญา/${d.id}/info`;
            const rtdbCheck = await rtdbGet(ref(activeRtdb, pathToCheck));
            if (!rtdbCheck.exists()) return;
          } catch {
            return;
          }
        }
        merged.set(d.id, { id: d.id, ...data });
      })
    );
  } catch {
    // Non-blocking fallback
  }

  return Array.from(merged.values()).sort((a, b) =>
    `${b.contractDate || ''} ${b.contractTime || ''}`.localeCompare(
      `${a.contractDate || ''} ${a.contractTime || ''}`
    )
  );
}

export function subscribeUserContracts(
  uid: string,
  onUpdate: (contracts: LoanContract[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const activeRtdb = rtdb;
  if (!activeRtdb) {
    onUpdate([]);
    return () => {};
  }

  const draftMap = new Map<string, LoanContract>();
  const rtdbContractMap = new Map<string, LoanContract>();
  const contractUnsubs = new Map<string, () => void>();
  const legacyFsMap = new Map<string, LoanContract>();

  let draftsLoaded = false;
  let indexLoaded = false;

  const emit = () => {
    if (!draftsLoaded && !indexLoaded) return;
    const merged = new Map<string, LoanContract>();
    legacyFsMap.forEach((v, k) => merged.set(k, v));
    draftMap.forEach((v, k) => merged.set(k, v));
    rtdbContractMap.forEach((v, k) => merged.set(k, v));

    const sorted = Array.from(merged.values()).sort((a, b) =>
      `${b.contractDate || ''} ${b.contractTime || ''}`.localeCompare(
        `${a.contractDate || ''} ${a.contractTime || ''}`
      )
    );
    onUpdate(sorted);
  };

  // Optional non-blocking merge of any legacy Firestore contracts (verified against RTDB so deleted contracts never ghost)
  void Promise.all([
    getDocs(query(collection(db, 'contracts'), where('lenderId', '==', uid), limit(50))),
    getDocs(query(collection(db, 'contracts'), where('borrowerId', '==', uid), limit(50))),
  ])
    .then(async ([lSnap, bSnap]) => {
      const candidates = [...lSnap.docs, ...bSnap.docs];
      await Promise.all(
        candidates.map(async (d) => {
          const data = d.data() as Omit<LoanContract, 'id'>;
          try {
            const pathToCheck =
              data.status === 'draft' ? `แบบร่าง/${uid}/${d.id}/info` : `สัญญา/${d.id}/info`;
            const rtdbCheck = await rtdbGet(ref(activeRtdb, pathToCheck));
            if (rtdbCheck.exists()) {
              legacyFsMap.set(d.id, { id: d.id, ...data });
            }
          } catch {
            // Deleted or inaccessible in RTDB — do not resurrect from Firestore mirror
          }
        })
      );
      emit();
    })
    .catch(() => {
      // Legacy Firestore optional
    });

  const unsubDrafts = onValue(
    ref(activeRtdb, `แบบร่าง/${uid}`),
    (snap) => {
      draftMap.clear();
      if (snap.exists()) {
        const obj = snap.val() as Record<string, { info?: LoanContract }>;
        for (const [id, entry] of Object.entries(obj)) {
          if (entry?.info) {
            draftMap.set(id, {
              ...entry.info,
              id,
              status: entry.info.status === 'cancelled' ? 'cancelled' : 'draft',
            });
          }
        }
      }
      draftsLoaded = true;
      emit();
    },
    (error) => {
      draftsLoaded = true;
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, `แบบร่าง/${uid}`);
    }
  );

  const unsubIndex = onValue(
    ref(activeRtdb, `สัญญาตามผู้ใช้/${uid}`),
    (snap) => {
      const nextIds = new Set<string>();
      if (snap.exists()) {
        const idx = snap.val() as Record<string, unknown>;
        Object.keys(idx).forEach((cid) => nextIds.add(cid));
      }

      // Unsubscribe removed contracts
      for (const [cid, unsub] of contractUnsubs.entries()) {
        if (!nextIds.has(cid)) {
          unsub();
          contractUnsubs.delete(cid);
          rtdbContractMap.delete(cid);
          legacyFsMap.delete(cid);
        }
      }

      // Subscribe new contracts
      for (const cid of nextIds) {
        if (!contractUnsubs.has(cid)) {
          const u = onValue(
            ref(activeRtdb, `สัญญา/${cid}/info`),
            (cSnap) => {
              if (cSnap.exists()) {
                rtdbContractMap.set(cid, { ...(cSnap.val() as LoanContract), id: cid });
              } else {
                rtdbContractMap.delete(cid);
                legacyFsMap.delete(cid);
              }
              emit();
            },
            () => {
              // Contract was deleted or access revoked — remove immediately from UI state
              rtdbContractMap.delete(cid);
              legacyFsMap.delete(cid);
              emit();
            }
          );
          contractUnsubs.set(cid, u);
        }
      }

      indexLoaded = true;
      emit();
    },
    (error) => {
      indexLoaded = true;
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, `สัญญาตามผู้ใช้/${uid}`);
    }
  );

  return () => {
    unsubDrafts();
    unsubIndex();
    contractUnsubs.forEach((u) => u());
    contractUnsubs.clear();
  };
}

export function subscribeUserContractRecords(
  uid: string,
  onUpdate: (records: UserContractRecord[]) => void,
  onError?: (err: unknown) => void
): () => void {
  if (!rtdb) {
    onUpdate([]);
    return () => {};
  }
  const path = `วันเดือนปี/${uid}`;
  return onValue(
    ref(rtdb, path),
    (snap) => {
      const records: UserContractRecord[] = [];
      if (snap.exists()) {
        const years = snap.val() as Record<
          string,
          Record<string, Record<string, Record<string, DateCategoryEntry>>>
        >;
        for (const [, months] of Object.entries(years || {})) {
          for (const [, days] of Object.entries(months || {})) {
            for (const [, items] of Object.entries(days || {})) {
              for (const [cid, entry] of Object.entries(items || {})) {
                if (!entry) continue;
                records.push({
                  id: cid,
                  uid,
                  contractId: entry.contractId || cid,
                  contractNumber: entry.contractNumber,
                  role: entry.role,
                  counterpartyName:
                    entry.role === 'lender' ? entry.borrowerName : entry.lenderName,
                  contractDate: entry.contractDate,
                  contractTime: entry.contractTime,
                  contractYear: entry.contractYear,
                  contractMonth: entry.contractMonth,
                  contractDay: entry.contractDay,
                  principalAmount: entry.principalAmount,
                  status: entry.status,
                  isDraft: Boolean(entry.isDraft),
                  updatedAt: entry.updatedAt,
                });
              }
            }
          }
        }
      }
      records.sort((a, b) =>
        `${b.contractDate || ''} ${b.contractTime || ''}`.localeCompare(
          `${a.contractDate || ''} ${a.contractTime || ''}`
        )
      );
      onUpdate(records);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

// ---------------------------------------------------------------------------
// Contract Detail Bundle
// ---------------------------------------------------------------------------

export interface ContractDetailBundle {
  contract: LoanContract;
  installments: LoanInstallment[];
  signatures: ContractSignature[];
  payments: LoanPayment[];
  amendments: ContractAmendment[];
  auditLogs: AuditLogEntry[];
}

function normalizeRtdbBundle(
  contractId: string,
  node: {
    info?: LoanContract;
    installments?: Record<string, Omit<LoanInstallment, 'id'>>;
    signatures?: Record<string, Omit<ContractSignature, 'id'>>;
    payments?: Record<string, Omit<LoanPayment, 'id'>>;
    amendments?: Record<string, Omit<ContractAmendment, 'id'>>;
    auditLogs?: Record<string, Omit<AuditLogEntry, 'id'>>;
  }
): ContractDetailBundle | null {
  if (!node?.info) return null;
  const contract: LoanContract = { ...node.info, id: contractId };
  const installments = Object.entries(node.installments || {})
    .map(([id, item]) => ({ ...item, id }))
    .sort((a, b) => a.installmentNumber - b.installmentNumber);
  const signatures = Object.entries(node.signatures || {}).map(([id, item]) => ({
    ...item,
    id,
  }));
  const payments = Object.entries(node.payments || {})
    .map(([id, item]) => ({ ...item, id }))
    .sort((a, b) => (b.paymentDate || '').localeCompare(a.paymentDate || ''));
  const amendments = Object.entries(node.amendments || {})
    .map(([id, item]) => ({ ...item, id }))
    .sort((a, b) => b.amendmentNumber - a.amendmentNumber);
  const auditLogs = Object.entries(node.auditLogs || {})
    .map(([id, item]) => ({ ...item, id }))
    .sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || '')));
  return {
    contract,
    installments,
    signatures,
    payments,
    amendments,
    auditLogs,
  };
}

async function fetchFirestoreDetailFallback(
  contractId: string
): Promise<ContractDetailBundle | null> {
  const contractSnap = await getDoc(doc(db, 'contracts', contractId));
  if (!contractSnap.exists()) return null;
  const contract: LoanContract = {
    id: contractSnap.id,
    ...(contractSnap.data() as Omit<LoanContract, 'id'>),
  };

  const [instSnap, sigSnap, paySnap, amendSnap, auditSnap] = await Promise.all([
    getDocs(
      query(
        collection(db, 'contracts', contractId, 'installments'),
        orderBy('installmentNumber', 'asc'),
        limit(360)
      )
    ),
    getDocs(query(collection(db, 'contracts', contractId, 'signatures'), limit(10))),
    getDocs(query(collection(db, 'contracts', contractId, 'payments'), limit(200))),
    getDocs(query(collection(db, 'contracts', contractId, 'amendments'), limit(50))),
    getDocs(
      query(
        collection(db, 'contracts', contractId, 'auditLogs'),
        orderBy('timestamp', 'desc'),
        limit(100)
      )
    ),
  ]);

  return {
    contract,
    installments: instSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<LoanInstallment, 'id'>),
    })),
    signatures: sigSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<ContractSignature, 'id'>),
    })),
    payments: paySnap.docs
      .map((d) => ({
        id: d.id,
        ...(d.data() as Omit<LoanPayment, 'id'>),
      }))
      .sort((a, b) => (b.paymentDate || '').localeCompare(a.paymentDate || '')),
    amendments: amendSnap.docs
      .map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ContractAmendment, 'id'>),
      }))
      .sort((a, b) => b.amendmentNumber - a.amendmentNumber),
    auditLogs: auditSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<AuditLogEntry, 'id'>),
    })),
  };
}

export async function fetchContractDetailBundle(
  contractId: string
): Promise<ContractDetailBundle | null> {
  if (rtdb) {
    try {
      const cSnap = await rtdbGet(ref(rtdb, `สัญญา/${contractId}`));
      if (cSnap.exists()) {
        return normalizeRtdbBundle(contractId, cSnap.val());
      }
      const uid = auth.currentUser?.uid;
      if (uid) {
        const dSnap = await rtdbGet(ref(rtdb, `แบบร่าง/${uid}/${contractId}`));
        if (dSnap.exists()) {
          return normalizeRtdbBundle(contractId, dSnap.val());
        }
      }
    } catch (error) {
      console.warn('RTDB contract bundle read warning:', error);
    }
  }

  try {
    return await fetchFirestoreDetailFallback(contractId);
  } catch (error) {
    if (rtdb) return null;
    handleFirestoreError(error, OperationType.GET, `contracts/${contractId}`);
  }
}

export function subscribeContractDetailBundle(
  contractId: string,
  onUpdate: (bundle: ContractDetailBundle | null) => void,
  onError?: (err: unknown) => void
): () => void {
  if (!rtdb) {
    onUpdate(null);
    return () => {};
  }

  const uid = auth.currentUser?.uid;
  let contractBundle: ContractDetailBundle | null = null;
  let draftBundle: ContractDetailBundle | null = null;
  let contractChecked = false;
  let draftChecked = !uid;

  const emit = () => {
    if (contractBundle) {
      onUpdate(contractBundle);
      return;
    }
    if (draftBundle) {
      onUpdate(draftBundle);
      return;
    }
    if (contractChecked && draftChecked) {
      void fetchFirestoreDetailFallback(contractId)
        .then((fsBundle) => onUpdate(fsBundle))
        .catch(() => onUpdate(null));
    }
  };

  const unsubContract = onValue(
    ref(rtdb, `สัญญา/${contractId}`),
    (snap) => {
      contractChecked = true;
      contractBundle = snap.exists() ? normalizeRtdbBundle(contractId, snap.val()) : null;
      emit();
    },
    (error) => {
      contractChecked = true;
      if (!draftBundle) {
        if (onError) onError(error);
        else handleFirestoreError(error, OperationType.GET, `สัญญา/${contractId}`);
      }
    }
  );

  let unsubDraft = () => {};
  if (uid) {
    unsubDraft = onValue(
      ref(rtdb, `แบบร่าง/${uid}/${contractId}`),
      (snap) => {
        draftChecked = true;
        draftBundle = snap.exists() ? normalizeRtdbBundle(contractId, snap.val()) : null;
        emit();
      },
      () => {
        draftChecked = true;
        emit();
      }
    );
  }

  return () => {
    unsubContract();
    unsubDraft();
  };
}

// ---------------------------------------------------------------------------
// Draft & Contract Creation / Promotion
// ---------------------------------------------------------------------------

export interface CreateContractParams {
  draftContractId?: string;
  existingContractNumber?: string;
  lenderUid: string;
  lenderInfo: {
    fullName: string;
    rawNationalId: string;
    existingNationalIdMasked?: string;
    existingNationalIdHash?: string;
    registeredAddress: string;
    phone: string;
    email: string;
  };
  borrowerInfo: {
    fullName: string;
    rawNationalId: string;
    existingNationalIdMasked?: string;
    existingNationalIdHash?: string;
    registeredAddress: string;
    currentAddress: string;
    phone: string;
    email: string;
  };
  witnessName: string;
  witnessRelation: string;
  contractDate: string;
  contractTime?: string;
  contractLocation: string;
  disbursementDate: string;
  disbursementMethod: LoanContract['disbursementMethod'];
  repaymentStartDate: string;
  maturityDate: string;
  repaymentType: LoanContract['repaymentType'];
  additionalTerms: string;
  calculation: LoanCalculationResult;
  createInviteImmediately: boolean;
  inviteExpiresInDays: number;
}

async function replaceContractInstallmentsFirestore(
  contractId: string,
  lenderUid: string,
  schedule: LoanCalculationResult['schedule'],
  isUpdate: boolean
): Promise<void> {
  if (isUpdate) {
    const existingSnap = await getDocs(
      query(collection(db, 'contracts', contractId, 'installments'), limit(360))
    );
    if (!existingSnap.empty) {
      for (let i = 0; i < existingSnap.docs.length; i += 400) {
        const delBatch = writeBatch(db);
        existingSnap.docs.slice(i, i + 400).forEach((d) => delBatch.delete(d.ref));
        await delBatch.commit();
      }
    }
  }
  if (schedule.length > 0) {
    for (let i = 0; i < schedule.length; i += 400) {
      const instBatch = writeBatch(db);
      const chunk = schedule.slice(i, i + 400);
      for (const item of chunk) {
        const instId = `inst_${String(item.installmentNumber).padStart(3, '0')}`;
        instBatch.set(doc(db, 'contracts', contractId, 'installments', instId), {
          contractId,
          lenderId: lenderUid,
          borrowerId: '',
          installmentNumber: item.installmentNumber,
          dueDate: item.dueDate,
          principalDue: item.principalDue,
          interestDue: item.interestDue,
          totalDue: item.totalDue,
          paidAmount: 0,
          status: 'unpaid',
          updatedAt: serverTimestamp(),
        });
      }
      await instBatch.commit();
    }
  }
}

export async function saveOrUpdateContractDraft(
  params: Omit<CreateContractParams, 'createInviteImmediately' | 'inviteExpiresInDays'>
): Promise<{ contractId: string; contractNumber: string }> {
  const isUpdate = Boolean(params.draftContractId);
  const contractId = params.draftContractId || generateRandomToken(20);
  const contractNumber = params.existingContractNumber || generateContractNumber();

  const lenderIdClean = normalizeThaiIdInput(params.lenderInfo.rawNationalId);
  const borrowerIdClean = normalizeThaiIdInput(params.borrowerInfo.rawNationalId);

  const lenderHash =
    lenderIdClean.length === 13
      ? await sha256Hex(lenderIdClean)
      : params.lenderInfo.existingNationalIdHash || '';
  const borrowerHash =
    borrowerIdClean.length === 13
      ? await sha256Hex(borrowerIdClean)
      : params.borrowerInfo.existingNationalIdHash || '';

  const lenderDisplayId =
    lenderIdClean.length === 13
      ? formatThaiNationalId(lenderIdClean)
      : params.lenderInfo.existingNationalIdMasked || '';
  const borrowerDisplayId =
    borrowerIdClean.length === 13
      ? formatThaiNationalId(borrowerIdClean)
      : params.borrowerInfo.existingNationalIdMasked || '';

  const lenderSnapshot = {
    fullName: params.lenderInfo.fullName.trim().slice(0, 150),
    nationalId: lenderDisplayId,
    nationalIdMasked: lenderDisplayId,
    nationalIdHash: lenderHash,
    registeredAddress: params.lenderInfo.registeredAddress.trim().slice(0, 500),
    phone: params.lenderInfo.phone.trim().slice(0, 20),
    email: params.lenderInfo.email.trim().slice(0, 150),
  };

  const borrowerSnapshot = {
    fullName: params.borrowerInfo.fullName.trim().slice(0, 150),
    nationalId: borrowerDisplayId,
    nationalIdMasked: borrowerDisplayId,
    nationalIdHash: borrowerHash,
    registeredAddress: params.borrowerInfo.registeredAddress.trim().slice(0, 500),
    currentAddress: (params.borrowerInfo.currentAddress || params.borrowerInfo.registeredAddress)
      .trim()
      .slice(0, 500),
    phone: params.borrowerInfo.phone.trim().slice(0, 20),
    email: params.borrowerInfo.email.trim().slice(0, 150),
  };

  const safePrincipal = Math.max(0, round2(params.calculation.principalAmount || 0));
  const safeRate = Math.min(15, Math.max(0, round2(params.calculation.annualInterestRate || 0)));
  const safeDuration = Math.max(0, Math.round(params.calculation.durationDays || 0));
  const safeTotalInterest = Math.max(0, round2(params.calculation.totalInterest || 0));
  const safeTotalRepayable = Math.max(
    safePrincipal,
    round2(params.calculation.totalRepayable || safePrincipal)
  );
  const safeThaiText = (
    params.calculation.principalThaiText || numberToThaiBahtText(safePrincipal)
  ).slice(0, 300);

  const safeContractDate = parseDateParts(params.contractDate).contractDate;
  const safeContractTime = normalizeTimeHHMM(params.contractTime);
  const safeDisbursementDate = parseDateParts(params.disbursementDate).contractDate;
  const safeRepaymentStartDate = parseDateParts(params.repaymentStartDate).contractDate;
  const safeMaturityDate = parseDateParts(params.maturityDate).contractDate;
  const nowIso = new Date().toISOString();

  const fullDraftContract: LoanContract = stripUndefined({
    id: contractId,
    contractNumber,
    lenderId: params.lenderUid,
    borrowerId: '',
    activeInviteId: '',
    lenderSnapshot,
    borrowerSnapshot,
    witnessName: params.witnessName.trim().slice(0, 150),
    witnessRelation: params.witnessRelation.trim().slice(0, 100),
    contractDate: safeContractDate,
    contractTime: safeContractTime,
    contractLocation: params.contractLocation.trim().slice(0, 200),
    disbursementDate: safeDisbursementDate,
    disbursementMethod: params.disbursementMethod,
    repaymentStartDate: safeRepaymentStartDate,
    maturityDate: safeMaturityDate,
    repaymentType: params.repaymentType,
    principalAmount: safePrincipal,
    principalThaiText: safeThaiText,
    annualInterestRate: safeRate,
    durationDays: safeDuration,
    totalInterest: safeTotalInterest,
    totalRepayable: safeTotalRepayable,
    stampDutyAmount: Math.max(0, round2(params.calculation.stampDutyAmount || 0)),
    verifiedPaidPrincipal: 0,
    verifiedPaidInterest: 0,
    verifiedPaidTotal: 0,
    additionalTerms: params.additionalTerms.trim().slice(0, 3000),
    status: 'draft',
    version: 1,
    isLocked: false,
    documentHash: '',
    borrowerAcceptedTerms: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  const installmentsMap: Record<string, LoanInstallment> = {};
  for (const item of params.calculation.schedule) {
    const instId = `inst_${String(item.installmentNumber).padStart(3, '0')}`;
    installmentsMap[instId] = {
      id: instId,
      contractId,
      lenderId: params.lenderUid,
      borrowerId: '',
      installmentNumber: item.installmentNumber,
      dueDate: item.dueDate,
      principalDue: item.principalDue,
      interestDue: item.interestDue,
      totalDue: item.totalDue,
      paidAmount: 0,
      status: 'unpaid',
      updatedAt: nowIso,
    };
  }

  const logId = generateRandomToken(16);
  const auditEntry: AuditLogEntry = {
    id: logId,
    contractId,
    actorUid: params.lenderUid,
    actorRole: 'lender',
    actorName: (lenderSnapshot.fullName || 'ผู้ให้กู้').slice(0, 120),
    action: isUpdate ? 'UPDATE_DRAFT' : 'SAVE_DRAFT',
    details: `บันทึกแบบร่างสัญญาเลขที่ ${contractNumber} (เงินต้น ${safePrincipal.toLocaleString('th-TH')} บาท)`.slice(0, 500),
    timestamp: nowIso,
  };

  if (rtdb) {
    const draftPath = `แบบร่าง/${params.lenderUid}/${contractId}`;
    try {
      const existingSnap = isUpdate ? await rtdbGet(ref(rtdb, draftPath)) : null;
      const existingData = existingSnap?.exists() ? existingSnap.val() : null;
      const createdAt = existingData?.info?.createdAt || nowIso;

      const dateRecord = buildDateEntry({
        contractId,
        contractNumber,
        contractDate: safeContractDate,
        contractTime: safeContractTime,
        role: 'lender',
        status: 'draft',
        lenderName: lenderSnapshot.fullName || 'ผู้ให้กู้',
        borrowerName: borrowerSnapshot.fullName || 'ยังไม่ระบุชื่อผู้กู้',
        principalAmount: safePrincipal,
        annualInterestRate: safeRate,
        totalInterest: safeTotalInterest,
        totalRepayable: safeTotalRepayable,
      });

      const updates: Record<string, unknown> = {
        [draftPath]: {
          info: { ...fullDraftContract, createdAt },
          installments: installmentsMap,
          auditLogs: {
            ...(existingData?.auditLogs || {}),
            [logId]: auditEntry,
          },
          savedAt: nowIso,
        },
        [`วันเดือนปี/${params.lenderUid}/${dateRecord.pathSuffix}`]: dateRecord.entry,
      };

      // Clean old date path if user changed contractDate on draft update
      if (existingData?.info?.contractDate && existingData.info.contractDate !== safeContractDate) {
        const oldDate = parseDateParts(existingData.info.contractDate);
        updates[
          `วันเดือนปี/${params.lenderUid}/${oldDate.yearStr}/${oldDate.monthStr}/${oldDate.dayStr}/${contractId}`
        ] = null;
      }

      const lenderPerson = buildPersonDirectoryPayload({
        uid: params.lenderUid,
        roleTag: 'lender',
        snapshot: lenderSnapshot,
        contractId,
        contractNumber,
        contractDate: safeContractDate,
        contractTime: safeContractTime,
      });
      if (lenderPerson) {
        updates[`ข้อมูลบุคคล/${params.lenderUid}/directory/${lenderPerson.key}`] =
          lenderPerson.entry;
      }
      const borrowerPerson = buildPersonDirectoryPayload({
        uid: params.lenderUid,
        counterpartyUid: '',
        roleTag: 'borrower',
        snapshot: borrowerSnapshot,
        contractId,
        contractNumber,
        contractDate: safeContractDate,
        contractTime: safeContractTime,
      });
      if (borrowerPerson) {
        updates[`ข้อมูลบุคคล/${params.lenderUid}/directory/${borrowerPerson.key}`] =
          borrowerPerson.entry;
      }

      await rtdbUpdate(ref(rtdb), updates);
    } catch (error) {
      handleFirestoreError(
        error,
        isUpdate ? OperationType.UPDATE : OperationType.CREATE,
        draftPath
      );
    }
  }

  // Non-blocking Firestore mirror
  await runFirestoreMirror(async () => {
    const editableFields = {
      activeInviteId: '',
      lenderSnapshot,
      borrowerSnapshot,
      witnessName: params.witnessName.trim().slice(0, 150),
      witnessRelation: params.witnessRelation.trim().slice(0, 100),
      contractDate: safeContractDate,
      contractTime: safeContractTime,
      contractLocation: params.contractLocation.trim().slice(0, 200),
      disbursementDate: safeDisbursementDate,
      disbursementMethod: params.disbursementMethod,
      repaymentStartDate: safeRepaymentStartDate,
      maturityDate: safeMaturityDate,
      repaymentType: params.repaymentType,
      principalAmount: safePrincipal,
      principalThaiText: safeThaiText,
      annualInterestRate: safeRate,
      durationDays: safeDuration,
      totalInterest: safeTotalInterest,
      totalRepayable: safeTotalRepayable,
      stampDutyAmount: Math.max(0, round2(params.calculation.stampDutyAmount || 0)),
      additionalTerms: params.additionalTerms.trim().slice(0, 3000),
      status: 'draft' as const,
      documentHash: '',
      updatedAt: serverTimestamp(),
    };
    const contractRef = doc(db, 'contracts', contractId);
    if (isUpdate) {
      await updateDoc(contractRef, editableFields);
    } else {
      await setDoc(contractRef, {
        ...editableFields,
        contractNumber,
        lenderId: params.lenderUid,
        borrowerId: '',
        verifiedPaidPrincipal: 0,
        verifiedPaidInterest: 0,
        verifiedPaidTotal: 0,
        version: 1,
        isLocked: false,
        borrowerAcceptedTerms: false,
        createdAt: serverTimestamp(),
      });
    }
    await replaceContractInstallmentsFirestore(
      contractId,
      params.lenderUid,
      params.calculation.schedule,
      isUpdate
    );
    await setDoc(doc(db, 'contracts', contractId, 'auditLogs', logId), {
      ...auditEntry,
      timestamp: serverTimestamp(),
    });
    await syncUserContractRecord(params.lenderUid, {
      contractId,
      contractNumber,
      role: 'lender',
      counterpartyName: borrowerSnapshot.fullName || 'ยังไม่ระบุชื่อผู้กู้',
      contractDate: safeContractDate,
      contractTime: safeContractTime,
      principalAmount: safePrincipal,
      status: 'draft',
    });
  });

  return { contractId, contractNumber };
}

export async function deleteDraftContract(contractId: string, lenderUid: string): Promise<void> {
  if (rtdb) {
    const draftPath = `แบบร่าง/${lenderUid}/${contractId}`;
    try {
      const snap = await rtdbGet(ref(rtdb, draftPath));
      const contractDate = snap.exists() ? snap.val()?.info?.contractDate : '';
      const updates: Record<string, null> = {
        [draftPath]: null,
      };
      if (contractDate) {
        const d = parseDateParts(contractDate);
        updates[
          `วันเดือนปี/${lenderUid}/${d.yearStr}/${d.monthStr}/${d.dayStr}/${contractId}`
        ] = null;
      }
      await rtdbUpdate(ref(rtdb), updates);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, draftPath);
    }
  }

  await runFirestoreMirror(async () => {
    const instSnap = await getDocs(
      query(collection(db, 'contracts', contractId, 'installments'), limit(360))
    );
    if (!instSnap.empty) {
      const batch = writeBatch(db);
      instSnap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
    await deleteDoc(doc(db, 'contracts', contractId));
    await deleteDoc(doc(db, 'users', lenderUid, 'contractRecords', contractId));
  });
}

export async function createContractWithSchedule(params: CreateContractParams): Promise<{
  contractId: string;
  contractNumber: string;
  contract: LoanContract;
  installments: LoanInstallment[];
  inviteToken?: string;
  verificationPin?: string;
}> {
  const isPromotingDraft = Boolean(params.draftContractId);
  const contractId = params.draftContractId || generateRandomToken(20);
  const contractNumber = params.existingContractNumber || generateContractNumber();

  const lenderIdClean = normalizeThaiIdInput(params.lenderInfo.rawNationalId);
  const borrowerIdClean = normalizeThaiIdInput(params.borrowerInfo.rawNationalId);

  const lenderHash =
    lenderIdClean.length === 13
      ? await sha256Hex(lenderIdClean)
      : params.lenderInfo.existingNationalIdHash || '';
  const borrowerHash =
    borrowerIdClean.length === 13
      ? await sha256Hex(borrowerIdClean)
      : params.borrowerInfo.existingNationalIdHash || '';

  const lenderDisplayId =
    lenderIdClean.length === 13
      ? formatThaiNationalId(lenderIdClean)
      : params.lenderInfo.existingNationalIdMasked || '';
  const borrowerDisplayId =
    borrowerIdClean.length === 13
      ? formatThaiNationalId(borrowerIdClean)
      : params.borrowerInfo.existingNationalIdMasked || '';

  const lenderSnapshot = {
    fullName: params.lenderInfo.fullName.trim().slice(0, 150),
    nationalId: lenderDisplayId,
    nationalIdMasked: lenderDisplayId,
    nationalIdHash: lenderHash,
    registeredAddress: params.lenderInfo.registeredAddress.trim().slice(0, 500),
    phone: params.lenderInfo.phone.trim().slice(0, 20),
    email: params.lenderInfo.email.trim().slice(0, 150),
  };

  const borrowerSnapshot = {
    fullName: params.borrowerInfo.fullName.trim().slice(0, 150),
    nationalId: borrowerDisplayId,
    nationalIdMasked: borrowerDisplayId,
    nationalIdHash: borrowerHash,
    registeredAddress: params.borrowerInfo.registeredAddress.trim().slice(0, 500),
    currentAddress: (params.borrowerInfo.currentAddress || params.borrowerInfo.registeredAddress)
      .trim()
      .slice(0, 500),
    phone: params.borrowerInfo.phone.trim().slice(0, 20),
    email: params.borrowerInfo.email.trim().slice(0, 150),
  };

  const safeContractDate = parseDateParts(params.contractDate).contractDate;
  const safeContractTime = normalizeTimeHHMM(params.contractTime);
  const safeDisbursementDate = parseDateParts(params.disbursementDate).contractDate;
  const safeRepaymentStartDate = parseDateParts(params.repaymentStartDate).contractDate;
  const safeMaturityDate = parseDateParts(params.maturityDate).contractDate;

  const docHash = await computeCanonicalDocumentHash({
    contractNumber,
    lenderId: params.lenderUid,
    borrowerId: '',
    lenderSnapshot,
    borrowerSnapshot,
    contractDate: safeContractDate,
    contractTime: safeContractTime,
    contractLocation: params.contractLocation.trim().slice(0, 200),
    disbursementDate: safeDisbursementDate,
    disbursementMethod: params.disbursementMethod,
    repaymentStartDate: safeRepaymentStartDate,
    maturityDate: safeMaturityDate,
    repaymentType: params.repaymentType,
    principalAmount: params.calculation.principalAmount,
    annualInterestRate: params.calculation.annualInterestRate,
    durationDays: params.calculation.durationDays,
    totalInterest: params.calculation.totalInterest,
    totalRepayable: params.calculation.totalRepayable,
    additionalTerms: params.additionalTerms.trim().slice(0, 3000),
    version: 1,
  });

  const nowIso = new Date().toISOString();
  let inviteToken: string | undefined;
  let verificationPin: string | undefined;
  let inviteRecord: Record<string, unknown> | undefined;
  let inviteAuditEntry: AuditLogEntry | undefined;

  if (params.createInviteImmediately) {
    if (!/^[a-f0-9]{64}$/.test(borrowerHash)) {
      throw new Error('ข้อมูลเลขประจำตัวประชาชนของผู้กู้ยังไม่สมบูรณ์ กรุณาระบุเลขบัตร 13 หลักของผู้กู้ก่อนสร้างลิงก์เชิญ');
    }
    inviteToken = generateRandomToken(28);
    verificationPin = generateSixDigitPin();
    const verificationCodeHash = await sha256Hex(`${verificationPin}:${inviteToken}`);
    const expDate = new Date(Date.now() + Math.max(1, params.inviteExpiresInDays) * 86400000);
    const expiresAt = expDate.toISOString();
    inviteRecord = {
      id: inviteToken,
      contractId,
      lenderId: params.lenderUid,
      contractNumber,
      lenderDisplayName: lenderSnapshot.fullName.slice(0, 150),
      borrowerDisplayName: borrowerSnapshot.fullName.slice(0, 150),
      principalAmount: params.calculation.principalAmount,
      annualInterestRate: params.calculation.annualInterestRate,
      borrowerNationalIdHash: borrowerHash,
      verificationCodeHash,
      claimedByUid: '',
      expiresAt,
      status: 'active',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const invLogId = generateRandomToken(16);
    inviteAuditEntry = {
      id: invLogId,
      contractId,
      actorUid: params.lenderUid,
      actorRole: 'lender',
      actorName: lenderSnapshot.fullName,
      action: 'CREATE_INVITE',
      details: `สร้างลิงก์เชิญเฉพาะสำหรับผู้กู้ (หมดอายุ ${expiresAt.slice(0, 10)})`,
      timestamp: nowIso,
    };
  }

  const borrowerPdpaConsent = await resolveBorrowerPdpaConsentSnapshot({
    borrowerNationalIdHash: borrowerHash,
    fallbackName: borrowerSnapshot.fullName,
  });

  const finalStatus: ContractStatus = inviteToken ? 'pending_borrower' : 'draft';
  const contractObj: LoanContract = stripUndefined({
    id: contractId,
    contractNumber,
    lenderId: params.lenderUid,
    borrowerId: '',
    activeInviteId: inviteToken || '',
    lenderSnapshot,
    borrowerSnapshot,
    ...(borrowerPdpaConsent ? { borrowerPdpaConsent } : {}),
    witnessName: params.witnessName.trim().slice(0, 150),
    witnessRelation: params.witnessRelation.trim().slice(0, 100),
    contractDate: safeContractDate,
    contractTime: safeContractTime,
    contractLocation: params.contractLocation.trim().slice(0, 200),
    disbursementDate: safeDisbursementDate,
    disbursementMethod: params.disbursementMethod,
    repaymentStartDate: safeRepaymentStartDate,
    maturityDate: safeMaturityDate,
    repaymentType: params.repaymentType,
    principalAmount: params.calculation.principalAmount,
    principalThaiText: params.calculation.principalThaiText.slice(0, 300),
    annualInterestRate: params.calculation.annualInterestRate,
    durationDays: params.calculation.durationDays,
    totalInterest: params.calculation.totalInterest,
    totalRepayable: params.calculation.totalRepayable,
    stampDutyAmount: params.calculation.stampDutyAmount,
    verifiedPaidPrincipal: 0,
    verifiedPaidInterest: 0,
    verifiedPaidTotal: 0,
    additionalTerms: params.additionalTerms.trim().slice(0, 3000),
    status: finalStatus,
    version: 1,
    isLocked: false,
    documentHash: docHash,
    borrowerAcceptedTerms: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  const installmentsMap: Record<string, LoanInstallment> = {};
  const installmentsList: LoanInstallment[] = [];
  for (const item of params.calculation.schedule) {
    const instId = `inst_${String(item.installmentNumber).padStart(3, '0')}`;
    const inst: LoanInstallment = {
      id: instId,
      contractId,
      lenderId: params.lenderUid,
      borrowerId: '',
      installmentNumber: item.installmentNumber,
      dueDate: item.dueDate,
      principalDue: item.principalDue,
      interestDue: item.interestDue,
      totalDue: item.totalDue,
      paidAmount: 0,
      status: 'unpaid',
      updatedAt: nowIso,
    };
    installmentsMap[instId] = inst;
    installmentsList.push(inst);
  }

  const createLogId = generateRandomToken(16);
  const createAuditEntry: AuditLogEntry = {
    id: createLogId,
    contractId,
    actorUid: params.lenderUid,
    actorRole: 'lender',
    actorName: (lenderSnapshot.fullName || 'ผู้ให้กู้').slice(0, 120),
    action: 'CREATE_CONTRACT',
    details: `สร้างสัญญากู้ยืมเลขที่ ${contractNumber} เงินต้น ${params.calculation.principalAmount.toLocaleString('th-TH')} บาท ดอกเบี้ย ${params.calculation.annualInterestRate}%/ปี`,
    documentHash: docHash,
    timestamp: nowIso,
  };

  if (rtdb) {
    const contractPath = `สัญญา/${contractId}`;
    try {
      let existingDraftAuditLogs: Record<string, AuditLogEntry> = {};
      let oldDraftDate = '';
      if (isPromotingDraft) {
        const prevDraft = await rtdbGet(ref(rtdb, `แบบร่าง/${params.lenderUid}/${contractId}`));
        if (prevDraft.exists()) {
          existingDraftAuditLogs = prevDraft.val()?.auditLogs || {};
          oldDraftDate = prevDraft.val()?.info?.contractDate || '';
        }
      }

      const auditLogs: Record<string, AuditLogEntry> = {
        ...existingDraftAuditLogs,
        [createLogId]: createAuditEntry,
      };
      if (inviteAuditEntry) {
        auditLogs[inviteAuditEntry.id] = inviteAuditEntry;
      }

      const dateRecord = buildDateEntry({
        contractId,
        contractNumber,
        contractDate: safeContractDate,
        contractTime: safeContractTime,
        role: 'lender',
        status: finalStatus,
        lenderName: lenderSnapshot.fullName,
        borrowerName: borrowerSnapshot.fullName,
        principalAmount: params.calculation.principalAmount,
        annualInterestRate: params.calculation.annualInterestRate,
        totalInterest: params.calculation.totalInterest,
        totalRepayable: params.calculation.totalRepayable,
      });

      const updates: Record<string, unknown> = {
        [contractPath]: {
          info: contractObj,
          installments: installmentsMap,
          auditLogs,
          ...(inviteToken && inviteRecord ? { invites: { [inviteToken]: inviteRecord } } : {}),
        },
        [`สัญญาตามผู้ใช้/${params.lenderUid}/${contractId}`]: {
          contractId,
          contractNumber,
          role: 'lender',
          status: finalStatus,
          contractDate: safeContractDate,
          contractTime: safeContractTime,
          counterpartyName: borrowerSnapshot.fullName,
          principalAmount: params.calculation.principalAmount,
          updatedAt: nowIso,
        },
        [`วันเดือนปี/${params.lenderUid}/${dateRecord.pathSuffix}`]: dateRecord.entry,
      };

      if (isPromotingDraft) {
        updates[`แบบร่าง/${params.lenderUid}/${contractId}`] = null;
        if (oldDraftDate && oldDraftDate !== safeContractDate) {
          const oldD = parseDateParts(oldDraftDate);
          updates[
            `วันเดือนปี/${params.lenderUid}/${oldD.yearStr}/${oldD.monthStr}/${oldD.dayStr}/${contractId}`
          ] = null;
        }
      }

      const lenderPerson = buildPersonDirectoryPayload({
        uid: params.lenderUid,
        roleTag: 'lender',
        snapshot: lenderSnapshot,
        contractId,
        contractNumber,
        contractDate: safeContractDate,
        contractTime: safeContractTime,
      });
      if (lenderPerson) {
        updates[`ข้อมูลบุคคล/${params.lenderUid}/directory/${lenderPerson.key}`] =
          lenderPerson.entry;
      }
      const borrowerPerson = buildPersonDirectoryPayload({
        uid: params.lenderUid,
        counterpartyUid: '',
        roleTag: 'borrower',
        snapshot: borrowerSnapshot,
        contractId,
        contractNumber,
        contractDate: safeContractDate,
        contractTime: safeContractTime,
      });
      if (borrowerPerson) {
        updates[`ข้อมูลบุคคล/${params.lenderUid}/directory/${borrowerPerson.key}`] =
          borrowerPerson.entry;
      }

      if (inviteToken && inviteRecord) {
        updates[`invites/${inviteToken}`] = inviteRecord;
      }

      await rtdbUpdate(ref(rtdb), updates);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, contractPath);
    }
  }

  // Non-blocking Firestore mirror
  await runFirestoreMirror(async () => {
    const editableContractFields = {
      activeInviteId: inviteToken || '',
      lenderSnapshot,
      borrowerSnapshot,
      ...(borrowerPdpaConsent ? { borrowerPdpaConsent } : {}),
      witnessName: params.witnessName.trim().slice(0, 150),
      witnessRelation: params.witnessRelation.trim().slice(0, 100),
      contractDate: safeContractDate,
      contractTime: safeContractTime,
      contractLocation: params.contractLocation.trim().slice(0, 200),
      disbursementDate: safeDisbursementDate,
      disbursementMethod: params.disbursementMethod,
      repaymentStartDate: safeRepaymentStartDate,
      maturityDate: safeMaturityDate,
      repaymentType: params.repaymentType,
      principalAmount: params.calculation.principalAmount,
      principalThaiText: params.calculation.principalThaiText.slice(0, 300),
      annualInterestRate: params.calculation.annualInterestRate,
      durationDays: params.calculation.durationDays,
      totalInterest: params.calculation.totalInterest,
      totalRepayable: params.calculation.totalRepayable,
      stampDutyAmount: params.calculation.stampDutyAmount,
      additionalTerms: params.additionalTerms.trim().slice(0, 3000),
      status: finalStatus,
      documentHash: docHash,
      updatedAt: serverTimestamp(),
    };
    const contractRef = doc(db, 'contracts', contractId);
    if (isPromotingDraft) {
      await updateDoc(contractRef, editableContractFields);
    } else {
      await setDoc(contractRef, {
        ...editableContractFields,
        contractNumber,
        lenderId: params.lenderUid,
        borrowerId: '',
        verifiedPaidPrincipal: 0,
        verifiedPaidInterest: 0,
        verifiedPaidTotal: 0,
        version: 1,
        isLocked: false,
        borrowerAcceptedTerms: false,
        createdAt: serverTimestamp(),
      });
    }
    await replaceContractInstallmentsFirestore(
      contractId,
      params.lenderUid,
      params.calculation.schedule,
      isPromotingDraft
    );
    await setDoc(doc(db, 'contracts', contractId, 'auditLogs', createLogId), {
      ...createAuditEntry,
      timestamp: serverTimestamp(),
    });
    if (inviteToken && inviteRecord) {
      await setDoc(doc(db, 'invites', inviteToken), {
        ...inviteRecord,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await syncUserContractRecord(params.lenderUid, {
      contractId,
      contractNumber,
      role: 'lender',
      counterpartyName: borrowerSnapshot.fullName,
      contractDate: safeContractDate,
      contractTime: safeContractTime,
      principalAmount: params.calculation.principalAmount,
      status: finalStatus,
    });
  });

  return {
    contractId,
    contractNumber,
    contract: contractObj,
    installments: installmentsList,
    ...(inviteToken ? { inviteToken, verificationPin } : {}),
  };
}

export interface UpdateContractByLenderParams {
  existingContract: LoanContract;
  existingInstallments: LoanInstallment[];
  lenderUid: string;
  lenderInfo: CreateContractParams['lenderInfo'];
  borrowerInfo: CreateContractParams['borrowerInfo'];
  witnessName: string;
  witnessRelation: string;
  contractDate: string;
  contractTime?: string;
  contractLocation: string;
  disbursementDate: string;
  disbursementMethod: LoanContract['disbursementMethod'];
  repaymentStartDate: string;
  maturityDate: string;
  repaymentType: LoanContract['repaymentType'];
  additionalTerms: string;
  calculation: LoanCalculationResult;
  createInviteIfMissing?: boolean;
  inviteExpiresInDays?: number;
}

export async function updateContractByLender(
  params: UpdateContractByLenderParams
): Promise<{
  contractId: string;
  contractNumber: string;
  contract: LoanContract;
  installments: LoanInstallment[];
  inviteToken?: string;
  verificationPin?: string;
}> {
  const { existingContract, existingInstallments } = params;
  if (existingContract.lenderId !== params.lenderUid) {
    throw new Error('เฉพาะผู้ให้กู้เจ้าของสัญญาเท่านั้นที่สามารถแก้ไขสัญญานี้ได้');
  }

  const contractId = existingContract.id;
  const contractNumber = existingContract.contractNumber;

  const lenderIdClean = normalizeThaiIdInput(params.lenderInfo.rawNationalId);
  const borrowerIdClean = normalizeThaiIdInput(params.borrowerInfo.rawNationalId);

  const lenderHash =
    lenderIdClean.length === 13
      ? await sha256Hex(lenderIdClean)
      : params.lenderInfo.existingNationalIdHash || existingContract.lenderSnapshot.nationalIdHash || '';
  const borrowerHash =
    borrowerIdClean.length === 13
      ? await sha256Hex(borrowerIdClean)
      : params.borrowerInfo.existingNationalIdHash || existingContract.borrowerSnapshot.nationalIdHash || '';

  const lenderDisplayId =
    lenderIdClean.length === 13
      ? formatThaiNationalId(lenderIdClean)
      : params.lenderInfo.existingNationalIdMasked ||
        existingContract.lenderSnapshot.nationalId ||
        existingContract.lenderSnapshot.nationalIdMasked ||
        '';
  const borrowerDisplayId =
    borrowerIdClean.length === 13
      ? formatThaiNationalId(borrowerIdClean)
      : params.borrowerInfo.existingNationalIdMasked ||
        existingContract.borrowerSnapshot.nationalId ||
        existingContract.borrowerSnapshot.nationalIdMasked ||
        '';

  const lenderSnapshot = {
    fullName: params.lenderInfo.fullName.trim().slice(0, 150),
    nationalId: lenderDisplayId,
    nationalIdMasked: lenderDisplayId,
    nationalIdHash: lenderHash,
    registeredAddress: params.lenderInfo.registeredAddress.trim().slice(0, 500),
    phone: params.lenderInfo.phone.trim().slice(0, 20),
    email: params.lenderInfo.email.trim().slice(0, 150),
  };

  const borrowerSnapshot = {
    fullName: params.borrowerInfo.fullName.trim().slice(0, 150),
    nationalId: borrowerDisplayId,
    nationalIdMasked: borrowerDisplayId,
    nationalIdHash: borrowerHash,
    registeredAddress: params.borrowerInfo.registeredAddress.trim().slice(0, 500),
    currentAddress: (params.borrowerInfo.currentAddress || params.borrowerInfo.registeredAddress)
      .trim()
      .slice(0, 500),
    phone: params.borrowerInfo.phone.trim().slice(0, 20),
    email: params.borrowerInfo.email.trim().slice(0, 150),
  };

  const safeContractDate = parseDateParts(params.contractDate).contractDate;
  const safeContractTime = normalizeTimeHHMM(params.contractTime);
  const safeDisbursementDate = parseDateParts(params.disbursementDate).contractDate;
  const safeRepaymentStartDate = parseDateParts(params.repaymentStartDate).contractDate;
  const safeMaturityDate = parseDateParts(params.maturityDate).contractDate;

  const nextVersion = existingContract.isLocked
    ? Math.min(100, (existingContract.version || 1) + 1)
    : existingContract.version || 1;

  const docHash = await computeCanonicalDocumentHash({
    contractNumber,
    lenderId: params.lenderUid,
    borrowerId: existingContract.borrowerId || '',
    lenderSnapshot,
    borrowerSnapshot,
    contractDate: safeContractDate,
    contractTime: safeContractTime,
    contractLocation: params.contractLocation.trim().slice(0, 200),
    disbursementDate: safeDisbursementDate,
    disbursementMethod: params.disbursementMethod,
    repaymentStartDate: safeRepaymentStartDate,
    maturityDate: safeMaturityDate,
    repaymentType: params.repaymentType,
    principalAmount: params.calculation.principalAmount,
    annualInterestRate: params.calculation.annualInterestRate,
    durationDays: params.calculation.durationDays,
    totalInterest: params.calculation.totalInterest,
    totalRepayable: params.calculation.totalRepayable,
    additionalTerms: params.additionalTerms.trim().slice(0, 3000),
    version: nextVersion,
  });

  const nowIso = new Date().toISOString();
  let inviteToken: string | undefined;
  let verificationPin: string | undefined;
  let inviteRecord: Record<string, unknown> | undefined;
  let inviteAuditEntry: AuditLogEntry | undefined;

  if (!existingContract.borrowerId && params.createInviteIfMissing) {
    if (!/^[a-f0-9]{64}$/.test(borrowerHash)) {
      throw new Error(
        'ข้อมูลเลขประจำตัวประชาชนของผู้กู้ยังไม่สมบูรณ์ กรุณาระบุเลขบัตร 13 หลักของผู้กู้ก่อนสร้างลิงก์เชิญ'
      );
    }
    inviteToken = generateRandomToken(28);
    verificationPin = generateSixDigitPin();
    const verificationCodeHash = await sha256Hex(`${verificationPin}:${inviteToken}`);
    const expiresDays = Math.max(1, params.inviteExpiresInDays || 7);
    const expiresAt = new Date(Date.now() + expiresDays * 86400000).toISOString();
    inviteRecord = {
      id: inviteToken,
      contractId,
      lenderId: params.lenderUid,
      contractNumber,
      lenderDisplayName: lenderSnapshot.fullName.slice(0, 150),
      borrowerDisplayName: borrowerSnapshot.fullName.slice(0, 150),
      principalAmount: params.calculation.principalAmount,
      annualInterestRate: params.calculation.annualInterestRate,
      borrowerNationalIdHash: borrowerHash,
      verificationCodeHash,
      claimedByUid: '',
      expiresAt,
      status: 'active',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const invLogId = generateRandomToken(16);
    inviteAuditEntry = {
      id: invLogId,
      contractId,
      actorUid: params.lenderUid,
      actorRole: 'lender',
      actorName: lenderSnapshot.fullName,
      action: 'CREATE_INVITE',
      details: `สร้างลิงก์เชิญใหม่หลังแก้ไขสัญญา (หมดอายุ ${expiresAt.slice(0, 10)})`,
      timestamp: nowIso,
    };
  }

  const nextStatus: ContractStatus =
    inviteToken && existingContract.status === 'cancelled'
      ? 'pending_borrower'
      : existingContract.status;
  const nextActiveInviteId = inviteToken || existingContract.activeInviteId || '';

  const resolvedConsent =
    existingContract.borrowerPdpaConsent ||
    (await resolveBorrowerPdpaConsentSnapshot({
      borrowerUid: existingContract.borrowerId || undefined,
      borrowerNationalIdHash: borrowerHash,
      fallbackName: borrowerSnapshot.fullName,
    }));

  const updatedContractObj: LoanContract = stripUndefined({
    ...existingContract,
    id: contractId,
    contractNumber,
    lenderId: params.lenderUid,
    borrowerId: existingContract.borrowerId || '',
    activeInviteId: nextActiveInviteId,
    lenderSnapshot,
    borrowerSnapshot,
    ...(resolvedConsent ? { borrowerPdpaConsent: resolvedConsent } : {}),
    witnessName: params.witnessName.trim().slice(0, 150),
    witnessRelation: params.witnessRelation.trim().slice(0, 100),
    contractDate: safeContractDate,
    contractTime: safeContractTime,
    contractLocation: params.contractLocation.trim().slice(0, 200),
    disbursementDate: safeDisbursementDate,
    disbursementMethod: params.disbursementMethod,
    repaymentStartDate: safeRepaymentStartDate,
    maturityDate: safeMaturityDate,
    repaymentType: params.repaymentType,
    principalAmount: params.calculation.principalAmount,
    principalThaiText: params.calculation.principalThaiText.slice(0, 300),
    annualInterestRate: params.calculation.annualInterestRate,
    durationDays: params.calculation.durationDays,
    totalInterest: params.calculation.totalInterest,
    totalRepayable: params.calculation.totalRepayable,
    stampDutyAmount: params.calculation.stampDutyAmount,
    additionalTerms: params.additionalTerms.trim().slice(0, 3000),
    status: nextStatus,
    version: nextVersion,
    documentHash: docHash,
    updatedAt: nowIso,
  });

  // Rebuild installments while preserving verifiedPaidTotal allocation & borrowerId
  let remainingVerifiedPaid = round2(Math.max(0, existingContract.verifiedPaidTotal || 0));
  const installmentsList: LoanInstallment[] = [];
  const nextInstIds = new Set<string>();

  for (const item of params.calculation.schedule) {
    const instId = `inst_${String(item.installmentNumber).padStart(3, '0')}`;
    nextInstIds.add(instId);
    let allocatedPaid = 0;
    if (remainingVerifiedPaid > 0 && item.totalDue > 0) {
      allocatedPaid = round2(Math.min(item.totalDue, remainingVerifiedPaid));
      remainingVerifiedPaid = round2(Math.max(0, remainingVerifiedPaid - allocatedPaid));
    }
    const instStatus: LoanInstallment['status'] =
      allocatedPaid >= round2(item.totalDue - 0.01) && item.totalDue > 0
        ? 'paid'
        : allocatedPaid > 0
          ? 'partial'
          : 'unpaid';

    installmentsList.push({
      id: instId,
      contractId,
      lenderId: params.lenderUid,
      borrowerId: existingContract.borrowerId || '',
      installmentNumber: item.installmentNumber,
      dueDate: item.dueDate,
      principalDue: item.principalDue,
      interestDue: item.interestDue,
      totalDue: item.totalDue,
      paidAmount: allocatedPaid,
      status: instStatus,
      updatedAt: nowIso,
    });
  }

  const editLogId = generateRandomToken(16);
  const editAuditEntry: AuditLogEntry = {
    id: editLogId,
    contractId,
    actorUid: params.lenderUid,
    actorRole: 'lender',
    actorName: (lenderSnapshot.fullName || 'ผู้ให้กู้').slice(0, 120),
    action: 'EDIT_CONTRACT',
    details: `ผู้ให้กู้แก้ไขข้อมูลสัญญาเลขที่ ${contractNumber} (เงินต้น ${params.calculation.principalAmount.toLocaleString('th-TH')} บาท ดอกเบี้ย ${params.calculation.annualInterestRate}%/ปี · v${nextVersion}.0)`.slice(0, 500),
    documentHash: docHash,
    timestamp: nowIso,
  };

  if (rtdb) {
    const contractPath = `สัญญา/${contractId}`;
    try {
      const dateRecord = buildDateEntry({
        contractId,
        contractNumber,
        contractDate: safeContractDate,
        contractTime: safeContractTime,
        role: 'lender',
        status: nextStatus,
        lenderName: lenderSnapshot.fullName,
        borrowerName: borrowerSnapshot.fullName,
        principalAmount: params.calculation.principalAmount,
        annualInterestRate: params.calculation.annualInterestRate,
        totalInterest: params.calculation.totalInterest,
        totalRepayable: params.calculation.totalRepayable,
      });

      const updates: Record<string, unknown> = {
        [`${contractPath}/info`]: updatedContractObj,
        [`${contractPath}/auditLogs/${editLogId}`]: editAuditEntry,
        [`สัญญาตามผู้ใช้/${params.lenderUid}/${contractId}`]: {
          contractId,
          contractNumber,
          role: 'lender',
          status: nextStatus,
          contractDate: safeContractDate,
          contractTime: safeContractTime,
          counterpartyName: borrowerSnapshot.fullName,
          principalAmount: params.calculation.principalAmount,
          updatedAt: nowIso,
        },
        [`วันเดือนปี/${params.lenderUid}/${dateRecord.pathSuffix}`]: dateRecord.entry,
      };

      // Write each installment individually & null out removed keys per RTDB rules
      for (const oldInst of existingInstallments) {
        if (!nextInstIds.has(oldInst.id)) {
          updates[`${contractPath}/installments/${oldInst.id}`] = null;
        }
      }
      for (const inst of installmentsList) {
        updates[`${contractPath}/installments/${inst.id}`] = inst;
      }

      if (existingContract.contractDate && existingContract.contractDate !== safeContractDate) {
        const oldD = parseDateParts(existingContract.contractDate);
        updates[
          `วันเดือนปี/${params.lenderUid}/${oldD.yearStr}/${oldD.monthStr}/${oldD.dayStr}/${contractId}`
        ] = null;
      }

      if (existingContract.borrowerId) {
        updates[`สัญญาตามผู้ใช้/${existingContract.borrowerId}/${contractId}`] = {
          contractId,
          contractNumber,
          role: 'borrower',
          status: nextStatus,
          contractDate: safeContractDate,
          contractTime: safeContractTime,
          counterpartyName: lenderSnapshot.fullName,
          principalAmount: params.calculation.principalAmount,
          updatedAt: nowIso,
        };
        const notifId = generateRandomToken(18);
        updates[`การแจ้งเตือน/${existingContract.borrowerId}/${notifId}`] = stripUndefined({
          id: notifId,
          recipientUid: existingContract.borrowerId,
          type: 'contract_updated' as AppNotificationType,
          title: 'ผู้ให้กู้ปรับปรุงข้อมูลสัญญา',
          message: `สัญญา ${contractNumber} ได้รับการแก้ไขข้อมูลโดย ${lenderSnapshot.fullName} (เงินต้น ${params.calculation.principalAmount.toLocaleString('th-TH')} บาท)`,
          contractId,
          isRead: false,
          createdAt: nowIso,
        });
      }

      if (inviteToken && inviteRecord && inviteAuditEntry) {
        updates[`invites/${inviteToken}`] = inviteRecord;
        updates[`${contractPath}/invites/${inviteToken}`] = inviteRecord;
        updates[`${contractPath}/auditLogs/${inviteAuditEntry.id}`] = inviteAuditEntry;
        if (
          existingContract.activeInviteId &&
          existingContract.activeInviteId !== inviteToken &&
          (await rtdbPathExists(`invites/${existingContract.activeInviteId}`))
        ) {
          updates[`invites/${existingContract.activeInviteId}/status`] = 'revoked';
          updates[`invites/${existingContract.activeInviteId}/updatedAt`] = nowIso;
        }
      }

      const lenderPerson = buildPersonDirectoryPayload({
        uid: params.lenderUid,
        roleTag: 'lender',
        snapshot: lenderSnapshot,
        contractId,
        contractNumber,
        contractDate: safeContractDate,
        contractTime: safeContractTime,
      });
      if (lenderPerson) {
        updates[`ข้อมูลบุคคล/${params.lenderUid}/directory/${lenderPerson.key}`] =
          lenderPerson.entry;
      }
      const borrowerPerson = buildPersonDirectoryPayload({
        uid: params.lenderUid,
        counterpartyUid: existingContract.borrowerId || '',
        roleTag: 'borrower',
        snapshot: borrowerSnapshot,
        contractId,
        contractNumber,
        contractDate: safeContractDate,
        contractTime: safeContractTime,
      });
      if (borrowerPerson) {
        updates[`ข้อมูลบุคคล/${params.lenderUid}/directory/${borrowerPerson.key}`] =
          borrowerPerson.entry;
      }

      await rtdbUpdate(ref(rtdb), updates);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, contractPath);
    }
  }

  await runFirestoreMirror(async () => {
    const contractRef = doc(db, 'contracts', contractId);
    await updateDoc(contractRef, {
      activeInviteId: nextActiveInviteId,
      lenderSnapshot,
      borrowerSnapshot,
      ...(resolvedConsent ? { borrowerPdpaConsent: resolvedConsent } : {}),
      witnessName: params.witnessName.trim().slice(0, 150),
      witnessRelation: params.witnessRelation.trim().slice(0, 100),
      contractDate: safeContractDate,
      contractTime: safeContractTime,
      contractLocation: params.contractLocation.trim().slice(0, 200),
      disbursementDate: safeDisbursementDate,
      disbursementMethod: params.disbursementMethod,
      repaymentStartDate: safeRepaymentStartDate,
      maturityDate: safeMaturityDate,
      repaymentType: params.repaymentType,
      principalAmount: params.calculation.principalAmount,
      principalThaiText: params.calculation.principalThaiText.slice(0, 300),
      annualInterestRate: params.calculation.annualInterestRate,
      durationDays: params.calculation.durationDays,
      totalInterest: params.calculation.totalInterest,
      totalRepayable: params.calculation.totalRepayable,
      stampDutyAmount: params.calculation.stampDutyAmount,
      additionalTerms: params.additionalTerms.trim().slice(0, 3000),
      status: nextStatus,
      version: nextVersion,
      documentHash: docHash,
      updatedAt: serverTimestamp(),
    });

    const existingFsSnap = await getDocs(
      query(collection(db, 'contracts', contractId, 'installments'), limit(360))
    );
    if (!existingFsSnap.empty) {
      for (let i = 0; i < existingFsSnap.docs.length; i += 400) {
        const delBatch = writeBatch(db);
        existingFsSnap.docs.slice(i, i + 400).forEach((d) => delBatch.delete(d.ref));
        await delBatch.commit();
      }
    }
    for (let i = 0; i < installmentsList.length; i += 400) {
      const instBatch = writeBatch(db);
      for (const inst of installmentsList.slice(i, i + 400)) {
        instBatch.set(doc(db, 'contracts', contractId, 'installments', inst.id), {
          contractId,
          lenderId: params.lenderUid,
          borrowerId: inst.borrowerId,
          installmentNumber: inst.installmentNumber,
          dueDate: inst.dueDate,
          principalDue: inst.principalDue,
          interestDue: inst.interestDue,
          totalDue: inst.totalDue,
          paidAmount: inst.paidAmount,
          status: inst.status,
          updatedAt: serverTimestamp(),
        });
      }
      await instBatch.commit();
    }

    await setDoc(doc(db, 'contracts', contractId, 'auditLogs', editLogId), {
      ...editAuditEntry,
      timestamp: serverTimestamp(),
    });

    if (inviteToken && inviteRecord) {
      await setDoc(doc(db, 'invites', inviteToken), {
        ...inviteRecord,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await syncUserContractRecord(params.lenderUid, {
      contractId,
      contractNumber,
      role: 'lender',
      counterpartyName: borrowerSnapshot.fullName,
      contractDate: safeContractDate,
      contractTime: safeContractTime,
      principalAmount: params.calculation.principalAmount,
      status: nextStatus,
    });
  });

  return {
    contractId,
    contractNumber,
    contract: updatedContractObj,
    installments: installmentsList,
    ...(inviteToken ? { inviteToken, verificationPin } : {}),
  };
}

export async function cancelContractByLender(params: {
  contract: LoanContract;
  lenderUid: string;
  lenderName: string;
  reason?: string;
}): Promise<void> {
  const { contract, lenderUid } = params;
  if (contract.lenderId !== lenderUid) {
    throw new Error('เฉพาะผู้ให้กู้เจ้าของสัญญาเท่านั้นที่สามารถยกเลิกสัญญานี้ได้');
  }
  if (contract.status === 'cancelled') {
    return;
  }

  const nowIso = new Date().toISOString();
  const closedAt = nowIso.slice(0, 10);
  const cleanReason = (params.reason || 'ผู้ให้กู้ยกเลิกสัญญา').trim().slice(0, 500);
  const logId = generateRandomToken(16);

  if (rtdb) {
    const isDraft = contract.status === 'draft';
    const targetPath = isDraft
      ? `แบบร่าง/${lenderUid}/${contract.id}`
      : `สัญญา/${contract.id}`;

    try {
      const updates: Record<string, unknown> = {};

      if (isDraft) {
        updates[`${targetPath}/info/status`] = 'cancelled';
        updates[`${targetPath}/info/closedAt`] = closedAt;
        updates[`${targetPath}/info/closedNote`] = cleanReason;
        updates[`${targetPath}/info/updatedAt`] = nowIso;
        updates[`${targetPath}/auditLogs/${logId}`] = {
          id: logId,
          contractId: contract.id,
          actorUid: lenderUid,
          actorRole: 'lender',
          actorName: params.lenderName.slice(0, 120),
          action: 'CANCEL_CONTRACT',
          details: `ผู้ให้กู้ยกเลิกแบบร่างสัญญา ${contract.contractNumber} (${cleanReason})`,
          timestamp: nowIso,
        };
      } else {
        updates[`${targetPath}/info/status`] = 'cancelled';
        updates[`${targetPath}/info/activeInviteId`] = '';
        updates[`${targetPath}/info/closedAt`] = closedAt;
        updates[`${targetPath}/info/closedNote`] = cleanReason;
        updates[`${targetPath}/info/updatedAt`] = nowIso;
        updates[`${targetPath}/auditLogs/${logId}`] = {
          id: logId,
          contractId: contract.id,
          actorUid: lenderUid,
          actorRole: 'lender',
          actorName: params.lenderName.slice(0, 120),
          action: 'CANCEL_CONTRACT',
          details: `ผู้ให้กู้ยกเลิกสัญญา ${contract.contractNumber} (${cleanReason})`,
          timestamp: nowIso,
        };

        if (await rtdbPathExists(`สัญญาตามผู้ใช้/${lenderUid}/${contract.id}`)) {
          updates[`สัญญาตามผู้ใช้/${lenderUid}/${contract.id}/status`] = 'cancelled';
          updates[`สัญญาตามผู้ใช้/${lenderUid}/${contract.id}/updatedAt`] = nowIso;
        }
        if (
          contract.borrowerId &&
          (await rtdbPathExists(`สัญญาตามผู้ใช้/${contract.borrowerId}/${contract.id}`))
        ) {
          updates[`สัญญาตามผู้ใช้/${contract.borrowerId}/${contract.id}/status`] = 'cancelled';
          updates[`สัญญาตามผู้ใช้/${contract.borrowerId}/${contract.id}/updatedAt`] = nowIso;
        }
        if (contract.borrowerId) {
          const notifId = generateRandomToken(18);
          updates[`การแจ้งเตือน/${contract.borrowerId}/${notifId}`] = stripUndefined({
            id: notifId,
            recipientUid: contract.borrowerId,
            type: 'contract_cancelled' as AppNotificationType,
            title: 'สัญญากู้ยืมถูกยกเลิก',
            message: `${params.lenderName} ยกเลิกสัญญาเลขที่ ${contract.contractNumber} (${cleanReason})`,
            contractId: contract.id,
            isRead: false,
            createdAt: nowIso,
          });
        }
        if (
          contract.activeInviteId &&
          (await rtdbPathExists(`invites/${contract.activeInviteId}`))
        ) {
          updates[`invites/${contract.activeInviteId}/status`] = 'revoked';
          updates[`invites/${contract.activeInviteId}/updatedAt`] = nowIso;
        }
        if (
          contract.activeInviteId &&
          (await rtdbPathExists(`${targetPath}/invites/${contract.activeInviteId}`))
        ) {
          updates[`${targetPath}/invites/${contract.activeInviteId}/status`] = 'revoked';
          updates[`${targetPath}/invites/${contract.activeInviteId}/updatedAt`] = nowIso;
        }
      }

      if (contract.contractDate) {
        const d = parseDateParts(contract.contractDate);
        const datePath = `วันเดือนปี/${lenderUid}/${d.yearStr}/${d.monthStr}/${d.dayStr}/${contract.id}`;
        if (await rtdbPathExists(datePath)) {
          updates[`${datePath}/status`] = 'cancelled';
          updates[`${datePath}/isDraft`] = false;
          updates[`${datePath}/updatedAt`] = nowIso;
        }
      }

      await rtdbUpdate(ref(rtdb), updates);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, targetPath);
    }
  }

  await runFirestoreMirror(async () => {
    await updateDoc(doc(db, 'contracts', contract.id), {
      status: 'cancelled',
      activeInviteId: '',
      closedAt,
      closedNote: cleanReason,
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'contracts', contract.id, 'auditLogs', logId), {
      contractId: contract.id,
      actorUid: lenderUid,
      actorRole: 'lender',
      actorName: params.lenderName.slice(0, 120),
      action: 'CANCEL_CONTRACT',
      details: `ผู้ให้กู้ยกเลิกสัญญา ${contract.contractNumber} (${cleanReason})`,
      timestamp: serverTimestamp(),
    });
    if (contract.activeInviteId) {
      try {
        await updateDoc(doc(db, 'invites', contract.activeInviteId), {
          status: 'revoked',
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Ignore if invite already absent
      }
    }
    await syncUserContractRecord(lenderUid, {
      contractId: contract.id,
      contractNumber: contract.contractNumber,
      role: 'lender',
      counterpartyName: contract.borrowerSnapshot.fullName || 'ผู้กู้',
      contractDate: contract.contractDate,
      contractTime: contract.contractTime,
      principalAmount: contract.principalAmount,
      status: 'cancelled',
    });
  });
}

export async function deleteContractByLender(
  contractId: string,
  lenderUid: string,
  contractHint?: LoanContract
): Promise<void> {
  let info: Partial<LoanContract> | undefined = contractHint ? { ...contractHint } : undefined;
  if (rtdb && (!info || !info.borrowerId || !info.contractDate || !info.activeInviteId)) {
    try {
      const cSnap = await rtdbGet(ref(rtdb, `สัญญา/${contractId}/info`));
      if (cSnap.exists()) {
        info = { ...(cSnap.val() as LoanContract), ...(info || {}) };
      } else {
        const dSnap = await rtdbGet(ref(rtdb, `แบบร่าง/${lenderUid}/${contractId}/info`));
        if (dSnap.exists()) {
          info = { ...(dSnap.val() as LoanContract), ...(info || {}) };
        }
      }
    } catch {
      // Fallback to Firestore check below
    }
  }

  if (!info?.borrowerId || !info?.contractDate || !info?.activeInviteId) {
    try {
      const fsSnap = await getDoc(doc(db, 'contracts', contractId));
      if (fsSnap.exists()) {
        info = { ...(fsSnap.data() as LoanContract), ...(info || {}) };
      }
    } catch {
      // Ignore if Firestore doc is already absent
    }
  }

  if (info?.lenderId && info.lenderId !== lenderUid) {
    throw new Error('เฉพาะผู้ให้กู้เจ้าของสัญญาเท่านั้นที่สามารถลบสัญญานี้ได้');
  }

  const borrowerId = info?.borrowerId || '';
  const contractDate = info?.contractDate || '';
  const activeInviteId = info?.activeInviteId || '';

  if (rtdb) {
    const updates: Record<string, null> = {};
    // Remove borrower's user-index entry first (while สัญญา/{id}/info is still referenced if single-path fallback triggers)
    if (borrowerId && (await rtdbPathExists(`สัญญาตามผู้ใช้/${borrowerId}/${contractId}`))) {
      updates[`สัญญาตามผู้ใช้/${borrowerId}/${contractId}`] = null;
    }
    if (await rtdbPathExists(`สัญญาตามผู้ใช้/${lenderUid}/${contractId}`)) {
      updates[`สัญญาตามผู้ใช้/${lenderUid}/${contractId}`] = null;
    }
    if (await rtdbPathExists(`แบบร่าง/${lenderUid}/${contractId}`)) {
      updates[`แบบร่าง/${lenderUid}/${contractId}`] = null;
    }
    if (await rtdbPathExists(`สัญญา/${contractId}`)) {
      updates[`สัญญา/${contractId}`] = null;
    }
    if (contractDate) {
      const d = parseDateParts(contractDate);
      const datePath = `วันเดือนปี/${lenderUid}/${d.yearStr}/${d.monthStr}/${d.dayStr}/${contractId}`;
      if (await rtdbPathExists(datePath)) {
        updates[datePath] = null;
      }
    }
    if (activeInviteId && (await rtdbPathExists(`invites/${activeInviteId}`))) {
      updates[`invites/${activeInviteId}`] = null;
    }

    await applySafeRtdbDeletions(updates, ['สัญญา', 'แบบร่าง']);
  }

  await runFirestoreMirror(async () => {
    await deleteFirestoreContractWithSubcollections(contractId);
    await deleteDoc(doc(db, 'users', lenderUid, 'contractRecords', contractId));
    if (borrowerId) {
      await deleteDoc(doc(db, 'users', borrowerId, 'contractRecords', contractId));
    }
    if (activeInviteId) {
      try {
        await deleteDoc(doc(db, 'invites', activeInviteId));
      } catch {
        // Ignore if already absent
      }
    }
  });
}

// ---------------------------------------------------------------------------
// Invites & Borrower Verification
// ---------------------------------------------------------------------------

export async function createBorrowerInvite(params: {
  contractId: string;
  contractNumber: string;
  lenderUid: string;
  lenderDisplayName: string;
  borrowerDisplayName: string;
  borrowerNationalIdHash: string;
  principalAmount: number;
  annualInterestRate: number;
  contractDate?: string;
  contractTime?: string;
  expiresInDays: number;
}): Promise<{ inviteToken: string; verificationPin: string }> {
  if (!/^[a-f0-9]{64}$/.test(params.borrowerNationalIdHash || '')) {
    throw new Error(
      'ข้อมูลเลขประจำตัวประชาชนของผู้กู้ยังไม่สมบูรณ์ กรุณาระบุเลขบัตร 13 หลักของผู้กู้ก่อนสร้างลิงก์เชิญ'
    );
  }
  const inviteToken = generateRandomToken(28);
  const verificationPin = generateSixDigitPin();
  const verificationCodeHash = await sha256Hex(`${verificationPin}:${inviteToken}`);
  const expDate = new Date(Date.now() + Math.max(1, params.expiresInDays) * 86400000);
  const expiresAt = expDate.toISOString();
  const nowIso = new Date().toISOString();
  const logId = generateRandomToken(16);

  const inviteRecord: LoanInvite = {
    id: inviteToken,
    contractId: params.contractId,
    lenderId: params.lenderUid,
    contractNumber: params.contractNumber,
    lenderDisplayName: params.lenderDisplayName.slice(0, 150),
    borrowerDisplayName: params.borrowerDisplayName.slice(0, 150),
    principalAmount: params.principalAmount,
    annualInterestRate: params.annualInterestRate,
    borrowerNationalIdHash: params.borrowerNationalIdHash,
    verificationCodeHash,
    claimedByUid: '',
    expiresAt,
    status: 'active',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  if (rtdb) {
    const path = `invites/${inviteToken}`;
    try {
      const updates: Record<string, unknown> = {
        [path]: inviteRecord,
        [`สัญญา/${params.contractId}/invites/${inviteToken}`]: inviteRecord,
        [`สัญญา/${params.contractId}/info/activeInviteId`]: inviteToken,
        [`สัญญา/${params.contractId}/info/status`]: 'pending_borrower',
        [`สัญญา/${params.contractId}/info/updatedAt`]: nowIso,
        [`สัญญา/${params.contractId}/auditLogs/${logId}`]: {
          id: logId,
          contractId: params.contractId,
          actorUid: params.lenderUid,
          actorRole: 'lender',
          actorName: params.lenderDisplayName,
          action: 'CREATE_INVITE',
          details: `สร้างลิงก์เชิญเฉพาะสำหรับผู้กู้ (หมดอายุ ${expiresAt.slice(0, 10)})`,
          timestamp: nowIso,
        },
        [`สัญญาตามผู้ใช้/${params.lenderUid}/${params.contractId}/status`]: 'pending_borrower',
        [`สัญญาตามผู้ใช้/${params.lenderUid}/${params.contractId}/updatedAt`]: nowIso,
      };
      if (params.contractDate) {
        const d = parseDateParts(params.contractDate);
        updates[`วันเดือนปี/${params.lenderUid}/${d.yearStr}/${d.monthStr}/${d.dayStr}/${params.contractId}/status`] =
          'pending_borrower';
        updates[`วันเดือนปี/${params.lenderUid}/${d.yearStr}/${d.monthStr}/${d.dayStr}/${params.contractId}/isDraft`] =
          false;
      }
      await rtdbUpdate(ref(rtdb), updates);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  await runFirestoreMirror(async () => {
    const batch = writeBatch(db);
    batch.set(doc(db, 'invites', inviteToken), {
      ...inviteRecord,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'contracts', params.contractId), {
      activeInviteId: inviteToken,
      status: 'pending_borrower',
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'contracts', params.contractId, 'auditLogs', logId), {
      contractId: params.contractId,
      actorUid: params.lenderUid,
      actorRole: 'lender',
      actorName: params.lenderDisplayName,
      action: 'CREATE_INVITE',
      details: `สร้างลิงก์เชิญเฉพาะสำหรับผู้กู้ (หมดอายุ ${expiresAt.slice(0, 10)})`,
      timestamp: serverTimestamp(),
    });
    await batch.commit();
    if (params.contractDate) {
      await syncUserContractRecordSafe(params.lenderUid, {
        contractId: params.contractId,
        contractNumber: params.contractNumber,
        role: 'lender',
        counterpartyName: params.borrowerDisplayName,
        contractDate: params.contractDate,
        contractTime: params.contractTime,
        principalAmount: params.principalAmount,
        status: 'pending_borrower',
      });
    }
  });

  return { inviteToken, verificationPin };
}

export async function fetchInviteByToken(inviteToken: string): Promise<LoanInvite | null> {
  if (rtdb) {
    try {
      const snap = await rtdbGet(ref(rtdb, `invites/${inviteToken}`));
      if (snap.exists()) {
        return { ...(snap.val() as LoanInvite), id: inviteToken };
      }
    } catch (error) {
      console.warn('RTDB invite read warning:', error);
    }
  }

  try {
    const snap = await getDoc(doc(db, 'invites', inviteToken));
    return snap.exists() ? { id: snap.id, ...(snap.data() as Omit<LoanInvite, 'id'>) } : null;
  } catch (error) {
    if (rtdb) return null;
    handleFirestoreError(error, OperationType.GET, `invites/${inviteToken}`);
  }
}

export async function fetchLenderInvites(
  lenderUid: string,
  contractId?: string
): Promise<LoanInvite[]> {
  if (rtdb && contractId) {
    try {
      const snap = await rtdbGet(ref(rtdb, `สัญญา/${contractId}/invites`));
      if (snap.exists()) {
        const obj = snap.val() as Record<string, LoanInvite>;
        return Object.entries(obj).map(([id, inv]) => ({ ...inv, id }));
      }
    } catch {
      // Fallback
    }
  }

  try {
    const snap = await getDocs(
      query(collection(db, 'invites'), where('lenderId', '==', lenderUid), limit(50))
    );
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LoanInvite, 'id'>) }));
  } catch {
    return [];
  }
}

export async function revokeInvite(
  inviteId: string,
  contractId: string,
  lenderUid: string,
  lenderName: string
): Promise<void> {
  const nowIso = new Date().toISOString();
  const logId = generateRandomToken(16);

  if (rtdb) {
    const path = `invites/${inviteId}`;
    try {
      await rtdbUpdate(ref(rtdb), {
        [`invites/${inviteId}/status`]: 'revoked',
        [`invites/${inviteId}/updatedAt`]: nowIso,
        [`สัญญา/${contractId}/invites/${inviteId}/status`]: 'revoked',
        [`สัญญา/${contractId}/invites/${inviteId}/updatedAt`]: nowIso,
        [`สัญญา/${contractId}/auditLogs/${logId}`]: {
          id: logId,
          contractId,
          actorUid: lenderUid,
          actorRole: 'lender',
          actorName: lenderName,
          action: 'REVOKE_INVITE',
          details: `เพิกถอนลิงก์เชิญ ${inviteId.slice(0, 8)}...`,
          timestamp: nowIso,
        },
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  await runFirestoreMirror(async () => {
    const batch = writeBatch(db);
    batch.update(doc(db, 'invites', inviteId), {
      status: 'revoked',
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'contracts', contractId, 'auditLogs', logId), {
      contractId,
      actorUid: lenderUid,
      actorRole: 'lender',
      actorName: lenderName,
      action: 'REVOKE_INVITE',
      details: `เพิกถอนลิงก์เชิญ ${inviteId.slice(0, 8)}...`,
      timestamp: serverTimestamp(),
    });
    await batch.commit();
  });
}

export async function claimInviteWithVerification(params: {
  invite: LoanInvite;
  borrowerUid: string;
  borrowerDisplayName: string;
  rawNationalId: string;
  verificationPin: string;
}): Promise<void> {
  const cleanId = normalizeThaiIdInput(params.rawNationalId);
  const nationalIdHash = await sha256Hex(cleanId);
  const codeHash = await sha256Hex(`${params.verificationPin.trim()}:${params.invite.id}`);

  if (nationalIdHash !== params.invite.borrowerNationalIdHash) {
    throw new Error('เลขประจำตัวประชาชนไม่ตรงกับข้อมูลที่ผู้ให้กู้ระบุไว้ในคำเชิญ');
  }
  if (codeHash !== params.invite.verificationCodeHash) {
    throw new Error('รหัสยืนยัน 6 หลักไม่ถูกต้อง กรุณาตรวจสอบกับผู้ให้กู้');
  }
  if (params.invite.status !== 'active') {
    throw new Error('ลิงก์เชิญนี้ถูกใช้งานแล้วหรือถูกเพิกถอน');
  }
  if (new Date(params.invite.expiresAt).getTime() < Date.now()) {
    throw new Error('ลิงก์เชิญนี้หมดอายุแล้ว กรุณาขอให้ผู้ให้กู้สร้างลิงก์ใหม่');
  }

  const nowIso = new Date().toISOString();
  const logId = generateRandomToken(16);

  if (rtdb) {
    const path = `invites/${params.invite.id}`;
    try {
      // Step 1: Claim invite and bind borrowerId atomically so subsequent protected reads are authorized
      const claimUpdates: Record<string, unknown> = {
        [`invites/${params.invite.id}/status`]: 'used',
        [`invites/${params.invite.id}/claimedByUid`]: params.borrowerUid,
        [`invites/${params.invite.id}/verifiedNationalIdHash`]: nationalIdHash,
        [`invites/${params.invite.id}/verifiedCodeHash`]: codeHash,
        [`invites/${params.invite.id}/updatedAt`]: nowIso,
        [`สัญญา/${params.invite.contractId}/invites/${params.invite.id}/status`]: 'used',
        [`สัญญา/${params.invite.contractId}/invites/${params.invite.id}/claimedByUid`]:
          params.borrowerUid,
        [`สัญญา/${params.invite.contractId}/info/borrowerId`]: params.borrowerUid,
        [`สัญญา/${params.invite.contractId}/info/updatedAt`]: nowIso,
        [`สัญญา/${params.invite.contractId}/auditLogs/${logId}`]: {
          id: logId,
          contractId: params.invite.contractId,
          actorUid: params.borrowerUid,
          actorRole: 'borrower',
          actorName: params.borrowerDisplayName,
          action: 'VERIFY_INVITE',
          details: 'ผู้กู้ยืนยันตัวตนด้วยบัญชีสมาชิก เลขบัตรประชาชน และรหัสยืนยัน 6 หลักสำเร็จ',
          timestamp: nowIso,
        },
        [`สัญญาตามผู้ใช้/${params.borrowerUid}/${params.invite.contractId}`]: {
          contractId: params.invite.contractId,
          contractNumber: params.invite.contractNumber,
          role: 'borrower',
          status: 'pending_borrower',
          contractDate: nowIso.slice(0, 10),
          contractTime: getCurrentTimeHHMM(),
          counterpartyName: params.invite.lenderDisplayName,
          principalAmount: params.invite.principalAmount,
          updatedAt: nowIso,
        },
      };
      await rtdbUpdate(ref(rtdb), claimUpdates);

      // Step 2: Now that borrowerId == auth.uid, read full contract to sync borrower's categories & installments
      const cSnap = await rtdbGet(ref(rtdb, `สัญญา/${params.invite.contractId}`));
      if (cSnap.exists()) {
        const cNode = cSnap.val() as {
          info: LoanContract;
          installments?: Record<string, LoanInstallment>;
        };
        const contract = cNode.info;
        const postUpdates: Record<string, unknown> = {
          [`สัญญาตามผู้ใช้/${params.borrowerUid}/${params.invite.contractId}`]: {
            contractId: params.invite.contractId,
            contractNumber: contract.contractNumber,
            role: 'borrower',
            status: contract.status,
            contractDate: contract.contractDate,
            contractTime: contract.contractTime || '',
            counterpartyName: contract.lenderSnapshot.fullName,
            principalAmount: contract.principalAmount,
            updatedAt: nowIso,
          },
        };

        for (const instId of Object.keys(cNode.installments || {})) {
          postUpdates[`สัญญา/${params.invite.contractId}/installments/${instId}/borrowerId`] =
            params.borrowerUid;
        }

        const dateRecord = buildDateEntry({
          contractId: params.invite.contractId,
          contractNumber: contract.contractNumber,
          contractDate: contract.contractDate,
          contractTime: contract.contractTime || '',
          role: 'borrower',
          status: contract.status,
          lenderName: contract.lenderSnapshot.fullName,
          borrowerName: contract.borrowerSnapshot.fullName,
          principalAmount: contract.principalAmount,
          annualInterestRate: contract.annualInterestRate,
          totalInterest: contract.totalInterest,
          totalRepayable: contract.totalRepayable,
        });
        postUpdates[`วันเดือนปี/${params.borrowerUid}/${dateRecord.pathSuffix}`] = dateRecord.entry;

        const lenderPerson = buildPersonDirectoryPayload({
          uid: params.borrowerUid,
          roleTag: 'lender',
          snapshot: contract.lenderSnapshot,
          contractId: params.invite.contractId,
          contractNumber: contract.contractNumber,
          contractDate: contract.contractDate,
          contractTime: contract.contractTime || '',
        });
        if (lenderPerson) {
          postUpdates[`ข้อมูลบุคคล/${params.borrowerUid}/directory/${lenderPerson.key}`] =
            lenderPerson.entry;
        }

        const brwSnap = await rtdbGet(ref(rtdb, `borrowers/${params.borrowerUid}`));
        const existingBrw = brwSnap.exists()
          ? (brwSnap.val() as Partial<BorrowerRegistryRecord>)
          : {};
        const borrowerPdpaConsent = await resolveBorrowerPdpaConsentSnapshot({
          borrowerUid: params.borrowerUid,
          borrowerNationalIdHash: nationalIdHash,
          fallbackName:
            existingBrw.fullName || contract.borrowerSnapshot.fullName || params.borrowerDisplayName,
        });
        if (borrowerPdpaConsent && !contract.borrowerPdpaConsent) {
          postUpdates[`สัญญา/${params.invite.contractId}/info/borrowerPdpaConsent`] =
            borrowerPdpaConsent;
        }
        const mergedBorrower: BorrowerRegistryRecord = stripUndefined({
          uid: params.borrowerUid,
          borrowerCode: existingBrw.borrowerCode || generateBorrowerCode(params.borrowerUid),
          fullName: existingBrw.fullName || contract.borrowerSnapshot.fullName || params.borrowerDisplayName,
          phone: existingBrw.phone || contract.borrowerSnapshot.phone || '',
          email: existingBrw.email || contract.borrowerSnapshot.email || '',
          nationalIdMasked:
            existingBrw.nationalIdMasked || contract.borrowerSnapshot.nationalIdMasked || '',
          nationalIdHash:
            existingBrw.nationalIdHash || contract.borrowerSnapshot.nationalIdHash || nationalIdHash,
          registeredAddress:
            existingBrw.registeredAddress || contract.borrowerSnapshot.registeredAddress || '',
          currentAddress:
            existingBrw.currentAddress || contract.borrowerSnapshot.currentAddress || '',
          accountStatus: existingBrw.accountStatus === 'suspended' ? 'suspended' : 'active',
          ...(existingBrw.occupation ? { occupation: existingBrw.occupation } : {}),
          ...(existingBrw.monthlyIncome !== undefined
            ? { monthlyIncome: existingBrw.monthlyIncome }
            : {}),
          ...(existingBrw.lenderNote ? { lenderNote: existingBrw.lenderNote } : {}),
          ...(borrowerPdpaConsent
            ? {
                pdpaAccepted: true,
                pdpaCollectionAccepted: borrowerPdpaConsent.collectionAccepted,
                pdpaDisclosureAccepted: borrowerPdpaConsent.disclosureAccepted,
                pdpaAcceptedAt: borrowerPdpaConsent.consentedAt,
                pdpaConsentVersion: borrowerPdpaConsent.consentVersion,
              }
            : {}),
          createdAt: existingBrw.createdAt || nowIso,
          updatedAt: nowIso,
        });
        postUpdates[`borrowers/${params.borrowerUid}`] = mergedBorrower;

        await rtdbUpdate(ref(rtdb), postUpdates);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  const claimConsentSnapshot = await resolveBorrowerPdpaConsentSnapshot({
    borrowerUid: params.borrowerUid,
    borrowerNationalIdHash: nationalIdHash,
    fallbackName: params.borrowerDisplayName,
  });

  await runFirestoreMirror(async () => {
    const batch = writeBatch(db);
    batch.update(doc(db, 'invites', params.invite.id), {
      status: 'used',
      claimedByUid: params.borrowerUid,
      verifiedNationalIdHash: nationalIdHash,
      verifiedCodeHash: codeHash,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'contracts', params.invite.contractId), {
      borrowerId: params.borrowerUid,
      ...(claimConsentSnapshot ? { borrowerPdpaConsent: claimConsentSnapshot } : {}),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    await setDoc(doc(db, 'contracts', params.invite.contractId, 'auditLogs', logId), {
      contractId: params.invite.contractId,
      actorUid: params.borrowerUid,
      actorRole: 'borrower',
      actorName: params.borrowerDisplayName,
      action: 'VERIFY_INVITE',
      details: 'ผู้กู้ยืนยันตัวตนด้วยบัญชีสมาชิก เลขบัตรประชาชน และรหัสยืนยัน 6 หลักสำเร็จ',
      timestamp: serverTimestamp(),
    });
  });
}

// ---------------------------------------------------------------------------
// Signatures & Locking
// ---------------------------------------------------------------------------

export async function submitBorrowerSignature(params: {
  contract: LoanContract;
  borrowerUid: string;
  borrowerName: string;
  rawNationalId: string;
  readStartedAt: string;
  signatureDataUrl: string;
  biometricProof?: BiometricVerificationProof | null;
}): Promise<void> {
  const sigCheck = validateImageDataUrl(params.signatureDataUrl, 360000);
  if (!sigCheck.valid) {
    throw new Error(sigCheck.error || 'ลายมือชื่ออิเล็กทรอนิกส์ไม่ถูกต้อง');
  }
  const cleanId = normalizeThaiIdInput(params.rawNationalId);
  const idHash =
    cleanId.length === 13
      ? await sha256Hex(cleanId)
      : params.contract.borrowerSnapshot.nationalIdHash;

  const nowIso = new Date().toISOString();
  const docHash = await computeCanonicalDocumentHash(params.contract);
  const logId = generateRandomToken(16);
  const bio = params.biometricProof;
  const bioVerified = Boolean(bio?.biometricVerified);
  const bioMethodLabel = (
    bio?.biometricMethod ||
    'ไม่ได้ยืนยันด้วย Biometric (ยืนยันด้วยบัญชีสมาชิก + บัตรประชาชน)'
  ).slice(0, 150);

  const resolvedPdpaConsent =
    params.contract.borrowerPdpaConsent ||
    (await resolveBorrowerPdpaConsentSnapshot({
      borrowerUid: params.borrowerUid,
      borrowerNationalIdHash: idHash,
      fallbackName: params.borrowerName,
    })) || {
      collectionAccepted: true,
      disclosureAccepted: true,
      consentedAt: nowIso,
      consentVersion: 'PDPA-2562-v2',
      consentedByName: params.borrowerName.slice(0, 150),
    };

  const signatureRecord: ContractSignature = stripUndefined({
    id: 'borrower',
    contractId: params.contract.id,
    signerUid: params.borrowerUid,
    signerRole: 'borrower',
    signerName: params.borrowerName.slice(0, 150),
    authMethod: bioVerified
      ? 'Firebase + บัตรประชาชน 13 หลัก + Biometric มือถือ'
      : 'Firebase Verified Account + เลขบัตรประชาชน 13 หลัก + รหัสเชิญ 6 หลัก',
    nationalIdHash: idHash,
    intentDeclaration:
      'ข้าพเจ้าได้อ่าน เข้าใจรายละเอียดจำนวนเงินกู้ อัตราดอกเบี้ย ตารางผ่อนชำระ ยินยอมให้เก็บและเปิดเผยข้อมูลส่วนบุคคล และลงนามด้วยเจตนาที่แท้จริง',
    readStartedAt: params.readStartedAt,
    readConfirmedAt: nowIso,
    signatureDataUrl: params.signatureDataUrl,
    documentVersion: params.contract.version,
    documentHash: docHash,
    biometricVerified: bioVerified,
    biometricMethod: bioMethodLabel,
    ...(bio?.biometricCredentialId
      ? { biometricCredentialId: bio.biometricCredentialId.slice(0, 80) }
      : {}),
    ...(bio?.biometricChallengeHash
      ? { biometricChallengeHash: bio.biometricChallengeHash.slice(0, 64) }
      : {}),
    ...(bio?.biometricVerifiedAt
      ? { biometricVerifiedAt: bio.biometricVerifiedAt.slice(0, 40) }
      : {}),
    ...(bio?.biometricDeviceInfo
      ? { biometricDeviceInfo: bio.biometricDeviceInfo.slice(0, 150) }
      : {}),
    signedAt: nowIso,
  });

  if (rtdb) {
    const path = `สัญญา/${params.contract.id}/signatures/borrower`;
    try {
      const d = parseDateParts(params.contract.contractDate);
      const notifId = generateRandomToken(18);
      const updates: Record<string, unknown> = {
        [path]: signatureRecord,
        [`สัญญา/${params.contract.id}/info/borrowerReadAt`]: params.readStartedAt,
        [`สัญญา/${params.contract.id}/info/borrowerAcceptedTerms`]: true,
        [`สัญญา/${params.contract.id}/info/borrowerPdpaConsent`]: resolvedPdpaConsent,
        [`สัญญา/${params.contract.id}/info/borrowerSignedAt`]: nowIso,
        [`สัญญา/${params.contract.id}/info/borrowerBiometricVerified`]: bioVerified,
        [`สัญญา/${params.contract.id}/info/borrowerBiometricMethod`]: bioMethodLabel,
        ...(bio?.biometricCredentialId
          ? {
              [`สัญญา/${params.contract.id}/info/borrowerBiometricCredentialId`]:
                bio.biometricCredentialId.slice(0, 80),
            }
          : {}),
        ...(bio?.biometricVerifiedAt
          ? {
              [`สัญญา/${params.contract.id}/info/borrowerBiometricVerifiedAt`]:
                bio.biometricVerifiedAt.slice(0, 40),
            }
          : {}),
        [`สัญญา/${params.contract.id}/info/status`]: 'pending_lender',
        [`สัญญา/${params.contract.id}/info/updatedAt`]: nowIso,
        [`สัญญา/${params.contract.id}/auditLogs/${logId}`]: {
          id: logId,
          contractId: params.contract.id,
          actorUid: params.borrowerUid,
          actorRole: 'borrower',
          actorName: params.borrowerName,
          action: 'BORROWER_SIGN',
          details: `ผู้กู้อ่านสัญญา ยืนยันเจตนา${bioVerified ? ' พร้อมสแกนยืนยันตัวตน Biometric' : ''} และลงลายมือชื่ออิเล็กทรอนิกส์ (v${params.contract.version}.0)`.slice(0, 500),
          documentHash: docHash,
          timestamp: nowIso,
        },
        [`สัญญาตามผู้ใช้/${params.borrowerUid}/${params.contract.id}/status`]: 'pending_lender',
        [`สัญญาตามผู้ใช้/${params.borrowerUid}/${params.contract.id}/updatedAt`]: nowIso,
        [`วันเดือนปี/${params.borrowerUid}/${d.yearStr}/${d.monthStr}/${d.dayStr}/${params.contract.id}/status`]:
          'pending_lender',
      };
      if (params.contract.lenderId) {
        updates[`การแจ้งเตือน/${params.contract.lenderId}/${notifId}`] = stripUndefined({
          id: notifId,
          recipientUid: params.contract.lenderId,
          type: 'borrower_signed' as AppNotificationType,
          title: 'ผู้กู้ลงลายมือชื่อในสัญญาแล้ว',
          message: `${params.borrowerName} ได้ลงลายมือชื่อในสัญญา ${params.contract.contractNumber} กรุณาตรวจสอบและลงนามเพื่อล็อกเอกสารพร้อมโอนเงิน`,
          contractId: params.contract.id,
          isRead: false,
          createdAt: nowIso,
        });
      }
      await rtdbUpdate(ref(rtdb), updates);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  await runFirestoreMirror(async () => {
    const batch = writeBatch(db);
    batch.set(doc(db, 'contracts', params.contract.id, 'signatures', 'borrower'), {
      ...signatureRecord,
      signedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'contracts', params.contract.id), {
      borrowerReadAt: params.readStartedAt,
      borrowerAcceptedTerms: true,
      borrowerPdpaConsent: resolvedPdpaConsent,
      borrowerSignedAt: nowIso,
      borrowerBiometricVerified: bioVerified,
      borrowerBiometricMethod: bioMethodLabel,
      ...(bio?.biometricCredentialId
        ? { borrowerBiometricCredentialId: bio.biometricCredentialId.slice(0, 80) }
        : {}),
      ...(bio?.biometricVerifiedAt
        ? { borrowerBiometricVerifiedAt: bio.biometricVerifiedAt.slice(0, 40) }
        : {}),
      status: 'pending_lender',
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'contracts', params.contract.id, 'auditLogs', logId), {
      contractId: params.contract.id,
      actorUid: params.borrowerUid,
      actorRole: 'borrower',
      actorName: params.borrowerName,
      action: 'BORROWER_SIGN',
      details: `ผู้กู้อ่านสัญญา ยืนยันเจตนา${bioVerified ? ' พร้อมสแกนยืนยันตัวตน Biometric' : ''} และลงลายมือชื่ออิเล็กทรอนิกส์ (v${params.contract.version}.0)`.slice(0, 500),
      documentHash: docHash,
      timestamp: serverTimestamp(),
    });
    await batch.commit();
  });
}

export async function submitLenderSignatureAndLock(params: {
  contract: LoanContract;
  lenderUid: string;
  lenderName: string;
  signatureDataUrl: string;
  biometricProof?: BiometricVerificationProof | null;
}): Promise<string> {
  if (params.lenderUid !== params.contract.lenderId) {
    throw new Error('เฉพาะผู้ให้กู้เจ้าของสัญญาเท่านั้นที่สามารถลงนามล็อกเอกสารได้');
  }
  const sigCheck = validateImageDataUrl(params.signatureDataUrl, 360000);
  if (!sigCheck.valid) {
    throw new Error(sigCheck.error || 'ลายมือชื่ออิเล็กทรอนิกส์ไม่ถูกต้อง');
  }
  const nowIso = new Date().toISOString();
  const finalHash = await computeCanonicalDocumentHash(params.contract);
  const logId = generateRandomToken(16);
  const bio = params.biometricProof;
  const bioVerified = Boolean(bio?.biometricVerified);
  const bioMethodLabel = (
    bio?.biometricMethod ||
    'ไม่ได้ยืนยันด้วย Biometric (ยืนยันด้วยบัญชีสมาชิก + บัตรประชาชน)'
  ).slice(0, 150);

  const signatureRecord: ContractSignature = stripUndefined({
    id: 'lender',
    contractId: params.contract.id,
    signerUid: params.lenderUid,
    signerRole: 'lender',
    signerName: params.lenderName.slice(0, 150),
    authMethod: bioVerified
      ? 'Firebase + ยืนยันตัวตนผู้ให้กู้ + Biometric มือถือ'
      : 'Firebase Verified Account + ยืนยันตัวตนผู้ให้กู้',
    nationalIdHash: params.contract.lenderSnapshot.nationalIdHash,
    intentDeclaration:
      'ข้าพเจ้าในฐานะผู้ให้กู้ยืนยันความถูกต้องของสัญญาและลงลายมือชื่ออิเล็กทรอนิกส์เพื่อล็อกเอกสารฉบับสมบูรณ์',
    readStartedAt: nowIso,
    readConfirmedAt: nowIso,
    signatureDataUrl: params.signatureDataUrl,
    documentVersion: params.contract.version,
    documentHash: finalHash,
    biometricVerified: bioVerified,
    biometricMethod: bioMethodLabel,
    ...(bio?.biometricCredentialId
      ? { biometricCredentialId: bio.biometricCredentialId.slice(0, 80) }
      : {}),
    ...(bio?.biometricChallengeHash
      ? { biometricChallengeHash: bio.biometricChallengeHash.slice(0, 64) }
      : {}),
    ...(bio?.biometricVerifiedAt
      ? { biometricVerifiedAt: bio.biometricVerifiedAt.slice(0, 40) }
      : {}),
    ...(bio?.biometricDeviceInfo
      ? { biometricDeviceInfo: bio.biometricDeviceInfo.slice(0, 150) }
      : {}),
    signedAt: nowIso,
  });

  if (rtdb) {
    const path = `สัญญา/${params.contract.id}/signatures/lender`;
    try {
      const d = parseDateParts(params.contract.contractDate);
      const nextDisbursementStatus =
        params.contract.disbursementStatus === 'transferred' ? 'transferred' : 'awaiting_transfer';
      const notifId = generateRandomToken(18);
      const updates: Record<string, unknown> = {
        [path]: signatureRecord,
        [`สัญญา/${params.contract.id}/info/lenderSignedAt`]: nowIso,
        [`สัญญา/${params.contract.id}/info/lenderBiometricVerified`]: bioVerified,
        [`สัญญา/${params.contract.id}/info/lenderBiometricMethod`]: bioMethodLabel,
        ...(bio?.biometricCredentialId
          ? {
              [`สัญญา/${params.contract.id}/info/lenderBiometricCredentialId`]:
                bio.biometricCredentialId.slice(0, 80),
            }
          : {}),
        ...(bio?.biometricVerifiedAt
          ? {
              [`สัญญา/${params.contract.id}/info/lenderBiometricVerifiedAt`]:
                bio.biometricVerifiedAt.slice(0, 40),
            }
          : {}),
        [`สัญญา/${params.contract.id}/info/documentHash`]: finalHash,
        [`สัญญา/${params.contract.id}/info/isLocked`]: true,
        [`สัญญา/${params.contract.id}/info/status`]: 'active',
        [`สัญญา/${params.contract.id}/info/disbursementStatus`]: nextDisbursementStatus,
        [`สัญญา/${params.contract.id}/info/updatedAt`]: nowIso,
        [`สัญญา/${params.contract.id}/auditLogs/${logId}`]: {
          id: logId,
          contractId: params.contract.id,
          actorUid: params.lenderUid,
          actorRole: 'lender',
          actorName: params.lenderName,
          action: 'LENDER_SIGN_AND_LOCK',
          details: `ผู้ให้กู้ลงนาม${bioVerified ? ' (ยืนยัน Biometric)' : ''} และล็อกเอกสารสัญญา v${params.contract.version}.0 สมบูรณ์ (Hash: ${finalHash.slice(0, 12)}...)`.slice(0, 500),
          documentHash: finalHash,
          timestamp: nowIso,
        },
        [`สัญญาตามผู้ใช้/${params.lenderUid}/${params.contract.id}/status`]: 'active',
        [`สัญญาตามผู้ใช้/${params.lenderUid}/${params.contract.id}/updatedAt`]: nowIso,
        [`วันเดือนปี/${params.lenderUid}/${d.yearStr}/${d.monthStr}/${d.dayStr}/${params.contract.id}/status`]:
          'active',
      };
      if (params.contract.borrowerId) {
        updates[`สัญญาตามผู้ใช้/${params.contract.borrowerId}/${params.contract.id}/status`] =
          'active';
        updates[`สัญญาตามผู้ใช้/${params.contract.borrowerId}/${params.contract.id}/updatedAt`] =
          nowIso;
        updates[`การแจ้งเตือน/${params.contract.borrowerId}/${notifId}`] = stripUndefined({
          id: notifId,
          recipientUid: params.contract.borrowerId,
          type: 'lender_signed' as AppNotificationType,
          title: '🎉 ยินดีด้วย! สัญญาลงนามสมบูรณ์มีผลบังคับใช้แล้ว',
          message: `ขอแสดงความยินดี! ${params.lenderName} ลงลายมือชื่อและล็อกสัญญา ${params.contract.contractNumber} เรียบร้อยแล้ว ขั้นตอนถัดไป: รอผู้ให้กู้ดำเนินการโอนเงินกู้ให้ท่าน`,
          contractId: params.contract.id,
          isRead: false,
          createdAt: nowIso,
        });
      }
      await rtdbUpdate(ref(rtdb), updates);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  await runFirestoreMirror(async () => {
    const batch = writeBatch(db);
    batch.set(doc(db, 'contracts', params.contract.id, 'signatures', 'lender'), {
      ...signatureRecord,
      signedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'contracts', params.contract.id), {
      lenderSignedAt: nowIso,
      lenderBiometricVerified: bioVerified,
      lenderBiometricMethod: bioMethodLabel,
      ...(bio?.biometricCredentialId
        ? { lenderBiometricCredentialId: bio.biometricCredentialId.slice(0, 80) }
        : {}),
      ...(bio?.biometricVerifiedAt
        ? { lenderBiometricVerifiedAt: bio.biometricVerifiedAt.slice(0, 40) }
        : {}),
      documentHash: finalHash,
      isLocked: true,
      status: 'active',
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'contracts', params.contract.id, 'auditLogs', logId), {
      contractId: params.contract.id,
      actorUid: params.lenderUid,
      actorRole: 'lender',
      actorName: params.lenderName,
      action: 'LENDER_SIGN_AND_LOCK',
      details: `ผู้ให้กู้ลงนาม${bioVerified ? ' (ยืนยัน Biometric)' : ''} และล็อกเอกสารสัญญา v${params.contract.version}.0 สมบูรณ์ (Hash: ${finalHash.slice(0, 12)}...)`.slice(0, 500),
      documentHash: finalHash,
      timestamp: serverTimestamp(),
    });
    await batch.commit();
  });

  return finalHash;
}

// ---------------------------------------------------------------------------
// Payments & Slip Verification
// ---------------------------------------------------------------------------

export async function submitPaymentWithSlip(params: {
  contract: LoanContract;
  installment: LoanInstallment;
  actorUid: string;
  actorRole: UserRole;
  actorName: string;
  amount: number;
  paymentDate: string;
  paymentMethod: LoanPayment['paymentMethod'];
  referenceNo: string;
  slipDataUrl: string;
}): Promise<void> {
  if (params.slipDataUrl) {
    const slipCheck = validateImageDataUrl(params.slipDataUrl, 480000);
    if (!slipCheck.valid) {
      throw new Error(slipCheck.error || 'ไฟล์ภาพหลักฐานการชำระเงินไม่ถูกต้อง');
    }
  }
  const paymentId = generateRandomToken(18);
  const logId = generateRandomToken(16);
  const nowIso = new Date().toISOString();
  const slipHash = params.slipDataUrl
    ? await sha256Hex(params.slipDataUrl)
    : await sha256Hex(`${paymentId}:${params.amount}:${params.paymentDate}`);

  const paymentRecord: LoanPayment = {
    id: paymentId,
    contractId: params.contract.id,
    installmentId: params.installment.id,
    installmentNumber: params.installment.installmentNumber,
    submittedByUid: params.actorUid,
    lenderId: params.contract.lenderId,
    borrowerId: params.contract.borrowerId,
    amount: round2(params.amount),
    paymentDate: params.paymentDate,
    paymentMethod: params.paymentMethod,
    referenceNo: params.referenceNo.trim().slice(0, 100),
    slipDataUrl: params.slipDataUrl,
    slipHash,
    status: 'pending_verification',
    reviewerNote: '',
    receiptNumber: '',
    reviewedAt: '',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  if (rtdb) {
    const path = `สัญญา/${params.contract.id}/payments/${paymentId}`;
    try {
      const notifId = generateRandomToken(18);
      const updates: Record<string, unknown> = {
        [path]: paymentRecord,
        [`สัญญา/${params.contract.id}/installments/${params.installment.id}/status`]:
          'pending_verification',
        [`สัญญา/${params.contract.id}/installments/${params.installment.id}/updatedAt`]: nowIso,
        [`สัญญา/${params.contract.id}/auditLogs/${logId}`]: {
          id: logId,
          contractId: params.contract.id,
          actorUid: params.actorUid,
          actorRole: params.actorRole,
          actorName: params.actorName,
          action: 'SUBMIT_PAYMENT',
          details: `ส่งหลักฐานการชำระเงินงวดที่ ${params.installment.installmentNumber} จำนวน ${round2(params.amount).toLocaleString('th-TH')} บาท (รอผู้ให้กู้ตรวจสอบ)`,
          timestamp: nowIso,
        },
      };
      if (params.actorRole === 'borrower' && params.contract.lenderId) {
        updates[`การแจ้งเตือน/${params.contract.lenderId}/${notifId}`] = stripUndefined({
          id: notifId,
          recipientUid: params.contract.lenderId,
          type: 'payment_submitted' as AppNotificationType,
          title: 'มีหลักฐานชำระงวดใหม่รอตรวจสอบ',
          message: `${params.actorName} แจ้งชำระงวดที่ ${params.installment.installmentNumber} จำนวน ${round2(params.amount).toLocaleString('th-TH')} บาท (${params.contract.contractNumber})`,
          contractId: params.contract.id,
          isRead: false,
          createdAt: nowIso,
        });
      }
      await rtdbUpdate(ref(rtdb), updates);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  await runFirestoreMirror(async () => {
    const batch = writeBatch(db);
    batch.set(doc(db, 'contracts', params.contract.id, 'payments', paymentId), {
      ...paymentRecord,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(
      doc(db, 'contracts', params.contract.id, 'installments', params.installment.id),
      {
        status: 'pending_verification',
        updatedAt: serverTimestamp(),
      }
    );
    batch.set(doc(db, 'contracts', params.contract.id, 'auditLogs', logId), {
      contractId: params.contract.id,
      actorUid: params.actorUid,
      actorRole: params.actorRole,
      actorName: params.actorName,
      action: 'SUBMIT_PAYMENT',
      details: `ส่งหลักฐานการชำระเงินงวดที่ ${params.installment.installmentNumber} จำนวน ${round2(params.amount).toLocaleString('th-TH')} บาท (รอผู้ให้กู้ตรวจสอบ)`,
      timestamp: serverTimestamp(),
    });
    await batch.commit();
  });
}

export async function reviewPaymentSubmission(params: {
  contract: LoanContract;
  installment: LoanInstallment;
  payment: LoanPayment;
  allPayments: LoanPayment[];
  allInstallments: LoanInstallment[];
  lenderUid: string;
  lenderName: string;
  decision: 'approved' | 'rejected';
  reviewerNote: string;
}): Promise<void> {
  if (params.lenderUid !== params.contract.lenderId) {
    throw new Error('เฉพาะผู้ให้กู้เจ้าของสัญญาเท่านั้นที่สามารถยืนยันหรือปฏิเสธการรับชำระได้');
  }
  if (params.decision === 'rejected') {
    const noteCheck = validateRejectionReason(params.reviewerNote);
    if (!noteCheck.valid) {
      throw new Error(noteCheck.error || 'กรุณาระบุเหตุผลการปฏิเสธหลักฐาน');
    }
  }
  const nowIso = new Date().toISOString();
  const ym = nowIso.slice(0, 7).replace('-', '');
  const receiptNumber =
    params.decision === 'approved'
      ? `RCP-${ym}-${params.payment.id.slice(0, 6).toUpperCase()}`
      : '';
  const logId = generateRandomToken(16);

  let paidPrincipal = params.contract.verifiedPaidPrincipal || 0;
  let paidInterest = params.contract.verifiedPaidInterest || 0;
  let verifiedPaidTotal = params.contract.verifiedPaidTotal || 0;
  let newStatus: ContractStatus = params.contract.status;
  let newInstPaid = params.installment.paidAmount || 0;
  let instStatus = params.installment.status;

  if (params.decision === 'approved') {
    newInstPaid = round2((params.installment.paidAmount || 0) + params.payment.amount);
    instStatus = newInstPaid >= params.installment.totalDue - 0.01 ? 'paid' : 'partial';

    const approvedPayments = [
      ...params.allPayments.filter((p) => p.status === 'approved' && p.id !== params.payment.id),
      { ...params.payment, status: 'approved' as const },
    ];
    verifiedPaidTotal = round2(approvedPayments.reduce((sum, p) => sum + p.amount, 0));

    let remainingAlloc = verifiedPaidTotal;
    paidPrincipal = 0;
    paidInterest = 0;
    const sortedInsts = [...params.allInstallments].sort(
      (a, b) => a.installmentNumber - b.installmentNumber
    );
    for (const inst of sortedInsts) {
      if (remainingAlloc <= 0) break;
      const intPart = Math.min(remainingAlloc, inst.interestDue);
      paidInterest = round2(paidInterest + intPart);
      remainingAlloc = round2(remainingAlloc - intPart);
      const prinPart = Math.min(remainingAlloc, inst.principalDue);
      paidPrincipal = round2(paidPrincipal + prinPart);
      remainingAlloc = round2(remainingAlloc - prinPart);
    }

    const isCompleted = verifiedPaidTotal >= params.contract.totalRepayable - 0.05;
    newStatus = isCompleted ? 'completed' : 'active';
  } else {
    instStatus = (params.installment.paidAmount || 0) > 0 ? 'partial' : 'unpaid';
  }

  if (rtdb) {
    const path = `สัญญา/${params.contract.id}/payments/${params.payment.id}`;
    try {
      const updates: Record<string, unknown> = {
        [`${path}/status`]: params.decision,
        [`${path}/reviewerNote`]: params.reviewerNote.trim().slice(0, 500),
        [`${path}/receiptNumber`]: receiptNumber,
        [`${path}/reviewedAt`]: nowIso.slice(0, 10),
        [`${path}/updatedAt`]: nowIso,
        [`สัญญา/${params.contract.id}/installments/${params.installment.id}/paidAmount`]:
          newInstPaid,
        [`สัญญา/${params.contract.id}/installments/${params.installment.id}/status`]: instStatus,
        [`สัญญา/${params.contract.id}/installments/${params.installment.id}/updatedAt`]: nowIso,
        [`สัญญา/${params.contract.id}/auditLogs/${logId}`]: {
          id: logId,
          contractId: params.contract.id,
          actorUid: params.lenderUid,
          actorRole: 'lender',
          actorName: params.lenderName,
          action: params.decision === 'approved' ? 'APPROVE_PAYMENT' : 'REJECT_PAYMENT',
          details:
            params.decision === 'approved'
              ? `ยืนยันรับชำระงวดที่ ${params.payment.installmentNumber} จำนวน ${params.payment.amount.toLocaleString('th-TH')} บาท (ใบรับเงิน ${receiptNumber})`
              : `ปฏิเสธหลักฐานชำระงวดที่ ${params.payment.installmentNumber}: ${params.reviewerNote.trim()}`,
          timestamp: nowIso,
        },
      };

      if (params.decision === 'approved') {
        const d = parseDateParts(params.contract.contractDate);
        updates[`สัญญา/${params.contract.id}/info/verifiedPaidPrincipal`] = paidPrincipal;
        updates[`สัญญา/${params.contract.id}/info/verifiedPaidInterest`] = paidInterest;
        updates[`สัญญา/${params.contract.id}/info/verifiedPaidTotal`] = verifiedPaidTotal;
        updates[`สัญญา/${params.contract.id}/info/status`] = newStatus;
        updates[`สัญญา/${params.contract.id}/info/updatedAt`] = nowIso;
        updates[`สัญญาตามผู้ใช้/${params.lenderUid}/${params.contract.id}/status`] = newStatus;
        updates[`วันเดือนปี/${params.lenderUid}/${d.yearStr}/${d.monthStr}/${d.dayStr}/${params.contract.id}/status`] =
          newStatus;
        if (params.contract.borrowerId) {
          updates[`สัญญาตามผู้ใช้/${params.contract.borrowerId}/${params.contract.id}/status`] =
            newStatus;
        }
      }

      if (params.contract.borrowerId) {
        const notifId = generateRandomToken(18);
        updates[`การแจ้งเตือน/${params.contract.borrowerId}/${notifId}`] = stripUndefined({
          id: notifId,
          recipientUid: params.contract.borrowerId,
          type: (newStatus === 'completed' ? 'contract_closed' : 'payment_reviewed') as AppNotificationType,
          title:
            params.decision === 'approved'
              ? newStatus === 'completed'
                ? `🎉 ยินดีด้วย! ชำระครบปิดบัญชีสัญญา ${params.contract.contractNumber} แล้ว`
                : `🎉 ยืนยันรับชำระงวดที่ ${params.payment.installmentNumber} เรียบร้อยแล้ว`
              : `หลักฐานงวดที่ ${params.payment.installmentNumber} ไม่ผ่านการตรวจสอบ`,
          message:
            params.decision === 'approved'
              ? `ผู้ให้กู้ยืนยันรับชำระเงิน ${params.payment.amount.toLocaleString('th-TH')} บาท (${params.contract.contractNumber}) ใบรับเงิน ${receiptNumber} — สามารถดาวน์โหลดใบรับเงิน PDF ได้ทันที`
              : `กรุณาตรวจสอบและส่งหลักฐานใหม่: ${params.reviewerNote.trim()}`,
          contractId: params.contract.id,
          isRead: false,
          createdAt: nowIso,
        });
      }

      await rtdbUpdate(ref(rtdb), updates);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  await runFirestoreMirror(async () => {
    const batch = writeBatch(db);
    batch.update(doc(db, 'contracts', params.contract.id, 'payments', params.payment.id), {
      status: params.decision,
      reviewerNote: params.reviewerNote.trim().slice(0, 500),
      receiptNumber,
      reviewedAt: nowIso.slice(0, 10),
      updatedAt: serverTimestamp(),
    });
    if (params.decision === 'approved') {
      batch.update(
        doc(db, 'contracts', params.contract.id, 'installments', params.installment.id),
        { paidAmount: newInstPaid, status: instStatus, updatedAt: serverTimestamp() }
      );
      batch.update(doc(db, 'contracts', params.contract.id), {
        verifiedPaidPrincipal: paidPrincipal,
        verifiedPaidInterest: paidInterest,
        verifiedPaidTotal,
        status: newStatus,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(
        doc(db, 'contracts', params.contract.id, 'installments', params.installment.id),
        { status: instStatus, updatedAt: serverTimestamp() }
      );
    }
    batch.set(doc(db, 'contracts', params.contract.id, 'auditLogs', logId), {
      contractId: params.contract.id,
      actorUid: params.lenderUid,
      actorRole: 'lender',
      actorName: params.lenderName,
      action: params.decision === 'approved' ? 'APPROVE_PAYMENT' : 'REJECT_PAYMENT',
      details:
        params.decision === 'approved'
          ? `ยืนยันรับชำระงวดที่ ${params.payment.installmentNumber} จำนวน ${params.payment.amount.toLocaleString('th-TH')} บาท (ใบรับเงิน ${receiptNumber})`
          : `ปฏิเสธหลักฐานชำระงวดที่ ${params.payment.installmentNumber}: ${params.reviewerNote || 'หลักฐานไม่ชัดเจน'}`,
      timestamp: serverTimestamp(),
    });
    await batch.commit();
  });
}

// ---------------------------------------------------------------------------
// Amendments & PDPA Requests
// ---------------------------------------------------------------------------

export async function proposeAmendment(params: {
  contract: LoanContract;
  lenderUid: string;
  lenderName: string;
  amendmentNumber: number;
  title: string;
  summary: string;
  newMaturityDate: string;
  newInterestRate: number;
  newAdditionalTerms: string;
}): Promise<void> {
  const newVersion = params.contract.version + 1;
  const amendmentId = `v${newVersion}`;
  const nowIso = new Date().toISOString();
  const logId = generateRandomToken(16);

  const amendmentHash = await sha256Hex(
    JSON.stringify({
      contractId: params.contract.id,
      newVersion,
      title: params.title,
      summary: params.summary,
      newMaturityDate: params.newMaturityDate,
      newInterestRate: params.newInterestRate,
      newAdditionalTerms: params.newAdditionalTerms,
    })
  );

  const amendmentRecord: ContractAmendment = {
    id: amendmentId,
    contractId: params.contract.id,
    amendmentNumber: params.amendmentNumber,
    baseVersion: params.contract.version,
    newVersion,
    title: params.title.trim().slice(0, 200),
    summary: params.summary.trim().slice(0, 2000),
    newMaturityDate: params.newMaturityDate,
    newInterestRate: round2(params.newInterestRate),
    newAdditionalTerms: params.newAdditionalTerms.trim().slice(0, 2000),
    proposedByUid: params.lenderUid,
    lenderAccepted: false,
    borrowerAccepted: false,
    lenderSignedAt: '',
    borrowerSignedAt: '',
    amendmentHash,
    status: 'pending_borrower',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  if (rtdb) {
    const path = `สัญญา/${params.contract.id}/amendments/${amendmentId}`;
    try {
      await rtdbUpdate(ref(rtdb), {
        [path]: amendmentRecord,
        [`สัญญา/${params.contract.id}/auditLogs/${logId}`]: {
          id: logId,
          contractId: params.contract.id,
          actorUid: params.lenderUid,
          actorRole: 'lender',
          actorName: params.lenderName,
          action: 'PROPOSE_AMENDMENT',
          details: `เสนอเอกสารแก้ไขเพิ่มเติมสัญญา (v${newVersion}.0): ${params.title}`,
          documentHash: amendmentHash,
          timestamp: nowIso,
        },
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  await runFirestoreMirror(async () => {
    const batch = writeBatch(db);
    batch.set(doc(db, 'contracts', params.contract.id, 'amendments', amendmentId), {
      ...amendmentRecord,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'contracts', params.contract.id, 'auditLogs', logId), {
      contractId: params.contract.id,
      actorUid: params.lenderUid,
      actorRole: 'lender',
      actorName: params.lenderName,
      action: 'PROPOSE_AMENDMENT',
      details: `เสนอเอกสารแก้ไขเพิ่มเติมสัญญา (v${newVersion}.0): ${params.title}`,
      documentHash: amendmentHash,
      timestamp: serverTimestamp(),
    });
    await batch.commit();
  });
}

export async function respondToAmendment(params: {
  contract: LoanContract;
  amendment: ContractAmendment;
  actorUid: string;
  actorRole: UserRole;
  actorName: string;
  accept: boolean;
}): Promise<void> {
  const nowIso = new Date().toISOString();
  const logId = generateRandomToken(16);

  let updatedContractFields: Partial<LoanContract> | null = null;
  if (params.actorRole === 'lender' && params.accept) {
    const updatedContract = {
      ...params.contract,
      version: params.amendment.newVersion,
      maturityDate: params.amendment.newMaturityDate || params.contract.maturityDate,
      annualInterestRate: params.amendment.newInterestRate,
      additionalTerms:
        params.amendment.newAdditionalTerms ?? params.contract.additionalTerms ?? '',
    };
    const newHash = await computeCanonicalDocumentHash(updatedContract);
    updatedContractFields = {
      version: params.amendment.newVersion,
      maturityDate: updatedContract.maturityDate,
      annualInterestRate: updatedContract.annualInterestRate,
      additionalTerms: updatedContract.additionalTerms,
      documentHash: newHash,
    };
  }

  if (rtdb) {
    const path = `สัญญา/${params.contract.id}/amendments/${params.amendment.id}`;
    try {
      const updates: Record<string, unknown> = {
        [`สัญญา/${params.contract.id}/auditLogs/${logId}`]: {
          id: logId,
          contractId: params.contract.id,
          actorUid: params.actorUid,
          actorRole: params.actorRole,
          actorName: params.actorName,
          action: params.accept ? 'ACCEPT_AMENDMENT' : 'REJECT_AMENDMENT',
          details: `${params.actorRole === 'borrower' ? 'ผู้กู้' : 'ผู้ให้กู้'}${params.accept ? 'ยอมรับ' : 'ปฏิเสธ'}เอกสารแก้ไขเพิ่มเติม v${params.amendment.newVersion}.0`,
          timestamp: nowIso,
        },
      };

      if (params.actorRole === 'borrower') {
        updates[`${path}/borrowerAccepted`] = params.accept;
        updates[`${path}/borrowerSignedAt`] = nowIso;
        updates[`${path}/status`] = params.accept ? 'pending_lender' : 'rejected';
        updates[`${path}/updatedAt`] = nowIso;
      } else {
        updates[`${path}/lenderAccepted`] = params.accept;
        updates[`${path}/lenderSignedAt`] = nowIso;
        updates[`${path}/status`] = params.accept ? 'approved' : 'rejected';
        updates[`${path}/updatedAt`] = nowIso;

        if (updatedContractFields) {
          updates[`สัญญา/${params.contract.id}/info/version`] = updatedContractFields.version;
          updates[`สัญญา/${params.contract.id}/info/maturityDate`] =
            updatedContractFields.maturityDate;
          updates[`สัญญา/${params.contract.id}/info/annualInterestRate`] =
            updatedContractFields.annualInterestRate;
          updates[`สัญญา/${params.contract.id}/info/additionalTerms`] =
            updatedContractFields.additionalTerms;
          updates[`สัญญา/${params.contract.id}/info/documentHash`] =
            updatedContractFields.documentHash;
          updates[`สัญญา/${params.contract.id}/info/updatedAt`] = nowIso;
        }
      }

      await rtdbUpdate(ref(rtdb), updates);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  await runFirestoreMirror(async () => {
    const batch = writeBatch(db);
    if (params.actorRole === 'borrower') {
      batch.update(doc(db, 'contracts', params.contract.id, 'amendments', params.amendment.id), {
        borrowerAccepted: params.accept,
        borrowerSignedAt: nowIso,
        status: params.accept ? 'pending_lender' : 'rejected',
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(doc(db, 'contracts', params.contract.id, 'amendments', params.amendment.id), {
        lenderAccepted: params.accept,
        lenderSignedAt: nowIso,
        status: params.accept ? 'approved' : 'rejected',
        updatedAt: serverTimestamp(),
      });
      if (updatedContractFields) {
        batch.update(doc(db, 'contracts', params.contract.id), {
          ...updatedContractFields,
          updatedAt: serverTimestamp(),
        });
      }
    }
    batch.set(doc(db, 'contracts', params.contract.id, 'auditLogs', logId), {
      contractId: params.contract.id,
      actorUid: params.actorUid,
      actorRole: params.actorRole,
      actorName: params.actorName,
      action: params.accept ? 'ACCEPT_AMENDMENT' : 'REJECT_AMENDMENT',
      details: `${params.actorRole === 'borrower' ? 'ผู้กู้' : 'ผู้ให้กู้'}${params.accept ? 'ยอมรับ' : 'ปฏิเสธ'}เอกสารแก้ไขเพิ่มเติม v${params.amendment.newVersion}.0`,
      timestamp: serverTimestamp(),
    });
    await batch.commit();
  });
}

export async function submitPdpaRequest(
  uid: string,
  requestType: PdpaRequest['requestType'],
  reason: string
): Promise<void> {
  const reqId = generateRandomToken(18);
  const nowIso = new Date().toISOString();

  if (rtdb) {
    const path = `pdpaRequests/${uid}/${reqId}`;
    try {
      await rtdbSet(ref(rtdb, path), {
        id: reqId,
        uid,
        requestType,
        reason: reason.trim().slice(0, 1000),
        status: 'submitted',
        createdAt: nowIso,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  await runFirestoreMirror(async () => {
    await setDoc(doc(db, 'pdpaRequests', reqId), {
      uid,
      requestType,
      reason: reason.trim().slice(0, 1000),
      status: 'submitted',
      createdAt: serverTimestamp(),
    });
  });
}

export async function fetchUserPdpaRequests(uid: string): Promise<PdpaRequest[]> {
  if (rtdb) {
    try {
      const snap = await rtdbGet(ref(rtdb, `pdpaRequests/${uid}`));
      if (snap.exists()) {
        const obj = snap.val() as Record<string, PdpaRequest>;
        return Object.entries(obj)
          .map(([id, item]) => ({ ...item, id }))
          .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      }
    } catch (error) {
      console.warn('RTDB pdpaRequests read warning:', error);
    }
  }

  try {
    const snap = await getDocs(
      query(collection(db, 'pdpaRequests'), where('uid', '==', uid), limit(50))
    );
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<PdpaRequest, 'id'>),
    }));
  } catch (error) {
    if (rtdb) return [];
    handleFirestoreError(error, OperationType.LIST, 'pdpaRequests');
  }
}

export async function getAuthIdToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('ยังไม่ได้เข้าสู่ระบบ');
  return user.getIdToken();
}

// ---------------------------------------------------------------------------
// Real-Time Notifications (การแจ้งเตือน)
// ---------------------------------------------------------------------------

export function subscribeUserNotifications(
  uid: string,
  onUpdate: (notifications: AppNotification[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const activeRtdb = rtdb;
  if (!activeRtdb) {
    onUpdate([]);
    return () => {};
  }

  const path = `การแจ้งเตือน/${uid}`;
  let latestRaw: Record<string, AppNotification> | null = null;
  let lastWipeAt = '';
  let hasLoadedNotifs = false;

  const emitFiltered = () => {
    if (!hasLoadedNotifs) return;
    if (!latestRaw) {
      onUpdate([]);
      return;
    }
    const wipeMs = lastWipeAt ? Date.parse(lastWipeAt) : NaN;
    const staleDeletes: Record<string, null> = {};
    const list: AppNotification[] = [];

    for (const [id, item] of Object.entries(latestRaw)) {
      if (!item) continue;
      const createdAtStr = String(item.createdAt || '');
      const createdMs = createdAtStr ? Date.parse(createdAtStr) : NaN;
      const isPreWipe =
        Boolean(lastWipeAt) &&
        (!Number.isNaN(wipeMs) && !Number.isNaN(createdMs)
          ? createdMs <= wipeMs
          : createdAtStr <= lastWipeAt);

      if (isPreWipe) {
        staleDeletes[`การแจ้งเตือน/${uid}/${id}`] = null;
      } else {
        list.push({ ...item, id: item.id || id });
      }
    }

    if (Object.keys(staleDeletes).length > 0) {
      void rtdbUpdate(ref(activeRtdb), staleDeletes).catch(() => {
        // Non-blocking auto-purge of pre-wipe notifications
      });
    }

    list.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    onUpdate(list);
  };

  const unsubWipe = onValue(
    ref(activeRtdb, 'system/lenderConfig/lastSystemWipeAt'),
    (snap) => {
      lastWipeAt = snap.exists() ? String(snap.val() || '') : '';
      emitFiltered();
    },
    () => {
      // Non-blocking
    }
  );

  const unsubNotifs = onValue(
    ref(activeRtdb, path),
    (snap) => {
      hasLoadedNotifs = true;
      latestRaw = snap.exists() ? (snap.val() as Record<string, AppNotification>) : null;
      emitFiltered();
    },
    (error) => {
      if (onError) onError(error);
    }
  );

  return () => {
    unsubWipe();
    unsubNotifs();
  };
}

export async function markNotificationRead(uid: string, notifId: string): Promise<void> {
  if (!rtdb) return;
  try {
    await rtdbUpdate(ref(rtdb), {
      [`การแจ้งเตือน/${uid}/${notifId}/isRead`]: true,
    });
  } catch {
    // Non-blocking
  }
}

export async function markAllNotificationsRead(uid: string, notifIds: string[]): Promise<void> {
  if (!rtdb || notifIds.length === 0) return;
  try {
    const updates: Record<string, boolean> = {};
    for (const id of notifIds) {
      updates[`การแจ้งเตือน/${uid}/${id}/isRead`] = true;
    }
    await rtdbUpdate(ref(rtdb), updates);
  } catch {
    // Non-blocking
  }
}

// ---------------------------------------------------------------------------
// Borrower Loan Requests & Lender Approval / Disbursement (คำขอกู้)
// ---------------------------------------------------------------------------

export async function submitLoanRequest(params: {
  borrowerUid: string;
  borrowerInfo: {
    fullName: string;
    rawNationalId: string;
    existingNationalIdMasked?: string;
    existingNationalIdHash?: string;
    registeredAddress: string;
    currentAddress: string;
    phone: string;
    email: string;
  };
  receivingBankName: string;
  receivingAccountNo: string;
  receivingAccountName: string;
  principalAmount: number;
  repaymentType: RepaymentType;
  monthlyCount?: number;
  proposedInterestRate: number;
  disbursementMethod: DisbursementMethod;
  repaymentStartDate: string;
  maturityDate: string;
  purpose: string;
  loanReasonCategory?: string;
  occupation?: string;
  monthlyIncome?: number;
  preferredLenderUid?: string;
  preferredLenderEmail?: string;
  borrowerDocuments?: BorrowerKycDocuments;
}): Promise<LoanRequest> {
  const activeRtdb = rtdb;
  if (!activeRtdb) {
    throw new Error('ระบบ Realtime Database ยังไม่พร้อมใช้งาน');
  }

  const cleanId = normalizeThaiIdInput(params.borrowerInfo.rawNationalId);
  const existingDigits = normalizeThaiIdInput(params.borrowerInfo.existingNationalIdMasked || '');
  const nationalIdHash =
    cleanId.length === 13
      ? await sha256Hex(cleanId)
      : existingDigits.length === 13 && !params.borrowerInfo.existingNationalIdHash
        ? await sha256Hex(existingDigits)
        : params.borrowerInfo.existingNationalIdHash || '';
  const formattedNationalId =
    cleanId.length === 13
      ? formatThaiNationalId(cleanId)
      : existingDigits.length === 13
        ? formatThaiNationalId(existingDigits)
        : params.borrowerInfo.existingNationalIdMasked || '';

  if (!/^[a-f0-9]{64}$/.test(nationalIdHash)) {
    throw new Error('กรุณากรอกเลขประจำตัวประชาชน 13 หลักที่ถูกต้อง');
  }

  const nowIso = new Date().toISOString();
  const requestId = generateRandomToken(20);
  const requestNumber = generateRequestNumber();
  const requestDate = nowIso.slice(0, 10);
  const requestTime = getCurrentTimeHHMM();

  const borrowerSnapshot = {
    fullName: params.borrowerInfo.fullName.trim().slice(0, 150),
    nationalId: formattedNationalId,
    nationalIdMasked: formattedNationalId,
    nationalIdHash,
    registeredAddress: params.borrowerInfo.registeredAddress.trim().slice(0, 500),
    currentAddress: (params.borrowerInfo.currentAddress || params.borrowerInfo.registeredAddress)
      .trim()
      .slice(0, 500),
    phone: params.borrowerInfo.phone.trim().slice(0, 20),
    email: params.borrowerInfo.email.trim().slice(0, 150),
  };

  const safePrincipal = Math.max(1, round2(params.principalAmount));
  const safeRate = Math.min(15, Math.max(0, round2(params.proposedInterestRate)));

  const kycKeys: Array<keyof BorrowerKycDocuments> = [
    'idSelfie',
    'signedIdCopy',
    'bankBook',
    'incomeProof',
  ];
  const sanitizedDocs: BorrowerKycDocuments = {};
  if (params.borrowerDocuments) {
    for (const key of kycKeys) {
      const att: BorrowerKycAttachment | undefined = params.borrowerDocuments[key];
      if (!att || !att.dataUrl) continue;
      const imgCheck = validateImageDataUrl(att.dataUrl, 600000);
      if (!imgCheck.valid) {
        throw new Error(imgCheck.error || `ไฟล์เอกสาร (${att.label || key}) ไม่ถูกต้องหรือมีขนาดใหญ่เกินไป`);
      }
      sanitizedDocs[key] = {
        label: String(att.label || key).trim().slice(0, 120),
        fileName: String(att.fileName || `${key}.jpg`).trim().slice(0, 160),
        dataUrl: att.dataUrl,
        uploadedAt: String(att.uploadedAt || nowIso).slice(0, 40),
      };
    }
  }
  const hasBorrowerDocuments = Object.keys(sanitizedDocs).length > 0;

  const borrowerConsentSnap =
    (await resolveBorrowerPdpaConsentSnapshot({
      borrowerUid: params.borrowerUid,
      borrowerNationalIdHash: nationalIdHash,
      fallbackName: borrowerSnapshot.fullName,
    })) || {
      collectionAccepted: true,
      disclosureAccepted: true,
      consentedAt: nowIso,
      consentVersion: 'PDPA-2562-v2',
      consentedByName: borrowerSnapshot.fullName,
    };

  const loanRequest: LoanRequest = stripUndefined({
    id: requestId,
    requestNumber,
    borrowerUid: params.borrowerUid,
    borrowerSnapshot,
    receivingBankName: params.receivingBankName.trim().slice(0, 120),
    receivingAccountNo: params.receivingAccountNo.trim().slice(0, 60),
    receivingAccountName: params.receivingAccountName.trim().slice(0, 150),
    principalAmount: safePrincipal,
    repaymentType: params.repaymentType,
    ...(params.monthlyCount ? { monthlyCount: params.monthlyCount } : {}),
    proposedInterestRate: safeRate,
    disbursementMethod: params.disbursementMethod,
    repaymentStartDate: parseDateParts(params.repaymentStartDate).contractDate,
    maturityDate: parseDateParts(params.maturityDate).contractDate,
    purpose: params.purpose.trim().slice(0, 500),
    ...(params.loanReasonCategory
      ? { loanReasonCategory: params.loanReasonCategory.trim().slice(0, 120) }
      : {}),
    ...(params.occupation ? { occupation: params.occupation.trim().slice(0, 120) } : {}),
    ...(params.monthlyIncome !== undefined && Number.isFinite(params.monthlyIncome)
      ? { monthlyIncome: Math.max(0, round2(params.monthlyIncome)) }
      : {}),
    ...(params.preferredLenderUid ? { preferredLenderUid: params.preferredLenderUid } : {}),
    ...(params.preferredLenderEmail
      ? { preferredLenderEmail: params.preferredLenderEmail.trim().slice(0, 150) }
      : {}),
    ...(hasBorrowerDocuments ? { borrowerDocuments: sanitizedDocs } : {}),
    borrowerPdpaConsent: borrowerConsentSnap,
    status: 'pending_review',
    requestDate,
    requestTime,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  const cfg = await fetchLenderSystemConfig();
  const resolvedBorrowerRole: UserRole = cfg?.uid
    ? cfg.uid === params.borrowerUid
      ? 'lender'
      : 'borrower'
    : resolveRoleForEmail(params.borrowerInfo.email || auth.currentUser?.email, cfg);

  // Persist borrower's PII into ข้อมูลบุคคล/{uid}/privatePii and borrowers/{uid}
  await saveUserPrivatePII(
    params.borrowerUid,
    {
      fullName: borrowerSnapshot.fullName,
      rawNationalId: cleanId,
      existingNationalId: formattedNationalId,
      existingNationalIdMasked: formattedNationalId,
      existingNationalIdHash: nationalIdHash,
      registeredAddress: borrowerSnapshot.registeredAddress,
      currentAddress: borrowerSnapshot.currentAddress,
      phone: borrowerSnapshot.phone,
      email: borrowerSnapshot.email,
      ...(params.occupation ? { occupation: params.occupation } : {}),
      ...(params.monthlyIncome !== undefined ? { monthlyIncome: params.monthlyIncome } : {}),
      bankName: params.receivingBankName,
      bankAccountNo: params.receivingAccountNo,
      bankAccountName: params.receivingAccountName,
      authoritativeRole: resolvedBorrowerRole,
    },
    false
  );

  const path = `คำขอกู้/${requestId}`;
  try {
    const updates: Record<string, unknown> = {
      [path]: loanRequest,
      [`ข้อมูลบุคคล/${params.borrowerUid}/profile/displayName`]: borrowerSnapshot.fullName,
      [`ข้อมูลบุคคล/${params.borrowerUid}/profile/rolePreference`]: resolvedBorrowerRole,
      [`ข้อมูลบุคคล/${params.borrowerUid}/profile/updatedAt`]: nowIso,
    };

    if (params.preferredLenderUid) {
      const notifId = generateRandomToken(18);
      updates[`การแจ้งเตือน/${params.preferredLenderUid}/${notifId}`] = stripUndefined({
        id: notifId,
        recipientUid: params.preferredLenderUid,
        type: 'loan_request_submitted' as AppNotificationType,
        title: 'มีคำขอกู้เงินใหม่รอพิจารณา',
        message: `${borrowerSnapshot.fullName} ยื่นคำขอกู้ ${safePrincipal.toLocaleString('th-TH')} บาท (${requestNumber})`,
        requestId,
        isRead: false,
        createdAt: nowIso,
      });
    }

    await rtdbUpdate(ref(activeRtdb), updates);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return loanRequest;
}

export function subscribeIncomingLoanRequests(
  onUpdate: (requests: LoanRequest[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const activeRtdb = rtdb;
  if (!activeRtdb) {
    onUpdate([]);
    return () => {};
  }
  const path = 'คำขอกู้';
  return onValue(
    ref(activeRtdb, path),
    (snap) => {
      if (!snap.exists()) {
        onUpdate([]);
        return;
      }
      const raw = snap.val() as Record<string, LoanRequest>;
      const list = Object.entries(raw)
        .map(([id, item]) => ({ ...item, id: item?.id || id }))
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      onUpdate(list);
    },
    (error) => {
      if (onError) onError(error);
    }
  );
}

export function subscribeMyLoanRequests(
  borrowerUid: string,
  onUpdate: (requests: LoanRequest[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const activeRtdb = rtdb;
  if (!activeRtdb || !borrowerUid) {
    onUpdate([]);
    return () => {};
  }
  const q = rtdbQuery(ref(activeRtdb, 'คำขอกู้'), orderByChild('borrowerUid'), equalTo(borrowerUid));
  return onValue(
    q,
    (snap) => {
      if (!snap.exists()) {
        onUpdate([]);
        return;
      }
      const raw = snap.val() as Record<string, LoanRequest>;
      const list = Object.entries(raw)
        .map(([id, item]) => ({ ...item, id: item?.id || id }))
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      onUpdate(list);
    },
    (error) => {
      if (onError) onError(error);
    }
  );
}

export async function cancelLoanRequest(requestId: string): Promise<void> {
  if (!rtdb) return;
  const nowIso = new Date().toISOString();
  try {
    await rtdbUpdate(ref(rtdb), {
      [`คำขอกู้/${requestId}/status`]: 'cancelled',
      [`คำขอกู้/${requestId}/updatedAt`]: nowIso,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `คำขอกู้/${requestId}`);
  }
}

export async function syncBorrowerApprovedContractToUserCategories(
  borrowerUid: string,
  contract: LoanContract
): Promise<void> {
  const activeRtdb = rtdb;
  if (!activeRtdb) return;
  const nowIso = new Date().toISOString();
  const d = parseDateParts(contract.contractDate);
  const dateRecord = buildDateEntry({
    contractId: contract.id,
    contractNumber: contract.contractNumber,
    contractDate: contract.contractDate,
    contractTime: contract.contractTime || '',
    role: 'borrower',
    status: contract.status,
    lenderName: contract.lenderSnapshot.fullName,
    borrowerName: contract.borrowerSnapshot.fullName,
    principalAmount: contract.principalAmount,
    annualInterestRate: contract.annualInterestRate,
    totalInterest: contract.totalInterest,
    totalRepayable: contract.totalRepayable,
  });

  const updates: Record<string, unknown> = {
    [`สัญญาตามผู้ใช้/${borrowerUid}/${contract.id}`]: {
      contractId: contract.id,
      contractNumber: contract.contractNumber,
      role: 'borrower',
      status: contract.status,
      contractDate: contract.contractDate,
      contractTime: contract.contractTime || '',
      counterpartyName: contract.lenderSnapshot.fullName,
      principalAmount: contract.principalAmount,
      updatedAt: nowIso,
    },
    [`วันเดือนปี/${borrowerUid}/${dateRecord.pathSuffix}`]: dateRecord.entry,
  };

  const lenderPerson = buildPersonDirectoryPayload({
    uid: borrowerUid,
    roleTag: 'lender',
    snapshot: contract.lenderSnapshot,
    contractId: contract.id,
    contractNumber: contract.contractNumber,
    contractDate: d.contractDate,
    contractTime: contract.contractTime || '',
  });
  if (lenderPerson) {
    updates[`ข้อมูลบุคคล/${borrowerUid}/directory/${lenderPerson.key}`] = lenderPerson.entry;
  }

  try {
    await rtdbUpdate(ref(activeRtdb), updates);
  } catch {
    // Non-blocking sync
  }
}

export async function approveLoanRequestAndCreateContract(params: {
  request: LoanRequest;
  lenderUid: string;
  lenderInfo: {
    fullName: string;
    rawNationalId: string;
    existingNationalIdMasked?: string;
    existingNationalIdHash?: string;
    registeredAddress: string;
    phone: string;
    email: string;
  };
  contractDate: string;
  contractTime: string;
  contractLocation: string;
  disbursementDate: string;
  disbursementMethod: DisbursementMethod;
  repaymentStartDate: string;
  maturityDate: string;
  repaymentType: RepaymentType;
  calculation: LoanCalculationResult;
  additionalTerms?: string;
  reviewerNote?: string;
}): Promise<{ contractId: string; contractNumber: string }> {
  const activeRtdb = rtdb;
  if (!activeRtdb) {
    throw new Error('ระบบ Realtime Database ยังไม่พร้อมใช้งาน');
  }

  const lenderIdClean = normalizeThaiIdInput(params.lenderInfo.rawNationalId);
  const existingLenderDigits = normalizeThaiIdInput(
    params.lenderInfo.existingNationalIdMasked || ''
  );
  const lenderHash =
    lenderIdClean.length === 13
      ? await sha256Hex(lenderIdClean)
      : existingLenderDigits.length === 13 && !params.lenderInfo.existingNationalIdHash
        ? await sha256Hex(existingLenderDigits)
        : params.lenderInfo.existingNationalIdHash || '';
  const lenderDisplayId =
    lenderIdClean.length === 13
      ? formatThaiNationalId(lenderIdClean)
      : existingLenderDigits.length === 13
        ? formatThaiNationalId(existingLenderDigits)
        : params.lenderInfo.existingNationalIdMasked || '';

  if (!/^[a-f0-9]{64}$/.test(lenderHash)) {
    throw new Error('กรุณากรอกเลขประจำตัวประชาชน 13 หลักของผู้ให้กู้ก่อนอนุมัติสัญญา');
  }

  const lenderSnapshot = {
    fullName: params.lenderInfo.fullName.trim().slice(0, 150),
    nationalId: lenderDisplayId,
    nationalIdMasked: lenderDisplayId,
    nationalIdHash: lenderHash,
    registeredAddress: params.lenderInfo.registeredAddress.trim().slice(0, 500),
    phone: params.lenderInfo.phone.trim().slice(0, 20),
    email: params.lenderInfo.email.trim().slice(0, 150),
  };

  // Persist lender PII so future approvals are instant
  await saveUserPrivatePII(
    params.lenderUid,
    {
      fullName: lenderSnapshot.fullName,
      rawNationalId: lenderIdClean,
      existingNationalId: lenderDisplayId,
      existingNationalIdMasked: lenderDisplayId,
      existingNationalIdHash: lenderHash,
      registeredAddress: lenderSnapshot.registeredAddress,
      phone: lenderSnapshot.phone,
      email: lenderSnapshot.email,
      authoritativeRole: 'lender',
    },
    false
  );

  const contractId = generateRandomToken(20);
  const contractNumber = generateContractNumber();
  const safeContractDate = parseDateParts(params.contractDate).contractDate;
  const safeContractTime = normalizeTimeHHMM(params.contractTime);
  const safeDisbursementDate = parseDateParts(params.disbursementDate).contractDate;
  const safeRepaymentStartDate = parseDateParts(params.repaymentStartDate).contractDate;
  const safeMaturityDate = parseDateParts(params.maturityDate).contractDate;
  const borrowerUid = params.request.borrowerUid;
  const borrowerSnapshot = params.request.borrowerSnapshot;

  const receivingParts = [
    params.request.receivingBankName,
    params.request.receivingAccountNo,
    params.request.receivingAccountName,
  ]
    .filter(Boolean)
    .join(' · ');

  const docHash = await computeCanonicalDocumentHash({
    contractNumber,
    lenderId: params.lenderUid,
    borrowerId: borrowerUid,
    lenderSnapshot,
    borrowerSnapshot,
    contractDate: safeContractDate,
    contractTime: safeContractTime,
    contractLocation: params.contractLocation.trim().slice(0, 200),
    disbursementDate: safeDisbursementDate,
    disbursementMethod: params.disbursementMethod,
    repaymentStartDate: safeRepaymentStartDate,
    maturityDate: safeMaturityDate,
    repaymentType: params.repaymentType,
    principalAmount: params.calculation.principalAmount,
    annualInterestRate: params.calculation.annualInterestRate,
    durationDays: params.calculation.durationDays,
    totalInterest: params.calculation.totalInterest,
    totalRepayable: params.calculation.totalRepayable,
    additionalTerms: (params.additionalTerms || '').trim().slice(0, 3000),
    version: 1,
  });

  const approvedBorrowerConsent =
    params.request.borrowerPdpaConsent ||
    (await resolveBorrowerPdpaConsentSnapshot({
      borrowerUid,
      borrowerNationalIdHash: borrowerSnapshot.nationalIdHash,
      fallbackName: borrowerSnapshot.fullName,
    }));

  const nowIso = new Date().toISOString();
  const contractObj: LoanContract = stripUndefined({
    id: contractId,
    contractNumber,
    loanRequestId: params.request.id,
    lenderId: params.lenderUid,
    borrowerId: borrowerUid,
    activeInviteId: '',
    lenderSnapshot,
    borrowerSnapshot,
    ...(approvedBorrowerConsent ? { borrowerPdpaConsent: approvedBorrowerConsent } : {}),
    ...(receivingParts ? { borrowerReceivingAccount: receivingParts.slice(0, 300) } : {}),
    ...(params.request.borrowerDocuments &&
    Object.keys(params.request.borrowerDocuments).length > 0
      ? { borrowerDocuments: params.request.borrowerDocuments }
      : {}),
    contractDate: safeContractDate,
    contractTime: safeContractTime,
    contractLocation: params.contractLocation.trim().slice(0, 200),
    disbursementDate: safeDisbursementDate,
    disbursementMethod: params.disbursementMethod,
    disbursementStatus: 'not_ready',
    repaymentStartDate: safeRepaymentStartDate,
    maturityDate: safeMaturityDate,
    repaymentType: params.repaymentType,
    principalAmount: params.calculation.principalAmount,
    principalThaiText: params.calculation.principalThaiText.slice(0, 300),
    annualInterestRate: params.calculation.annualInterestRate,
    durationDays: params.calculation.durationDays,
    totalInterest: params.calculation.totalInterest,
    totalRepayable: params.calculation.totalRepayable,
    stampDutyAmount: params.calculation.stampDutyAmount,
    verifiedPaidPrincipal: 0,
    verifiedPaidInterest: 0,
    verifiedPaidTotal: 0,
    additionalTerms: (params.additionalTerms || '').trim().slice(0, 3000),
    status: 'pending_borrower',
    version: 1,
    isLocked: false,
    documentHash: docHash,
    borrowerAcceptedTerms: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  const installmentsMap: Record<string, LoanInstallment> = {};
  for (const item of params.calculation.schedule) {
    const instId = `inst_${String(item.installmentNumber).padStart(3, '0')}`;
    installmentsMap[instId] = {
      id: instId,
      contractId,
      lenderId: params.lenderUid,
      borrowerId: borrowerUid,
      installmentNumber: item.installmentNumber,
      dueDate: item.dueDate,
      principalDue: item.principalDue,
      interestDue: item.interestDue,
      totalDue: item.totalDue,
      paidAmount: 0,
      status: 'unpaid',
      updatedAt: nowIso,
    };
  }

  const logId = generateRandomToken(16);
  const auditEntry: AuditLogEntry = {
    id: logId,
    contractId,
    actorUid: params.lenderUid,
    actorRole: 'lender',
    actorName: lenderSnapshot.fullName,
    action: 'APPROVE_LOAN_REQUEST',
    details: `ผู้ให้กู้อนุมัติคำขอกู้ ${params.request.requestNumber} จำนวน ${params.calculation.principalAmount.toLocaleString('th-TH')} บาท (สัญญา ${contractNumber})`,
    documentHash: docHash,
    timestamp: nowIso,
  };

  const lenderDateRecord = buildDateEntry({
    contractId,
    contractNumber,
    contractDate: safeContractDate,
    contractTime: safeContractTime,
    role: 'lender',
    status: 'pending_borrower',
    lenderName: lenderSnapshot.fullName,
    borrowerName: borrowerSnapshot.fullName,
    principalAmount: params.calculation.principalAmount,
    annualInterestRate: params.calculation.annualInterestRate,
    totalInterest: params.calculation.totalInterest,
    totalRepayable: params.calculation.totalRepayable,
  });

  // Step 1: Create contract + lender's own indices/categories
  try {
    const step1Updates: Record<string, unknown> = {
      [`สัญญา/${contractId}`]: {
        info: contractObj,
        installments: installmentsMap,
        auditLogs: { [logId]: auditEntry },
      },
      [`สัญญาตามผู้ใช้/${params.lenderUid}/${contractId}`]: {
        contractId,
        contractNumber,
        role: 'lender',
        status: 'pending_borrower',
        contractDate: safeContractDate,
        contractTime: safeContractTime,
        counterpartyName: borrowerSnapshot.fullName,
        principalAmount: params.calculation.principalAmount,
        updatedAt: nowIso,
      },
      [`วันเดือนปี/${params.lenderUid}/${lenderDateRecord.pathSuffix}`]: lenderDateRecord.entry,
    };

    const borrowerPerson = buildPersonDirectoryPayload({
      uid: params.lenderUid,
      counterpartyUid: borrowerUid,
      roleTag: 'borrower',
      snapshot: borrowerSnapshot,
      occupation: params.request.occupation,
      monthlyIncome: params.request.monthlyIncome,
      contractId,
      contractNumber,
      contractDate: safeContractDate,
      contractTime: safeContractTime,
    });
    if (borrowerPerson) {
      step1Updates[`ข้อมูลบุคคล/${params.lenderUid}/directory/${borrowerPerson.key}`] =
        borrowerPerson.entry;
    }

    await rtdbUpdate(ref(activeRtdb), step1Updates);

    // Ensure borrowers/{borrowerUid} has complete KYC + occupation/income synced from the approved request
    let syncedBorrowerRecord: BorrowerRegistryRecord | null = null;
    try {
      const brwSnap = await rtdbGet(ref(activeRtdb, `borrowers/${borrowerUid}`));
      const existingBrw = brwSnap.exists()
        ? (brwSnap.val() as Partial<BorrowerRegistryRecord>)
        : {};
      const mergedHash = borrowerSnapshot.nationalIdHash || existingBrw.nationalIdHash || '';
      const mergedMasked =
        borrowerSnapshot.nationalIdMasked ||
        borrowerSnapshot.nationalId ||
        existingBrw.nationalIdMasked ||
        '';
      const mergedOccupation = params.request.occupation || existingBrw.occupation;
      const mergedMonthlyIncome = params.request.monthlyIncome ?? existingBrw.monthlyIncome;
      const nextStatus: BorrowerAccountStatus =
        existingBrw.accountStatus === 'suspended'
          ? 'suspended'
          : /^[a-f0-9]{64}$/.test(mergedHash)
            ? 'active'
            : existingBrw.accountStatus || 'pending_kyc';
      syncedBorrowerRecord = stripUndefined({
        uid: borrowerUid,
        borrowerCode: existingBrw.borrowerCode || generateBorrowerCode(borrowerUid),
        fullName: borrowerSnapshot.fullName || existingBrw.fullName || '',
        phone: borrowerSnapshot.phone || existingBrw.phone || '',
        email: borrowerSnapshot.email || existingBrw.email || '',
        nationalIdMasked: mergedMasked,
        nationalIdHash: mergedHash,
        registeredAddress:
          borrowerSnapshot.registeredAddress || existingBrw.registeredAddress || '',
        currentAddress:
          borrowerSnapshot.currentAddress ||
          borrowerSnapshot.registeredAddress ||
          existingBrw.currentAddress ||
          existingBrw.registeredAddress ||
          '',
        ...(mergedOccupation ? { occupation: mergedOccupation } : {}),
        ...(mergedMonthlyIncome !== undefined ? { monthlyIncome: mergedMonthlyIncome } : {}),
        accountStatus: nextStatus,
        ...(existingBrw.lenderNote ? { lenderNote: existingBrw.lenderNote } : {}),
        createdAt: existingBrw.createdAt || nowIso,
        updatedAt: nowIso,
      });
    } catch {
      // Non-fatal fallback
    }

    // Step 2: Now that สัญญา/{contractId} exists in RTDB, bind borrower index, sync borrower registry, approve request, and notify borrower
    const notifId = generateRandomToken(18);
    const step2Updates: Record<string, unknown> = {
      ...(syncedBorrowerRecord ? { [`borrowers/${borrowerUid}`]: syncedBorrowerRecord } : {}),
      [`สัญญาตามผู้ใช้/${borrowerUid}/${contractId}`]: {
        contractId,
        contractNumber,
        role: 'borrower',
        status: 'pending_borrower',
        contractDate: safeContractDate,
        contractTime: safeContractTime,
        counterpartyName: lenderSnapshot.fullName,
        principalAmount: params.calculation.principalAmount,
        updatedAt: nowIso,
      },
      [`คำขอกู้/${params.request.id}/status`]: 'approved',
      [`คำขอกู้/${params.request.id}/reviewedByUid`]: params.lenderUid,
      [`คำขอกู้/${params.request.id}/reviewedByName`]: lenderSnapshot.fullName,
      [`คำขอกู้/${params.request.id}/reviewerNote`]: (params.reviewerNote || '').trim().slice(0, 500),
      [`คำขอกู้/${params.request.id}/approvedAmount`]: params.calculation.principalAmount,
      [`คำขอกู้/${params.request.id}/approvedInterestRate`]: params.calculation.annualInterestRate,
      [`คำขอกู้/${params.request.id}/contractId`]: contractId,
      [`คำขอกู้/${params.request.id}/contractNumber`]: contractNumber,
      [`คำขอกู้/${params.request.id}/updatedAt`]: nowIso,
      [`การแจ้งเตือน/${borrowerUid}/${notifId}`]: stripUndefined({
        id: notifId,
        recipientUid: borrowerUid,
        type: 'loan_request_approved' as AppNotificationType,
        title: '🎉 ยินดีด้วย! คำขอกู้ได้รับการอนุมัติแล้ว — กรุณาลงนามสัญญา',
        message: `ขอแสดงความยินดี! ${lenderSnapshot.fullName} อนุมัติคำขอกู้ยอด ${params.calculation.principalAmount.toLocaleString('th-TH')} บาท (${contractNumber}) เรียบร้อยแล้ว ขั้นตอนถัดไป: เปิดสัญญาเพื่ออ่านและลงลายมือชื่อ`,
        contractId,
        requestId: params.request.id,
        isRead: false,
        createdAt: nowIso,
      }),
    };

    await rtdbUpdate(ref(activeRtdb), step2Updates);
    if (syncedBorrowerRecord) {
      await runFirestoreMirror(async () => {
        await setDoc(doc(db, 'borrowers', borrowerUid), syncedBorrowerRecord!, { merge: true });
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `สัญญา/${contractId}`);
  }

  return { contractId, contractNumber };
}

export async function rejectLoanRequest(params: {
  request: LoanRequest;
  lenderUid: string;
  lenderName: string;
  reviewerNote: string;
}): Promise<void> {
  const activeRtdb = rtdb;
  if (!activeRtdb) return;
  const nowIso = new Date().toISOString();
  const notifId = generateRandomToken(18);
  const note = params.reviewerNote.trim().slice(0, 500) || 'ไม่ผ่านเกณฑ์การพิจารณา';

  try {
    await rtdbUpdate(ref(activeRtdb), {
      [`คำขอกู้/${params.request.id}/status`]: 'rejected',
      [`คำขอกู้/${params.request.id}/reviewedByUid`]: params.lenderUid,
      [`คำขอกู้/${params.request.id}/reviewedByName`]: params.lenderName.slice(0, 150),
      [`คำขอกู้/${params.request.id}/reviewerNote`]: note,
      [`คำขอกู้/${params.request.id}/updatedAt`]: nowIso,
      [`การแจ้งเตือน/${params.request.borrowerUid}/${notifId}`]: stripUndefined({
        id: notifId,
        recipientUid: params.request.borrowerUid,
        type: 'loan_request_rejected' as AppNotificationType,
        title: 'แจ้งผลการพิจารณาคำขอกู้',
        message: `คำขอกู้ ${params.request.requestNumber} ไม่ได้รับการอนุมัติ: ${note}`,
        requestId: params.request.id,
        isRead: false,
        createdAt: nowIso,
      }),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `คำขอกู้/${params.request.id}`);
  }
}

export async function confirmLoanDisbursement(params: {
  contract: LoanContract;
  lenderUid: string;
  lenderName: string;
  transferDate: string;
  transferTime: string;
  transferMethod: DisbursementMethod;
  referenceNo: string;
  slipDataUrl?: string;
  note?: string;
}): Promise<void> {
  if (params.lenderUid !== params.contract.lenderId) {
    throw new Error('เฉพาะผู้ให้กู้เจ้าของสัญญาเท่านั้นที่สามารถบันทึกหลักฐานการส่งมอบเงินได้');
  }
  if (params.slipDataUrl) {
    const slipCheck = validateImageDataUrl(params.slipDataUrl, 480000);
    if (!slipCheck.valid) {
      throw new Error(slipCheck.error || 'ไฟล์ภาพหลักฐานการโอนเงินไม่ถูกต้อง');
    }
  }
  const activeRtdb = rtdb;
  if (!activeRtdb) return;
  const nowIso = new Date().toISOString();
  const logId = generateRandomToken(16);
  const safeDate = parseDateParts(params.transferDate).contractDate;
  const safeTime = normalizeTimeHHMM(params.transferTime);
  const transferredAtLabel = `${safeDate} ${safeTime} น.`;

  const path = `สัญญา/${params.contract.id}/info`;
  try {
    const updates: Record<string, unknown> = {
      [`${path}/disbursementStatus`]: 'transferred',
      [`${path}/disbursementDate`]: safeDate,
      [`${path}/disbursementMethod`]: params.transferMethod,
      [`${path}/disbursementTransferredAt`]: transferredAtLabel,
      [`${path}/disbursementReferenceNo`]: params.referenceNo.trim().slice(0, 120),
      [`${path}/disbursementNote`]: (params.note || '').trim().slice(0, 500),
      [`${path}/updatedAt`]: nowIso,
      [`สัญญา/${params.contract.id}/auditLogs/${logId}`]: {
        id: logId,
        contractId: params.contract.id,
        actorUid: params.lenderUid,
        actorRole: 'lender',
        actorName: params.lenderName,
        action: 'DISBURSEMENT_TRANSFERRED',
        details: `ผู้ให้กู้โอนเงินกู้จำนวน ${params.contract.principalAmount.toLocaleString('th-TH')} บาท เรียบร้อยแล้ว (${transferredAtLabel}${params.referenceNo ? `, อ้างอิง ${params.referenceNo}` : ''})`,
        timestamp: nowIso,
      },
    };
    if (params.slipDataUrl) {
      updates[`${path}/disbursementSlipDataUrl`] = params.slipDataUrl;
    }

    if (params.contract.borrowerId) {
      const notifId = generateRandomToken(18);
      updates[`การแจ้งเตือน/${params.contract.borrowerId}/${notifId}`] = stripUndefined({
        id: notifId,
        recipientUid: params.contract.borrowerId,
        type: 'disbursement_transferred' as AppNotificationType,
        title: '🎉 ยินดีด้วย! ผู้ให้กู้โอนเงินกู้ให้ท่านเรียบร้อยแล้ว',
        message: `ขอแสดงความยินดี! ${params.lenderName} โอนเงินกู้จำนวน ${params.contract.principalAmount.toLocaleString('th-TH')} บาท ตามสัญญา ${params.contract.contractNumber} เมื่อ ${transferredAtLabel} เรียบร้อยแล้ว`,
        contractId: params.contract.id,
        isRead: false,
        createdAt: nowIso,
      });
    }

    await rtdbUpdate(ref(activeRtdb), updates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  await runFirestoreMirror(async () => {
    const batch = writeBatch(db);
    batch.update(doc(db, 'contracts', params.contract.id), {
      disbursementStatus: 'transferred',
      disbursementTransferredAt: transferredAtLabel,
      disbursementReferenceNo: params.referenceNo.trim().slice(0, 120),
      disbursementNote: (params.note || '').trim().slice(0, 500),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'contracts', params.contract.id, 'auditLogs', logId), {
      contractId: params.contract.id,
      actorUid: params.lenderUid,
      actorRole: 'lender',
      actorName: params.lenderName,
      action: 'DISBURSEMENT_TRANSFERRED',
      details: `ผู้ให้กู้โอนเงินกู้จำนวน ${params.contract.principalAmount.toLocaleString('th-TH')} บาท เรียบร้อยแล้ว (${transferredAtLabel}${params.referenceNo ? `, อ้างอิง ${params.referenceNo}` : ''})`,
      timestamp: serverTimestamp(),
    });
    await batch.commit();
  });
}

export async function submitSupportInquiry(params: {
  uid: string;
  name: string;
  phone: string;
  email: string;
  topic: string;
  message: string;
}): Promise<SupportInquiry> {
  const activeRtdb = rtdb;
  const id = generateRandomToken(16);
  const nowIso = new Date().toISOString();
  const entry: SupportInquiry = {
    id,
    uid: params.uid,
    name: params.name.trim().slice(0, 150),
    phone: params.phone.trim().slice(0, 30),
    email: params.email.trim().slice(0, 150),
    topic: params.topic.trim().slice(0, 120),
    message: params.message.trim().slice(0, 1500),
    status: 'submitted',
    createdAt: nowIso,
  };
  if (activeRtdb) {
    const path = `ข้อมูลบุคคล/${params.uid}/inquiries/${id}`;
    try {
      await rtdbSet(ref(activeRtdb, path), entry);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }
  return entry;
}

export async function fetchUserSupportInquiries(uid: string): Promise<SupportInquiry[]> {
  if (!rtdb) return [];
  const path = `ข้อมูลบุคคล/${uid}/inquiries`;
  try {
    const snap = await rtdbGet(ref(rtdb, path));
    if (!snap.exists()) return [];
    const raw = snap.val() as Record<string, SupportInquiry>;
    return Object.entries(raw)
      .map(([id, item]) => ({ ...item, id: item?.id || id }))
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  } catch {
    return [];
  }
}

export async function fetchContractsInstallmentsMap(
  contractIds: string[]
): Promise<Record<string, LoanInstallment[]>> {
  const result: Record<string, LoanInstallment[]> = {};
  const activeRtdb = rtdb;
  if (!activeRtdb || contractIds.length === 0) return result;

  const chunkSize = 25;
  for (let i = 0; i < contractIds.length; i += chunkSize) {
    const chunk = contractIds.slice(i, i + chunkSize);
    await Promise.all(
      chunk.map(async (cid) => {
        try {
          const snap = await rtdbGet(ref(activeRtdb, `สัญญา/${cid}/installments`));
          if (snap.exists()) {
            const raw = snap.val() as Record<string, LoanInstallment>;
            result[cid] = Object.entries(raw)
              .map(([id, item]) => ({ ...item, id: item?.id || id }))
              .sort((a, b) => a.installmentNumber - b.installmentNumber);
          } else {
            result[cid] = [];
          }
        } catch {
          result[cid] = [];
        }
      })
    );
  }
  return result;
}

export async function fetchContractsPaymentsMap(
  contractIds: string[]
): Promise<Record<string, LoanPayment[]>> {
  const result: Record<string, LoanPayment[]> = {};
  const activeRtdb = rtdb;
  if (!activeRtdb || contractIds.length === 0) return result;

  const chunkSize = 25;
  for (let i = 0; i < contractIds.length; i += chunkSize) {
    const chunk = contractIds.slice(i, i + chunkSize);
    await Promise.all(
      chunk.map(async (cid) => {
        try {
          const snap = await rtdbGet(ref(activeRtdb, `สัญญา/${cid}/payments`));
          if (snap.exists()) {
            const raw = snap.val() as Record<string, LoanPayment>;
            result[cid] = Object.entries(raw)
              .map(([id, item]) => ({ ...item, id: item?.id || id }))
              .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
          } else {
            result[cid] = [];
          }
        } catch {
          result[cid] = [];
        }
      })
    );
  }
  return result;
}

export function subscribeContractsInstallmentsAndPayments(
  contractIds: string[],
  onInstallmentsUpdate: (map: Record<string, LoanInstallment[]>) => void,
  onPaymentsUpdate: (map: Record<string, LoanPayment[]>) => void
): () => void {
  const activeRtdb = rtdb;
  const uniqueIds = Array.from(new Set(contractIds.filter(Boolean)));
  if (!activeRtdb || uniqueIds.length === 0) {
    onInstallmentsUpdate({});
    onPaymentsUpdate({});
    return () => {};
  }

  const instMap: Record<string, LoanInstallment[]> = {};
  const payMap: Record<string, LoanPayment[]> = {};
  const unsubs: Array<() => void> = [];
  let disposed = false;

  const emitInstallments = () => {
    if (!disposed) onInstallmentsUpdate({ ...instMap });
  };
  const emitPayments = () => {
    if (!disposed) onPaymentsUpdate({ ...payMap });
  };

  for (const cid of uniqueIds) {
    instMap[cid] = [];
    payMap[cid] = [];

    const unsubInst = onValue(
      ref(activeRtdb, `สัญญา/${cid}/installments`),
      (snap) => {
        if (snap.exists()) {
          const raw = snap.val() as Record<string, LoanInstallment>;
          instMap[cid] = Object.entries(raw)
            .map(([id, item]) => ({ ...item, id: item?.id || id }))
            .sort((a, b) => a.installmentNumber - b.installmentNumber);
        } else {
          instMap[cid] = [];
        }
        emitInstallments();
      },
      () => {
        instMap[cid] = [];
        emitInstallments();
      }
    );

    const unsubPay = onValue(
      ref(activeRtdb, `สัญญา/${cid}/payments`),
      (snap) => {
        if (snap.exists()) {
          const raw = snap.val() as Record<string, LoanPayment>;
          payMap[cid] = Object.entries(raw)
            .map(([id, item]) => ({ ...item, id: item?.id || id }))
            .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
        } else {
          payMap[cid] = [];
        }
        emitPayments();
      },
      () => {
        payMap[cid] = [];
        emitPayments();
      }
    );

    unsubs.push(unsubInst, unsubPay);
  }

  return () => {
    disposed = true;
    unsubs.forEach((u) => u());
  };
}

// ---------------------------------------------------------------------------
// Single-Lender Configuration, Borrower Registry, Early Closure & Global Audit
// ---------------------------------------------------------------------------

export async function fetchAuthoritativeRole(
  idToken: string,
  fallbackUser: { uid: string; email: string | null; emailVerified: boolean }
): Promise<AuthoritativeRoleResponse> {
  try {
    const resp = await fetch('/api/auth/role', {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (resp.ok) {
      return (await resp.json()) as AuthoritativeRoleResponse;
    }
  } catch {
    // Fallback below if dev middleware unavailable
  }

  const cfg = await fetchLenderSystemConfig();
  const email = (fallbackUser.email || '').trim().toLowerCase();
  if (cfg?.uid) {
    return {
      uid: fallbackUser.uid,
      email,
      emailVerified: fallbackUser.emailVerified,
      role: cfg.uid === fallbackUser.uid ? 'lender' : 'borrower',
      lenderConfigured: true,
      primaryLenderUid: cfg.uid,
      bootstrapEligible: false,
    };
  }

  const bootstrap = isRegisteredLenderEmail(email);
  return {
    uid: fallbackUser.uid,
    email,
    emailVerified: fallbackUser.emailVerified,
    role: bootstrap ? 'lender' : 'borrower',
    lenderConfigured: false,
    primaryLenderUid: null,
    bootstrapEligible: bootstrap,
  };
}

export async function fetchLenderSystemConfig(): Promise<LenderSystemConfig | null> {
  if (rtdb) {
    try {
      const snap = await rtdbGet(ref(rtdb, 'system/lenderConfig'));
      if (snap.exists()) {
        return snap.val() as LenderSystemConfig;
      }
    } catch {
      // Try Firestore fallback
    }
  }
  try {
    const fsSnap = await getDoc(doc(db, 'system', 'lenderConfig'));
    if (fsSnap.exists()) {
      return fsSnap.data() as LenderSystemConfig;
    }
  } catch {
    // Ignore
  }
  return null;
}

export async function saveLenderSystemSettings(
  lenderUid: string,
  settings: {
    displayName?: string;
    defaultMaxInterestRate?: number;
    defaultSessionTimeoutMinutes?: number;
  }
): Promise<void> {
  const current = await fetchLenderSystemConfig();
  if (!current || current.uid !== lenderUid) {
    throw new Error('มีเพียงผู้ให้กู้หลักของระบบเท่านั้นที่สามารถแก้ไขการตั้งค่าระบบได้');
  }
  const updated: LenderSystemConfig = {
    ...current,
    ...(settings.displayName !== undefined
      ? { displayName: settings.displayName.trim().slice(0, 150) || current.displayName }
      : {}),
    ...(settings.defaultMaxInterestRate !== undefined
      ? {
          defaultMaxInterestRate: Math.max(
            0,
            Math.min(15, round2(settings.defaultMaxInterestRate))
          ),
        }
      : {}),
    ...(settings.defaultSessionTimeoutMinutes !== undefined
      ? {
          defaultSessionTimeoutMinutes: Math.max(
            5,
            Math.min(120, Math.floor(settings.defaultSessionTimeoutMinutes))
          ),
        }
      : {}),
  };
  if (rtdb) {
    await rtdbSet(ref(rtdb, 'system/lenderConfig'), stripUndefined(updated));
  }
  await runFirestoreMirror(async () => {
    await setDoc(doc(db, 'system', 'lenderConfig'), stripUndefined(updated), { merge: true });
  });
}

function normalizePaymentChannels(raw: unknown): LenderPaymentChannel[] {
  if (!raw) return [];
  const items: unknown[] = Array.isArray(raw)
    ? raw
    : typeof raw === 'object'
      ? Object.values(raw as Record<string, unknown>)
      : [];
  return items
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item, idx) => ({
      id: String(item.id || `ch_${idx + 1}`).slice(0, 64),
      bankName: String(item.bankName || '').trim().slice(0, 120),
      accountName: String(item.accountName || '').trim().slice(0, 150),
      accountNumber: String(item.accountNumber || '').trim().slice(0, 60),
      ...(typeof item.qrCodeDataUrl === 'string' && item.qrCodeDataUrl.startsWith('data:image/')
        ? { qrCodeDataUrl: item.qrCodeDataUrl }
        : {}),
      ...(typeof item.note === 'string' && item.note.trim()
        ? { note: item.note.trim().slice(0, 200) }
        : {}),
      isDefault: Boolean(item.isDefault),
      ...(typeof item.updatedAt === 'string' ? { updatedAt: item.updatedAt } : {}),
    }))
    .filter((c) => Boolean(c.bankName || c.accountNumber || c.qrCodeDataUrl));
}

export function subscribePaymentChannels(
  onUpdate: (channels: LenderPaymentChannel[]) => void
): () => void {
  if (!rtdb) {
    onUpdate([]);
    return () => {};
  }
  return onValue(
    ref(rtdb, 'system/lenderConfig/paymentChannels'),
    (snap) => {
      if (!snap.exists()) {
        onUpdate([]);
        return;
      }
      onUpdate(normalizePaymentChannels(snap.val()));
    },
    () => {
      onUpdate([]);
    }
  );
}

export async function saveLenderPaymentChannels(
  lenderUid: string,
  channels: LenderPaymentChannel[]
): Promise<LenderPaymentChannel[]> {
  const current = await fetchLenderSystemConfig();
  if (!current || current.uid !== lenderUid) {
    throw new Error('มีเพียงผู้ให้กู้หลักของระบบเท่านั้นที่สามารถจัดการช่องทางการชำระเงินได้');
  }

  const nowIso = new Date().toISOString();
  const sanitized = normalizePaymentChannels(channels).map((ch, idx, arr) => ({
    ...ch,
    id: ch.id || `ch_${generateRandomToken(10)}`,
    isDefault: arr.some((c) => c.isDefault) ? Boolean(ch.isDefault) : idx === 0,
    updatedAt: nowIso,
  }));

  const updated: LenderSystemConfig = stripUndefined({
    ...current,
    paymentChannels: sanitized,
  });

  if (rtdb) {
    await rtdbSet(ref(rtdb, 'system/lenderConfig'), updated);
  }
  await runFirestoreMirror(async () => {
    await setDoc(doc(db, 'system', 'lenderConfig'), updated, { merge: true });
  });

  return sanitized;
}

export async function setContractAdditionalLoanPermission(params: {
  contract: LoanContract;
  lenderUid: string;
  lenderName: string;
  allow: boolean;
}): Promise<void> {
  if (params.contract.lenderId !== params.lenderUid) {
    throw new Error('เฉพาะผู้ให้กู้เจ้าของสัญญาเท่านั้นที่สามารถตั้งค่าสิทธิ์ยื่นคำขอกู้เพิ่มได้');
  }
  const nowIso = new Date().toISOString();
  const logId = generateRandomToken(16);

  if (rtdb) {
    const updates: Record<string, unknown> = {
      [`สัญญา/${params.contract.id}/info/allowAdditionalLoanRequest`]: params.allow,
      [`สัญญา/${params.contract.id}/info/updatedAt`]: nowIso,
      [`สัญญา/${params.contract.id}/auditLogs/${logId}`]: {
        id: logId,
        contractId: params.contract.id,
        actorUid: params.lenderUid,
        actorRole: 'lender',
        actorName: params.lenderName.slice(0, 120),
        action: params.allow ? 'ALLOW_ADDITIONAL_LOAN_REQUEST' : 'REVOKE_ADDITIONAL_LOAN_REQUEST',
        details: params.allow
          ? `ผู้ให้กู้อนุญาตให้ผู้กู้ยื่นคำขอกู้เพิ่มจากสัญญา ${params.contract.contractNumber} ได้`
          : `ผู้ให้กู้ปิด/ซ่อนปุ่มยื่นคำขอกู้เพิ่มสำหรับสัญญา ${params.contract.contractNumber}`,
        timestamp: nowIso,
      },
    };
    if (params.allow) {
      updates[`สัญญา/${params.contract.id}/info/additionalLoanAllowedAt`] = nowIso;
    }
    if (params.allow && params.contract.borrowerId) {
      const notifId = generateRandomToken(18);
      updates[`การแจ้งเตือน/${params.contract.borrowerId}/${notifId}`] = stripUndefined({
        id: notifId,
        recipientUid: params.contract.borrowerId,
        type: 'contract_updated' as AppNotificationType,
        title: '🎉 ผู้ให้กู้เปิดสิทธิ์ให้ยื่นคำขอกู้เพิ่มแล้ว',
        message: `ผู้ให้กู้อนุญาตให้ท่านสามารถกดปุ่ม "ยื่นคำขอกู้เงินใหม่" เพื่อขอกู้เพิ่มเติมได้แล้ว (อ้างอิงสัญญา ${params.contract.contractNumber})`,
        contractId: params.contract.id,
        isRead: false,
        createdAt: nowIso,
      });
    }
    await rtdbUpdate(ref(rtdb), updates);
  }

  await runFirestoreMirror(async () => {
    await updateDoc(doc(db, 'contracts', params.contract.id), {
      allowAdditionalLoanRequest: params.allow,
      ...(params.allow ? { additionalLoanAllowedAt: nowIso } : {}),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'contracts', params.contract.id, 'auditLogs', logId), {
      contractId: params.contract.id,
      actorUid: params.lenderUid,
      actorRole: 'lender',
      actorName: params.lenderName.slice(0, 120),
      action: params.allow ? 'ALLOW_ADDITIONAL_LOAN_REQUEST' : 'REVOKE_ADDITIONAL_LOAN_REQUEST',
      details: params.allow
        ? `อนุญาตให้ผู้กู้ยื่นคำขอกู้เพิ่มจากสัญญา ${params.contract.contractNumber}`
        : `ซ่อนปุ่มยื่นคำขอกู้เพิ่มสำหรับสัญญา ${params.contract.contractNumber}`,
      timestamp: serverTimestamp(),
    });
  });
}

export function subscribeAllBorrowers(
  lenderUid: string,
  onUpdate: (borrowers: BorrowerRegistryRecord[]) => void,
  onError?: (err: unknown) => void
): () => void {
  if (!rtdb) {
    onUpdate([]);
    return () => {};
  }
  const path = 'borrowers';
  return onValue(
    ref(rtdb, path),
    (snap) => {
      if (!snap.exists()) {
        onUpdate([]);
        return;
      }
      const raw = snap.val() as Record<string, BorrowerRegistryRecord>;
      const list = Object.entries(raw)
        .filter(([uid]) => uid !== lenderUid)
        .map(([uid, item]) => ({
          ...item,
          uid: item?.uid || uid,
          borrowerCode: item?.borrowerCode || generateBorrowerCode(uid),
          accountStatus: item?.accountStatus || 'pending_kyc',
        }))
        .sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')));
      onUpdate(list);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export async function updateBorrowerAccountByLender(
  lenderUid: string,
  borrowerUid: string,
  updates: {
    accountStatus: BorrowerAccountStatus;
    lenderNote?: string;
  }
): Promise<void> {
  const cfg = await fetchLenderSystemConfig();
  if (cfg && cfg.uid !== lenderUid) {
    throw new Error('เฉพาะผู้ให้กู้หลักเท่านั้นที่สามารถปรับสถานะบัญชีผู้กู้ได้');
  }
  const nowIso = new Date().toISOString();
  if (rtdb) {
    const patch: Record<string, unknown> = {
      [`borrowers/${borrowerUid}/accountStatus`]: updates.accountStatus,
      [`borrowers/${borrowerUid}/updatedAt`]: nowIso,
    };
    if (updates.lenderNote !== undefined) {
      patch[`borrowers/${borrowerUid}/lenderNote`] = updates.lenderNote.trim().slice(0, 500);
    }
    await rtdbUpdate(ref(rtdb), patch);
  }
  await runFirestoreMirror(async () => {
    await updateDoc(doc(db, 'borrowers', borrowerUid), {
      accountStatus: updates.accountStatus,
      ...(updates.lenderNote !== undefined
        ? { lenderNote: updates.lenderNote.trim().slice(0, 500) }
        : {}),
      updatedAt: nowIso,
    });
  });
}

export async function closeLoanContractEarly(params: {
  contract: LoanContract;
  installments: LoanInstallment[];
  payments: LoanPayment[];
  lenderUid: string;
  lenderName: string;
  payoffDate: string;
  paymentMethod: 'bank_transfer' | 'promptpay' | 'cash' | 'other';
  referenceNo?: string;
  note?: string;
  closureType: 'early_settlement' | 'scheduled_completion';
}): Promise<{
  receiptNumber: string;
  settledTotal: number;
  accruedInterest: number;
  interestSaved: number;
}> {
  if (params.lenderUid !== params.contract.lenderId) {
    throw new Error('เฉพาะผู้ให้กู้เจ้าของสัญญาเท่านั้นที่สามารถปิดบัญชีสัญญาได้');
  }
  if (params.contract.status !== 'active') {
    throw new Error('สามารถปิดบัญชีได้เฉพาะสัญญาที่มีสถานะกำลังดำเนินการ (Active) เท่านั้น');
  }

  const payoff = calculateEarlyPayoff({
    contract: params.contract,
    installments: params.installments,
    payoffDate: params.payoffDate,
  });

  const nowIso = new Date().toISOString();
  const ym = nowIso.slice(0, 7).replace('-', '');
  const paymentId = generateRandomToken(18);
  const receiptNumber = `CLS-${ym}-${paymentId.slice(0, 6).toUpperCase()}`;
  const logId = generateRandomToken(16);

  const settledTotal = payoff.earlyPayoffTotal;
  const remainingPrincipal = payoff.remainingPrincipal;
  const accruedInterest = payoff.accruedInterest;
  const collectionFee = payoff.collectionFee;

  const newPaidPrincipal = round2((params.contract.verifiedPaidPrincipal || 0) + remainingPrincipal);
  const newPaidInterest = round2((params.contract.verifiedPaidInterest || 0) + accruedInterest);
  const newPaidTotal = round2((params.contract.verifiedPaidTotal || 0) + settledTotal);

  const unpaidInsts = params.installments
    .filter((i) => i.status !== 'paid')
    .sort((a, b) => a.installmentNumber - b.installmentNumber);

  const anchorInst = unpaidInsts[0] || params.installments[params.installments.length - 1];
  const settlementPayment: LoanPayment = stripUndefined({
    id: paymentId,
    contractId: params.contract.id,
    installmentId: anchorInst?.id || 'settlement',
    installmentNumber: anchorInst?.installmentNumber || params.installments.length || 1,
    submittedByUid: params.lenderUid,
    lenderId: params.contract.lenderId,
    borrowerId: params.contract.borrowerId || params.lenderUid,
    amount: settledTotal > 0 ? settledTotal : 0.01,
    paymentDate: params.payoffDate,
    paymentMethod: params.paymentMethod,
    ...(params.referenceNo?.trim() ? { referenceNo: params.referenceNo.trim().slice(0, 100) } : {}),
    status: 'approved',
    reviewerNote:
      params.note?.trim() ||
      `ปิดบัญชีสัญญา (${params.closureType === 'early_settlement' ? 'ปิดก่อนกำหนดแบบลดต้นลดดอก' : 'ปิดบัญชีครบกำหนด'})`,
    receiptNumber,
    reviewedAt: nowIso.slice(0, 10),
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  if (rtdb) {
    const d = parseDateParts(params.contract.contractDate);
    const updates: Record<string, unknown> = {
      [`สัญญา/${params.contract.id}/payments/${paymentId}`]: settlementPayment,
      [`สัญญา/${params.contract.id}/info/verifiedPaidPrincipal`]: newPaidPrincipal,
      [`สัญญา/${params.contract.id}/info/verifiedPaidInterest`]: newPaidInterest,
      [`สัญญา/${params.contract.id}/info/verifiedPaidTotal`]: newPaidTotal,
      [`สัญญา/${params.contract.id}/info/status`]: 'completed',
      [`สัญญา/${params.contract.id}/info/closureType`]: params.closureType,
      [`สัญญา/${params.contract.id}/info/closedAt`]: params.payoffDate,
      [`สัญญา/${params.contract.id}/info/closedNote`]: settlementPayment.reviewerNote,
      [`สัญญา/${params.contract.id}/info/updatedAt`]: nowIso,
      [`สัญญาตามผู้ใช้/${params.lenderUid}/${params.contract.id}/status`]: 'completed',
      [`วันเดือนปี/${params.lenderUid}/${d.yearStr}/${d.monthStr}/${d.dayStr}/${params.contract.id}/status`]:
        'completed',
      [`สัญญา/${params.contract.id}/auditLogs/${logId}`]: {
        id: logId,
        contractId: params.contract.id,
        actorUid: params.lenderUid,
        actorRole: 'lender',
        actorName: params.lenderName,
        action: 'CLOSE_CONTRACT',
        details: `ปิดบัญชีสัญญา ${params.contract.contractNumber} ยอดปิดบัญชี ${settledTotal.toLocaleString('th-TH', { minimumFractionDigits: 2 })} บาท (เงินต้น ${remainingPrincipal.toLocaleString('th-TH', { minimumFractionDigits: 2 })} + ดอกเบี้ย ${accruedInterest.toLocaleString('th-TH', { minimumFractionDigits: 2 })}${collectionFee > 0 ? ` + ค่าติดตามทวงถาม ${collectionFee.toLocaleString('th-TH', { minimumFractionDigits: 2 })}` : ''}) เลขที่ใบเสร็จ ${receiptNumber}`,
        timestamp: nowIso,
      },
    };

    for (const inst of unpaidInsts) {
      updates[`สัญญา/${params.contract.id}/installments/${inst.id}/status`] = 'paid';
      updates[`สัญญา/${params.contract.id}/installments/${inst.id}/paidAmount`] = inst.totalDue;
      updates[`สัญญา/${params.contract.id}/installments/${inst.id}/updatedAt`] = nowIso;
    }

    if (params.contract.borrowerId) {
      updates[`สัญญาตามผู้ใช้/${params.contract.borrowerId}/${params.contract.id}/status`] =
        'completed';
      const notifId = generateRandomToken(18);
      updates[`การแจ้งเตือน/${params.contract.borrowerId}/${notifId}`] = stripUndefined({
        id: notifId,
        recipientUid: params.contract.borrowerId,
        type: 'contract_closed' as AppNotificationType,
        title: `ปิดบัญชีสัญญา ${params.contract.contractNumber} เรียบร้อยแล้ว`,
        message: `ผู้ให้กู้บันทึกการปิดบัญชีเรียบร้อย ยอดชำระปิดบัญชี ${settledTotal.toLocaleString('th-TH', { minimumFractionDigits: 2 })} บาท (ใบเสร็จ ${receiptNumber})`,
        contractId: params.contract.id,
        isRead: false,
        createdAt: nowIso,
      });
    }

    await rtdbUpdate(ref(rtdb), updates);
  }

  await runFirestoreMirror(async () => {
    const batch = writeBatch(db);
    batch.update(doc(db, 'contracts', params.contract.id), {
      verifiedPaidPrincipal: newPaidPrincipal,
      verifiedPaidInterest: newPaidInterest,
      verifiedPaidTotal: newPaidTotal,
      status: 'completed',
      closureType: params.closureType,
      closedAt: params.payoffDate,
      closedNote: settlementPayment.reviewerNote,
      updatedAt: serverTimestamp(),
    });
    for (const inst of unpaidInsts) {
      batch.update(doc(db, 'contracts', params.contract.id, 'installments', inst.id), {
        paidAmount: inst.totalDue,
        status: 'paid',
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'contracts', params.contract.id, 'auditLogs', logId), {
      contractId: params.contract.id,
      actorUid: params.lenderUid,
      actorRole: 'lender',
      actorName: params.lenderName,
      action: 'CLOSE_CONTRACT',
      details: `ปิดบัญชีสัญญา ${params.contract.contractNumber} (ใบเสร็จ ${receiptNumber})`,
      timestamp: serverTimestamp(),
    });
    await batch.commit();
  });

  return {
    receiptNumber,
    settledTotal,
    accruedInterest,
    interestSaved: payoff.interestSaved,
  };
}

export async function fetchGlobalAuditLogs(
  contracts: LoanContract[]
): Promise<Array<AuditLogEntry & { contractNumber?: string }>> {
  const activeRtdb = rtdb;
  if (!activeRtdb || contracts.length === 0) return [];
  const allLogs: Array<AuditLogEntry & { contractNumber?: string }> = [];
  const chunkSize = 25;

  for (let i = 0; i < contracts.length; i += chunkSize) {
    const chunk = contracts.slice(i, i + chunkSize);
    await Promise.all(
      chunk.map(async (c) => {
        try {
          const snap = await rtdbGet(ref(activeRtdb, `สัญญา/${c.id}/auditLogs`));
          if (snap.exists()) {
            const raw = snap.val() as Record<string, AuditLogEntry>;
            for (const [id, entry] of Object.entries(raw)) {
              if (entry) {
                allLogs.push({
                  ...entry,
                  id: entry.id || id,
                  contractId: entry.contractId || c.id,
                  contractNumber: c.contractNumber,
                });
              }
            }
          }
        } catch {
          // Ignore single contract log read failure
        }
      })
    );
  }

  return allLogs.sort((a, b) =>
    String(b.timestamp || '').localeCompare(String(a.timestamp || ''))
  );
}

// ---------------------------------------------------------------------------
// Lender Admin: Edit/Delete Borrower & Passcode-Protected Full System Wipe
// ---------------------------------------------------------------------------

export const DEFAULT_ADMIN_WIPE_CODE_SHA256 =
  '927ac43675f96f116be5ed0a1af8c88482be48bcd54144b09cb2727a15e294f7';
const ADMIN_WIPE_CODE_SHA256 = DEFAULT_ADMIN_WIPE_CODE_SHA256;

function isValidSha256Hex(val: unknown): val is string {
  return typeof val === 'string' && /^[a-f0-9]{64}$/i.test(val.trim());
}

/**
 * Ensures the primary lender's wipe passcode hash is stored in Firestore `users/{uid}`
 * and mirrored in RTDB `ข้อมูลบุคคล/{uid}/profile`.
 */
export async function ensureLenderWipeCodeInFirestore(
  lenderUid: string,
  profileHint?: Partial<UserPublicProfile> | null
): Promise<string | null> {
  if (!lenderUid) return null;
  const nowIso = new Date().toISOString();

  try {
    const userDocRef = doc(db, 'users', lenderUid);
    const fsSnap = await getDoc(userDocRef);
    const fsData = fsSnap.exists() ? (fsSnap.data() as Partial<UserPublicProfile>) : null;

    let rtdbProfile: Partial<UserPublicProfile> | null = profileHint || null;
    if (!rtdbProfile && rtdb) {
      try {
        const rSnap = await rtdbGet(ref(rtdb, `ข้อมูลบุคคล/${lenderUid}/profile`));
        if (rSnap.exists()) {
          rtdbProfile = rSnap.val() as Partial<UserPublicProfile>;
        }
      } catch {
        // Ignore RTDB read error
      }
    }

    const resolvedHash = (
      (isValidSha256Hex(fsData?.adminWipeCodeHash) && fsData?.adminWipeCodeHash) ||
      (isValidSha256Hex(rtdbProfile?.adminWipeCodeHash) && rtdbProfile?.adminWipeCodeHash) ||
      ADMIN_WIPE_CODE_SHA256
    ).toLowerCase();

    if (fsSnap.exists()) {
      if (!isValidSha256Hex(fsData?.adminWipeCodeHash)) {
        await updateDoc(userDocRef, {
          adminWipeCodeHash: resolvedHash,
          adminWipeCodeUpdatedAt: nowIso,
          updatedAt: serverTimestamp(),
        });
      }
    } else {
      const displayName =
        (rtdbProfile?.displayName || auth.currentUser?.displayName || 'ผู้ให้กู้หลัก').slice(0, 120);
      await setDoc(userDocRef, {
        uid: lenderUid,
        displayName,
        rolePreference: 'lender',
        pdpaAccepted: Boolean(rtdbProfile?.pdpaAccepted),
        ...(rtdbProfile?.pdpaCollectionAccepted !== undefined
          ? { pdpaCollectionAccepted: rtdbProfile.pdpaCollectionAccepted }
          : {}),
        ...(rtdbProfile?.pdpaDisclosureAccepted !== undefined
          ? { pdpaDisclosureAccepted: rtdbProfile.pdpaDisclosureAccepted }
          : {}),
        ...(rtdbProfile?.pdpaConsentVersion
          ? { pdpaConsentVersion: rtdbProfile.pdpaConsentVersion }
          : {}),
        ...(rtdbProfile?.pdpaAcceptedAt ? { pdpaAcceptedAt: rtdbProfile.pdpaAcceptedAt } : {}),
        sessionTimeoutMinutes: Math.max(
          5,
          Math.min(120, Number(rtdbProfile?.sessionTimeoutMinutes) || 30)
        ),
        adminWipeCodeHash: resolvedHash,
        adminWipeCodeUpdatedAt: nowIso,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (rtdb && !isValidSha256Hex(rtdbProfile?.adminWipeCodeHash)) {
      try {
        await rtdbUpdate(ref(rtdb, `ข้อมูลบุคคล/${lenderUid}/profile`), {
          adminWipeCodeHash: resolvedHash,
          adminWipeCodeUpdatedAt: nowIso,
        });
      } catch {
        // Non-fatal RTDB profile sync
      }
    }

    return resolvedHash;
  } catch (err) {
    console.warn('Unable to sync adminWipeCodeHash to Firestore users:', err);
    return null;
  }
}

export async function saveAdminWipeCodeInUsers(
  lenderUid: string,
  newPasscode: string
): Promise<{ hash: string; updatedAt: string }> {
  const cleanCode = (newPasscode || '').trim();
  if (cleanCode.length < 4) {
    throw new Error('รหัสยืนยันการล้างข้อมูลต้องมีความยาวอย่างน้อย 4 ตัวอักษร');
  }
  const cfg = await fetchLenderSystemConfig();
  if (cfg && cfg.uid !== lenderUid) {
    throw new Error('เฉพาะผู้ให้กู้หลักเท่านั้นที่สามารถตั้งค่ารหัสล้างข้อมูลได้');
  }

  const hash = (await sha256Hex(cleanCode)).toLowerCase();
  const updatedAt = new Date().toISOString();

  if (rtdb) {
    await rtdbUpdate(ref(rtdb, `ข้อมูลบุคคล/${lenderUid}/profile`), {
      adminWipeCodeHash: hash,
      adminWipeCodeUpdatedAt: updatedAt,
      updatedAt,
    });
  }

  // Ensure Firestore system/lenderConfig is present before updating Firestore users/{uid}
  if (cfg) {
    await runFirestoreMirror(async () => {
      await setDoc(doc(db, 'system', 'lenderConfig'), stripUndefined(cfg), { merge: true });
    });
  }

  const userDocRef = doc(db, 'users', lenderUid);
  const fsSnap = await getDoc(userDocRef);
  if (fsSnap.exists()) {
    await updateDoc(userDocRef, {
      adminWipeCodeHash: hash,
      adminWipeCodeUpdatedAt: updatedAt,
      updatedAt: serverTimestamp(),
    });
  } else {
    let rtdbProfile: Partial<UserPublicProfile> | null = null;
    if (rtdb) {
      const rSnap = await rtdbGet(ref(rtdb, `ข้อมูลบุคคล/${lenderUid}/profile`)).catch(() => null);
      if (rSnap?.exists()) rtdbProfile = rSnap.val() as Partial<UserPublicProfile>;
    }
    await setDoc(userDocRef, {
      uid: lenderUid,
      displayName: (rtdbProfile?.displayName || auth.currentUser?.displayName || 'ผู้ให้กู้หลัก').slice(
        0,
        120
      ),
      rolePreference: 'lender',
      pdpaAccepted: Boolean(rtdbProfile?.pdpaAccepted),
      sessionTimeoutMinutes: Math.max(
        5,
        Math.min(120, Number(rtdbProfile?.sessionTimeoutMinutes) || 30)
      ),
      adminWipeCodeHash: hash,
      adminWipeCodeUpdatedAt: updatedAt,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  return { hash, updatedAt };
}

export async function updateBorrowerByLender(
  lenderUid: string,
  params: {
    borrowerUid?: string;
    nationalIdHash?: string;
    fullName: string;
    phone: string;
    email?: string;
    registeredAddress?: string;
    currentAddress?: string;
    occupation?: string;
    monthlyIncome?: number;
    accountStatus: BorrowerAccountStatus;
    lenderNote?: string;
    existingNationalIdMasked?: string;
  }
): Promise<void> {
  const cfg = await fetchLenderSystemConfig();
  if (cfg && cfg.uid !== lenderUid) {
    throw new Error('เฉพาะผู้ให้กู้หลักเท่านั้นที่สามารถแก้ไขข้อมูลผู้กู้ได้');
  }

  const nowIso = new Date().toISOString();
  const cleanName = params.fullName.trim().slice(0, 150);
  const cleanPhone = params.phone.trim().slice(0, 20);
  const cleanEmail = (params.email || '').trim().slice(0, 150);
  const cleanRegAddr = (params.registeredAddress || '').trim().slice(0, 500);
  const cleanCurAddr = (params.currentAddress || '').trim().slice(0, 500);
  const cleanOccupation = (params.occupation || '').trim().slice(0, 120);
  const cleanNote = (params.lenderNote || '').trim().slice(0, 500);

  if (!cleanName) {
    throw new Error('กรุณาระบุชื่อ-นามสกุลผู้กู้');
  }

  if (rtdb) {
    const updates: Record<string, unknown> = {};

    if (params.borrowerUid) {
      const brwSnap = await rtdbGet(ref(rtdb, `borrowers/${params.borrowerUid}`));
      const prev = brwSnap.exists() ? (brwSnap.val() as Partial<BorrowerRegistryRecord>) : {};
      const nextRecord: BorrowerRegistryRecord = stripUndefined({
        uid: params.borrowerUid,
        borrowerCode: prev.borrowerCode || generateBorrowerCode(params.borrowerUid),
        fullName: cleanName,
        phone: cleanPhone || prev.phone || '-',
        email: cleanEmail || prev.email || '',
        nationalIdMasked: prev.nationalIdMasked || params.existingNationalIdMasked || '',
        nationalIdHash: prev.nationalIdHash || params.nationalIdHash || '',
        registeredAddress: cleanRegAddr,
        currentAddress: cleanCurAddr,
        occupation: cleanOccupation || undefined,
        monthlyIncome:
          params.monthlyIncome !== undefined && Number.isFinite(params.monthlyIncome)
            ? Math.max(0, round2(params.monthlyIncome))
            : undefined,
        accountStatus: params.accountStatus,
        lenderNote: cleanNote,
        createdAt: prev.createdAt || nowIso,
        updatedAt: nowIso,
      });
      updates[`borrowers/${params.borrowerUid}`] = nextRecord;
    }

    // Update matching directory entries under ข้อมูลบุคคล/{lenderUid}/directory
    let matchedDirectory = false;
    const dirSnap = await rtdbGet(ref(rtdb, `ข้อมูลบุคคล/${lenderUid}/directory`));
    if (dirSnap.exists()) {
      const rawDir = dirSnap.val() as Record<string, PersonDirectoryEntry>;
      for (const [entryId, entry] of Object.entries(rawDir)) {
        if (!entry || entry.roleTag !== 'borrower') continue;
        const matched =
          (params.borrowerUid && entry.uid === params.borrowerUid && entry.uid !== lenderUid) ||
          (params.nationalIdHash && entry.nationalIdHash === params.nationalIdHash) ||
          (cleanEmail &&
            (entry.email || '').trim().toLowerCase() === cleanEmail.toLowerCase()) ||
          (entry.fullName.trim().toLowerCase() === cleanName.toLowerCase() &&
            entry.phone.replace(/\D/g, '') === cleanPhone.replace(/\D/g, ''));
        if (matched) {
          matchedDirectory = true;
          updates[`ข้อมูลบุคคล/${lenderUid}/directory/${entryId}`] = stripUndefined({
            ...entry,
            ...(params.borrowerUid ? { uid: params.borrowerUid } : {}),
            fullName: cleanName,
            phone: cleanPhone,
            email: cleanEmail,
            registeredAddress: cleanRegAddr,
            currentAddress: cleanCurAddr,
            ...(cleanOccupation ? { occupation: cleanOccupation } : {}),
            ...(params.monthlyIncome !== undefined && Number.isFinite(params.monthlyIncome)
              ? { monthlyIncome: Math.max(0, round2(params.monthlyIncome)) }
              : {}),
            updatedAt: nowIso,
          });
        }
      }
    }

    if (!matchedDirectory && !params.borrowerUid) {
      const fallbackId = params.nationalIdHash
        ? `borrower_${params.nationalIdHash.slice(0, 16)}`
        : `borrower_${generateRandomToken(10)}`;
      updates[`ข้อมูลบุคคล/${lenderUid}/directory/${fallbackId}`] = stripUndefined({
        id: fallbackId,
        uid: '',
        roleTag: 'borrower',
        fullName: cleanName,
        nationalIdMasked: params.existingNationalIdMasked || '',
        nationalIdHash: params.nationalIdHash || '',
        registeredAddress: cleanRegAddr,
        currentAddress: cleanCurAddr,
        phone: cleanPhone,
        email: cleanEmail,
        ...(cleanOccupation ? { occupation: cleanOccupation } : {}),
        ...(params.monthlyIncome !== undefined && Number.isFinite(params.monthlyIncome)
          ? { monthlyIncome: Math.max(0, round2(params.monthlyIncome)) }
          : {}),
        updatedAt: nowIso,
      });
    }

    if (Object.keys(updates).length > 0) {
      await rtdbUpdate(ref(rtdb), updates);
    }
  }

  if (params.borrowerUid) {
    await runFirestoreMirror(async () => {
      await setDoc(
        doc(db, 'borrowers', params.borrowerUid!),
        stripUndefined({
          uid: params.borrowerUid,
          borrowerCode: generateBorrowerCode(params.borrowerUid!),
          fullName: cleanName,
          phone: cleanPhone || '-',
          email: cleanEmail || '',
          nationalIdMasked: params.existingNationalIdMasked || '',
          nationalIdHash: params.nationalIdHash || '',
          registeredAddress: cleanRegAddr,
          currentAddress: cleanCurAddr,
          occupation: cleanOccupation || undefined,
          monthlyIncome:
            params.monthlyIncome !== undefined && Number.isFinite(params.monthlyIncome)
              ? Math.max(0, round2(params.monthlyIncome))
              : undefined,
          accountStatus: params.accountStatus,
          lenderNote: cleanNote,
          updatedAt: nowIso,
        }),
        { merge: true }
      );
    });
  }
}

async function deleteFirestoreContractWithSubcollections(contractId: string): Promise<void> {
  const subcollections = [
    'installments',
    'signatures',
    'payments',
    'amendments',
    'auditLogs',
    'overdueAlerts',
  ];
  for (const sub of subcollections) {
    try {
      const snap = await getDocs(collection(db, 'contracts', contractId, sub));
      if (!snap.empty) {
        const batch = writeBatch(db);
        snap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    } catch {
      // Ignore empty/inaccessible subcollection
    }
  }
  await deleteDoc(doc(db, 'contracts', contractId));
}

async function rtdbPathExists(path: string): Promise<boolean> {
  if (!rtdb) return false;
  try {
    const snap = await rtdbGet(ref(rtdb, path));
    return snap.exists();
  } catch {
    return false;
  }
}

async function applySafeRtdbDeletions(
  updates: Record<string, null>,
  criticalPrefixes: string[]
): Promise<void> {
  if (!rtdb) return;
  const entries = Object.entries(updates);
  if (entries.length === 0) return;

  try {
    await rtdbUpdate(ref(rtdb), updates);
    return;
  } catch (batchErr) {
    let firstCriticalError: { path: string; err: unknown } | null = null;
    for (const [path] of entries) {
      try {
        await rtdbSet(ref(rtdb, path), null);
      } catch (singleErr) {
        const isCritical = criticalPrefixes.some(
          (prefix) => path === prefix || path.startsWith(`${prefix}/`)
        );
        if (isCritical && !firstCriticalError) {
          firstCriticalError = { path, err: singleErr };
        } else {
          console.warn(`RTDB cleanup skipped for path ${path}:`, singleErr);
        }
      }
    }
    if (firstCriticalError) {
      handleFirestoreError(
        firstCriticalError.err,
        OperationType.DELETE,
        firstCriticalError.path
      );
    }
    if (entries.length > 0 && !firstCriticalError) {
      return;
    }
    throw batchErr;
  }
}

export async function deleteBorrowerByLender(
  lenderUid: string,
  params: {
    borrowerUid?: string;
    nationalIdHash?: string;
    contracts?: LoanContract[];
    deleteAssociatedContracts?: boolean;
  }
): Promise<{ deletedContracts: number }> {
  const cfg = await fetchLenderSystemConfig();
  if (cfg && cfg.uid !== lenderUid) {
    throw new Error('เฉพาะผู้ให้กู้หลักเท่านั้นที่สามารถลบข้อมูลผู้กู้ได้');
  }

  const targetContracts = (params.deleteAssociatedContracts && params.contracts) || [];
  let deletedContracts = 0;

  if (rtdb) {
    const updates: Record<string, null> = {};

    if (params.borrowerUid && (await rtdbPathExists(`borrowers/${params.borrowerUid}`))) {
      updates[`borrowers/${params.borrowerUid}`] = null;
    }

    const dirSnap = await rtdbGet(ref(rtdb, `ข้อมูลบุคคล/${lenderUid}/directory`));
    if (dirSnap.exists()) {
      const rawDir = dirSnap.val() as Record<string, PersonDirectoryEntry>;
      for (const [entryId, entry] of Object.entries(rawDir)) {
        if (!entry || entry.roleTag !== 'borrower') continue;
        const matched =
          (params.borrowerUid && entry.uid === params.borrowerUid) ||
          (params.nationalIdHash && entry.nationalIdHash === params.nationalIdHash);
        if (matched) {
          updates[`ข้อมูลบุคคล/${lenderUid}/directory/${entryId}`] = null;
        }
      }
    }

    for (const c of targetContracts) {
      if (c.lenderId !== lenderUid) continue;
      const d = parseDateParts(c.contractDate);

      if (c.status !== 'draft' && (await rtdbPathExists(`สัญญา/${c.id}`))) {
        updates[`สัญญา/${c.id}`] = null;
      }
      if (await rtdbPathExists(`แบบร่าง/${lenderUid}/${c.id}`)) {
        updates[`แบบร่าง/${lenderUid}/${c.id}`] = null;
      }
      if (await rtdbPathExists(`สัญญาตามผู้ใช้/${lenderUid}/${c.id}`)) {
        updates[`สัญญาตามผู้ใช้/${lenderUid}/${c.id}`] = null;
      }
      if (
        await rtdbPathExists(
          `วันเดือนปี/${lenderUid}/${d.yearStr}/${d.monthStr}/${d.dayStr}/${c.id}`
        )
      ) {
        updates[`วันเดือนปี/${lenderUid}/${d.yearStr}/${d.monthStr}/${d.dayStr}/${c.id}`] = null;
      }
      if (c.borrowerId && (await rtdbPathExists(`สัญญาตามผู้ใช้/${c.borrowerId}/${c.id}`))) {
        updates[`สัญญาตามผู้ใช้/${c.borrowerId}/${c.id}`] = null;
      }
      if (c.activeInviteId && (await rtdbPathExists(`invites/${c.activeInviteId}`))) {
        updates[`invites/${c.activeInviteId}`] = null;
      }
      deletedContracts += 1;
    }

    await applySafeRtdbDeletions(updates, ['borrowers', 'สัญญา', 'แบบร่าง', 'ข้อมูลบุคคล']);
  }

  await runFirestoreMirror(async () => {
    if (params.borrowerUid) {
      await deleteDoc(doc(db, 'borrowers', params.borrowerUid));
    }
    for (const c of targetContracts) {
      if (c.lenderId !== lenderUid) continue;
      await deleteFirestoreContractWithSubcollections(c.id);
      await deleteDoc(doc(db, 'users', lenderUid, 'contractRecords', c.id));
      if (c.borrowerId) {
        await deleteDoc(doc(db, 'users', borrowerIdOrEmpty(c.borrowerId), 'contractRecords', c.id));
      }
      if (c.activeInviteId) {
        await deleteDoc(doc(db, 'invites', c.activeInviteId));
      }
    }
  });

  return { deletedContracts };
}

function borrowerIdOrEmpty(id: string): string {
  return id.trim();
}

export async function verifyAdminWipeCode(
  code: string,
  lenderUid?: string
): Promise<boolean> {
  const cleanCode = (code || '').trim();
  if (!cleanCode) return false;

  const targetUid = lenderUid || auth.currentUser?.uid || '';

  try {
    const token = await getAuthIdToken();
    const resp = await fetch('/api/admin/verify-wipe-code', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ code: cleanCode }),
    });
    if (resp.status === 401 || resp.status === 403) {
      let body: { reason?: string; error?: string } | null = null;
      try {
        body = (await resp.json()) as { reason?: string; error?: string };
      } catch {
        body = null;
      }
      if (body?.reason === 'not_lender') {
        throw new Error(body.error || 'เฉพาะผู้ให้กู้หลักเท่านั้นที่มีสิทธิ์ล้างข้อมูลระบบ');
      }
      if (body?.reason === 'invalid_code') {
        return false;
      }
      // For uncategorized 401/403 (e.g. proxy mismatch), still fall through to Firestore users hash check below
    }
    if (resp.ok) {
      const json = (await resp.json()) as { authorized?: boolean };
      return Boolean(json.authorized);
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('เฉพาะผู้ให้กู้หลัก')) {
      throw err;
    }
    // Fallback to Firestore users / RTDB profile / SHA-256 verification when API unreachable
  }

  const submittedHash = (await sha256Hex(cleanCode)).toLowerCase();
  if (targetUid) {
    try {
      const fsSnap = await getDoc(doc(db, 'users', targetUid));
      if (fsSnap.exists()) {
        const fsHash = (fsSnap.data() as Partial<UserPublicProfile>)?.adminWipeCodeHash;
        if (isValidSha256Hex(fsHash)) {
          return submittedHash === fsHash.trim().toLowerCase();
        }
      }
    } catch {
      // Try RTDB next
    }
    if (rtdb) {
      try {
        const rSnap = await rtdbGet(ref(rtdb, `ข้อมูลบุคคล/${targetUid}/profile/adminWipeCodeHash`));
        if (rSnap.exists() && isValidSha256Hex(rSnap.val())) {
          return submittedHash === String(rSnap.val()).trim().toLowerCase();
        }
      } catch {
        // Fallback to default hash
      }
    }
  }

  return submittedHash === ADMIN_WIPE_CODE_SHA256;
}

export async function clearAllSystemDataByLender(params: {
  lenderUid: string;
  confirmationCode: string;
  contracts: LoanContract[];
}): Promise<{
  deletedContracts: number;
  deletedBorrowers: number;
  deletedInvites: number;
}> {
  const cfg = await fetchLenderSystemConfig();
  if (cfg && cfg.uid !== params.lenderUid) {
    throw new Error('เฉพาะผู้ให้กู้หลักเท่านั้นที่มีสิทธิ์ล้างข้อมูลทั้งหมด');
  }

  const verified = await verifyAdminWipeCode(params.confirmationCode, params.lenderUid);
  if (!verified) {
    throw new Error('รหัสยืนยันการล้างข้อมูลไม่ถูกต้อง');
  }

  let deletedContracts = 0;
  let deletedBorrowers = 0;
  let deletedInvites = 0;
  const contractIdsToDelete = new Set<string>(
    params.contracts.filter((c) => c.lenderId === params.lenderUid).map((c) => c.id)
  );
  const draftIdsToDelete = new Set<string>(
    params.contracts
      .filter((c) => c.lenderId === params.lenderUid && c.status === 'draft')
      .map((c) => c.id)
  );
  const borrowerUidsToDelete = new Set<string>(
    params.contracts
      .filter((c) => c.lenderId === params.lenderUid && c.borrowerId)
      .map((c) => c.borrowerId)
  );
  const inviteIdsToDelete = new Set<string>();

  if (rtdb) {
    const updates: Record<string, null> = {};

    // 1. User contract records & drafts & date index & notifications & directory (never touch profile/privatePii or system/lenderConfig)
    const [userContractsSnap, draftsSnap, dateSnap, notifSnap, dirSnap] = await Promise.all([
      rtdbGet(ref(rtdb, `สัญญาตามผู้ใช้/${params.lenderUid}`)),
      rtdbGet(ref(rtdb, `แบบร่าง/${params.lenderUid}`)),
      rtdbGet(ref(rtdb, `วันเดือนปี/${params.lenderUid}`)),
      rtdbGet(ref(rtdb, `การแจ้งเตือน/${params.lenderUid}`)),
      rtdbGet(ref(rtdb, `ข้อมูลบุคคล/${params.lenderUid}/directory`)),
    ]);

    if (userContractsSnap.exists()) {
      const raw = userContractsSnap.val() as Record<string, { isDraft?: boolean }>;
      for (const [cid, rec] of Object.entries(raw)) {
        contractIdsToDelete.add(cid);
        if (rec?.isDraft) {
          draftIdsToDelete.add(cid);
        }
        updates[`สัญญาตามผู้ใช้/${params.lenderUid}/${cid}`] = null;
      }
    }

    if (draftsSnap.exists()) {
      const rawDrafts = draftsSnap.val() as Record<string, unknown>;
      for (const draftId of Object.keys(rawDrafts)) {
        draftIdsToDelete.add(draftId);
        contractIdsToDelete.add(draftId);
        updates[`แบบร่าง/${params.lenderUid}/${draftId}`] = null;
      }
    }

    if (dateSnap.exists()) {
      updates[`วันเดือนปี/${params.lenderUid}`] = null;
    }
    if (notifSnap.exists()) {
      updates[`การแจ้งเตือน/${params.lenderUid}`] = null;
    }

    // Preserve self_owner and self_account in directory if present, delete all other directory entries
    if (dirSnap.exists()) {
      const rawDir = dirSnap.val() as Record<string, PersonDirectoryEntry>;
      for (const entryId of Object.keys(rawDir)) {
        if (entryId !== 'self_owner' && entryId !== 'self_account') {
          updates[`ข้อมูลบุคคล/${params.lenderUid}/directory/${entryId}`] = null;
        }
      }
    }

    // 2. Discover borrower links from RTDB สัญญา/{cid}/info BEFORE deleting contracts
    for (const cid of contractIdsToDelete) {
      try {
        const infoSnap = await rtdbGet(ref(rtdb, `สัญญา/${cid}/info`));
        if (infoSnap.exists()) {
          const info = infoSnap.val() as Partial<LoanContract>;
          if (info.borrowerId) {
            borrowerUidsToDelete.add(info.borrowerId);
            if (await rtdbPathExists(`สัญญาตามผู้ใช้/${info.borrowerId}/${cid}`)) {
              updates[`สัญญาตามผู้ใช้/${info.borrowerId}/${cid}`] = null;
            }
          }
          if (info.activeInviteId && (await rtdbPathExists(`invites/${info.activeInviteId}`))) {
            inviteIdsToDelete.add(info.activeInviteId);
            updates[`invites/${info.activeInviteId}`] = null;
          }
        }
      } catch {
        // Ignore single read warning
      }
    }

    for (const c of params.contracts) {
      if (c.lenderId !== params.lenderUid) continue;
      if (c.borrowerId && (await rtdbPathExists(`สัญญาตามผู้ใช้/${c.borrowerId}/${c.id}`))) {
        updates[`สัญญาตามผู้ใช้/${c.borrowerId}/${c.id}`] = null;
      }
    }

    for (const cid of contractIdsToDelete) {
      if (await rtdbPathExists(`สัญญา/${cid}`)) {
        updates[`สัญญา/${cid}`] = null;
        deletedContracts += 1;
      } else if (draftIdsToDelete.has(cid)) {
        deletedContracts += 1;
      }
    }

    // 3. Borrowers registry (delete per child UID for maximum rules compatibility)
    try {
      const borrowersSnap = await rtdbGet(ref(rtdb, 'borrowers'));
      if (borrowersSnap.exists()) {
        const rawBorrowers = borrowersSnap.val() as Record<string, BorrowerRegistryRecord>;
        for (const buid of Object.keys(rawBorrowers)) {
          borrowerUidsToDelete.add(buid);
          updates[`borrowers/${buid}`] = null;
          deletedBorrowers += 1;
        }
      }
    } catch {
      // If root borrowers read is restricted, fall back to contracts' borrowerIds
      for (const c of params.contracts) {
        if (c.borrowerId && (await rtdbPathExists(`borrowers/${c.borrowerId}`))) {
          borrowerUidsToDelete.add(c.borrowerId);
          updates[`borrowers/${c.borrowerId}`] = null;
          deletedBorrowers += 1;
        }
      }
    }

    // 4. Invites owned by lender (only delete existing invite IDs)
    try {
      const invitesSnap = await rtdbGet(ref(rtdb, 'invites'));
      if (invitesSnap.exists()) {
        const rawInvites = invitesSnap.val() as Record<string, LoanInvite>;
        for (const [invId, inv] of Object.entries(rawInvites)) {
          if (inv && inv.lenderId === params.lenderUid) {
            inviteIdsToDelete.add(invId);
            updates[`invites/${invId}`] = null;
            deletedInvites += 1;
          }
        }
      }
    } catch {
      for (const c of params.contracts) {
        if (c.activeInviteId && (await rtdbPathExists(`invites/${c.activeInviteId}`))) {
          inviteIdsToDelete.add(c.activeInviteId);
          updates[`invites/${c.activeInviteId}`] = null;
          deletedInvites += 1;
        }
      }
    }

    // 5. Loan requests (delete per child request ID & collect borrower UIDs)
    try {
      const reqSnap = await rtdbGet(ref(rtdb, 'คำขอกู้'));
      if (reqSnap.exists()) {
        const rawReqs = reqSnap.val() as Record<string, { borrowerUid?: string }>;
        for (const [reqId, reqItem] of Object.entries(rawReqs)) {
          if (reqItem?.borrowerUid) borrowerUidsToDelete.add(reqItem.borrowerUid);
          updates[`คำขอกู้/${reqId}`] = null;
        }
      }
    } catch {
      // Ignore if unreadable
    }

    // 6. Clean PDPA requests & best-effort direct borrower notifications cleanup
    for (const buid of borrowerUidsToDelete) {
      if (await rtdbPathExists(`pdpaRequests/${buid}`)) {
        updates[`pdpaRequests/${buid}`] = null;
      }
    }
    if (await rtdbPathExists(`pdpaRequests/${params.lenderUid}`)) {
      updates[`pdpaRequests/${params.lenderUid}`] = null;
    }

    await applySafeRtdbDeletions(updates, ['สัญญา', 'แบบร่าง', 'borrowers']);

    // Explicitly ensure lender's notifications & date index are cleared
    try {
      await rtdbSet(ref(rtdb, `การแจ้งเตือน/${params.lenderUid}`), null);
    } catch {
      // Ignore if already empty
    }
    try {
      await rtdbSet(ref(rtdb, `วันเดือนปี/${params.lenderUid}`), null);
    } catch {
      // Ignore if already empty
    }

    // Record global wipe timestamp on system/lenderConfig so all borrower notifications/activities before this wipe are cleared & purged
    try {
      const cfgSnap = await rtdbGet(ref(rtdb, 'system/lenderConfig'));
      if (cfgSnap.exists()) {
        const existingCfg = cfgSnap.val() as LenderSystemConfig;
        await rtdbUpdate(ref(rtdb), {
          'system/lenderConfig': {
            ...existingCfg,
            lastSystemWipeAt: new Date().toISOString(),
          },
        });
      }
    } catch {
      // Non-blocking timestamp update
    }
  }

  await runFirestoreMirror(async () => {
    // Delete Firestore lender contracts & subcollections
    const fsContractsSnap = await getDocs(
      query(collection(db, 'contracts'), where('lenderId', '==', params.lenderUid))
    );
    for (const d of fsContractsSnap.docs) {
      contractIdsToDelete.add(d.id);
      const data = d.data() as Partial<LoanContract>;
      if (data.borrowerId) borrowerUidsToDelete.add(data.borrowerId);
    }
    for (const cid of contractIdsToDelete) {
      await deleteFirestoreContractWithSubcollections(cid);
      try {
        await deleteDoc(doc(db, 'users', params.lenderUid, 'contractRecords', cid));
      } catch {
        // Ignore if absent
      }
      for (const buid of borrowerUidsToDelete) {
        try {
          await deleteDoc(doc(db, 'users', buid, 'contractRecords', cid));
        } catch {
          // Ignore if absent
        }
      }
    }

    // Delete Firestore invites owned by lender
    const fsInvitesSnap = await getDocs(
      query(collection(db, 'invites'), where('lenderId', '==', params.lenderUid))
    );
    for (const d of fsInvitesSnap.docs) {
      await deleteDoc(d.ref);
    }

    // Delete Firestore borrowers
    const fsBorrowersSnap = await getDocs(collection(db, 'borrowers'));
    for (const d of fsBorrowersSnap.docs) {
      await deleteDoc(d.ref);
    }
  });

  return {
    deletedContracts,
    deletedBorrowers,
    deletedInvites,
  };
}

export async function updateContractFieldVisitCount(params: {
  contract: LoanContract;
  lenderUid: string;
  lenderName: string;
  nextCount: number;
}): Promise<number> {
  if (params.contract.lenderId !== params.lenderUid) {
    throw new Error('เฉพาะผู้ให้กู้เจ้าของสัญญาเท่านั้นที่สามารถบันทึกค่าลงพื้นที่ติดตามทวงถามได้');
  }
  const safeCount = Math.max(0, Math.min(100, Math.floor(params.nextCount)));
  const prevCount = Math.max(0, Math.floor(Number(params.contract.fieldVisitCount) || 0));
  if (safeCount === prevCount) return safeCount;

  const nowIso = new Date().toISOString();
  const logId = generateRandomToken(16);
  const feeTotal = round2(safeCount * FIELD_VISIT_COLLECTION_FEE);

  if (rtdb) {
    const updates: Record<string, unknown> = {
      [`สัญญา/${params.contract.id}/info/fieldVisitCount`]: safeCount,
      [`สัญญา/${params.contract.id}/info/fieldVisitUpdatedAt`]: nowIso,
      [`สัญญา/${params.contract.id}/info/updatedAt`]: nowIso,
      [`สัญญา/${params.contract.id}/auditLogs/${logId}`]: {
        id: logId,
        contractId: params.contract.id,
        actorUid: params.lenderUid,
        actorRole: 'lender',
        actorName: params.lenderName.slice(0, 120),
        action: 'UPDATE_FIELD_VISIT_FEE',
        details: `ปรับปรุงจำนวนครั้งลงพื้นที่ติดตามทวงถามสัญญา ${params.contract.contractNumber} จาก ${prevCount} เป็น ${safeCount} ครั้ง (ค่าลงพื้นที่รวม ${formatCurrencyTHB(feeTotal)} บาท)`,
        timestamp: nowIso,
      },
    };
    if (params.contract.borrowerId) {
      const notifId = generateRandomToken(18);
      updates[`การแจ้งเตือน/${params.contract.borrowerId}/${notifId}`] = stripUndefined({
        id: notifId,
        recipientUid: params.contract.borrowerId,
        type: 'contract_updated' as AppNotificationType,
        title: `บันทึกค่าลงพื้นที่ติดตามหนี้ ${params.contract.contractNumber}`,
        message: `ผู้ให้กู้บันทึกการลงพื้นที่ติดตามทวงถามรวม ${safeCount} ครั้ง (${formatCurrencyTHB(feeTotal)} บาท)`,
        contractId: params.contract.id,
        isRead: false,
        createdAt: nowIso,
      });
    }
    await rtdbUpdate(ref(rtdb), updates);
  }

  await runFirestoreMirror(async () => {
    await updateDoc(doc(db, 'contracts', params.contract.id), {
      fieldVisitCount: safeCount,
      fieldVisitUpdatedAt: nowIso,
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'contracts', params.contract.id, 'auditLogs', logId), {
      contractId: params.contract.id,
      actorUid: params.lenderUid,
      actorRole: 'lender',
      actorName: params.lenderName.slice(0, 120),
      action: 'UPDATE_FIELD_VISIT_FEE',
      details: `ปรับปรุงจำนวนครั้งลงพื้นที่ติดตามทวงถามเป็น ${safeCount} ครั้ง (${formatCurrencyTHB(feeTotal)} บาท)`,
      timestamp: serverTimestamp(),
    });
  });

  return safeCount;
}

export async function processOverdue7DaysAlerts(params: {
  currentUid: string;
  contracts: LoanContract[];
  installmentsMap: Record<string, LoanInstallment[]>;
  todayIso?: string;
}): Promise<number> {
  if (!params.currentUid || !rtdb) return 0;
  const todayIso = params.todayIso || new Date().toISOString().slice(0, 10);
  const candidates = findOverdueOver7DaysInstallments(
    params.contracts,
    params.installmentsMap,
    todayIso
  );
  if (candidates.length === 0) return 0;

  let triggeredCount = 0;

  for (const { contract, installment, overdueDays } of candidates) {
    if (params.currentUid !== contract.lenderId && params.currentUid !== contract.borrowerId) {
      continue;
    }

    const alertKey = `overdue7d_${contract.id}_${installment.id}`;
    const lenderNotifId = `${alertKey}_lender`;
    const borrowerNotifId = `${alertKey}_borrower`;
    const auditId = alertKey;

    try {
      // Idempotency guard: if audit log or current user's notification already exists, skip
      const myNotifId =
        params.currentUid === contract.lenderId ? lenderNotifId : borrowerNotifId;
      const [existingLogSnap, existingMyNotifSnap] = await Promise.all([
        rtdbGet(ref(rtdb, `สัญญา/${contract.id}/auditLogs/${auditId}`)).catch(() => null),
        rtdbGet(ref(rtdb, `การแจ้งเตือน/${params.currentUid}/${myNotifId}`)).catch(() => null),
      ]);
      if (existingLogSnap?.exists() && (!contract.borrowerId || existingMyNotifSnap?.exists())) {
        continue;
      }

      const insts = params.installmentsMap[contract.id] || [installment];
      const feeSummary = calculateContractCollectionFees(contract, insts, todayIso);
      const unpaidAmount = round2(
        Math.max(0, (Number(installment.totalDue) || 0) - (Number(installment.paidAmount) || 0))
      );
      const nowIso = new Date().toISOString();

      const lenderTitle = `แจ้งเตือนค้างชำระเกิน ${OVERDUE_ALERT_THRESHOLD_DAYS} วัน · ${contract.contractNumber}`;
      const lenderMsg = `ผู้กู้ ${contract.borrowerSnapshot.fullName} ค้างชำระงวดที่ ${installment.installmentNumber} เกินกำหนดแล้ว ${overdueDays} วัน (ยอดค้างงวด ${formatCurrencyTHB(unpaidAmount)} บาท · ค่าติดตามสะสม ${formatCurrencyTHB(feeSummary.totalCollectionFee)} บาท)${feeSummary.isIntentionalDefault ? ' — เข้าเงื่อนไขผิดนัดตั้งแต่ 2 งวดขึ้นไป/เกิน 2 เดือน' : ''}`;

      const borrowerTitle = `แจ้งเตือนค้างชำระเกิน ${OVERDUE_ALERT_THRESHOLD_DAYS} วัน · ${contract.contractNumber}`;
      const borrowerMsg = `งวดที่ ${installment.installmentNumber} (ครบกำหนด ${installment.dueDate}) เกินกำหนดชำระแล้ว ${overdueDays} วัน ยอดค้างงวด ${formatCurrencyTHB(unpaidAmount)} บาท และมีค่าติดตามทวงถามสะสม ${formatCurrencyTHB(feeSummary.totalCollectionFee)} บาท กรุณาชำระและส่งสลิปโดยเร็ว`;

      // 1. Write deterministic lender notification if not present
      if (contract.lenderId) {
        try {
          await rtdbSet(
            ref(rtdb, `การแจ้งเตือน/${contract.lenderId}/${lenderNotifId}`),
            stripUndefined({
              id: lenderNotifId,
              recipientUid: contract.lenderId,
              type: 'overdue_7_days' as AppNotificationType,
              title: lenderTitle,
              message: lenderMsg,
              contractId: contract.id,
              isRead: false,
              createdAt: nowIso,
            })
          );
        } catch {
          // Notification already exists (!data.exists() rule prevents duplicates)
        }
      }

      // 2. Write deterministic borrower notification if borrower bound & not present
      if (contract.borrowerId) {
        try {
          await rtdbSet(
            ref(rtdb, `การแจ้งเตือน/${contract.borrowerId}/${borrowerNotifId}`),
            stripUndefined({
              id: borrowerNotifId,
              recipientUid: contract.borrowerId,
              type: 'overdue_7_days' as AppNotificationType,
              title: borrowerTitle,
              message: borrowerMsg,
              contractId: contract.id,
              isRead: false,
              createdAt: nowIso,
            })
          );
        } catch {
          // Notification already exists (!data.exists() rule prevents duplicates)
        }
      }

      // 3. Persist system audit log entry for overdue > 7 days
      if (!existingLogSnap?.exists()) {
        const auditDetails = `ระบบแจ้งเตือนอัตโนมัติทั้ง 2 ฝ่าย: งวดที่ ${installment.installmentNumber} สัญญา ${contract.contractNumber} ค้างชำระเกินกำหนด ${overdueDays} วัน (ยอดค้าง ${formatCurrencyTHB(unpaidAmount)} บาท, ค่าติดตาม ${formatCurrencyTHB(feeSummary.totalCollectionFee)} บาท)`.slice(
          0,
          500
        );
        try {
          await rtdbSet(ref(rtdb, `สัญญา/${contract.id}/auditLogs/${auditId}`), {
            id: auditId,
            contractId: contract.id,
            actorUid: params.currentUid,
            actorRole: 'system',
            actorName: 'ระบบแจ้งเตือนอัตโนมัติ (Overdue > 7 วัน)',
            action: 'OVERDUE_OVER_7_DAYS',
            details: auditDetails,
            timestamp: nowIso,
          });
        } catch {
          // Already logged by counterparty
        }

        // 4. Write structured RTDB overdueAlerts record (non-blocking if Console RTDB rules are not yet re-published)
        try {
          await rtdbSet(ref(rtdb, `สัญญา/${contract.id}/overdueAlerts/${installment.id}`), {
            contractId: contract.id,
            installmentId: installment.id,
            installmentNumber: installment.installmentNumber,
            dueDate: installment.dueDate,
            overdueDays,
            collectionFeeAtAlert: feeSummary.totalCollectionFee,
            triggeredByUid: params.currentUid,
            createdAt: nowIso,
          });
        } catch {
          // Non-blocking fallback
        }

        await runFirestoreMirror(async () => {
          await setDoc(doc(db, 'contracts', contract.id, 'auditLogs', auditId), {
            contractId: contract.id,
            actorUid: params.currentUid,
            actorRole: 'system',
            actorName: 'ระบบแจ้งเตือนอัตโนมัติ',
            action: 'OVERDUE_OVER_7_DAYS',
            details: auditDetails,
            timestamp: serverTimestamp(),
          });
          await setDoc(doc(db, 'contracts', contract.id, 'overdueAlerts', installment.id), {
            contractId: contract.id,
            installmentId: installment.id,
            installmentNumber: installment.installmentNumber,
            dueDate: installment.dueDate,
            overdueDays,
            triggeredByUid: params.currentUid,
            createdAt: nowIso,
          });
        });

        triggeredCount += 1;
      }
    } catch {
      // Non-blocking per-installment alert processing
    }
  }

  return triggeredCount;
}

