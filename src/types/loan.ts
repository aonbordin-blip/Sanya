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

export type DetailedContractStatus =
  | 'draft'
  | 'pending_borrower'
  | 'pending_lender'
  | 'signed_ready'
  | 'repaying'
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

export type LoanRequestStatus = 'pending_review' | 'approved' | 'rejected' | 'cancelled';

export type DisbursementTransferStatus = 'not_ready' | 'awaiting_transfer' | 'transferred';

export type AppNotificationType =
  | 'loan_request_submitted'
  | 'loan_request_approved'
  | 'loan_request_rejected'
  | 'borrower_signed'
  | 'lender_signed'
  | 'disbursement_transferred'
  | 'payment_submitted'
  | 'payment_reviewed'
  | 'contract_closed'
  | 'contract_updated'
  | 'contract_cancelled'
  | 'overdue_7_days';

export type BorrowerAccountStatus = 'active' | 'pending_kyc' | 'suspended';

export interface LenderPaymentChannel {
  id: string;
  bankName: string;
  accountName: string;
  accountNumber: string;
  qrCodeDataUrl?: string;
  note?: string;
  isDefault?: boolean;
  updatedAt?: string;
}

export interface LenderSystemConfig {
  uid: string;
  email: string;
  displayName: string;
  lockedAt: string;
  defaultMaxInterestRate?: number;
  defaultSessionTimeoutMinutes?: number;
  lastSystemWipeAt?: string;
  paymentChannels?: LenderPaymentChannel[];
}

export interface BorrowerPdpaConsentSnapshot {
  collectionAccepted: boolean;
  disclosureAccepted: boolean;
  consentedAt: string;
  consentVersion: string;
  consentedByName?: string;
}

export interface BiometricVerificationProof {
  biometricVerified: boolean;
  biometricMethod: string;
  biometricCredentialId?: string;
  biometricChallengeHash?: string;
  biometricVerifiedAt?: string;
  biometricDeviceInfo?: string;
}

