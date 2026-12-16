import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  Eye,
  FilePlus2,
  Receipt,
  Wallet,
  XCircle,
} from 'lucide-react';
import { formatFirestoreErrorMessage } from '../lib/firebase';
import {
  fetchContractsInstallmentsMap,
  fetchContractsPaymentsMap,
  reviewPaymentSubmission,
} from '../lib/firestoreService';
import { downloadReceiptPdf } from '../lib/pdfClient';
import {
  computeInstallmentsWithRemainingPrincipal,
  DETAILED_CONTRACT_STATUS_LABELS,
  formatCurrencyTHB,
  formatThaiDate,
  getDetailedContractStatus,
  INSTALLMENT_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  round2,
  validateRejectionReason,
} from '../lib/thaiLegal';
import type {
  LoanContract,
  LoanInstallment,
  LoanPayment,
  UserRole,
} from '../types/loan';
import { MarqueeText } from './MarqueeText';

interface ScheduleHubViewProps {
  uid: string;
  role: UserRole;
  workspaceMode: 'lender' | 'borrower';
  onChangeWorkspaceMode?: (mode: 'lender' | 'borrower') => void;
  contracts: LoanContract[];
  onBack: () => void;
  onSelectContract: (
    contractId: string,
    initialTab?: 'document' | 'payments' | 'amendments' | 'audit'
  ) => void;
  onGoApplyOrCreate: () => void;
  onGoHome?: () => void;
}

