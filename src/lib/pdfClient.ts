import { getAuthIdToken } from './firestoreService';
import type {
  ContractSignature,
  LoanContract,
  LoanInstallment,
  LoanPayment,
} from '../types/loan';

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 60_000);
}

export async function downloadContractPdf(params: {
  contract: Partial<LoanContract> & { contractNumber: string; lenderId: string };
  installments: Array<Partial<LoanInstallment>>;
  signatures?: ContractSignature[];
  verifyUrl?: string;
}): Promise<void> {
  const token = await getAuthIdToken();
  const resp = await fetch('/api/pdf/contract', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      contract: params.contract,
      installments: params.installments,
      signatures: params.signatures || [],
      verifyUrl:
        params.verifyUrl ||
        (params.contract.id
          ? `${window.location.origin}/?contract=${params.contract.id}`
          : window.location.origin),
    }),
  });

  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error(err.error || 'สร้างไฟล์ PDF สัญญาไม่สำเร็จ');
  }

  const blob = await resp.blob();
  const version = params.contract.version || 1;
  triggerBlobDownload(
    blob,
    `loan-contract-${params.contract.contractNumber}-v${version}.pdf`
  );
}

export async function downloadReceiptPdf(params: {
  contract: LoanContract;
  payment: LoanPayment;
  remainingTotal: number;
}): Promise<void> {
  const token = await getAuthIdToken();
  const resp = await fetch('/api/pdf/receipt', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(params),
  });

  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error(err.error || 'ไม่สามารถสร้างใบรับเงิน PDF ได้');
  }

  const blob = await resp.blob();
  triggerBlobDownload(
    blob,
    `receipt-${params.payment.receiptNumber || params.payment.id}.pdf`
  );
}