export interface BorrowerRegistryRecord {
  uid: string;
  borrowerCode: string;
  fullName: string;
  phone: string;
  email?: string;
  nationalIdMasked: string;
  nationalIdHash: string;
  registeredAddress?: string;
  currentAddress?: string;
  occupation?: string;
  monthlyIncome?: number;
  accountStatus: BorrowerAccountStatus;
  lenderNote?: string;
  pdpaAccepted?: boolean;
  pdpaCollectionAccepted?: boolean;
  pdpaDisclosureAccepted?: boolean;
  pdpaAcceptedAt?: string;
  pdpaConsentVersion?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface AuthoritativeRoleResponse {
  uid: string;
  email: string;
  emailVerified: boolean;
  role: UserRole;
  lenderConfigured: boolean;
  primaryLenderUid: string | null;
  bootstrapEligible: boolean;
}

export interface UserPublicProfile {
  uid: string;
  displayName: string;
  email?: string;
  authProvider?: string;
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
  adminWipeCodeHash?: string;
  adminWipeCodeUpdatedAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserPrivatePII {
  uid: string;
  fullName: string;
  firstName?: string;
  lastName?: string;
  nationalId?: string;
  nationalIdMasked: string;
  nationalIdHash: string;
  registeredAddress: string;
  currentAddress?: string;
  phone: string;
  email?: string;
  occupation?: string;
  monthlyIncome?: number;
  bankName?: string;
  bankAccountNo?: string;
  bankAccountName?: string;
  updatedAt?: unknown;
}

export interface SupportInquiry {
  id: string;
  uid: string;
  name: string;
  phone: string;
  email: string;
  topic: string;
  message: string;
  status: 'submitted' | 'resolved';
  createdAt: string;
}

export interface PartySnapshot {
  fullName: string;
  nationalId?: string;
  nationalIdMasked: string;
  nationalIdHash: string;
  registeredAddress: string;
  currentAddress?: string;
  phone: string;
  email: string;
}

export interface BorrowerKycAttachment {
  label?: string;
  dataUrl: string;
  fileName?: string;
  uploadedAt: string;
}

export interface BorrowerKycDocuments {
  idSelfie?: BorrowerKycAttachment;
  signedIdCopy?: BorrowerKycAttachment;
  bankBook?: BorrowerKycAttachment;
  incomeProof?: BorrowerKycAttachment;
}

export interface LoanRequest {
  id: string;
  requestNumber: string;
  borrowerUid: string;
  borrowerSnapshot: PartySnapshot;
  receivingBankName?: string;
  receivingAccountNo?: string;
  receivingAccountName?: string;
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
  borrowerDocuments?: BorrowerKycDocuments;
  borrowerPdpaConsent?: BorrowerPdpaConsentSnapshot;
  preferredLenderUid?: string;
  preferredLenderEmail?: string;
  status: LoanRequestStatus;
  reviewedByUid?: string;
  reviewedByName?: string;
  reviewerNote?: string;
  approvedAmount?: number;
  approvedInterestRate?: number;
  contractId?: string;
  contractNumber?: string;
  requestDate: string;
  requestTime: string;
  createdAt: string;
  updatedAt: string;
}

export interface AppNotification {
  id: string;
  recipientUid: string;
  type: AppNotificationType;
  title: string;
  message: string;
  contractId?: string;
  requestId?: string;
  isRead: boolean;
  createdAt: string;
}

export interface LoanContract {
  id: string;
  contractNumber: string;
  loanRequestId?: string;
  lenderId: string;
  borrowerId: string;
  activeInviteId: string;
  lenderSnapshot: PartySnapshot;
  borrowerSnapshot: PartySnapshot;
  borrowerReceivingAccount?: string;
  borrowerDocuments?: BorrowerKycDocuments;
  witnessName?: string;
  witnessRelation?: string;
  contractDate: string;
  contractTime?: string;
  contractLocation: string;
  disbursementDate: string;
  disbursementMethod: DisbursementMethod;
  disbursementStatus?: DisbursementTransferStatus;
  disbursementTransferredAt?: string;
  disbursementReferenceNo?: string;
  disbursementSlipDataUrl?: string;
  disbursementNote?: string;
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
  borrowerPdpaConsent?: BorrowerPdpaConsentSnapshot;
  borrowerSignedAt?: string;
  borrowerBiometricVerified?: boolean;
  borrowerBiometricMethod?: string;
  borrowerBiometricCredentialId?: string;
  borrowerBiometricVerifiedAt?: string;
  lenderSignedAt?: string;
  lenderBiometricVerified?: boolean;
  lenderBiometricMethod?: string;
  lenderBiometricCredentialId?: string;
  lenderBiometricVerifiedAt?: string;
  closureType?: 'early_settlement' | 'scheduled_completion';
  closedAt?: string;
  closedNote?: string;
  fieldVisitCount?: number;
  fieldVisitUpdatedAt?: string;
  allowAdditionalLoanRequest?: boolean;
  additionalLoanAllowedAt?: string;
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
  biometricVerified?: boolean;
  biometricMethod?: string;
  biometricCredentialId?: string;
  biometricChallengeHash?: string;
  biometricVerifiedAt?: string;
  biometricDeviceInfo?: string;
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
  contractTime?: string;
  contractYear: number;
  contractMonth: number;
  contractDay: number;
  principalAmount: number;
  status: ContractStatus;
  isDraft: boolean;
  updatedAt?: unknown;
}

export interface PersonDirectoryEntry {
  id: string;
  uid: string;
  roleTag: 'borrower' | 'lender';
  fullName: string;
  nationalId?: string;
  nationalIdMasked: string;
  nationalIdHash: string;
  registeredAddress: string;
  currentAddress?: string;
  phone: string;
  email?: string;
  occupation?: string;
  monthlyIncome?: number;
  lastContractId?: string;
  lastContractNumber?: string;
  lastContractDate?: string;
  lastContractTime?: string;
  updatedAt?: unknown;
}

export interface DateCategoryEntry {
  contractId: string;
  contractNumber: string;
  contractDate: string;
  contractTime: string;
  contractYear: number;
  contractMonth: number;
  contractDay: number;
  role: UserRole;
  status: ContractStatus;
  isDraft: boolean;
  lenderName: string;
  borrowerName: string;
  principalAmount: number;
  annualInterestRate: number;
  totalInterest: number;
  totalRepayable: number;
  updatedAt?: unknown;
}

