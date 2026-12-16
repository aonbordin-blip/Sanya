import {
  generateBorrowerCode,
  isInstallmentOverdue,
  round2,
} from './thaiLegal';
import type {
  BorrowerAccountStatus,
  BorrowerRegistryRecord,
  LoanContract,
  LoanInstallment,
  LoanPayment,
  LoanRequest,
  PersonDirectoryEntry,
} from '../types/loan';

export interface UnifiedBorrowerProfile {
  key: string;
  uid?: string;
  borrowerCode: string;
  fullName: string;
  phone: string;
  email: string;
  nationalIdMasked: string;
  nationalIdHash: string;
  registeredAddress: string;
  currentAddress: string;
  occupation?: string;
  monthlyIncome?: number;
  accountStatus: BorrowerAccountStatus;
  lenderNote?: string;
  createdAt?: string;
  contracts: LoanContract[];
  remainingPrincipal: number;
  totalBorrowed: number;
  totalPaid: number;
  nextDueDate: string | null;
  overdueCount: number;
  pendingPaymentCount: number;
  isRegisteredInRegistry: boolean;
}

const isPlaceholderName = (v?: string): boolean => {
  const t = (v || '').trim();
  return !t || t === 'ไม่ระบุชื่อ' || t === 'ไม่ระบุชื่อผู้กู้' || t === 'ผู้กู้ลงทะเบียน';
};

const isPlaceholderPhone = (v?: string): boolean => {
  const t = (v || '').trim();
  return !t || t === '-';
};

const isPlaceholderNationalId = (v?: string): boolean => {
  const t = (v || '').trim();
  return !t || t === '-' || t.startsWith('x-xxxx');
};

const normEmail = (e?: string): string => (e || '').trim().toLowerCase();
const normHash = (h?: string): string => (h || '').trim().toLowerCase();
const normName = (n?: string): string =>
  (n || '').trim().toLowerCase().replace(/\s+/g, ' ');
const normPhone = (p?: string): string => {
  const digits = (p || '').replace(/\D/g, '');
  return digits.length >= 8 ? digits : '';
};

