import React, { useState } from 'react';
import {
  Building2,
  Check,
  Copy,
  Download,
  QrCode,
  ShieldCheck,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { LenderPaymentChannel } from '../../types/loan';

interface PaymentChannelsModalProps {
  open: boolean;
  channels: LenderPaymentChannel[];
  lenderName?: string;
  onClose: () => void;
}

async function copyTextSafely(text: string): Promise<boolean> {
  const clean = text.trim();
  if (!clean) return false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(clean);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = clean;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function downloadDataUrlImage(dataUrl: string, filename: string): void {
  try {
    const parts = dataUrl.split(',');
    if (parts.length === 2) {
      const mimeMatch = /^data:([^;]+);base64$/i.exec(parts[0]);
      const mime = mimeMatch?.[1] || 'image/png';
      const byteStr = atob(parts[1]);
      const bytes = new Uint8Array(byteStr.length);
      for (let i = 0; i < byteStr.length; i++) {
        bytes[i] = byteStr.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: mime });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
      return;
    }
  } catch {
    // Direct fallback below
  }
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export const PaymentChannelsModal: React.FC<PaymentChannelsModalProps> = ({
  open,
  channels,
  lenderName,
  onClose,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [downloadedId, setDownloadedId] = useState<string | null>(null);

  const handleCopy = async (channel: LenderPaymentChannel) => {
    const ok = await copyTextSafely(channel.accountNumber);
    if (ok) {
      setCopiedId(channel.id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === channel.id ? null : prev));
      }, 2200);
    }
  };

  const handleDownloadQr = (channel: LenderPaymentChannel, index: number) => {
    if (!channel.qrCodeDataUrl) return;
    const isJpeg = channel.qrCodeDataUrl.startsWith('data:image/jpeg');
    const ext = isJpeg ? 'jpg' : 'png';
    const safeAcc = (channel.accountNumber || `${index + 1}`).replace(/[^a-zA-Z0-9_-]/g, '');
    downloadDataUrlImage(channel.qrCodeDataUrl, `SanyaTrust-QR-${safeAcc}.${ext}`);
    setDownloadedId(channel.id);
    window.setTimeout(() => {
      setDownloadedId((prev) => (prev === channel.id ? null : prev));
    }, 2200);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-t-3xl sm:rounded-3xl border border-slate-200 max-w-lg w-full max-h-[88vh] flex flex-col shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="royal-wave-header px-5 py-4 text-white flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                  <QrCode className="w-5 h-5 text-[#E8B94F]" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-extrabold leading-snug">
                    ช่องทางการชำระเงินผู้ให้กู้
                  </h3>
                  <p className="text-[11px] text-sky-100 truncate">
                    {lenderName
                      ? `บัญชีรับชำระของ ${lenderName}`
                      : 'กดคัดลอกเลขบัญชีหรือดาวน์โหลด QR Code เพื่อโอนชำระ'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="ปิดหน้าต่างช่องทางชำระเงิน"
                className="min-w-[38px] min-h-[38px] rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center text-white cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
              {channels.length === 0 ? (
                <div className="py-10 px-4 text-center space-y-2 rounded-2xl bg-[#F5F8FC] border border-slate-200">
                  <Building2 className="w-9 h-9 text-slate-300 mx-auto" />
                  <div className="text-sm font-bold text-[#062B59]">
                    ยังไม่มีช่องทางรับชำระที่บันทึกไว้
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed max-w-sm mx-auto">
                    ผู้ให้กู้ยังไม่ได้เพิ่มบัญชีธนาคารหรือ QR Code ในระบบ กรุณาติดต่อสอบถามเลขบัญชีรับชำระจากผู้ให้กู้โดยตรง
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {channels.map((ch, idx) => {
                    const isCopied = copiedId === ch.id;
                    const isDownloaded = downloadedId === ch.id;
                    return (
                      <div
                        key={ch.id || idx}
                        className="rounded-2xl border border-[#0866D8]/20 bg-gradient-to-br from-[#F7FAFF] via-white to-[#F4F8FD] p-4 space-y-3.5 shadow-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-9 h-9 rounded-xl bg-[#EAF4FF] text-[#0866D8] flex items-center justify-center shrink-0">
                              <Building2 className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs sm:text-sm font-extrabold text-[#062B59] break-words">
                                {ch.bankName || 'ช่องทางรับชำระ'}
                              </div>
                              <div className="text-xs text-slate-600 break-words">
                                ชื่อบัญชี: <strong className="text-[#062B59]">{ch.accountName || '-'}</strong>
                              </div>
                            </div>
                          </div>
                          {ch.isDefault && (
                            <span className="px-2.5 py-0.5 rounded-lg bg-[#062B59] text-[#E8B94F] text-[10px] font-bold shrink-0">
                              ช่องทางหลัก
                            </span>
                          )}
                        </div>

                        {/* Account Number Copy Box */}
                        <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-white border border-slate-200">
                          <div className="min-w-0">
                            <div className="text-[10px] font-semibold text-slate-500">
                              เลขที่บัญชี / พร้อมเพย์
                            </div>
                            <div className="text-sm sm:text-base font-extrabold font-mono text-[#062B59] tracking-wide break-all">
                              {ch.accountNumber || '-'}
                            </div>
                          </div>
                          {ch.accountNumber && (
                            <button
                              type="button"
                              onClick={() => void handleCopy(ch)}
                              className={`inline-flex items-center gap-1.5 px-3 min-h-[38px] rounded-xl text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                                isCopied
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-[#0866D8] hover:bg-[#0756B8] text-white'
                              }`}
                            >
                              {isCopied ? (
                                <>
                                  <Check className="w-3.5 h-3.5" />
                                  <span>คัดลอกแล้ว</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  <span>คัดลอกเลขบัญชี</span>
                                </>
                              )}
                            </button>
                          )}
                        </div>

                        {/* QR Code Card & Download */}
                        {ch.qrCodeDataUrl && (
                          <div className="rounded-xl bg-white border border-slate-200 p-3.5 flex flex-col items-center gap-3">
                            <img
                              src={ch.qrCodeDataUrl}
                              alt={`QR Code ${ch.bankName}`}
                              className="w-48 h-48 sm:w-52 sm:h-52 object-contain rounded-xl border border-slate-100 bg-white p-1"
                            />
                            <button
                              type="button"
                              onClick={() => handleDownloadQr(ch, idx)}
                              className={`w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 min-h-[40px] rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                                isDownloaded
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-[#062B59] hover:bg-[#093A77] text-white'
                              }`}
                            >
                              {isDownloaded ? (
                                <>
                                  <Check className="w-4 h-4" />
                                  <span>ดาวน์โหลด QR แล้ว</span>
                                </>
                              ) : (
                                <>
                                  <Download className="w-4 h-4 text-[#E8B94F]" />
                                  <span>ดาวน์โหลด QR Code</span>
                                </>
                              )}
                            </button>
                          </div>
                        )}

                        {ch.note && (
                          <div className="text-[11px] text-slate-600 bg-amber-50/75 border border-amber-200/80 rounded-xl px-3 py-2">
                            หมายเหตุ: {ch.note}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="p-3 rounded-xl bg-emerald-50/75 border border-emerald-200 text-[11px] text-emerald-900 flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span className="leading-relaxed">
                  หลังจากโอนเงินเรียบร้อยแล้ว กรุณาเก็บสลิปการโอนและอัปโหลดในเมนู <strong>&ldquo;ส่งหลักฐานการชำระ&rdquo;</strong> เพื่อรอผู้ให้กู้ยืนยันและออกใบรับเงิน
                </span>
              </div>
            </div>

            <div className="p-4 border-t border-slate-100 bg-slate-50/80 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="w-full min-h-[42px] rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-[#062B59] cursor-pointer"
              >
                ปิดหน้าต่าง
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
