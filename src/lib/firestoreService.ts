import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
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
} from './firebase';
import {
  computeCanonicalDocumentHash,
  generateContractNumber,
  generateRandomToken,
  generateSixDigitPin,
  maskThaiNationalId,
  normalizeThaiIdInput,
  numberToThaiBahtText,
  round2,
  sha256Hex,
} from './thaiLegal';
import type {
  AuditLogEntry,
  ContractAmendment,
  ContractSignature,
  ContractStatus,
  LoanCalculationResult,
  LoanContract,
  LoanInstallment,
  LoanInvite,
  LoanPayment,
  PdpaRequest,
  UserContractRecord,
  UserPrivatePII,
  UserPublicProfile,
  UserRole,
} from '../types/loan';

function parseDateParts(isoDate: string): {
  contractDate: string;
  contractYear: number;
  contractMonth: number;
  contractDay: number;
} {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((isoDate || '').trim());
  const now = new Date();
  if (!match) {
    return {
      contractDate: now.toISOString().slice(0, 10),
      contractYear: now.getFullYear(),
      contractMonth: now.getMonth() + 1,
      contractDay: now.getDate(),
    };
  }
  const year = Math.min(2200, Math.max(2000, parseInt(match[1], 10)));
  const month = Math.min(12, Math.max(1, parseInt(match[2], 10)));
  const day = Math.min(31, Math.max(1, parseInt(match[3], 10)));
  return {
    contractDate: `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    contractYear: year,
    contractMonth: month,
    contractDay: day,
  };
}

export async function syncUserContractRecord(
  uid: string,
  params: {
    contractId: string;
    contractNumber: string;
    role: UserRole;
    counterpartyName: string;
    contractDate: string;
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
  try {
    await syncUserContractRecord(uid, params);
  } catch (err) {
    console.warn('Non-blocking contractRecords sync skipped:', err);
  }
}

export async function loadUserProfile(uid: string): Promise<UserPublicProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    return snap.exists() ? (snap.data() as UserPublicProfile) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserProfile(
  uid: string,
  data: {
    displayName: string;
    rolePreference: UserRole;
    pdpaAccepted: boolean;
    pdpaAcceptedAt?: string;
    sessionTimeoutMinutes: number;
  },
  isNew: boolean
): Promise<void> {
  const path = `users/${uid}`;
  try {
    if (isNew) {
      await setDoc(doc(db, 'users', uid), {
        uid,
        displayName: data.displayName.slice(0, 120),
        rolePreference: data.rolePreference,
        pdpaAccepted: data.pdpaAccepted,
        ...(data.pdpaAcceptedAt ? { pdpaAcceptedAt: data.pdpaAcceptedAt } : {}),
        sessionTimeoutMinutes: Math.max(5, Math.min(120, data.sessionTimeoutMinutes)),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'users', uid), {
        displayName: data.displayName.slice(0, 120),
        rolePreference: data.rolePreference,
        pdpaAccepted: data.pdpaAccepted,
        ...(data.pdpaAcceptedAt ? { pdpaAcceptedAt: data.pdpaAcceptedAt } : {}),
        sessionTimeoutMinutes: Math.max(5, Math.min(120, data.sessionTimeoutMinutes)),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadUserPrivatePII(uid: string): Promise<UserPrivatePII | null> {
  const path = `users/${uid}/private/pii`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'private', 'pii'));
    return snap.exists() ? (snap.data() as UserPrivatePII) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserPrivatePII(
  uid: string,
  input: {
    fullName: string;
    rawNationalId: string;
    existingNationalIdMasked?: string;
    existingNationalIdHash?: string;
    registeredAddress: string;
    currentAddress?: string;
    phone: string;
    email?: string;
  },
  isNew: boolean
): Promise<void> {
  const path = `users/${uid}/private/pii`;
  try {
    const cleanId = normalizeThaiIdInput(input.rawNationalId);
    const nationalIdMasked =
      cleanId.length === 13
        ? maskThaiNationalId(cleanId)
        : input.existingNationalIdMasked || 'x-xxxx-xxxxx-xx-x';
    const nationalIdHash =
      cleanId.length === 13
        ? await sha256Hex(cleanId)
        : input.existingNationalIdHash || '';

    const payload = {
      uid,
      fullName: input.fullName.trim().slice(0, 150),
      nationalIdMasked,
      nationalIdHash,
      registeredAddress: input.registeredAddress.trim().slice(0, 500),
      currentAddress: (input.currentAddress || '').trim().slice(0, 500),
      phone: input.phone.trim().slice(0, 20),
      email: (input.email || '').trim().slice(0, 150),
      updatedAt: serverTimestamp(),
    };

    if (isNew) {
      await setDoc(doc(db, 'users', uid, 'private', 'pii'), payload);
    } else {
      await updateDoc(doc(db, 'users', uid, 'private', 'pii'), payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchUserContracts(uid: string): Promise<LoanContract[]> {
  const path = 'contracts';
  try {
    const [lenderSnap, borrowerSnap] = await Promise.all([
      getDocs(
        query(collection(db, 'contracts'), where('lenderId', '==', uid), limit(100))
      ),
      getDocs(
        query(collection(db, 'contracts'), where('borrowerId', '==', uid), limit(100))
      ),
    ]);

    const map = new Map<string, LoanContract>();
    lenderSnap.forEach((d) => {
      map.set(d.id, { id: d.id, ...(d.data() as Omit<LoanContract, 'id'>) });
    });
    borrowerSnap.forEach((d) => {
      map.set(d.id, { id: d.id, ...(d.data() as Omit<LoanContract, 'id'>) });
    });

    return Array.from(map.values()).sort((a, b) =>
      (b.contractDate || '').localeCompare(a.contractDate || '')
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeUserContracts(
  uid: string,
  onUpdate: (contracts: LoanContract[]) => void,
  onError?: (err: unknown) => void
): () => void {
  let lenderMap = new Map<string, LoanContract>();
  let borrowerMap = new Map<string, LoanContract>();
  let lenderLoaded = false;
  let borrowerLoaded = false;

  const emit = () => {
    if (!lenderLoaded && !borrowerLoaded) return;
    const merged = new Map<string, LoanContract>([...lenderMap, ...borrowerMap]);
    const sorted = Array.from(merged.values()).sort((a, b) =>
      (b.contractDate || '').localeCompare(a.contractDate || '')
    );
    onUpdate(sorted);
  };

  const unsubLender = onSnapshot(
    query(collection(db, 'contracts'), where('lenderId', '==', uid), limit(100)),
    (snap) => {
      const next = new Map<string, LoanContract>();
      snap.forEach((d) => {
        next.set(d.id, { id: d.id, ...(d.data() as Omit<LoanContract, 'id'>) });
      });
      lenderMap = next;
      lenderLoaded = true;
      emit();
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, 'contracts');
    }
  );

  const unsubBorrower = onSnapshot(
    query(collection(db, 'contracts'), where('borrowerId', '==', uid), limit(100)),
    (snap) => {
      const next = new Map<string, LoanContract>();
      snap.forEach((d) => {
        next.set(d.id, { id: d.id, ...(d.data() as Omit<LoanContract, 'id'>) });
      });
      borrowerMap = next;
      borrowerLoaded = true;
      emit();
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, 'contracts');
    }
  );

  return () => {
    unsubLender();
    unsubBorrower();
  };
}

export function subscribeUserContractRecords(
  uid: string,
  onUpdate: (records: UserContractRecord[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const path = `users/${uid}/contractRecords`;
  return onSnapshot(
    query(collection(db, 'users', uid, 'contractRecords'), limit(200)),
    (snap) => {
      const records = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<UserContractRecord, 'id'>) }))
        .sort((a, b) => (b.contractDate || '').localeCompare(a.contractDate || ''));
      onUpdate(records);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export interface ContractDetailBundle {
  contract: LoanContract;
  installments: LoanInstallment[];
  signatures: ContractSignature[];
  payments: LoanPayment[];
  amendments: ContractAmendment[];
  auditLogs: AuditLogEntry[];
}

export async function fetchContractDetailBundle(
  contractId: string
): Promise<ContractDetailBundle | null> {
  const basePath = `contracts/${contractId}`;
  try {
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
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, basePath);
  }
}

export function subscribeContractDetailBundle(
  contractId: string,
  onUpdate: (bundle: ContractDetailBundle | null) => void,
  onError?: (err: unknown) => void
): () => void {
  const basePath = `contracts/${contractId}`;
  let contract: LoanContract | null = null;
  let contractLoaded = false;
  let installments: LoanInstallment[] = [];
  let signatures: ContractSignature[] = [];
  let payments: LoanPayment[] = [];
  let amendments: ContractAmendment[] = [];
  let auditLogs: AuditLogEntry[] = [];

  const emit = () => {
    if (!contractLoaded) return;
    if (!contract) {
      onUpdate(null);
      return;
    }
    onUpdate({
      contract,
      installments,
      signatures,
      payments,
      amendments,
      auditLogs,
    });
  };

  const handleErr = (error: unknown) => {
    if (onError) onError(error);
    else handleFirestoreError(error, OperationType.GET, basePath);
  };

  const unsubContract = onSnapshot(
    doc(db, 'contracts', contractId),
    (snap) => {
      contractLoaded = true;
      contract = snap.exists()
        ? { id: snap.id, ...(snap.data() as Omit<LoanContract, 'id'>) }
        : null;
      emit();
    },
    handleErr
  );

  const unsubInst = onSnapshot(
    query(
      collection(db, 'contracts', contractId, 'installments'),
      orderBy('installmentNumber', 'asc'),
      limit(360)
    ),
    (snap) => {
      installments = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<LoanInstallment, 'id'>),
      }));
      emit();
    },
    handleErr
  );

  const unsubSig = onSnapshot(
    query(collection(db, 'contracts', contractId, 'signatures'), limit(10)),
    (snap) => {
      signatures = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ContractSignature, 'id'>),
      }));
      emit();
    },
    handleErr
  );

  const unsubPay = onSnapshot(
    query(collection(db, 'contracts', contractId, 'payments'), limit(200)),
    (snap) => {
      payments = snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<LoanPayment, 'id'>),
        }))
        .sort((a, b) => (b.paymentDate || '').localeCompare(a.paymentDate || ''));
      emit();
    },
    handleErr
  );

  const unsubAmend = onSnapshot(
    query(collection(db, 'contracts', contractId, 'amendments'), limit(50)),
    (snap) => {
      amendments = snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ContractAmendment, 'id'>),
        }))
        .sort((a, b) => b.amendmentNumber - a.amendmentNumber);
      emit();
    },
    handleErr
  );

  const unsubAudit = onSnapshot(
    query(
      collection(db, 'contracts', contractId, 'auditLogs'),
      orderBy('timestamp', 'desc'),
      limit(100)
    ),
    (snap) => {
      auditLogs = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<AuditLogEntry, 'id'>),
      }));
      emit();
    },
    handleErr
  );

  return () => {
    unsubContract();
    unsubInst();
    unsubSig();
    unsubPay();
    unsubAmend();
    unsubAudit();
  };
}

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

async function replaceContractInstallments(
  contractId: string,
  lenderUid: string,
  schedule: LoanCalculationResult['schedule'],
  isUpdate: boolean
): Promise<void> {
  const instCollectionPath = `contracts/${contractId}/installments`;
  if (isUpdate) {
    let existingSnap;
    try {
      existingSnap = await getDocs(
        query(collection(db, 'contracts', contractId, 'installments'), limit(360))
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, instCollectionPath);
    }

    if (!existingSnap.empty) {
      try {
        for (let i = 0; i < existingSnap.docs.length; i += 400) {
          const delBatch = writeBatch(db);
          existingSnap.docs.slice(i, i + 400).forEach((d) => delBatch.delete(d.ref));
          await delBatch.commit();
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, instCollectionPath);
      }
    }
  }

  if (schedule.length > 0) {
    try {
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
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, instCollectionPath);
    }
  }
}

export async function saveOrUpdateContractDraft(
  params: Omit<CreateContractParams, 'createInviteImmediately' | 'inviteExpiresInDays'>
): Promise<{ contractId: string; contractNumber: string }> {
  const isUpdate = Boolean(params.draftContractId);
  const contractId = params.draftContractId || generateRandomToken(20);
  const contractNumber = params.existingContractNumber || generateContractNumber();
  const contractPath = `contracts/${contractId}`;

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

  const lenderSnapshot = {
    fullName: params.lenderInfo.fullName.trim().slice(0, 150),
    nationalIdMasked:
      lenderIdClean.length === 13
        ? maskThaiNationalId(lenderIdClean)
        : params.lenderInfo.existingNationalIdMasked || '',
    nationalIdHash: lenderHash,
    registeredAddress: params.lenderInfo.registeredAddress.trim().slice(0, 500),
    phone: params.lenderInfo.phone.trim().slice(0, 20),
    email: params.lenderInfo.email.trim().slice(0, 150),
  };

  const borrowerSnapshot = {
    fullName: params.borrowerInfo.fullName.trim().slice(0, 150),
    nationalIdMasked:
      borrowerIdClean.length === 13
        ? maskThaiNationalId(borrowerIdClean)
        : params.borrowerInfo.existingNationalIdMasked || '',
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
  const safeDisbursementDate = parseDateParts(params.disbursementDate).contractDate;
  const safeRepaymentStartDate = parseDateParts(params.repaymentStartDate).contractDate;
  const safeMaturityDate = parseDateParts(params.maturityDate).contractDate;

  const editableFields = {
    activeInviteId: '',
    lenderSnapshot,
    borrowerSnapshot,
    witnessName: params.witnessName.trim().slice(0, 150),
    witnessRelation: params.witnessRelation.trim().slice(0, 100),
    contractDate: safeContractDate,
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

  try {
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
  } catch (error) {
    handleFirestoreError(
      error,
      isUpdate ? OperationType.UPDATE : OperationType.CREATE,
      contractPath
    );
  }

  await replaceContractInstallments(
    contractId,
    params.lenderUid,
    params.calculation.schedule,
    isUpdate
  );

  const logId = generateRandomToken(16);
  const logPath = `contracts/${contractId}/auditLogs/${logId}`;
  try {
    await setDoc(doc(db, 'contracts', contractId, 'auditLogs', logId), {
      contractId,
      actorUid: params.lenderUid,
      actorRole: 'lender',
      actorName: (lenderSnapshot.fullName || 'ผู้ให้กู้').slice(0, 120),
      action: isUpdate ? 'UPDATE_DRAFT' : 'SAVE_DRAFT',
      details: `บันทึกแบบร่างสัญญาเลขที่ ${contractNumber} (เงินต้น ${safePrincipal.toLocaleString('th-TH')} บาท)`.slice(0, 500),
      timestamp: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, logPath);
  }

  await syncUserContractRecordSafe(params.lenderUid, {
    contractId,
    contractNumber,
    role: 'lender',
    counterpartyName: borrowerSnapshot.fullName || 'ยังไม่ระบุชื่อผู้กู้',
    contractDate: safeContractDate,
    principalAmount: safePrincipal,
    status: 'draft',
  });

  return { contractId, contractNumber };
}

export async function deleteDraftContract(contractId: string, lenderUid: string): Promise<void> {
  const instCollectionPath = `contracts/${contractId}/installments`;
  try {
    const instSnap = await getDocs(
      query(collection(db, 'contracts', contractId, 'installments'), limit(360))
    );
    if (!instSnap.empty) {
      const batch = writeBatch(db);
      instSnap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, instCollectionPath);
  }

  try {
    await deleteDoc(doc(db, 'contracts', contractId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `contracts/${contractId}`);
  }

  try {
    await deleteDoc(doc(db, 'users', lenderUid, 'contractRecords', contractId));
  } catch (err) {
    console.warn('Non-blocking contractRecords delete skipped:', err);
  }
}

export async function createContractWithSchedule(params: CreateContractParams): Promise<{
  contractId: string;
  contractNumber: string;
  inviteToken?: string;
  verificationPin?: string;
}> {
  const isPromotingDraft = Boolean(params.draftContractId);
  const contractId = params.draftContractId || generateRandomToken(20);
  const contractNumber = params.existingContractNumber || generateContractNumber();
  const contractPath = `contracts/${contractId}`;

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

  const lenderSnapshot = {
    fullName: params.lenderInfo.fullName.trim().slice(0, 150),
    nationalIdMasked:
      lenderIdClean.length === 13
        ? maskThaiNationalId(lenderIdClean)
        : params.lenderInfo.existingNationalIdMasked || '',
    nationalIdHash: lenderHash,
    registeredAddress: params.lenderInfo.registeredAddress.trim().slice(0, 500),
    phone: params.lenderInfo.phone.trim().slice(0, 20),
    email: params.lenderInfo.email.trim().slice(0, 150),
  };

  const borrowerSnapshot = {
    fullName: params.borrowerInfo.fullName.trim().slice(0, 150),
    nationalIdMasked:
      borrowerIdClean.length === 13
        ? maskThaiNationalId(borrowerIdClean)
        : params.borrowerInfo.existingNationalIdMasked || '',
    nationalIdHash: borrowerHash,
    registeredAddress: params.borrowerInfo.registeredAddress.trim().slice(0, 500),
    currentAddress: (params.borrowerInfo.currentAddress || params.borrowerInfo.registeredAddress)
      .trim()
      .slice(0, 500),
    phone: params.borrowerInfo.phone.trim().slice(0, 20),
    email: params.borrowerInfo.email.trim().slice(0, 150),
  };

  const docHash = await computeCanonicalDocumentHash({
    contractNumber,
    lenderId: params.lenderUid,
    borrowerId: '',
    lenderSnapshot,
    borrowerSnapshot,
    contractDate: params.contractDate,
    contractLocation: params.contractLocation.trim().slice(0, 200),
    disbursementDate: params.disbursementDate,
    disbursementMethod: params.disbursementMethod,
    repaymentStartDate: params.repaymentStartDate,
    maturityDate: params.maturityDate,
    repaymentType: params.repaymentType,
    principalAmount: params.calculation.principalAmount,
    annualInterestRate: params.calculation.annualInterestRate,
    durationDays: params.calculation.durationDays,
    totalInterest: params.calculation.totalInterest,
    totalRepayable: params.calculation.totalRepayable,
    additionalTerms: params.additionalTerms.trim().slice(0, 3000),
    version: 1,
  });

  // Step 1: Commit parent contract document first so subcollections always see an existing parent
  const contractRef = doc(db, 'contracts', contractId);
  const editableContractFields = {
    activeInviteId: '',
    lenderSnapshot,
    borrowerSnapshot,
    witnessName: params.witnessName.trim().slice(0, 150),
    witnessRelation: params.witnessRelation.trim().slice(0, 100),
    contractDate: params.contractDate,
    contractLocation: params.contractLocation.trim().slice(0, 200),
    disbursementDate: params.disbursementDate,
    disbursementMethod: params.disbursementMethod,
    repaymentStartDate: params.repaymentStartDate,
    maturityDate: params.maturityDate,
    repaymentType: params.repaymentType,
    principalAmount: params.calculation.principalAmount,
    principalThaiText: params.calculation.principalThaiText.slice(0, 300),
    annualInterestRate: params.calculation.annualInterestRate,
    durationDays: params.calculation.durationDays,
    totalInterest: params.calculation.totalInterest,
    totalRepayable: params.calculation.totalRepayable,
    stampDutyAmount: params.calculation.stampDutyAmount,
    additionalTerms: params.additionalTerms.trim().slice(0, 3000),
    status: 'draft' as const,
    documentHash: docHash,
    updatedAt: serverTimestamp(),
  };

  try {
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
  } catch (error) {
    handleFirestoreError(
      error,
      isPromotingDraft ? OperationType.UPDATE : OperationType.CREATE,
      contractPath
    );
  }

  // Step 2: Replace/create installments & append audit log
  await replaceContractInstallments(
    contractId,
    params.lenderUid,
    params.calculation.schedule,
    isPromotingDraft
  );

  const logId = generateRandomToken(16);
  const logPath = `contracts/${contractId}/auditLogs/${logId}`;
  try {
    await setDoc(doc(db, 'contracts', contractId, 'auditLogs', logId), {
      contractId,
      actorUid: params.lenderUid,
      actorRole: 'lender',
      actorName: (lenderSnapshot.fullName || 'ผู้ให้กู้').slice(0, 120),
      action: 'CREATE_CONTRACT',
      details: `สร้างสัญญากู้ยืมเลขที่ ${contractNumber} เงินต้น ${params.calculation.principalAmount.toLocaleString('th-TH')} บาท ดอกเบี้ย ${params.calculation.annualInterestRate}%/ปี`.slice(0, 500),
      documentHash: docHash,
      timestamp: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, logPath);
  }

  await syncUserContractRecordSafe(params.lenderUid, {
    contractId,
    contractNumber,
    role: 'lender',
    counterpartyName: borrowerSnapshot.fullName,
    contractDate: params.contractDate,
    principalAmount: params.calculation.principalAmount,
    status: 'draft',
  });

  if (params.createInviteImmediately) {
    const invite = await createBorrowerInvite({
      contractId,
      contractNumber,
      lenderUid: params.lenderUid,
      lenderDisplayName: lenderSnapshot.fullName,
      borrowerDisplayName: borrowerSnapshot.fullName,
      borrowerNationalIdHash: borrowerHash,
      principalAmount: params.calculation.principalAmount,
      annualInterestRate: params.calculation.annualInterestRate,
      contractDate: params.contractDate,
      expiresInDays: params.inviteExpiresInDays,
    });
    return {
      contractId,
      contractNumber,
      inviteToken: invite.inviteToken,
      verificationPin: invite.verificationPin,
    };
  }

  return { contractId, contractNumber };
}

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
  expiresInDays: number;
}): Promise<{ inviteToken: string; verificationPin: string }> {
  if (!/^[a-f0-9]{64}$/.test(params.borrowerNationalIdHash || '')) {
    throw new Error('ข้อมูลเลขประจำตัวประชาชนของผู้กู้ยังไม่สมบูรณ์ กรุณาระบุเลขบัตร 13 หลักของผู้กู้ก่อนสร้างลิงก์เชิญ');
  }
  const inviteToken = generateRandomToken(28);
  const verificationPin = generateSixDigitPin();
  const path = `invites/${inviteToken}`;

  try {
    const verificationCodeHash = await sha256Hex(`${verificationPin}:${inviteToken}`);
    const expDate = new Date(Date.now() + Math.max(1, params.expiresInDays) * 86400000);
    const expiresAt = expDate.toISOString();

    const batch = writeBatch(db);
    batch.set(doc(db, 'invites', inviteToken), {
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
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'contracts', params.contractId), {
      activeInviteId: inviteToken,
      status: 'pending_borrower',
      updatedAt: serverTimestamp(),
    });

    const logId = generateRandomToken(16);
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
        principalAmount: params.principalAmount,
        status: 'pending_borrower',
      });
    }

    return { inviteToken, verificationPin };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchInviteByToken(inviteToken: string): Promise<LoanInvite | null> {
  const path = `invites/${inviteToken}`;
  try {
    const snap = await getDoc(doc(db, 'invites', inviteToken));
    return snap.exists() ? { id: snap.id, ...(snap.data() as Omit<LoanInvite, 'id'>) } : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchLenderInvites(lenderUid: string): Promise<LoanInvite[]> {
  const path = 'invites';
  try {
    const snap = await getDocs(
      query(collection(db, 'invites'), where('lenderId', '==', lenderUid), limit(50))
    );
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LoanInvite, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function revokeInvite(inviteId: string, contractId: string, lenderUid: string, lenderName: string): Promise<void> {
  const path = `invites/${inviteId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'invites', inviteId), {
      status: 'revoked',
      updatedAt: serverTimestamp(),
    });
    const logId = generateRandomToken(16);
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
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function claimInviteWithVerification(params: {
  invite: LoanInvite;
  borrowerUid: string;
  borrowerDisplayName: string;
  rawNationalId: string;
  verificationPin: string;
}): Promise<void> {
  const path = `invites/${params.invite.id}`;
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

  try {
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
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    // Log audit after contract binding succeeds
    const logId = generateRandomToken(16);
    await setDoc(doc(db, 'contracts', params.invite.contractId, 'auditLogs', logId), {
      contractId: params.invite.contractId,
      actorUid: params.borrowerUid,
      actorRole: 'borrower',
      actorName: params.borrowerDisplayName,
      action: 'VERIFY_INVITE',
      details: 'ผู้กู้ยืนยันตัวตนด้วยบัญชีสมาชิก เลขบัตรประชาชน และรหัสยืนยัน 6 หลักสำเร็จ',
      timestamp: serverTimestamp(),
    });

    const contractSnap = await getDoc(doc(db, 'contracts', params.invite.contractId));
    if (contractSnap.exists()) {
      const c = contractSnap.data() as Omit<LoanContract, 'id'>;
      await syncUserContractRecordSafe(params.borrowerUid, {
        contractId: params.invite.contractId,
        contractNumber: c.contractNumber,
        role: 'borrower',
        counterpartyName: c.lenderSnapshot.fullName,
        contractDate: c.contractDate,
        principalAmount: c.principalAmount,
        status: c.status,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function submitBorrowerSignature(params: {
  contract: LoanContract;
  borrowerUid: string;
  borrowerName: string;
  rawNationalId: string;
  readStartedAt: string;
  signatureDataUrl: string;
}): Promise<void> {
  const path = `contracts/${params.contract.id}/signatures/borrower`;
  try {
    const cleanId = normalizeThaiIdInput(params.rawNationalId);
    const idHash = cleanId.length === 13
      ? await sha256Hex(cleanId)
      : params.contract.borrowerSnapshot.nationalIdHash;

    const nowIso = new Date().toISOString();
    const docHash = await computeCanonicalDocumentHash(params.contract);

    const batch = writeBatch(db);
    batch.set(doc(db, 'contracts', params.contract.id, 'signatures', 'borrower'), {
      contractId: params.contract.id,
      signerUid: params.borrowerUid,
      signerRole: 'borrower',
      signerName: params.borrowerName.slice(0, 150),
      authMethod: 'Firebase Verified Account + เลขบัตรประชาชน 13 หลัก + รหัสเชิญ 6 หลัก',
      nationalIdHash: idHash,
      intentDeclaration:
        'ข้าพเจ้าได้อ่าน เข้าใจรายละเอียดจำนวนเงินกู้ อัตราดอกเบี้ย ตารางผ่อนชำระ และยอมรับผูกพันตามสัญญากู้ยืมเงินฉบับนี้ด้วยเจตนาที่แท้จริง',
      readStartedAt: params.readStartedAt,
      readConfirmedAt: nowIso,
      signatureDataUrl: params.signatureDataUrl,
      documentVersion: params.contract.version,
      documentHash: docHash,
      signedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'contracts', params.contract.id), {
      borrowerReadAt: params.readStartedAt,
      borrowerAcceptedTerms: true,
      borrowerSignedAt: nowIso,
      status: 'pending_lender',
      updatedAt: serverTimestamp(),
    });

    const logId = generateRandomToken(16);
    batch.set(doc(db, 'contracts', params.contract.id, 'auditLogs', logId), {
      contractId: params.contract.id,
      actorUid: params.borrowerUid,
      actorRole: 'borrower',
      actorName: params.borrowerName,
      action: 'BORROWER_SIGN',
      details: `ผู้กู้อ่านสัญญา ยืนยันเจตนา และลงลายมือชื่ออิเล็กทรอนิกส์ (v${params.contract.version}.0)`,
      documentHash: docHash,
      timestamp: serverTimestamp(),
    });

    await batch.commit();

    await syncUserContractRecordSafe(params.borrowerUid, {
      contractId: params.contract.id,
      contractNumber: params.contract.contractNumber,
      role: 'borrower',
      counterpartyName: params.contract.lenderSnapshot.fullName,
      contractDate: params.contract.contractDate,
      principalAmount: params.contract.principalAmount,
      status: 'pending_lender',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function submitLenderSignatureAndLock(params: {
  contract: LoanContract;
  lenderUid: string;
  lenderName: string;
  signatureDataUrl: string;
}): Promise<string> {
  const path = `contracts/${params.contract.id}/signatures/lender`;
  try {
    const nowIso = new Date().toISOString();
    const finalHash = await computeCanonicalDocumentHash(params.contract);

    const batch = writeBatch(db);
    batch.set(doc(db, 'contracts', params.contract.id, 'signatures', 'lender'), {
      contractId: params.contract.id,
      signerUid: params.lenderUid,
      signerRole: 'lender',
      signerName: params.lenderName.slice(0, 150),
      authMethod: 'Firebase Verified Account + ยืนยันตัวตนผู้ให้กู้',
      nationalIdHash: params.contract.lenderSnapshot.nationalIdHash,
      intentDeclaration:
        'ข้าพเจ้าในฐานะผู้ให้กู้ยืนยันความถูกต้องของสัญญาและลงลายมือชื่ออิเล็กทรอนิกส์เพื่อล็อกเอกสารฉบับสมบูรณ์',
      readStartedAt: nowIso,
      readConfirmedAt: nowIso,
      signatureDataUrl: params.signatureDataUrl,
      documentVersion: params.contract.version,
      documentHash: finalHash,
      signedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'contracts', params.contract.id), {
      lenderSignedAt: nowIso,
      documentHash: finalHash,
      isLocked: true,
      status: 'active',
      updatedAt: serverTimestamp(),
    });

    const logId = generateRandomToken(16);
    batch.set(doc(db, 'contracts', params.contract.id, 'auditLogs', logId), {
      contractId: params.contract.id,
      actorUid: params.lenderUid,
      actorRole: 'lender',
      actorName: params.lenderName,
      action: 'LENDER_SIGN_AND_LOCK',
      details: `ผู้ให้กู้ลงนามและล็อกเอกสารสัญญา v${params.contract.version}.0 สมบูรณ์ (Hash: ${finalHash.slice(0, 12)}...)`,
      documentHash: finalHash,
      timestamp: serverTimestamp(),
    });

    await batch.commit();

    await syncUserContractRecordSafe(params.lenderUid, {
      contractId: params.contract.id,
      contractNumber: params.contract.contractNumber,
      role: 'lender',
      counterpartyName: params.contract.borrowerSnapshot.fullName,
      contractDate: params.contract.contractDate,
      principalAmount: params.contract.principalAmount,
      status: 'active',
    });

    return finalHash;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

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
  const paymentId = generateRandomToken(18);
  const path = `contracts/${params.contract.id}/payments/${paymentId}`;
  try {
    const slipHash = params.slipDataUrl
      ? await sha256Hex(params.slipDataUrl)
      : await sha256Hex(`${paymentId}:${params.amount}:${params.paymentDate}`);

    const batch = writeBatch(db);
    batch.set(doc(db, 'contracts', params.contract.id, 'payments', paymentId), {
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

    const logId = generateRandomToken(16);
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
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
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
  const path = `contracts/${params.contract.id}/payments/${params.payment.id}`;
  try {
    const nowIso = new Date().toISOString();
    const ym = nowIso.slice(0, 7).replace('-', '');
    const receiptNumber =
      params.decision === 'approved'
        ? `RCP-${ym}-${params.payment.id.slice(0, 6).toUpperCase()}`
        : '';

    const batch = writeBatch(db);
    batch.update(doc(db, 'contracts', params.contract.id, 'payments', params.payment.id), {
      status: params.decision,
      reviewerNote: params.reviewerNote.trim().slice(0, 500),
      receiptNumber,
      reviewedAt: nowIso.slice(0, 10),
      updatedAt: serverTimestamp(),
    });

    if (params.decision === 'approved') {
      const newInstPaid = round2((params.installment.paidAmount || 0) + params.payment.amount);
      const instStatus =
        newInstPaid >= params.installment.totalDue - 0.01 ? 'paid' : 'partial';

      batch.update(
        doc(db, 'contracts', params.contract.id, 'installments', params.installment.id),
        {
          paidAmount: newInstPaid,
          status: instStatus,
          updatedAt: serverTimestamp(),
        }
      );

      // Recalculate strictly from verified approved payments
      const approvedPayments = [
        ...params.allPayments.filter((p) => p.status === 'approved' && p.id !== params.payment.id),
        { ...params.payment, status: 'approved' as const },
      ];
      const verifiedPaidTotal = round2(
        approvedPayments.reduce((sum, p) => sum + p.amount, 0)
      );

      // Allocate verified payments proportionally across installments to track verified principal vs interest
      let remainingAlloc = verifiedPaidTotal;
      let paidPrincipal = 0;
      let paidInterest = 0;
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
      batch.update(doc(db, 'contracts', params.contract.id), {
        verifiedPaidPrincipal: paidPrincipal,
        verifiedPaidInterest: paidInterest,
        verifiedPaidTotal,
        status: isCompleted ? 'completed' : 'active',
        updatedAt: serverTimestamp(),
      });
    } else {
      const revertStatus =
        (params.installment.paidAmount || 0) > 0 ? 'partial' : 'unpaid';
      batch.update(
        doc(db, 'contracts', params.contract.id, 'installments', params.installment.id),
        {
          status: revertStatus,
          updatedAt: serverTimestamp(),
        }
      );
    }

    const logId = generateRandomToken(16);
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

    if (params.decision === 'approved') {
      const approvedPayments = [
        ...params.allPayments.filter((p) => p.status === 'approved' && p.id !== params.payment.id),
        { ...params.payment, status: 'approved' as const },
      ];
      const verifiedPaidTotal = round2(
        approvedPayments.reduce((sum, p) => sum + p.amount, 0)
      );
      const isCompleted = verifiedPaidTotal >= params.contract.totalRepayable - 0.05;
      await syncUserContractRecordSafe(params.lenderUid, {
        contractId: params.contract.id,
        contractNumber: params.contract.contractNumber,
        role: 'lender',
        counterpartyName: params.contract.borrowerSnapshot.fullName,
        contractDate: params.contract.contractDate,
        principalAmount: params.contract.principalAmount,
        status: isCompleted ? 'completed' : 'active',
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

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
  const path = `contracts/${params.contract.id}/amendments/${amendmentId}`;
  try {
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

    const batch = writeBatch(db);
    batch.set(doc(db, 'contracts', params.contract.id, 'amendments', amendmentId), {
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
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const logId = generateRandomToken(16);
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
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function respondToAmendment(params: {
  contract: LoanContract;
  amendment: ContractAmendment;
  actorUid: string;
  actorRole: UserRole;
  actorName: string;
  accept: boolean;
}): Promise<void> {
  const path = `contracts/${params.contract.id}/amendments/${params.amendment.id}`;
  try {
    const nowIso = new Date().toISOString();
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

      if (params.accept) {
        const updatedContract = {
          ...params.contract,
          version: params.amendment.newVersion,
          maturityDate: params.amendment.newMaturityDate || params.contract.maturityDate,
          annualInterestRate: params.amendment.newInterestRate,
          additionalTerms:
            params.amendment.newAdditionalTerms ?? params.contract.additionalTerms ?? '',
        };
        const newHash = await computeCanonicalDocumentHash(updatedContract);

        batch.update(doc(db, 'contracts', params.contract.id), {
          version: params.amendment.newVersion,
          maturityDate: updatedContract.maturityDate,
          annualInterestRate: updatedContract.annualInterestRate,
          additionalTerms: updatedContract.additionalTerms,
          documentHash: newHash,
          updatedAt: serverTimestamp(),
        });
      }
    }

    const logId = generateRandomToken(16);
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
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function submitPdpaRequest(
  uid: string,
  requestType: PdpaRequest['requestType'],
  reason: string
): Promise<void> {
  const reqId = generateRandomToken(18);
  const path = `pdpaRequests/${reqId}`;
  try {
    await setDoc(doc(db, 'pdpaRequests', reqId), {
      uid,
      requestType,
      reason: reason.trim().slice(0, 1000),
      status: 'submitted',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchUserPdpaRequests(uid: string): Promise<PdpaRequest[]> {
  const path = 'pdpaRequests';
  try {
    const snap = await getDocs(
      query(collection(db, 'pdpaRequests'), where('uid', '==', uid), limit(50))
    );
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<PdpaRequest, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function getAuthIdToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('ยังไม่ได้เข้าสู่ระบบ');
  return user.getIdToken();
}
