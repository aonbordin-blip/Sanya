import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  Wallet,
} from 'lucide-react';
import { fetchContractsInstallmentsMap } from '../lib/firestoreService';
import {
  CONTRACT_STATUS_LABELS,
  formatCurrencyTHB,
  formatThaiDate,
  round2,
} from '../lib/thaiLegal';
import type {
  LoanContract,
  LoanInstallment,
  UserRole,
} from '../types/loan';

interface ScheduleHubViewProps {
  uid: string;
  role: UserRole;
  contracts: LoanContract[];
  onBack: () => void;
  onSelectContract: (contractId: string) => void;
  onGoApplyOrCreate: () => void;
}

export const ScheduleHubView: React.FC<ScheduleHubViewProps> = ({
  uid,
  role,
  contracts,
  onBack,
  onSelectContract,
  onGoApplyOrCreate,
}) => {
  const myContracts = useMemo(
    () =>
      contracts.filter((c) =>
        (role === 'lender' ? c.lenderId === uid : c.borrowerId === uid) &&
        c.status !== 'draft' &&
        c.status !== 'cancelled'
      ),
    [contracts, role, uid]
  );

  const [installmentsMap, setInstallmentsMap] = useState<Record<string, LoanInstallment[]>>({});
  const [loading, setLoading] = useState(false);

  const contractIdsKey = useMemo(
    () => myContracts.map((c) => c.id).join(','),
    [myContracts]
  );

  useEffect(() => {
    if (myContracts.length === 0) {
      setInstallmentsMap({});
      return;
    }
    let cancelled = false;
    setLoading(true);
    void fetchContractsInstallmentsMap(myContracts.map((c) => c.id))
      .then((res) => {
        if (!cancelled) setInstallmentsMap(res);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [contractIdsKey, myContracts]);

  const summary = useMemo(() => {
    const totalRepayable = round2(
      myContracts.reduce((sum, c) => sum + (c.totalRepayable || 0), 0)
    );
    const totalPaid = round2(
      myContracts.reduce((sum, c) => sum + (c.verifiedPaidTotal || 0), 0)
    );
    const totalRemaining = Math.max(0, round2(totalRepayable - totalPaid));

    let nextDueDate = '';
    let nextDueAmount = 0;
    for (const c of myContracts) {
      const list = installmentsMap[c.id] || [];
      const unpaid = list.find((i) => i.status !== 'paid');
      if (unpaid && (!nextDueDate || unpaid.dueDate < nextDueDate)) {
        nextDueDate = unpaid.dueDate;
        nextDueAmount = Math.max(0, round2(unpaid.totalDue - (unpaid.paidAmount || 0)));
      }
    }
    return { totalRemaining, totalPaid, nextDueDate, nextDueAmount };
  }, [myContracts, installmentsMap]);

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      {/* Header */}
      <div className="royal-wave-header rounded-3xl px-5 py-4 text-white flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="min-w-[42px] min-h-[42px] -ml-1 flex items-center justify-center rounded-xl hover:bg-white/15 cursor-pointer shrink-0"
            aria-label="ย้อนกลับ"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold truncate">
              {role === 'lender' ? 'ตารางรับชำระเงินตามสัญญา' : 'ตารางการชำระเงิน'}
            </h2>
            <p className="text-xs text-sky-100 truncate">
              ตรวจสอบกำหนดชำระรายงวด ยอดคงเหลือ และแจ้งชำระเงิน
            </p>
          </div>
        </div>
        <Calendar className="w-6 h-6 text-amber-300 shrink-0" />
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-white rounded-2xl p-4 border border-sky-100 shadow-xs">
          <div className="text-xs text-slate-500">ยอดคงเหลือทั้งหมด</div>
          <div className="text-xl font-extrabold font-mono tabular-nums text-[#0F2547] mt-1">
            {formatCurrencyTHB(summary.totalRemaining)} ฿
          </div>
        </div>
        <div className="bg-white rounded-2xl p-4 border border-sky-100 shadow-xs">
          <div className="text-xs text-slate-500">ชำระยืนยันแล้วรวม</div>
          <div className="text-xl font-extrabold font-mono tabular-nums text-emerald-700 mt-1">
            {formatCurrencyTHB(summary.totalPaid)} ฿
          </div>
        </div>
        <div className="bg-white rounded-2xl p-4 border border-sky-100 shadow-xs">
          <div className="text-xs text-slate-500">งวดถัดไปที่ใกล้ถึง</div>
          <div className="text-base font-extrabold font-mono tabular-nums text-[#0D47B8] mt-1">
            {summary.nextDueDate
              ? `${formatThaiDate(summary.nextDueDate)} (${formatCurrencyTHB(summary.nextDueAmount)} ฿)`
              : 'ยังไม่มีงวดค้างชำระ'}
          </div>
        </div>
      </div>

      {loading ? (
        <div className="bg-white rounded-3xl p-8 text-center text-xs text-slate-500 border border-sky-100">
          กำลังโหลดตารางงวดชำระเงิน...
        </div>
      ) : myContracts.length === 0 ? (
        <div className="bg-white rounded-3xl p-8 text-center space-y-3 border border-sky-100 shadow-xs">
          <Wallet className="w-10 h-10 text-[#0D47B8]/60 mx-auto" />
          <div className="text-sm font-bold text-[#0F2547]">
            ยังไม่มีตารางการชำระเงินในระบบ
          </div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {role === 'borrower'
              ? 'เมื่อท่านยื่นคำขอสินเชื่อและผู้ให้กู้อนุมัติสร้างสัญญาแล้ว ตารางงวดรายเดือนทั้งหมดจะแสดงที่นี่'
              : 'เมื่อท่านอนุมัติคำขอกู้หรือสร้างสัญญาใหม่ ตารางรับชำระเงินจะปรากฏที่นี่โดยอัตโนมัติ'}
          </p>
          <button
            type="button"
            onClick={onGoApplyOrCreate}
            className="inline-flex items-center gap-2 px-5 min-h-[44px] royal-btn text-xs font-bold rounded-2xl cursor-pointer"
          >
            <span>{role === 'borrower' ? 'สมัครสินเชื่อเลย' : 'สร้างสัญญาใหม่'}</span>
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {myContracts.map((contract) => {
            const insts = installmentsMap[contract.id] || [];
            const counterparty =
              role === 'lender'
                ? contract.borrowerSnapshot.fullName
                : contract.lenderSnapshot.fullName;
            const remaining = Math.max(
              0,
              round2(contract.totalRepayable - (contract.verifiedPaidTotal || 0))
            );
            return (
              <div
                key={contract.id}
                className="bg-white rounded-3xl p-5 shadow-[0_12px_28px_-16px_rgba(13,71,184,0.16)] border border-sky-100 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold font-mono text-[#0F2547]">
                        {contract.contractNumber}
                      </span>
                      <span className="text-xs font-bold text-[#0D47B8]">
                        · {CONTRACT_STATUS_LABELS[contract.status]}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      คู่สัญญา: {counterparty} · คงเหลือ{' '}
                      <strong className="font-mono tabular-nums text-[#0F2547]">
                        {formatCurrencyTHB(remaining)} บาท
                      </strong>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectContract(contract.id)}
                    className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[40px] royal-btn text-xs font-bold rounded-xl cursor-pointer whitespace-nowrap"
                  >
                    <span>
                      {contract.status === 'active'
                        ? role === 'borrower'
                          ? 'แจ้งชำระ / แนบสลิป'
                          : 'ตรวจสอบสลิป / ปิดยอด'
                        : 'เปิดดูรายละเอียดสัญญา'}
                    </span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                {insts.length === 0 ? (
                  <p className="text-xs text-slate-500">ไม่พบรายการงวดย่อยในสัญญานี้</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {insts.map((inst) => {
                      const isPaid = inst.status === 'paid';
                      const isPending = inst.status === 'pending_verification';
                      return (
                        <div
                          key={inst.id}
                          className={`rounded-2xl p-3 border text-xs flex items-center justify-between gap-2 ${
                            isPaid
                              ? 'bg-emerald-50/70 border-emerald-200'
                              : isPending
                                ? 'bg-amber-50/70 border-amber-200'
                                : 'bg-slate-50/80 border-slate-200/80'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-[#0F2547]">
                              งวดที่ {inst.installmentNumber} · {formatThaiDate(inst.dueDate)}
                            </div>
                            <div className="font-mono tabular-nums text-slate-600 mt-0.5">
                              {formatCurrencyTHB(inst.totalDue)} บาท
                            </div>
                          </div>
                          <div className="shrink-0">
                            {isPaid ? (
                              <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                                <CheckCircle2 className="w-4 h-4" />
                                ชำระแล้ว
                              </span>
                            ) : isPending ? (
                              <span className="inline-flex items-center gap-1 text-amber-700 font-bold">
                                <Clock className="w-4 h-4" />
                                รอตรวจ
                              </span>
                            ) : (
                              <span className="text-slate-600 font-semibold">รอชำระ</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
