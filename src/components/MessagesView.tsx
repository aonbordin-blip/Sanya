import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  ChevronRight,
  FileText,
  Info,
  MessageSquare,
  ShieldCheck,
} from 'lucide-react';
import {
  buildContractThreadSummaries,
  getMessagingIntegrationStatus,
  mapNotificationsToContractAlerts,
} from '../lib/messagingIntegration';
import { formatThaiDate } from '../lib/thaiLegal';
import type { AppNotification, LoanContract } from '../types/loan';
import { MarqueeText } from './MarqueeText';

interface MessagesViewProps {
  uid: string;
  workspaceMode: 'lender' | 'borrower';
  singleRoleMode?: boolean;
  contracts: LoanContract[];
  notifications: AppNotification[];
  onSelectContract: (contractId: string) => void;
  onMarkRead: (notifId: string) => void;
  onMarkAllRead: () => void;
}

export const MessagesView: React.FC<MessagesViewProps> = ({
  uid,
  workspaceMode,
  singleRoleMode = false,
  contracts,
  notifications,
  onSelectContract,
  onMarkRead,
  onMarkAllRead,
}) => {
  const [roleFilter, setRoleFilter] = useState<'all' | 'lender' | 'borrower'>(workspaceMode);
  const [selectedContractId, setSelectedContractId] = useState<string>('all');

  useEffect(() => {
    setRoleFilter(workspaceMode);
    setSelectedContractId('all');
  }, [workspaceMode]);

  const integrationStatus = useMemo(() => getMessagingIntegrationStatus(), []);
  const threads = useMemo(
    () => buildContractThreadSummaries(contracts, uid),
    [contracts, uid]
  );

  const visibleThreads = useMemo(() => {
    if (roleFilter === 'all') return threads;
    return threads.filter((t) => t.role === roleFilter);
  }, [threads, roleFilter]);

  const contractRoleMap = useMemo(() => {
    const map = new Map<string, 'lender' | 'borrower'>();
    for (const c of contracts) {
      if (c.lenderId === uid) map.set(c.id, 'lender');
      else if (c.borrowerId === uid) map.set(c.id, 'borrower');
    }
    return map;
  }, [contracts, uid]);

  const alerts = useMemo(
    () => mapNotificationsToContractAlerts(notifications),
    [notifications]
  );

  const filteredAlerts = useMemo(() => {
    return alerts.filter((a) => {
      if (selectedContractId !== 'all') {
        return a.contractId === selectedContractId;
      }
      if (roleFilter !== 'all' && a.contractId) {
        const r = contractRoleMap.get(a.contractId);
        if (r && r !== roleFilter) return false;
      }
      return true;
    });
  }, [alerts, contractRoleMap, roleFilter, selectedContractId]);

  const unreadCount = useMemo(() => alerts.filter((a) => !a.isRead).length, [alerts]);

  return (
    <div className="space-y-5">
      {/* Workspace-Styled Header */}
      <div
        className={`rounded-3xl px-5 py-5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          workspaceMode === 'lender'
            ? 'royal-wave-header'
            : 'bg-gradient-to-r from-[#0B4F6C] via-[#0866D8] to-[#0D9488]'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
            <MessageSquare className="w-5 h-5 text-[#E8B94F]" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg sm:text-xl font-bold">
              <MarqueeText text="ข้อความและการแจ้งเตือนสัญญา" />
            </h2>
            <p className="text-xs text-sky-100">
              <MarqueeText text="แยกคู่สัญญาและเหตุการณ์แจ้งเตือนระหว่างฝั่งผู้ให้กู้กับฝั่งผู้กู้ชัดเจน" />
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!singleRoleMode && (
            <div className="flex items-center gap-1 bg-white/12 p-1 rounded-2xl border border-white/15">
              {(
                [
                  { id: 'all', label: 'ทั้งหมด' },
                  { id: 'lender', label: 'ฝั่งผู้ให้กู้' },
                  { id: 'borrower', label: 'ฝั่งผู้กู้' },
                ] as const
              ).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    setRoleFilter(r.id);
                    setSelectedContractId('all');
                  }}
                  className={`px-3 min-h-[32px] rounded-xl text-[11px] font-bold cursor-pointer transition-colors whitespace-nowrap ${
                    roleFilter === r.id ? 'bg-white text-[#062B59]' : 'text-sky-100 hover:bg-white/10'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          )}

          {unreadCount > 0 && (
            <button
              type="button"
              onClick={onMarkAllRead}
              className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[40px] rounded-2xl bg-white text-[#062B59] hover:bg-[#EAF4FF] text-xs font-bold whitespace-nowrap cursor-pointer shadow-xs"
            >
              <CheckCheck className="w-4 h-4 text-[#0866D8]" />
              <span>อ่านแล้วทั้งหมด ({unreadCount})</span>
            </button>
          )}
        </div>
      </div>

      {/* Honest Messaging Integration Boundary Notice */}
      <div className="bg-[#EAF4FF] border border-[#0866D8]/20 rounded-2xl p-4 flex items-start gap-3">
        <Info className="w-4 h-4 text-[#0866D8] shrink-0 mt-0.5" />
        <div className="text-xs text-[#062B59] space-y-0.5 leading-relaxed">
          <div className="font-bold">
            {integrationStatus.providerName} · ช่องทางแจ้งเตือนเหตุการณ์สัญญาจริง
          </div>
          <p className="text-slate-600">{integrationStatus.integrationNotice}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Contract Threads Sidebar */}
        <div className="lg:col-span-4 bg-white rounded-3xl p-4 sm:p-5 border border-slate-200/80 shadow-xs space-y-3">
          <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
            <h3 className="text-sm font-bold text-[#062B59]">
              คู่สัญญา ({visibleThreads.length})
            </h3>
          </div>

          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setSelectedContractId('all')}
              className={`w-full text-left px-3.5 py-3 rounded-2xl text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer ${
                selectedContractId === 'all'
                  ? 'bg-[#062B59] text-white'
                  : 'bg-[#F5F8FC] text-[#062B59] hover:bg-[#EAF4FF]'
              }`}
            >
              <span>การแจ้งเตือนในหมวดนี้</span>
              <span className="font-mono text-[11px] opacity-85">{filteredAlerts.length}</span>
            </button>

            {visibleThreads.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500">
                ยังไม่มีคู่สัญญาในบทบาทที่เลือก
              </div>
            ) : (
              visibleThreads.map((thread) => {
                const active = selectedContractId === thread.contractId;
                return (
                  <div
                    key={thread.contractId}
                    className={`rounded-2xl border transition-all ${
                      active
                        ? 'border-[#0866D8] bg-[#EAF4FF]'
                        : 'border-slate-200/80 bg-white hover:border-sky-200'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedContractId(thread.contractId)}
                      className="w-full text-left p-3 cursor-pointer space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#062B59] min-w-0 flex-1">
                          <MarqueeText text={thread.counterpartyName} />
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-lg shrink-0 ${
                            thread.role === 'lender'
                              ? 'bg-[#062B59] text-[#E8B94F]'
                              : 'bg-[#0D9488] text-white'
                          }`}
                        >
                          ฉันเป็น{thread.roleLabel}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 min-w-0">
                        <MarqueeText
                          text={`${thread.contractNumber} · ${formatThaiDate(thread.lastActivityAt)}`}
                        />
                      </div>
                    </button>
                    <div className="px-3 pb-2.5 flex justify-end">
                      <button
                        type="button"
                        onClick={() => onSelectContract(thread.contractId)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0866D8] hover:underline cursor-pointer"
                      >
                        <FileText className="w-3 h-3" />
                        <span>เปิดดูเอกสารสัญญา</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Real Notification / Contract Activity Feed */}
        <div className="lg:col-span-8 bg-white rounded-3xl p-4 sm:p-5 border border-slate-200/80 shadow-xs space-y-3">
          <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
            <div className="flex items-center gap-2 text-[#062B59]">
              <Bell className="w-4 h-4 text-[#0866D8]" />
              <h3 className="text-sm font-bold">
                บันทึกแจ้งเตือนเหตุการณ์สัญญา ({filteredAlerts.length})
              </h3>
            </div>
          </div>

          {filteredAlerts.length === 0 ? (
            <div className="py-12 text-center space-y-2.5">
              <ShieldCheck className="w-10 h-10 text-slate-300 mx-auto" />
              <div className="text-sm font-semibold text-slate-700">
                ยังไม่มีรายการแจ้งเตือนในหมวดนี้
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                เมื่อมีการส่งคำเชิญ ลงนามสัญญา ยืนยันโอนเงิน หรือส่งสลิปชำระเงิน ระบบจะแจ้งเตือนให้คู่สัญญาทั้งสองฝ่ายทราบทันที
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredAlerts.map((alert) => {
                const alertRole = alert.contractId ? contractRoleMap.get(alert.contractId) : undefined;
                const isOverdueAlert = alert.type === 'overdue_7_days';
                return (
                  <div
                    key={alert.id}
                    className={`rounded-2xl border p-4 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      isOverdueAlert
                        ? 'bg-red-50/85 border-red-200'
                        : alert.isRead
                          ? 'bg-white border-slate-200/75'
                          : 'bg-[#EAF4FF]/70 border-[#0866D8]/30'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {isOverdueAlert ? (
                          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                        ) : (
                          !alert.isRead && (
                            <span className="w-2 h-2 rounded-full bg-[#0866D8] shrink-0" />
                          )
                        )}
                        <div
                          className={`text-xs sm:text-sm font-bold min-w-0 flex-1 ${
                            isOverdueAlert ? 'text-red-900' : 'text-[#062B59]'
                          }`}
                        >
                          <MarqueeText text={alert.title} />
                        </div>
                        {isOverdueAlert && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-red-600 text-white">
                            ค้างเกิน 7 วัน
                          </span>
                        )}
                        {alertRole && (
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                              alertRole === 'lender'
                                ? 'bg-[#062B59] text-[#E8B94F]'
                                : 'bg-[#0D9488] text-white'
                            }`}
                          >
                            {alertRole === 'lender' ? 'ฝั่งผู้ให้กู้' : 'ฝั่งผู้กู้'}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">{alert.message}</p>
                      <div className="text-[11px] text-slate-400 font-mono">
                        {alert.createdAt ? formatThaiDate(alert.createdAt.slice(0, 10)) : '-'}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {!alert.isRead && (
                        <button
                          type="button"
                          onClick={() => onMarkRead(alert.id)}
                          className="px-3 min-h-[36px] rounded-xl border border-slate-200 bg-white text-[11px] font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                        >
                          อ่านแล้ว
                        </button>
                      )}
                      {alert.contractId && (
                        <button
                          type="button"
                          onClick={() => {
                            if (!alert.isRead) onMarkRead(alert.id);
                            onSelectContract(alert.contractId!);
                          }}
                          className="inline-flex items-center gap-1 px-3.5 min-h-[36px] royal-btn rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap"
                        >
                          <span>เปิดดูสัญญา</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