export const ScheduleHubView: React.FC<ScheduleHubViewProps> = ({
  uid,
  workspaceMode,
  onChangeWorkspaceMode,
  contracts,
  onBack,
  onSelectContract,
  onGoApplyOrCreate,
  onGoHome,
}) => {
  const [roleFilter, setRoleFilter] = useState<'all' | 'lender' | 'borrower'>(workspaceMode);

  useEffect(() => {
    setRoleFilter(workspaceMode);
  }, [workspaceMode]);
  const [installmentsMap, setInstallmentsMap] = useState<Record<string, LoanInstallment[]>>({});
  const [paymentsMap, setPaymentsMap] = useState<Record<string, LoanPayment[]>>({});
  const [loading, setLoading] = useState(false);
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [previewSlip, setPreviewSlip] = useState<string | null>(null);
  const [busyPaymentId, setBusyPaymentId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const relevantContracts = useMemo(
    () =>
      contracts.filter((c) => {
        if (c.status === 'draft' || c.status === 'cancelled') return false;
        const isLender = c.lenderId === uid;
        const isBorrower = c.borrowerId === uid;
        if (!isLender && !isBorrower) return false;
        if (roleFilter === 'lender') return isLender;
        if (roleFilter === 'borrower') return isBorrower;
        return true;
      }),
    [contracts, roleFilter, uid]
  );

  const contractIdsKey = useMemo(
    () => relevantContracts.map((c) => c.id).join(','),
    [relevantContracts]
  );

  const loadScheduleAndPayments = useCallback(async () => {
    if (relevantContracts.length === 0) {
      setInstallmentsMap({});
      setPaymentsMap({});
      return;
    }
    setLoading(true);
    try {
      const ids = relevantContracts.map((c) => c.id);
      const [instRes, payRes] = await Promise.all([
        fetchContractsInstallmentsMap(ids),
        fetchContractsPaymentsMap(ids),
      ]);
      setInstallmentsMap(instRes);
      setPaymentsMap(payRes);
    } catch (err) {
      setActionError(`โหลดข้อมูลตารางชำระไม่สำเร็จ: ${formatFirestoreErrorMessage(err)}`);
    } finally {
      setLoading(false);
    }
  }, [relevantContracts]);

  useEffect(() => {
    void loadScheduleAndPayments();
  }, [contractIdsKey, loadScheduleAndPayments]);

  const summary = useMemo(() => {
    const totalRepayable = round2(
      relevantContracts.reduce((sum, c) => sum + (c.totalRepayable || 0), 0)
    );
    const totalPaid = round2(
      relevantContracts.reduce((sum, c) => sum + (c.verifiedPaidTotal || 0), 0)
    );
    const totalRemaining = Math.max(0, round2(totalRepayable - totalPaid));

    let nextDueDate = '';
    let nextDueAmount = 0;
    for (const c of relevantContracts) {
      const list = installmentsMap[c.id] || [];
      const unpaid = list.find((i) => i.status !== 'paid');
      if (unpaid && (!nextDueDate || unpaid.dueDate < nextDueDate)) {
        nextDueDate = unpaid.dueDate;
        nextDueAmount = Math.max(0, round2(unpaid.totalDue - (unpaid.paidAmount || 0)));
      }
    }
    return { totalRemaining, totalPaid, nextDueDate, nextDueAmount };
  }, [relevantContracts, installmentsMap]);

  const pendingVerificationQueue = useMemo(() => {
    const items: Array<{ contract: LoanContract; payment: LoanPayment }> = [];
    for (const c of relevantContracts) {
      if (c.lenderId !== uid) continue;
      const list = paymentsMap[c.id] || [];
      for (const p of list) {
        if (p.status === 'pending_verification') {
          items.push({ contract: c, payment: p });
        }
      }
    }
    return items;
  }, [relevantContracts, paymentsMap, uid]);

  const handleReviewPayment = async (
    contract: LoanContract,
    payment: LoanPayment,
    decision: 'approved' | 'rejected'
  ) => {
    setActionError(null);
    setActionSuccess(null);
    const note = reviewNotes[payment.id] || '';
    if (decision === 'rejected') {
      const check = validateRejectionReason(note);
      if (!check.valid) {
        setActionError(check.error || 'กรุณาระบุเหตุผลการปฏิเสธหลักฐาน');
        return;
      }
    }

    const allInstallments = installmentsMap[contract.id] || [];
    const allPayments = paymentsMap[contract.id] || [];
    const inst = allInstallments.find((i) => i.id === payment.installmentId);
    if (!inst) {
      setActionError('ไม่พบข้อมูลงวดที่ตรงกับหลักฐานนี้');
      return;
    }

    setBusyPaymentId(payment.id);
    try {
      await reviewPaymentSubmission({
        contract,
        installment: inst,
        payment,
        allPayments,
        allInstallments,
        lenderUid: uid,
        lenderName: contract.lenderSnapshot.fullName,
        decision,
        reviewerNote: note,
      });
      setActionSuccess(
        decision === 'approved'
          ? `ยืนยันรับชำระเงินงวดที่ ${payment.installmentNumber} ของสัญญา ${contract.contractNumber} แล้ว`
          : `ปฏิเสธหลักฐานชำระเงินของสัญญา ${contract.contractNumber} แล้ว`
      );
      await loadScheduleAndPayments();
    } catch (err) {
      setActionError(`อัปเดตผลการตรวจสอบไม่สำเร็จ: ${formatFirestoreErrorMessage(err)}`);
    } finally {
      setBusyPaymentId(null);
    }
  };

  const handleDownloadReceipt = async (contract: LoanContract, payment: LoanPayment) => {
    setActionError(null);
    setBusyPaymentId(payment.id);
    try {
      const remaining = Math.max(
        0,
        round2(contract.totalRepayable - (contract.verifiedPaidTotal || 0))
      );
      await downloadReceiptPdf({
        contract,
        payment,
        remainingTotal: remaining,
      });
    } catch (err: any) {
      setActionError(err?.message || 'ดาวน์โหลดใบรับเงินไม่สำเร็จ');
    } finally {
      setBusyPaymentId(null);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      {/* Header */}
      <div
        className={`rounded-3xl px-5 py-5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          roleFilter === 'borrower'
            ? 'bg-gradient-to-r from-[#0B4F6C] via-[#0866D8] to-[#0D9488]'
            : 'royal-wave-header'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="min-w-[42px] min-h-[42px] -ml-1 flex items-center justify-center rounded-xl hover:bg-white/15 cursor-pointer shrink-0"
            aria-label="ย้อนกลับ"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg sm:text-xl font-bold">
              <MarqueeText
                text={
                  roleFilter === 'lender'
                    ? 'ตรวจสลิป & รับชำระเงิน (ฝั่งผู้ให้กู้)'
                    : roleFilter === 'borrower'
                      ? 'ตารางผ่อน & แจ้งโอนชำระ (ฝั่งผู้กู้)'
                      : 'ตารางการชำระเงินและตรวจสอบหลักฐาน'
                }
              />
            </h2>
            <p className="text-xs text-sky-100">
              <MarqueeText
                text={
                  roleFilter === 'lender'
                    ? 'ตรวจสอบสลิปที่ผู้กู้ส่งเข้ามา ยืนยันรับชำระ และออกใบรับเงิน PDF'
                    : roleFilter === 'borrower'
                      ? 'เช็กยอดผ่อนแต่ละงวด เงินต้นคงเหลือ แนบสลิปแจ้งโอน และดาวน์โหลดใบเสร็จ PDF'
                      : 'ตารางผ่อนรายงวด ยอดเงินต้นคงเหลือ ตรวจสอบสลิป อนุมัติ/ปฏิเสธ และดาวน์โหลดใบรับเงิน PDF'
                }
              />
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 bg-white/12 p-1 rounded-2xl border border-white/15 self-start sm:self-auto">
          {(
            [
              { id: 'lender', label: 'ผู้ให้กู้ (รับชำระ)' },
              { id: 'borrower', label: 'ผู้กู้ (ผ่อนชำระ)' },
              { id: 'all', label: 'ทั้งหมด' },
            ] as const
          ).map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => {
                setRoleFilter(r.id);
                if (r.id === 'lender' || r.id === 'borrower') {
                  onChangeWorkspaceMode?.(r.id);
                }
              }}
              className={`px-3 min-h-[34px] rounded-xl text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                roleFilter === r.id ? 'bg-white text-[#062B59]' : 'text-sky-100 hover:bg-white/10'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {actionError && (
        <div className="p-4 rounded-2xl border border-red-200 bg-red-50 text-red-800 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{actionError}</span>
        </div>
      )}
      {actionSuccess && (
        <div className="p-4 rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{actionSuccess}</span>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs">
          <div className="text-xs text-slate-500">
            {roleFilter === 'lender'
              ? 'ยอดรอรับชำระคงเหลือ (ผู้ให้กู้)'
              : roleFilter === 'borrower'
                ? 'ยอดหนี้คงเหลือที่ต้องชำระ (ผู้กู้)'
                : 'ยอดคงเหลือทั้งหมด'}
          </div>
          <div className="text-xl font-extrabold font-mono tabular-nums text-[#062B59] mt-1">
            {formatCurrencyTHB(summary.totalRemaining)} ฿
          </div>
        </div>
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs">
          <div className="text-xs text-slate-500">
            {roleFilter === 'lender'
              ? 'ยอดรับชำระยืนยันแล้ว'
              : roleFilter === 'borrower'
                ? 'ยอดที่ชำระยืนยันแล้ว'
                : 'ชำระยืนยันแล้วรวม'}
          </div>
          <div className="text-xl font-extrabold font-mono tabular-nums text-emerald-700 mt-1">
            {formatCurrencyTHB(summary.totalPaid)} ฿
          </div>
        </div>
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs">
          <div className="text-xs text-slate-500">
            {roleFilter === 'lender' ? 'กำหนดรับชำระถัดไป' : 'งวดถัดไปที่ใกล้ถึง'}
          </div>
          <div className="text-base font-extrabold font-mono tabular-nums text-[#0866D8] mt-1">
            {summary.nextDueDate
              ? `${formatThaiDate(summary.nextDueDate)} (${formatCurrencyTHB(summary.nextDueAmount)} ฿)`
              : 'ยังไม่มีงวดค้างชำระ'}
          </div>
        </div>
      </div>

      {/* Pending Payment Slips Verification Queue (for Lender) */}
      {pendingVerificationQueue.length > 0 && (
        <div className="bg-[#EAF4FF] rounded-3xl p-5 border border-[#0866D8]/25 space-y-3.5">
          <div className="flex items-center gap-2 text-[#062B59]">
            <Clock className="w-5 h-5 text-[#0866D8]" />
            <h3 className="text-sm sm:text-base font-bold">
              หลักฐานการชำระเงินรอผู้ให้กู้ตรวจสอบ ({pendingVerificationQueue.length} รายการ)
            </h3>
          </div>

          <div className="space-y-3">
            {pendingVerificationQueue.map(({ contract, payment }) => (
              <div
                key={payment.id}
                className="bg-white rounded-2xl p-4 border border-slate-200/80 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-bold text-[#062B59]">
                      {contract.contractNumber}
                    </span>
                    <span>·</span>
                    <span className="font-semibold text-[#0866D8]">
                      งวดที่ {payment.installmentNumber}
                    </span>
                    <span>·</span>
                    <span className="font-mono font-bold text-[#062B59] tabular-nums">
                      {formatCurrencyTHB(payment.amount)} บาท
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600">
                    ผู้กู้: {contract.borrowerSnapshot.fullName} · วันที่โอน{' '}
                    {formatThaiDate(payment.paymentDate)}
                    {payment.referenceNo ? ` · อ้างอิง ${payment.referenceNo}` : ''}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {payment.slipDataUrl && (
                    <button
                      type="button"
                      onClick={() => setPreviewSlip(payment.slipDataUrl || null)}
                      className="inline-flex items-center gap-1 px-3 min-h-[38px] rounded-xl border border-slate-200 bg-[#F5F8FC] text-xs font-semibold text-[#062B59] cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      ดูสลิป
                    </button>
                  )}
                  <input
                    type="text"
                    placeholder="หมายเหตุ / เหตุผลหากปฏิเสธ *"
                    value={reviewNotes[payment.id] || ''}
                    onChange={(e) =>
                      setReviewNotes((prev) => ({ ...prev, [payment.id]: e.target.value }))
                    }
                    className="glass-input !min-h-[38px] sm:!w-52 text-xs"
                  />
                  <button
                    type="button"
                    disabled={busyPaymentId === payment.id}
                    onClick={() => void handleReviewPayment(contract, payment, 'approved')}
                    className="inline-flex items-center gap-1 px-3.5 min-h-[38px] bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    อนุมัติ
                  </button>
                  <button
                    type="button"
                    disabled={busyPaymentId === payment.id}
                    onClick={() => void handleReviewPayment(contract, payment, 'rejected')}
                    className="inline-flex items-center gap-1 px-3.5 min-h-[38px] bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-50"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    ปฏิเสธ
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-3xl p-8 text-center text-xs text-slate-500 border border-slate-200/80">
          กำลังโหลดตารางงวดชำระเงินและประวัติสลิป...
        </div>
      ) : relevantContracts.length === 0 ? (
        <div className="bg-white rounded-3xl p-8 text-center space-y-3 border border-slate-200/80 shadow-xs">
          <Wallet className="w-10 h-10 text-[#0866D8]/60 mx-auto" />
          <div className="text-sm font-bold text-[#062B59]">
            {roleFilter === 'borrower'
              ? 'ยังไม่มีตารางผ่อนชำระในฐานะผู้กู้'
              : 'ยังไม่มีตารางรับชำระในฐานะผู้ให้กู้'}
          </div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {roleFilter === 'borrower'
              ? 'หากผู้ให้กู้ส่งลิงก์เชิญให้ท่านแล้ว กรุณาเปิดลิงก์หรือกรอกรหัสคำเชิญในหน้าหลักเพื่อลงนามรับสัญญา'
              : 'เมื่อท่านสร้างสัญญาและลงนามครบทั้งสองฝ่าย ตารางงวดชำระรายเดือน เงินต้นคงเหลือ และสลิปจะปรากฏที่นี่อัตโนมัติ'}
          </p>
          {roleFilter === 'borrower' ? (
            <button
              type="button"
              onClick={onGoHome || onBack}
              className="inline-flex items-center gap-2 px-5 min-h-[44px] rounded-2xl bg-[#0D9488] hover:bg-[#0f766e] text-white text-xs font-bold cursor-pointer"
            >
              <span>กลับหน้าหลักเพื่อกรอกรหัสเชิญ</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onGoApplyOrCreate}
              className="inline-flex items-center gap-2 px-5 min-h-[44px] royal-btn text-xs font-bold rounded-2xl cursor-pointer"
            >
              <FilePlus2 className="w-4 h-4" />
              <span>สร้างสัญญาใหม่</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          {relevantContracts.map((contract) => {
            const isLender = contract.lenderId === uid;
            const insts = computeInstallmentsWithRemainingPrincipal(
              contract.principalAmount,
              installmentsMap[contract.id] || []
            );
            const contractPayments = paymentsMap[contract.id] || [];
            const counterparty = isLender
              ? contract.borrowerSnapshot.fullName
              : contract.lenderSnapshot.fullName;
            const remaining = Math.max(
              0,
              round2(contract.totalRepayable - (contract.verifiedPaidTotal || 0))
            );
            const detailedStatus = getDetailedContractStatus(contract);

            return (
              <div
                key={contract.id}
                className="bg-white rounded-3xl p-5 shadow-xs border border-slate-200/80 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold font-mono text-[#062B59]">
                        {contract.contractNumber}
                      </span>
                      <span
                        className={`text-[11px] font-bold px-2.5 py-0.5 rounded-lg ${
                          isLender
                            ? 'bg-[#062B59] text-[#E8B94F]'
                            : 'bg-[#0D9488] text-white'
                        }`}
                      >
                        {isLender ? 'ฉันเป็นผู้ให้กู้' : 'ฉันเป็นผู้กู้'}
                      </span>
                      <span className="text-xs font-bold text-slate-600">
                        · {DETAILED_CONTRACT_STATUS_LABELS[detailedStatus]}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {isLender ? 'ผู้กู้: ' : 'ผู้ให้กู้: '}
                      {counterparty} · ยอดคงเหลือสุทธิ{' '}
                      <strong className="font-mono tabular-nums text-[#062B59]">
                        {formatCurrencyTHB(remaining)} บาท
                      </strong>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectContract(contract.id, 'payments')}
                    className={`inline-flex items-center justify-center gap-1.5 px-4 min-h-[40px] text-xs font-bold rounded-xl cursor-pointer whitespace-nowrap text-white ${
                      isLender ? 'royal-btn' : 'bg-[#0D9488] hover:bg-[#0f766e]'
                    }`}
                  >
                    <span>
                      {contract.status === 'active'
                        ? isLender
                          ? 'จัดการรับชำระ / ตรวจสลิป'
                          : 'แจ้งชำระ / แนบสลิป'
                        : 'เปิดดูรายละเอียด'}
                    </span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                {/* Full Phase 4F Table: งวดที่ | วันครบกำหนด | เงินต้น | ดอกเบี้ย | ยอดชำระ | เงินต้นคงเหลือ | สถานะ */}
                {insts.length === 0 ? (
                  <p className="text-xs text-slate-500">ไม่พบรายการงวดย่อยในสัญญานี้</p>
                ) : (
                  <div className="overflow-x-auto border border-slate-200/80 rounded-2xl">
                    <table className="w-full text-xs min-w-[660px]">
                      <thead className="bg-[#F5F8FC] border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="py-2.5 px-3 text-left font-semibold">งวดที่</th>
                          <th className="py-2.5 px-3 text-left font-semibold">วันครบกำหนด</th>
                          <th className="py-2.5 px-3 text-right font-semibold">เงินต้น</th>
                          <th className="py-2.5 px-3 text-right font-semibold">ดอกเบี้ย</th>
                          <th className="py-2.5 px-3 text-right font-semibold">ยอดชำระ</th>
                          <th className="py-2.5 px-3 text-right font-semibold">เงินต้นคงเหลือ</th>
                          <th className="py-2.5 px-3 text-left font-semibold">สถานะ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {insts.map((inst) => {
                          const isPaid = inst.status === 'paid';
                          const isPending = inst.status === 'pending_verification';
                          const isOverdue =
                            !isPaid && inst.dueDate < new Date().toISOString().slice(0, 10);
                          return (
                            <tr key={inst.id} className="hover:bg-[#F5F8FC]/60">
                              <td className="py-2.5 px-3 font-mono font-semibold text-[#062B59]">
                                {inst.installmentNumber}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-slate-700">
                                {formatThaiDate(inst.dueDate)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                                {formatCurrencyTHB(inst.principalDue)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                                {formatCurrencyTHB(inst.interestDue)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums text-[#062B59]">
                                {formatCurrencyTHB(inst.totalDue)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                                {formatCurrencyTHB(inst.remainingPrincipalAfter)}
                              </td>
                              <td className="py-2.5 px-3">
                                <span
                                  className={`text-[11px] font-bold ${
                                    isPaid
                                      ? 'text-emerald-700'
                                      : isPending
                                        ? 'text-amber-700'
                                        : isOverdue
                                          ? 'text-red-700'
                                          : 'text-slate-600'
                                  }`}
                                >
                                  {isOverdue && inst.status === 'unpaid'
                                    ? 'เกินกำหนดชำระ'
                                    : INSTALLMENT_STATUS_LABELS[inst.status]}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Transaction History & Receipt PDFs for this contract */}
                {contractPayments.length > 0 && (
                  <div className="pt-2 space-y-2">
                    <div className="text-xs font-bold text-[#062B59] flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-[#0866D8]" />
                      <span>ประวัติธุรกรรมการชำระเงิน ({contractPayments.length})</span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {contractPayments.map((p) => (
                        <div
                          key={p.id}
                          className="p-3 rounded-2xl bg-[#F5F8FC] border border-slate-200/80 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-[#062B59] font-mono tabular-nums">
                              งวด {p.installmentNumber} · {formatCurrencyTHB(p.amount)} ฿
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {formatThaiDate(p.paymentDate)} ·{' '}
                              <span
                                className={
                                  p.status === 'approved'
                                    ? 'text-emerald-700 font-semibold'
                                    : p.status === 'rejected'
                                      ? 'text-red-700 font-semibold'
                                      : 'text-amber-700 font-semibold'
                                }
                              >
                                {PAYMENT_STATUS_LABELS[p.status]}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {p.slipDataUrl && (
                              <button
                                type="button"
                                onClick={() => setPreviewSlip(p.slipDataUrl || null)}
                                className="px-2.5 min-h-[32px] rounded-xl bg-white border border-slate-200 text-[11px] font-semibold text-slate-700 cursor-pointer"
                              >
                                สลิป
                              </button>
                            )}
                            {p.status === 'approved' && (
                              <button
                                type="button"
                                disabled={busyPaymentId === p.id}
                                onClick={() => void handleDownloadReceipt(contract, p)}
                                className="inline-flex items-center gap-1 px-2.5 min-h-[32px] rounded-xl bg-[#062B59] text-white text-[11px] font-semibold cursor-pointer"
                              >
                                <Receipt className="w-3 h-3" />
                                ใบเสร็จ PDF
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Slip Lightbox */}
      {previewSlip && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewSlip(null)}
        >
          <div
            className="bg-white rounded-3xl max-w-lg w-full p-4 sm:p-5 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-[#062B59]">หลักฐานสลิปการโอนเงิน</h4>
              <button
                type="button"
                onClick={() => setPreviewSlip(null)}
                className="px-3 min-h-[36px] rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                ปิดหน้าต่าง
              </button>
            </div>
            <img
              src={previewSlip}
              alt="สลิปการโอนเงิน"
              className="w-full max-h-[70vh] object-contain rounded-2xl border border-slate-200 bg-white"
            />
          </div>
        </div>
      )}
    </div>
  );
};
