import type { AppNotification, LoanContract } from '../types/loan';

export interface MessagingChannelStatus {
  isConfigured: boolean;
  providerName: string;
  transportMode: 'none' | 'rtdb_chat' | 'websocket';
  integrationNotice: string;
}

export interface DirectMessageItem {
  id: string;
  contractId: string;
  senderUid: string;
  senderName: string;
  body: string;
  createdAt: string;
}

export interface MessageThreadSummary {
  contractId: string;
  contractNumber: string;
  counterpartyName: string;
  role: 'lender' | 'borrower';
  roleLabel: string;
  lastActivityAt: string;
}

export interface MessagingProviderAdapter {
  getStatus: () => MessagingChannelStatus;
  listThreads: (contracts: LoanContract[], currentUid: string) => MessageThreadSummary[];
}

export function getMessagingIntegrationStatus(): MessagingChannelStatus {
  return {
    isConfigured: false,
    providerName: 'อุ่นใจ ให้ยืม Contract Messaging Channel',
    transportMode: 'none',
    integrationNotice:
      'พร้อมจุดเชื่อมต่อข้อความระหว่างคู่สัญญา (ยังไม่ได้เชื่อมต่อ Realtime Chat Provider ภายนอก — แสดงเฉพาะการแจ้งเตือนเหตุการณ์จริงของสัญญา)',
  };
}

export function buildContractThreadSummaries(
  contracts: LoanContract[],
  currentUid: string
): MessageThreadSummary[] {
  return contracts
    .filter((c) => Boolean(c.lenderId && c.borrowerId))
    .map((c) => {
      const isLender = c.lenderId === currentUid;
      return {
        contractId: c.id,
        contractNumber: c.contractNumber,
        counterpartyName: isLender
          ? c.borrowerSnapshot?.fullName || 'ผู้กู้ตามสัญญา'
          : c.lenderSnapshot?.fullName || 'ผู้ให้กู้ตามสัญญา',
        role: isLender ? 'lender' : 'borrower',
        roleLabel: isLender ? 'ผู้ให้กู้' : 'ผู้กู้',
        lastActivityAt:
          c.lenderSignedAt ||
          c.borrowerSignedAt ||
          c.disbursementTransferredAt ||
          c.contractDate,
      };
    });
}

export function mapNotificationsToContractAlerts(
  notifications: AppNotification[]
): AppNotification[] {
  return [...notifications].sort((a, b) =>
    String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
  );
}
