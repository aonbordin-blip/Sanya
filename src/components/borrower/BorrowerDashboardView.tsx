import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  FilePlus2,
  FileText,
  KeyRound,
  Receipt,
  ShieldCheck,
  Upload,
  Wallet,
} from 'lucide-react';
import { cancelLoanRequest } from '../../lib/firestoreService';
import { downloadContractPdf } from '../../lib/pdfClient';
import {
  CONTRACT_STATUS_LABELS,
  DETAILED_CONTRACT_STATUS_LABELS,
  formatCurrencyTHB,
  formatThaiDate,
  generateBorrowerCode,
  getDetailedContractStatus,
  isInstallmentOverdue,
  PAYMENT_STATUS_LABELS,
} from '../../lib/thaiLegal';
import type {
  LoanContract,
  LoanInstallment,
  LoanPayment,
  LoanRequest,
} from '../../types/loan';
import { MarqueeText } from '../MarqueeText';

interface BorrowerDashboardViewProps {
  uid: string;
  displayName: string;
  contracts: LoanContract[];
  myLoanRequests: LoanRequest[];
  installmentsMap: Record<string, LoanInstallment[]>;
  paymentsMap: Record<string, LoanPayment[]>;
  onOpenContract: (contractId: string) => void;
  onGoLoanRequest: () => void;
  onGoContracts: () => void;
  onGoSchedule: () => void;
  onGoSubmitPayment: (contractId?: string, installmentId?: string) => void;
  onGoPaymentHistory: () => void;
  onOpenInviteToken: (rawInput: string) => void;
}

