export type UserRole = 'lender' | 'borrower';

export type DisbursementMethod = 'bank_transfer' | 'promptpay' | 'cash' | 'cheque';

export type RepaymentType = 'lump_sum' | 'monthly' | 'custom';

export type ContractStatus =
  | 'draft'
  | 'pending_borrower'
  | 'pending_lender'
  | 'active'
  | 'completed'
  | 'cancelled';

export type InstallmentStatus =
  | 'unpaid'
  | 'pending_verification'
  | 'paid'
  | 'partial'
  | 'overdue';

export type PaymentStatus = 'pending_verification' | 'approved' | 'rejected';

export type AmendmentStatus =
  | 'pending_borrower'
  | 'pending_lender'
  | 'approved'
  | 'rejected';

export interface UserPublicProfile {
  uid: string;
  displayName: string;
  rolePreference: UserRole;
  pdpaAccepted: boolean;
  pdpaAcceptedAt?: string;
  sessionTimeoutMinutes: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserPrivatePII {
  uid: string;
  fullName: string;
  nationalIdMasked: string;
  nationalIdHash: string;
  registeredAddress: string;
  currentAddress?: string;
  phone: string;
  email?: string;
  updatedAt?: unknown;
}

export interface PartySnapshot {
  fullName: string;
  nationalIdMasked: string;
  nationalIdHash: string;
  registeredAddress: string;
  currentAddress?: string;
  phone: string;
  email: string;
}

export interface LoanContract {
  id: string;
  contractNumber: string;
  lenderId: string;
  borrowerId: string;
  activeInviteId: string;
  lenderSnapshot: PartySnapshot;
  borrowerSnapshot: PartySnapshot;
  witnessName?: string;
  witnessRelation?: string;
  contractDate: string;
  contractLocation: string;
  disbursementDate: string;
  disbursementMethod: DisbursementMethod;
  repaymentStartDate: string;
  maturityDate: string;
  repaymentType: RepaymentType;
  principalAmount: number;
  principalThaiText: string;
  annualInterestRate: number;
  durationDays: number;
  totalInterest: number;
  totalRepayable: number;
  stampDutyAmount: number;
  verifiedPaidPrincipal: number;
  verifiedPaidInterest: number;
  verifiedPaidTotal: number;
  additionalTerms?: string;
  status: ContractStatus;
  version: number;
  isLocked: boolean;
  documentHash: string;
  borrowerReadAt?: string;
  borrowerAcceptedTerms: boolean;
  borrowerSignedAt?: string;
  lenderSignedAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LoanInvite {
  id: string;
  contractId: string;
  lenderId: string;
  contractNumber: string;
  lenderDisplayName: string;
  borrowerDisplayName: string;
  principalAmount: number;
  annualInterestRate: number;
  borrowerNationalIdHash: string;
  verificationCodeHash: string;
  verifiedNationalIdHash?: string;
  verifiedCodeHash?: string;
  claimedByUid: string;
  expiresAt: string;
  status: 'active' | 'used' | 'revoked';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LoanInstallment {
  id: string;
  contractId: string;
  lenderId: string;
  borrowerId: string;
  installmentNumber: number;
  dueDate: string;
  principalDue: number;
  interestDue: number;
  totalDue: number;
  paidAmount: number;
  status: InstallmentStatus;
  updatedAt?: unknown;
}

export interface ContractSignature {
  id: string;
  contractId: string;
  signerUid: string;
  signerRole: UserRole;
  signerName: string;
  authMethod: string;
  nationalIdHash: string;
  intentDeclaration: string;
  readStartedAt: string;
  readConfirmedAt: string;
  signatureDataUrl: string;
  documentVersion: number;
  documentHash: string;
  signedAt?: unknown;
}

export interface LoanPayment {
  id: string;
  contractId: string;
  installmentId: string;
  installmentNumber: number;
  submittedByUid: string;
  lenderId: string;
  borrowerId: string;
  amount: number;
  paymentDate: string;
  paymentMethod: 'bank_transfer' | 'promptpay' | 'cash' | 'other';
  referenceNo?: string;
  slipDataUrl?: string;
  slipHash?: string;
  status: PaymentStatus;
  reviewerNote?: string;
  receiptNumber?: string;
  reviewedAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ContractAmendment {
  id: string;
  contractId: string;
  amendmentNumber: number;
  baseVersion: number;
  newVersion: number;
  title: string;
  summary: string;
  newMaturityDate?: string;
  newInterestRate: number;
  newAdditionalTerms?: string;
  proposedByUid: string;
  lenderAccepted: boolean;
  borrowerAccepted: boolean;
  lenderSignedAt?: string;
  borrowerSignedAt?: string;
  amendmentHash: string;
  status: AmendmentStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuditLogEntry {
  id: string;
  contractId: string;
  actorUid: string;
  actorRole: UserRole | 'system';
  actorName: string;
  action: string;
  details: string;
  documentHash?: string;
  timestamp?: unknown;
}

export interface PdpaRequest {
  id: string;
  uid: string;
  requestType: 'access_export' | 'rectification' | 'erasure' | 'restriction';
  reason: string;
  status: 'submitted' | 'completed';
  createdAt?: unknown;
}

export interface CustomInstallmentDraft {
  dueDate: string;
  principalDue: number;
}

export interface LoanCalculationResult {
  principalAmount: number;
  principalThaiText: string;
  annualInterestRate: number;
  durationDays: number;
  totalInterest: number;
  totalRepayable: number;
  fixedMonthlyInstallment?: number;
  stampDutyAmount: number;
  formulaDescription: string;
  legalPassed: boolean;
  legalErrors: string[];
  legalWarnings: string[];
  schedule: Array<{
    installmentNumber: number;
    dueDate: string;
    principalDue: number;
    interestDue: number;
    totalDue: number;
    remainingPrincipalAfter: number;
  }>;
}

export interface UserContractRecord {
  id: string;
  uid: string;
  contractId: string;
  contractNumber: string;
  role: UserRole;
  counterpartyName: string;
  contractDate: string;
  contractYear: number;
  contractMonth: number;
  contractDay: number;
  principalAmount: number;
  status: ContractStatus;
  isDraft: boolean;
  updatedAt?: unknown;
}

