# Security Specification & Payload-First TDD (`security_spec.md`)

## 1. Data Invariants

1. **PII Isolation**: Raw addresses, phone numbers, emails, and masked/hashed national IDs under `/users/{userId}/private/pii` can ONLY be read or written by `request.auth.uid == userId`.
2. **Contract Party Exclusivity**: A `/contracts/{contractId}` document and all its subcollections (`installments`, `signatures`, `payments`, `amendments`, `auditLogs`) can ONLY be read by the contract's `lenderId` or verified `borrowerId`. No public URL or arbitrary signed-in user can read or list contracts they are not a party to.
3. **Thai Legal Rate Cap**: `annualInterestRate` on `/contracts/{contractId}` and `newInterestRate` on amendments MUST satisfy `>= 0 && <= 15`. Any payload exceeding `15%` is rejected at the security rules layer as well as UI/calculator layer.
4. **Invite Verification Binding**: A borrower can only bind themselves (`borrowerId = request.auth.uid`) to a contract if `existing().borrowerId == ""` AND an atomic `getAfter` confirms they simultaneously claimed the contract's `activeInviteId` with matching `borrowerNationalIdHash` and `verificationCodeHash`.
5. **Terminal Contract Locking & Immutable Evidence**: Once `isLocked == true`, contract principal, interest rate, dates, and party snapshots CANNOT be modified. `signatures` and `auditLogs` are strictly append-only (`update` and `delete` denied).
6. **Verified Payment & Disbursement Integrity**: Only the `lenderId` can approve or reject a `LoanPayment`, confirm `disbursementStatus == 'transferred'`, or increment `verifiedPaidTotal`. Borrowers can only submit payments with `status == 'pending_verification'`. Once a payment reaches `'approved'`, it cannot be altered. Rejections require an explicit non-empty reason.
7. **Server-Side PDF DB Authorization**: Both `/api/pdf/contract` and `/api/pdf/receipt` verify the Firebase ID token, re-fetch authoritative contract/installments/signatures/payment records directly from Firebase DB using the authenticated user's token, confirm `uid` is `lenderId` or `borrowerId`, and refuse receipt generation unless `payment.status == 'approved'`.
8. **Temporal & ID Integrity**: All `createdAt`, `updatedAt`, `signedAt`, `timestamp` fields must equal `request.time`. All path IDs must match `^[a-zA-Z0-9_-]{1,128}$`.
9. **Single-Lender Authority**: Only the sole owner recorded at `system/lenderConfig` (or bootstrap lender emails when unconfigured) may create contracts, create/revoke invites, approve payments, close accounts, or list `/borrowers`. Borrowers cannot self-promote to `lender`. `/api/auth/role` verifies Firebase tokens server-side and returns the authoritative role.

## 2. The "Dirty Dozen" Attack Payloads (All Expected: `PERMISSION_DENIED`)

1. **Identity Spoofing on Contract Create**: Authenticated user `attacker` tries to create a contract with `lenderId: "victim_uid"`.
2. **Usurious Interest Bypass**: Lender attempts to create a contract with `annualInterestRate: 24` (> 15% legal cap).
3. **PII Cross-Read**: User A attempts `get(/users/userB/private/pii)`.
4. **Blanket Contract List Scrape**: User attempts `getDocs(collection(db, 'contracts'))` without scoping to `lenderId == uid` or `borrowerId == uid`.
5. **Unauthorized Invite Hijack**: Attacker knows `inviteId` and attempts to claim it with wrong `verifiedNationalIdHash` or `verifiedCodeHash`.
6. **Borrower Self-Approval of Payment**: Borrower creates or updates a payment with `status: 'approved'` and tries to reduce `verifiedPaidTotal` on the contract.
7. **Mutating Locked Contract**: Lender tries to directly update `principalAmount` or `annualInterestRate` on a contract where `isLocked == true`.
8. **Shadow Field Injection**: User includes an undocumented ghost field `{ isVerifiedAdmin: true }` when updating `/users/{uid}`.
9. **Audit Log Tampering**: Lender or borrower attempts to `update` or `delete` an existing entry in `/contracts/{id}/auditLogs/{logId}`.
10. **Signature Forgery**: Lender attempts to create a signature document in `/contracts/{id}/signatures/{sigId}` with `signerUid: borrowerId` and `signerRole: 'borrower'`.
11. **Oversized Document ID Poisoning**: User attempts to write to `/contracts/` using a 300-character ID or invalid characters `../admin`.
12. **Client-Forged Timestamp**: User creates a contract with backdated `createdAt: Timestamp(2020-01-01)` instead of `serverTimestamp()`.
13. **Client-Forged PDF Payload**: Attacker posts tampered principal or `status: 'approved'` payment JSON to `/api/pdf/contract` or `/api/pdf/receipt` expecting forged figures in the generated PDF.