export const BorrowerDashboardView: React.FC<BorrowerDashboardViewProps> = ({
  uid,
  displayName,
  contracts,
  myLoanRequests,
  installmentsMap,
  paymentsMap,
  onOpenContract,
  onGoLoanRequest,
  onGoContracts,
  onGoSchedule,
  onGoSubmitPayment,
  onGoPaymentHistory,
  onOpenInviteToken,
}) => {
  const [inviteInput, setInviteInput] = useState('');
  const [downloadingContractId, setDownloadingContractId] = useState<string | null>(null);
  const [cancellingReqId, setCancellingReqId] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const borrowerCode = useMemo(() => generateBorrowerCode(uid), [uid]);

  const ownContracts = useMemo(
    () => contracts.filter((c) => c.borrowerId === uid),
    [contracts, uid]
  );

  const activeContracts = useMemo(
    () => ownContracts.filter((c) => c.status === 'active'),
    [ownContracts]
  );

  const pendingSignatureContracts = useMemo(
    () =>
      ownContracts.filter(
        (c) => c.status === 'pending_borrower' || c.status === 'pending_lender'
      ),
    [ownContracts]
  );

  const remainingPrincipal = useMemo(() => {
    return activeContracts.reduce((sum, c) => {
      const rem = Math.max(
        0,
        (Number(c.principalAmount) || 0) - (Number(c.verifiedPaidPrincipal) || 0)
      );
      return sum + rem;
    }, 0);
  }, [activeContracts]);

  const nextInstallment = useMemo(() => {
    const candidates: Array<{
      contract: LoanContract;
      inst: LoanInstallment;
      remainingDue: number;
      overdue: boolean;
    }> = [];
    const todayIso = new Date().toISOString().slice(0, 10);

    for (const c of activeContracts) {
      const insts = installmentsMap[c.id] || [];
      for (const inst of insts) {
        if (
          inst.status === 'unpaid' ||
          inst.status === 'partial' ||
          inst.status === 'overdue'
        ) {
          const remainingDue = Math.max(
            0,
            (Number(inst.totalDue) || 0) - (Number(inst.paidAmount) || 0)
          );
          candidates.push({
            contract: c,
            inst,
            remainingDue,
            overdue: isInstallmentOverdue(inst, todayIso),
          });
        }
      }
    }

    candidates.sort((a, b) =>
      String(a.inst.dueDate || '').localeCompare(String(b.inst.dueDate || ''))
    );
    return candidates[0] || null;
  }, [activeContracts, installmentsMap]);

  const allPayments = useMemo(() => {
    const list: Array<{ payment: LoanPayment; contract: LoanContract }> = [];
    for (const c of ownContracts) {
      const payments = paymentsMap[c.id] || [];
      for (const p of payments) {
        list.push({ payment: p, contract: c });
      }
    }
    return list.sort((a, b) =>
      String(b.payment.createdAt || '').localeCompare(String(a.payment.createdAt || ''))
    );
  }, [ownContracts, paymentsMap]);

  const pendingVerificationStats = useMemo(() => {
    const pending = allPayments.filter(
      (item) => item.payment.status === 'pending_verification'
    );
    const total = pending.reduce((sum, item) => sum + (Number(item.payment.amount) || 0), 0);
    return { count: pending.length, total };
  }, [allPayments]);

  const primaryActionContract = activeContracts[0] || ownContracts[0] || null;

  const handleDownloadPrimaryPdf = async () => {
    if (!primaryActionContract) return;
    setDownloadingContractId(primaryActionContract.id);
    setPdfError(null);
    try {
      await downloadContractPdf({
        contract: primaryActionContract,
        installments: installmentsMap[primaryActionContract.id] || [],
        verifyUrl: `${window.location.origin}/?contract=${primaryActionContract.id}`,
      });
    } catch (err: any) {
      setPdfError(err?.message || 'ไม่สามารถดาวน์โหลดไฟล์ PDF สัญญาได้');
    } finally {
      setDownloadingContractId(null);
    }
  };

  const handleClaimInvite = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteInput.trim()) return;
    onOpenInviteToken(inviteInput.trim());
    setInviteInput('');
  };

  return (
    <div className="space-y-5">
      {/* Hero Greeting Card */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="sanya-hero-shimmer bg-gradient-to-br from-[#062B59] via-[#0B4383] to-[#0866D8] text-white rounded-3xl p-4 sm:p-6 shadow-md border border-white/10"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0 flex-1">
            <div className="flex items-center gap-2 text-xs text-sky-200 font-semibold">
              <ShieldCheck className="w-4 h-4 text-[#E8B94F] shrink-0" />
              <span>พื้นที่ผู้กู้ (Borrower Portal) · รหัส {borrowerCode}</span>
            </div>
            <h1 className="text-lg sm:text-2xl font-extrabold tracking-tight">
              <MarqueeText text={`สวัสดีคุณ ${displayName}`} />
            </h1>
            <p className="text-xs text-sky-100/90 leading-relaxed">
              ตรวจสอบสัญญากู้ยืม ตารางค่างวด ยื่นคำขอกู้เงินใหม่ และส่งหลักฐานการชำระเงินถึงผู้ให้กู้โดยตรง
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onGoLoanRequest}
              className="min-h-[44px] px-4 py-2.5 bg-[#E8B94F] hover:bg-[#dca93a] text-[#062B59] rounded-2xl text-xs font-extrabold flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer shadow-sm"
            >
              <FilePlus2 className="w-4 h-4 shrink-0" />
              <span>ยื่นคำขอกู้เงิน</span>
            </button>

            {nextInstallment ? (
              <button
                type="button"
                onClick={() =>
                  onGoSubmitPayment(nextInstallment.contract.id, nextInstallment.inst.id)
                }
                className="min-h-[44px] px-4 py-2.5 bg-white/15 hover:bg-white/25 text-white border border-white/25 rounded-2xl text-xs font-bold flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Upload className="w-4 h-4 shrink-0" />
                <span>ส่งหลักฐานงวดถัดไป</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onGoContracts}
                className="min-h-[44px] px-4 py-2.5 bg-white/15 hover:bg-white/25 text-white border border-white/25 rounded-2xl text-xs font-bold flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <FileText className="w-4 h-4 shrink-0" />
                <span>ดูสัญญาของฉัน</span>
              </button>
            )}
          </div>
        </div>
      </motion.section>

      {/* Pending Signature Banner */}
      {pendingSignatureContracts.length > 0 && (
        <section className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-950 space-y-0.5">
              <div className="font-bold">
                มี {pendingSignatureContracts.length} สัญญาที่รอการดำเนินการลงนาม
              </div>
              <p className="text-amber-800 leading-relaxed">
                {pendingSignatureContracts[0].status === 'pending_borrower'
                  ? `สัญญา ${pendingSignatureContracts[0].contractNumber} รอคุณอ่านเงื่อนไขและลงลายมือชื่ออิเล็กทรอนิกส์`
                  : `สัญญา ${pendingSignatureContracts[0].contractNumber} คุณลงนามแล้ว กำลังรอผู้ให้กู้ลงนามล็อกเอกสาร`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOpenContract(pendingSignatureContracts[0].id)}
            className="min-h-[44px] px-4 bg-[#062B59] hover:bg-[#083874] text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>
              {pendingSignatureContracts[0].status === 'pending_borrower'
                ? 'อ่านและลงนามสัญญา'
                : 'ดูสถานะสัญญา'}
            </span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </section>
      )}

      {/* KPI Grid (Compact 2x2 / 4-col Real Data) */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
        <motion.button
          type="button"
          onClick={onGoContracts}
          whileHover={{ y: -2 }}
          whileTap={{ scale: 0.985 }}
          className="bg-white rounded-2xl border border-slate-200 hover:border-[#0866D8]/35 p-3.5 sm:p-4 text-left space-y-1 min-w-0 cursor-pointer sanya-card-interactive"
        >
          <div className="flex items-center justify-between text-[11px] sm:text-xs text-slate-500 font-semibold gap-1">
            <span className="min-w-0 flex-1">
              <MarqueeText text="สัญญาที่มีผล" />
            </span>
            <FileText className="w-4 h-4 text-[#0866D8] shrink-0" />
          </div>
          <div className="text-lg sm:text-2xl font-extrabold text-[#062B59] font-mono tabular-nums break-words">
            {activeContracts.length} <span className="text-[11px] font-sans font-semibold text-slate-500">สัญญา</span>
          </div>
          <div className="text-[10px] sm:text-[11px] text-slate-500">
            <MarqueeText text={`ทั้งหมด ${ownContracts.length} สัญญาในระบบ`} />
          </div>
        </motion.button>

        <motion.button
          type="button"
          onClick={onGoSchedule}
          whileHover={{ y: -2 }}
          whileTap={{ scale: 0.985 }}
          className="bg-gradient-to-br from-[#EAF4FF] to-[#F5F9FF] rounded-2xl border border-[#0866D8]/25 hover:border-[#0866D8]/50 p-3.5 sm:p-4 text-left space-y-1 min-w-0 cursor-pointer sanya-card-interactive"
        >
          <div className="flex items-center justify-between text-[11px] sm:text-xs text-[#062B59] font-semibold gap-1">
            <span className="min-w-0 flex-1">
              <MarqueeText text="เงินต้นคงเหลือ" />
            </span>
            <Wallet className="w-4 h-4 text-[#0866D8] shrink-0" />
          </div>
          <div className="text-lg sm:text-2xl font-extrabold text-[#0866D8] font-mono tabular-nums break-words">
            {formatCurrencyTHB(remainingPrincipal)} <span className="text-[11px] font-sans font-semibold">฿</span>
          </div>
          <div className="text-[10px] sm:text-[11px] text-[#062B59]/75">
            <MarqueeText text="เฉพาะสัญญาที่กำลังผ่อนชำระ" />
          </div>
        </motion.button>

        <motion.button
          type="button"
          onClick={onGoSchedule}
          whileHover={{ y: -2 }}
          whileTap={{ scale: 0.985 }}
          className={`rounded-2xl border p-3.5 sm:p-4 text-left space-y-1 min-w-0 cursor-pointer sanya-card-interactive ${
            nextInstallment?.overdue
              ? 'bg-red-50/70 border-red-200 hover:border-red-300'
              : 'bg-white border-slate-200 hover:border-[#0866D8]/35'
          }`}
        >
          <div className="flex items-center justify-between text-[11px] sm:text-xs text-slate-500 font-semibold gap-1">
            <span className="min-w-0 flex-1">
              <MarqueeText text="งวดถัดไป" />
            </span>
            <Calendar
              className={`w-4 h-4 shrink-0 ${
                nextInstallment?.overdue ? 'text-red-600' : 'text-[#0866D8]'
              }`}
            />
          </div>
          {nextInstallment ? (
            <>
              <div className="text-lg sm:text-2xl font-extrabold text-[#062B59] font-mono tabular-nums break-words">
                {formatCurrencyTHB(nextInstallment.remainingDue)}{' '}
                <span className="text-[11px] font-sans font-semibold text-slate-500">฿</span>
              </div>
              <div
                className={`text-[10px] sm:text-[11px] font-semibold ${
                  nextInstallment.overdue ? 'text-red-700' : 'text-slate-600'
                }`}
              >
                <MarqueeText
                  text={`งวดที่ ${nextInstallment.inst.installmentNumber} · ครบกำหนด ${formatThaiDate(
                    nextInstallment.inst.dueDate
                  )}${nextInstallment.overdue ? ' (เกินกำหนด)' : ''}`}
                />
              </div>
            </>
          ) : (
            <>
              <div className="text-base sm:text-lg font-extrabold text-emerald-700">
                <MarqueeText text="ไม่มีงวดค้างชำระ" />
              </div>
              <div className="text-[10px] sm:text-[11px] text-slate-500">
                <MarqueeText text="ไม่พบงวดค้างชำระในขณะนี้" />
              </div>
            </>
          )}
        </motion.button>

        <motion.button
          type="button"
          onClick={onGoPaymentHistory}
          whileHover={{ y: -2 }}
          whileTap={{ scale: 0.985 }}
          className="bg-white rounded-2xl border border-slate-200 hover:border-amber-300 p-3.5 sm:p-4 text-left space-y-1 min-w-0 cursor-pointer sanya-card-interactive"
        >
          <div className="flex items-center justify-between text-[11px] sm:text-xs text-slate-500 font-semibold gap-1">
            <span className="min-w-0 flex-1">
              <MarqueeText text="รอตรวจสอบสลิป" />
            </span>
            <Clock className="w-4 h-4 text-amber-600 shrink-0" />
          </div>
          <div className="text-lg sm:text-2xl font-extrabold text-[#062B59] font-mono tabular-nums break-words">
            {pendingVerificationStats.count}{' '}
            <span className="text-[11px] font-sans font-semibold text-slate-500">รายการ</span>
          </div>
          <div className="text-[10px] sm:text-[11px] text-slate-500 tabular-nums">
            <MarqueeText text={`ยอดรวม ${formatCurrencyTHB(pendingVerificationStats.total)} บาท`} />
          </div>
        </motion.button>
      </section>

      {/* Quick Actions */}
      <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
        <h2 className="text-sm font-extrabold text-[#062B59]">การดำเนินการด่วน</h2>
        {pdfError && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
            {pdfError}
          </div>
        )}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
          <button
            type="button"
            onClick={onGoLoanRequest}
            className="min-h-[46px] px-4 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-extrabold flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <FilePlus2 className="w-4 h-4 text-amber-700 shrink-0" />
            <span>ยื่นคำขอกู้เงิน</span>
          </button>

          <button
            type="button"
            disabled={!primaryActionContract}
            onClick={() => primaryActionContract && onOpenContract(primaryActionContract.id)}
            className="min-h-[46px] px-4 rounded-xl bg-[#EAF4FF] hover:bg-sky-100 disabled:opacity-50 text-[#062B59] text-xs font-bold flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <FileText className="w-4 h-4 text-[#0866D8] shrink-0" />
            <span>ดูรายละเอียดสัญญา</span>
          </button>

          <button
            type="button"
            onClick={onGoSchedule}
            className="min-h-[46px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#062B59] text-xs font-bold flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Calendar className="w-4 h-4 text-[#0D9488] shrink-0" />
            <span>ดูตารางชำระ</span>
          </button>

          <button
            type="button"
            onClick={() =>
              onGoSubmitPayment(
                nextInstallment?.contract.id || primaryActionContract?.id,
                nextInstallment?.inst.id
              )
            }
            className="min-h-[46px] px-4 rounded-xl bg-[#0866D8] hover:bg-[#0756B8] text-white text-xs font-bold flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-4 h-4 shrink-0" />
            <span>ส่งหลักฐานการชำระ</span>
          </button>

          <button
            type="button"
            disabled={!primaryActionContract || downloadingContractId !== null}
            onClick={() => void handleDownloadPrimaryPdf()}
            className="col-span-2 lg:col-span-1 min-h-[46px] px-4 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 text-[#062B59] text-xs font-bold flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4 text-[#062B59] shrink-0" />
            <span>
              {downloadingContractId ? 'กำลังสร้าง PDF...' : 'ดาวน์โหลดสัญญา PDF'}
            </span>
          </button>
        </div>
      </section>

      {/* My Loan Requests Tracker */}
      {myLoanRequests.length > 0 && (
        <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[#062B59]">
              <ClipboardList className="w-4 h-4 text-[#0866D8]" />
              <h2 className="text-sm font-extrabold">สถานะคำขอกู้เงินของฉัน ({myLoanRequests.length})</h2>
            </div>
            <button
              type="button"
              onClick={onGoLoanRequest}
              className="text-xs font-bold text-[#0866D8] hover:underline whitespace-nowrap cursor-pointer"
            >
              + ยื่นคำขอใหม่
            </button>
          </div>
          <div className="space-y-2.5">
            {myLoanRequests.slice(0, 5).map((req) => {
              const badgeCls =
                req.status === 'approved'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : req.status === 'rejected'
                    ? 'bg-red-50 text-red-800 border-red-200'
                    : req.status === 'cancelled'
                      ? 'bg-slate-100 text-slate-600 border-slate-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200';
              const badgeText =
                req.status === 'approved'
                  ? 'อนุมัติแล้ว'
                  : req.status === 'rejected'
                    ? 'ไม่ผ่านการอนุมัติ'
                    : req.status === 'cancelled'
                      ? 'ยกเลิกคำขอแล้ว'
                      : 'รอผู้ให้กู้พิจารณา';
              return (
                <div
                  key={req.id}
                  className="p-3.5 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-[#0866D8]">
                        {req.requestNumber}
                      </span>
                      <span className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${badgeCls}`}>
                        {badgeText}
                      </span>
                    </div>
                    <div className="text-slate-600">
                      ยื่นเมื่อ {formatThaiDate(req.requestDate)} · ผ่อน {req.monthlyCount || 12} งวด
                      {req.reviewerNote ? ` · หมายเหตุ: ${req.reviewerNote}` : ''}
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    <div className="font-mono font-extrabold text-sm text-[#062B59] tabular-nums">
                      {formatCurrencyTHB(req.approvedAmount || req.principalAmount)} ฿
                    </div>
                    {req.status === 'pending_review' && (
                      <button
                        type="button"
                        disabled={cancellingReqId === req.id}
                        onClick={async () => {
                          setCancellingReqId(req.id);
                          try {
                            await cancelLoanRequest(req.id);
                          } finally {
                            setCancellingReqId(null);
                          }
                        }}
                        className="min-h-[34px] px-3 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {cancellingReqId === req.id ? 'กำลังยกเลิก...' : 'ยกเลิกคำขอ'}
                      </button>
                    )}
                    {req.status === 'approved' && req.contractId && (
                      <button
                        type="button"
                        onClick={() => onOpenContract(req.contractId!)}
                        className="min-h-[34px] px-3 rounded-lg bg-[#0866D8] hover:bg-[#0756B8] text-white font-bold cursor-pointer inline-flex items-center gap-1"
                      >
                        <span>เปิดสัญญา</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Claim Invite Link/Token Box */}
      <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
        <div className="flex items-start gap-2.5">
          <KeyRound className="w-4 h-4 text-[#0866D8] shrink-0 mt-0.5" />
          <div>
            <h2 className="text-sm font-extrabold text-[#062B59]">
              เปิดลิงก์คำเชิญเพื่อยืนยันสัญญาใหม่
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              หากได้รับลิงก์เชิญหรือรหัสคำเชิญจากผู้ให้กู้ กรุณาวางเพื่อยืนยันตัวตนด้วยเลขบัตรประชาชนและรหัส PIN 6 หลัก
            </p>
          </div>
        </div>
        <form onSubmit={handleClaimInvite} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={inviteInput}
            onChange={(e) => setInviteInput(e.target.value)}
            placeholder="วางลิงก์คำเชิญ (?invite=...) หรือรหัสคำเชิญ"
            className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-xs text-[#062B59] focus:outline-none focus:border-[#0866D8]"
          />
          <button
            type="submit"
            disabled={!inviteInput.trim()}
            className="min-h-[44px] px-5 bg-[#062B59] hover:bg-[#083874] disabled:opacity-50 text-white rounded-xl text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            ตรวจสอบคำเชิญ
          </button>
        </form>
      </section>

      {/* Own Contracts Quick Summary + Recent Payments */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Recent Contracts */}
        <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-extrabold text-[#062B59]">สัญญาล่าสุดของฉัน</h2>
            <button
              type="button"
              onClick={onGoContracts}
              className="text-xs font-bold text-[#0866D8] hover:underline whitespace-nowrap cursor-pointer"
            >
              ดูทั้งหมด
            </button>
          </div>

          {ownContracts.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 space-y-1">
              <p className="font-semibold text-slate-700">ยังไม่มีสัญญากู้ยืมในบัญชีของคุณ</p>
              <p>กรุณาเปิดลิงก์คำเชิญจากผู้ให้กู้ด้านบนเพื่อยืนยันตัวตนและผูกสัญญา</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {ownContracts.slice(0, 4).map((c) => {
                const detailed = getDetailedContractStatus(c);
                const statusLabel =
                  DETAILED_CONTRACT_STATUS_LABELS[detailed] ||
                  CONTRACT_STATUS_LABELS[c.status] ||
                  c.status;
                const remPrincipal = Math.max(
                  0,
                  (Number(c.principalAmount) || 0) - (Number(c.verifiedPaidPrincipal) || 0)
                );
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onOpenContract(c.id)}
                    className="w-full text-left p-3.5 rounded-xl border border-slate-200 hover:border-[#0866D8] hover:bg-[#F5F8FC] transition-colors cursor-pointer space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-[#062B59] tabular-nums">
                        {c.contractNumber}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-[11px] font-bold text-[#062B59]">
                        {statusLabel}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
                      <span className="min-w-0 flex-1">
                        <MarqueeText text={`ผู้ให้กู้: ${c.lenderSnapshot?.fullName || '-'}`} />
                      </span>
                      <span className="font-bold text-[#062B59] tabular-nums shrink-0">
                        คงเหลือ {formatCurrencyTHB(remPrincipal)} ฿
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Recent Payments */}
        <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-extrabold text-[#062B59]">รายการส่งหลักฐานล่าสุด</h2>
            <button
              type="button"
              onClick={onGoPaymentHistory}
              className="text-xs font-bold text-[#0866D8] hover:underline whitespace-nowrap cursor-pointer"
            >
              ประวัติทั้งหมด
            </button>
          </div>

          {allPayments.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 space-y-1">
              <Receipt className="w-6 h-6 text-slate-300 mx-auto" />
              <p>ยังไม่มีประวัติการส่งหลักฐานการชำระเงิน</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {allPayments.slice(0, 5).map(({ payment, contract }) => {
                const isApproved = payment.status === 'approved';
                const isRejected = payment.status === 'rejected';
                return (
                  <div
                    key={payment.id}
                    className="p-3 rounded-xl border border-slate-200 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="text-xs font-bold text-[#062B59]">
                        <MarqueeText
                          text={`${contract.contractNumber} · งวดที่ ${payment.installmentNumber}`}
                        />
                      </div>
                      <div className="text-[11px] text-slate-500">
                        วันที่โอน {formatThaiDate(payment.paymentDate)}
                      </div>
                    </div>
                    <div className="text-right shrink-0 space-y-0.5">
                      <div className="text-xs font-extrabold text-[#062B59] tabular-nums">
                        {formatCurrencyTHB(payment.amount)} ฿
                      </div>
                      <div
                        className={`inline-flex items-center gap-1 text-[11px] font-bold ${
                          isApproved
                            ? 'text-emerald-700'
                            : isRejected
                              ? 'text-red-700'
                              : 'text-amber-700'
                        }`}
                      >
                        {isApproved && <CheckCircle2 className="w-3 h-3" />}
                        <span>{PAYMENT_STATUS_LABELS[payment.status]}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
