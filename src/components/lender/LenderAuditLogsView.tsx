import React, { useEffect, useMemo, useState } from 'react';
import { History, RefreshCw, Search } from 'lucide-react';
import { fetchGlobalAuditLogs } from '../../lib/firestoreService';
import type { AuditLogEntry, LoanContract } from '../../types/loan';
import { MarqueeText } from '../MarqueeText';

interface LenderAuditLogsViewProps {
  contracts: LoanContract[];
  onSelectContract: (contractId: string) => void;
}

export const LenderAuditLogsView: React.FC<LenderAuditLogsViewProps> = ({
  contracts,
  onSelectContract,
}) => {
  const [logs, setLogs] = useState<Array<AuditLogEntry & { contractNumber?: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [actionFilter, setActionFilter] = useState<string>('all');

  const loadLogs = async () => {
    setLoading(true);
    try {
      const data = await fetchGlobalAuditLogs(contracts);
      setLogs(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadLogs();
  }, [contracts]);

  const distinctActions = useMemo(() => {
    const set = new Set<string>();
    for (const l of logs) {
      if (l.action) set.add(l.action);
    }
    return Array.from(set).sort();
  }, [logs]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return logs.filter((l) => {
      if (actionFilter !== 'all' && l.action !== actionFilter) return false;
      if (!q) return true;
      return (
        (l.contractNumber || '').toLowerCase().includes(q) ||
        l.actorName.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q) ||
        l.details.toLowerCase().includes(q)
      );
    });
  }, [logs, actionFilter, searchQuery]);

  return (
    <div className="space-y-5">
      <div className="royal-wave-header rounded-3xl p-5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
            <History className="w-5 h-5 text-[#E8B94F]" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-xl font-bold leading-snug">
              ประวัติการดำเนินการ (Audit Logs)
            </h2>
            <p className="text-xs text-sky-100 leading-relaxed mt-0.5">
              บันทึกเหตุการณ์แบบแก้ไขไม่ได้ (Append-only) จากทุกสัญญากู้ยืมในระบบ
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={loadLogs}
          className="w-fit self-start sm:self-center inline-flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/20 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>รีเฟรช</span>
        </button>
      </div>

      <div className="bg-white rounded-3xl p-4 sm:p-5 border border-slate-200 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหาเลขสัญญา ชื่อผู้ดำเนินการ หรือรายละเอียด..."
              className="glass-input !pl-10"
            />
          </div>
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            aria-label="กรองตามประเภทเหตุการณ์"
            className="glass-input sm:!w-auto text-xs font-semibold"
          >
            <option value="all">ทุกประเภทกิจกรรม ({logs.length})</option>
            {distinctActions.map((act) => (
              <option key={act} value={act}>
                {act}
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <p className="py-10 text-center text-xs text-slate-500">กำลังโหลดบันทึกประวัติ...</p>
        ) : filteredLogs.length === 0 ? (
          <p className="py-10 text-center text-xs text-slate-500">ไม่พบประวัติการดำเนินการ</p>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden space-y-2.5">
              {filteredLogs.slice(0, 150).map((log) => (
                <button
                  key={`${log.contractId}-${log.id}`}
                  type="button"
                  onClick={() => onSelectContract(log.contractId)}
                  className="w-full text-left rounded-2xl border border-slate-200 bg-[#F8FAFD] hover:border-[#0866D8]/40 p-3.5 space-y-1.5 cursor-pointer transition-colors"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono font-bold text-[#0866D8] min-w-0 flex-1">
                      <MarqueeText text={log.contractNumber || log.contractId} />
                    </span>
                    <span className="font-mono text-slate-500 shrink-0">
                      {typeof log.timestamp === 'string'
                        ? log.timestamp.replace('T', ' ').slice(0, 16)
                        : '-'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="font-mono font-bold text-[#062B59]">{log.action}</span>
                    <span className="text-slate-400">·</span>
                    <span className="font-semibold text-slate-700">{log.actorName}</span>
                    <span className="text-[11px] text-slate-500">
                      ({log.actorRole === 'lender' ? 'ผู้ให้กู้' : log.actorRole === 'borrower' ? 'ผู้กู้' : 'ระบบ'})
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed break-words">
                    {log.details}
                  </p>
                </button>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[740px] text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 font-semibold whitespace-nowrap">
                    <th className="py-3 px-3">วัน-เวลา</th>
                    <th className="py-3 px-3">เลขสัญญา</th>
                    <th className="py-3 px-3">ผู้ดำเนินการ</th>
                    <th className="py-3 px-3">กิจกรรม</th>
                    <th className="py-3 px-3">รายละเอียด</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredLogs.slice(0, 150).map((log) => (
                    <tr
                      key={`${log.contractId}-${log.id}`}
                      onClick={() => onSelectContract(log.contractId)}
                      className="hover:bg-[#F5F8FC] cursor-pointer"
                    >
                      <td className="py-3 px-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                        {typeof log.timestamp === 'string'
                          ? log.timestamp.replace('T', ' ').slice(0, 19)
                          : '-'}
                      </td>
                      <td className="py-3 px-3 font-mono font-bold text-[#0866D8] whitespace-nowrap">
                        {log.contractNumber || log.contractId}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-[#062B59]">{log.actorName}</div>
                        <div className="text-[11px] text-slate-500">
                          {log.actorRole === 'lender'
                            ? 'ผู้ให้กู้'
                            : log.actorRole === 'borrower'
                              ? 'ผู้กู้'
                              : 'ระบบ'}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono font-semibold text-[#062B59] whitespace-nowrap">
                        {log.action}
                      </td>
                      <td className="py-3 px-3 text-slate-700 max-w-md">{log.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