export function unifyBorrowers(params: {
  lenderUid: string;
  borrowers: BorrowerRegistryRecord[];
  people: PersonDirectoryEntry[];
  contracts: LoanContract[];
  loanRequests?: LoanRequest[];
  installmentsMap?: Record<string, LoanInstallment[]>;
  paymentsMap?: Record<string, LoanPayment[]>;
}): UnifiedBorrowerProfile[] {
  const {
    lenderUid,
    borrowers,
    people,
    contracts,
    loanRequests = [],
    installmentsMap = {},
    paymentsMap = {},
  } = params;

  const list: UnifiedBorrowerProfile[] = [];
  const todayIso = new Date().toISOString().slice(0, 10);

  const normUid = (u?: string): string => {
    const s = (u || '').trim();
    return s && s !== lenderUid ? s : '';
  };

  const resolveKey = (
    uid?: string,
    idHash?: string,
    email?: string,
    fullName?: string,
    phone?: string,
    fallbackId?: string
  ): string => {
    const u = normUid(uid);
    if (u) return `uid:${u}`;
    const h = normHash(idHash);
    if (h) return `hash:${h}`;
    const em = normEmail(email);
    if (em) return `email:${em}`;
    const nm = normName(fullName);
    const ph = normPhone(phone);
    if (nm || ph) return `name:${nm}|${ph}`;
    return `id:${fallbackId || list.length}`;
  };

  const findMatch = (probe: {
    uid?: string;
    nationalIdHash?: string;
    email?: string;
    fullName?: string;
    phone?: string;
  }): UnifiedBorrowerProfile | undefined => {
    const u = normUid(probe.uid);
    const h = normHash(probe.nationalIdHash);
    const em = normEmail(probe.email);
    const nm = normName(probe.fullName);
    const ph = normPhone(probe.phone);

    if (u) {
      const hit = list.find((x) => normUid(x.uid) === u);
      if (hit) return hit;
    }
    if (h) {
      const hit = list.find((x) => normHash(x.nationalIdHash) === h);
      if (hit) return hit;
    }
    if (em) {
      const hit = list.find((x) => normEmail(x.email) === em);
      if (hit) return hit;
    }
    if (nm && ph) {
      const hit = list.find(
        (x) => normName(x.fullName) === nm && normPhone(x.phone) === ph
      );
      if (hit) return hit;
    }
    return undefined;
  };

  const mergeFields = (
    target: UnifiedBorrowerProfile,
    incoming: {
      uid?: string;
      fullName?: string;
      phone?: string;
      email?: string;
      nationalIdMasked?: string;
      nationalIdHash?: string;
      registeredAddress?: string;
      currentAddress?: string;
      occupation?: string;
      monthlyIncome?: number;
      lenderNote?: string;
      createdAt?: string;
      accountStatus?: BorrowerAccountStatus;
    }
  ) => {
    const incUid = normUid(incoming.uid);
    if (!normUid(target.uid) && incUid) {
      target.uid = incUid;
    }
    if (isPlaceholderName(target.fullName) && !isPlaceholderName(incoming.fullName)) {
      target.fullName = incoming.fullName!.trim();
    }
    if (isPlaceholderPhone(target.phone) && !isPlaceholderPhone(incoming.phone)) {
      target.phone = incoming.phone!.trim();
    }
    if (!normEmail(target.email) && normEmail(incoming.email)) {
      target.email = incoming.email!.trim();
    }
    if (
      isPlaceholderNationalId(target.nationalIdMasked) &&
      !isPlaceholderNationalId(incoming.nationalIdMasked)
    ) {
      target.nationalIdMasked = incoming.nationalIdMasked!.trim();
    }
    if (!normHash(target.nationalIdHash) && normHash(incoming.nationalIdHash)) {
      target.nationalIdHash = incoming.nationalIdHash!.trim();
    }
    if (!target.registeredAddress.trim() && incoming.registeredAddress?.trim()) {
      target.registeredAddress = incoming.registeredAddress.trim();
    }
    if (!target.currentAddress.trim() && incoming.currentAddress?.trim()) {
      target.currentAddress = incoming.currentAddress.trim();
    }
    if (!target.occupation?.trim() && incoming.occupation?.trim()) {
      target.occupation = incoming.occupation.trim();
    }
    if (
      (target.monthlyIncome === undefined || target.monthlyIncome <= 0) &&
      incoming.monthlyIncome !== undefined &&
      Number.isFinite(incoming.monthlyIncome) &&
      incoming.monthlyIncome > 0
    ) {
      target.monthlyIncome = incoming.monthlyIncome;
    }
    if (!target.lenderNote?.trim() && incoming.lenderNote?.trim()) {
      target.lenderNote = incoming.lenderNote.trim();
    }
    if (!target.createdAt && incoming.createdAt) {
      target.createdAt = incoming.createdAt;
    }

    // Upgrade 'pending_kyc' -> 'active' once verified identity hash/number is known
    if (target.accountStatus !== 'suspended') {
      const hasKyc =
        /^[a-f0-9]{64}$/.test(normHash(target.nationalIdHash)) ||
        !isPlaceholderNationalId(target.nationalIdMasked);
      if (hasKyc && (target.accountStatus === 'pending_kyc' || incoming.accountStatus === 'active')) {
        target.accountStatus = 'active';
      }
    }
  };

  // 1. Registered borrowers from RTDB borrowers/{uid}
  for (const b of borrowers) {
    const uid = normUid(b.uid);
    const existing = findMatch({
      uid,
      nationalIdHash: b.nationalIdHash,
      email: b.email,
      fullName: b.fullName,
      phone: b.phone,
    });
    if (existing) {
      mergeFields(existing, {
        uid,
        fullName: b.fullName,
        phone: b.phone,
        email: b.email,
        nationalIdMasked: b.nationalIdMasked,
        nationalIdHash: b.nationalIdHash,
        registeredAddress: b.registeredAddress,
        currentAddress: b.currentAddress,
        occupation: b.occupation,
        monthlyIncome: b.monthlyIncome,
        lenderNote: b.lenderNote,
        createdAt: b.createdAt || b.updatedAt,
        accountStatus: b.accountStatus,
      });
      existing.isRegisteredInRegistry = true;
      continue;
    }

    const key = resolveKey(uid, b.nationalIdHash, b.email, b.fullName, b.phone);
    list.push({
      key,
      ...(uid ? { uid } : {}),
      borrowerCode: b.borrowerCode || generateBorrowerCode(uid || b.email || b.fullName),
      fullName: b.fullName || b.email || 'ผู้กู้ลงทะเบียน',
      phone: b.phone || '-',
      email: b.email || '',
      nationalIdMasked: b.nationalIdMasked || '',
      nationalIdHash: b.nationalIdHash || '',
      registeredAddress: b.registeredAddress || '',
      currentAddress: b.currentAddress || '',
      occupation: b.occupation,
      monthlyIncome: b.monthlyIncome,
      accountStatus: b.accountStatus || 'pending_kyc',
      lenderNote: b.lenderNote || '',
      createdAt: b.createdAt || b.updatedAt,
      contracts: [],
      remainingPrincipal: 0,
      totalBorrowed: 0,
      totalPaid: 0,
      nextDueDate: null,
      overdueCount: 0,
      pendingPaymentCount: 0,
      isRegisteredInRegistry: true,
    });
  }

  // 2. Enrich from submitted LoanRequests (sorted newest first so latest details fill gaps)
  const sortedRequests = [...loanRequests].sort((a, b) =>
    String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || ''))
  );
  for (const r of sortedRequests) {
    const snap = r.borrowerSnapshot;
    const reqUid = normUid(r.borrowerUid);
    const existing = findMatch({
      uid: reqUid,
      nationalIdHash: snap.nationalIdHash,
      email: snap.email,
      fullName: snap.fullName,
      phone: snap.phone,
    });
    if (existing) {
      mergeFields(existing, {
        uid: reqUid,
        fullName: snap.fullName,
        phone: snap.phone,
        email: snap.email,
        nationalIdMasked: snap.nationalId || snap.nationalIdMasked,
        nationalIdHash: snap.nationalIdHash,
        registeredAddress: snap.registeredAddress,
        currentAddress: snap.currentAddress,
        occupation: r.occupation,
        monthlyIncome: r.monthlyIncome,
        createdAt: r.createdAt,
        accountStatus: 'active',
      });
    }
  }

  // 3. Attach real contracts, installments, and payments
  for (const c of contracts) {
    const snap = c.borrowerSnapshot;
    const cUid = normUid(c.borrowerId);
    let target = findMatch({
      uid: cUid,
      nationalIdHash: snap.nationalIdHash,
      email: snap.email,
      fullName: snap.fullName,
      phone: snap.phone,
    });

    if (!target) {
      const key = resolveKey(cUid, snap.nationalIdHash, snap.email, snap.fullName, snap.phone, c.id);
      target = {
        key,
        ...(cUid ? { uid: cUid } : {}),
        borrowerCode: generateBorrowerCode(cUid || snap.nationalIdHash || c.id),
        fullName: snap.fullName || 'ไม่ระบุชื่อผู้กู้',
        phone: snap.phone || '-',
        email: snap.email || '',
        nationalIdMasked: snap.nationalId || snap.nationalIdMasked || '',
        nationalIdHash: snap.nationalIdHash || '',
        registeredAddress: snap.registeredAddress || '',
        currentAddress: snap.currentAddress || '',
        accountStatus: 'active',
        createdAt: typeof c.createdAt === 'string' ? c.createdAt : c.contractDate,
        contracts: [],
        remainingPrincipal: 0,
        totalBorrowed: 0,
        totalPaid: 0,
        nextDueDate: null,
        overdueCount: 0,
        pendingPaymentCount: 0,
        isRegisteredInRegistry: false,
      };
      list.push(target);
    } else {
      mergeFields(target, {
        uid: cUid,
        fullName: snap.fullName,
        phone: snap.phone,
        email: snap.email,
        nationalIdMasked: snap.nationalId || snap.nationalIdMasked,
        nationalIdHash: snap.nationalIdHash,
        registeredAddress: snap.registeredAddress,
        currentAddress: snap.currentAddress,
        accountStatus: 'active',
      });
    }

    target.contracts.push(c);

    if (c.status === 'active' || c.status === 'completed') {
      target.totalBorrowed = round2(target.totalBorrowed + (Number(c.principalAmount) || 0));
      target.totalPaid = round2(target.totalPaid + (Number(c.verifiedPaidTotal) || 0));
    }
    if (c.status === 'active') {
      const rem = Math.max(
        0,
        (Number(c.principalAmount) || 0) - (Number(c.verifiedPaidPrincipal) || 0)
      );
      target.remainingPrincipal = round2(target.remainingPrincipal + rem);

      const insts = installmentsMap[c.id] || [];
      for (const inst of insts) {
        if (inst.status !== 'paid') {
          if (!target.nextDueDate || (inst.dueDate && inst.dueDate < target.nextDueDate)) {
            target.nextDueDate = inst.dueDate;
          }
        }
        if (isInstallmentOverdue(inst, todayIso)) {
          target.overdueCount += 1;
        }
      }
    }

    const pays = paymentsMap[c.id] || [];
    target.pendingPaymentCount += pays.filter((p) => p.status === 'pending_verification').length;
  }

  // 4. Merge directory entries tagged as borrower (deduplicating against uid, hash, email, name+phone)
  for (const p of people) {
    if (p.roleTag !== 'borrower') continue;
    const pUid = normUid(p.uid);
    const existing = findMatch({
      uid: pUid,
      nationalIdHash: p.nationalIdHash,
      email: p.email,
      fullName: p.fullName,
      phone: p.phone,
    });
    if (existing) {
      mergeFields(existing, {
        uid: pUid,
        fullName: p.fullName,
        phone: p.phone,
        email: p.email,
        nationalIdMasked: p.nationalId || p.nationalIdMasked,
        nationalIdHash: p.nationalIdHash,
        registeredAddress: p.registeredAddress,
        currentAddress: p.currentAddress,
        occupation: p.occupation,
        monthlyIncome: p.monthlyIncome,
        accountStatus: 'active',
      });
      continue;
    }

    const key = resolveKey(pUid, p.nationalIdHash, p.email, p.fullName, p.phone, p.id);
    list.push({
      key,
      ...(pUid ? { uid: pUid } : {}),
      borrowerCode: generateBorrowerCode(pUid || p.nationalIdHash || p.id),
      fullName: p.fullName || 'ไม่ระบุชื่อผู้กู้',
      phone: p.phone || '-',
      email: p.email || '',
      nationalIdMasked: p.nationalId || p.nationalIdMasked || '',
      nationalIdHash: p.nationalIdHash || '',
      registeredAddress: p.registeredAddress || '',
      currentAddress: p.currentAddress || '',
      ...(p.occupation ? { occupation: p.occupation } : {}),
      ...(p.monthlyIncome !== undefined ? { monthlyIncome: p.monthlyIncome } : {}),
      accountStatus: 'active',
      createdAt: typeof p.updatedAt === 'string' ? p.updatedAt : undefined,
      contracts: [],
      remainingPrincipal: 0,
      totalBorrowed: 0,
      totalPaid: 0,
      nextDueDate: null,
      overdueCount: 0,
      pendingPaymentCount: 0,
      isRegisteredInRegistry: false,
    });
  }

  return list;
}
