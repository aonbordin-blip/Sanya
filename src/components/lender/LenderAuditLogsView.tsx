import React, { useEffect, useMemo, useState } from 'react';
import { History, RefreshCw, Search } from 'lucide-react';
import { fetchGlobalAuditLogs } from '../../lib/firestoreService';
import type { AuditLogEntry, LoanContract } from '../../types/loan';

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
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
            <History className="w-5 h-5 text-[#E8B94F]" />
          </div>
          <div>
            <h2 className="text-lg sm:text-xl font-bold">ประวัติการดำเนินการ (Audit Logs)</h2>
            <p className="text-xs text-sky-100">
              บันทึกเหตุการณ์แบบแก้ไขไม่ได้ (Append-only) จากทุกสัญญากู้ยืมในระบบ
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={loadLogs}
          className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/20 text-xs font-semibold cursor-pointer whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>รีเฟรช</span>
        </button>
      </div>

      <div className="bg-white rounded-3xl p-5 border border-slate-200 space-y-4">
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
            className="glass-input !w-auto text-xs font-semibold"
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
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-semibold">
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
        )}
      </div>
    </div>
  );
};
