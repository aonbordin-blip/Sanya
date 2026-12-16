import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  reload,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  AlertCircle,
  CheckCircle2,
  FileCheck2,
  Lock,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';

interface AuthScreenProps {
  pendingInviteToken?: string | null;
  unverifiedUser?: User | null;
  onUserVerified?: () => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  pendingInviteToken,
  unverifiedUser,
  onUserVerified,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/popup-closed-by-user') {
        setErrorMsg('ยกเลิกการเข้าสู่ระบบด้วย Google');
      } else if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        setErrorMsg(
          `โดเมนนี้ยังไม่ได้รับอนุญาตใน Firebase Authentication (${host}) กรุณาเพิ่มโดเมนนี้ใน Authorized domains ของโปรเจกต์`
        );
      } else {
        setErrorMsg(`ไม่สามารถเข้าสู่ระบบด้วย Google ได้: ${err?.message || code}`);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (!email.trim() || !password) {
      setErrorMsg('กรุณากรอกอีเมลและรหัสผ่านให้ครบถ้วน');
      return;
    }

    if (mode === 'register') {
      if (password.length < 8) {
        setErrorMsg('รหัสผ่านต้องมีความยาวอย่างน้อย 8 ตัวอักษรเพื่อความปลอดภัย');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('รหัสผ่านและการยืนยันรหัสผ่านไม่ตรงกัน');
        return;
      }
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      } else {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await sendEmailVerification(cred.user);
        setInfoMsg(
          'สร้างบัญชีสำเร็จ ระบบได้ส่งลิงก์ยืนยันตัวตนไปยังอีเมลของท่านแล้ว กรุณายืนยันอีเมลก่อนเข้าใช้งาน'
        );
      }
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/operation-not-allowed') {
        setErrorMsg(
          'โปรเจกต์ Firebase นี้ยังไม่ได้เปิดใช้งานผู้ให้บริการ Email/Password ใน Firebase Console กรุณาใช้ปุ่มเข้าสู่ระบบด้วย Google ด้านบน'
        );
      } else if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found'
      ) {
        setErrorMsg('อีเมลหรือรหัสผ่านไม่ถูกต้อง');
      } else if (code === 'auth/email-already-in-use') {
        setErrorMsg('อีเมลนี้ถูกใช้งานแล้ว กรุณาเข้าสู่ระบบ');
      } else {
        setErrorMsg(`เกิดข้อผิดพลาด: ${err?.message || code}`);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!unverifiedUser) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      await sendEmailVerification(unverifiedUser);
      setInfoMsg('ส่งอีเมลยืนยันตัวตนอีกครั้งเรียบร้อยแล้ว กรุณาตรวจสอบกล่องจดหมายหรือโฟลเดอร์สแปม');
    } catch (err: any) {
      setErrorMsg(`ไม่สามารถส่งอีเมลซ้ำได้ในขณะนี้: ${err?.message || ''}`);
    } finally {
      setLoading(false);
    }
  };

  const handleRefreshVerification = async () => {
    if (!unverifiedUser) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      await reload(unverifiedUser);
      if (unverifiedUser.emailVerified) {
        // Force fresh ID token so Firestore security rules immediately see email_verified: true
        await unverifiedUser.getIdToken(true);
        onUserVerified?.();
      } else {
        setErrorMsg('ยังตรวจไม่พบการยืนยันอีเมล กรุณาคลิกลิงก์ในอีเมลของท่านก่อน');
      }
    } catch (err: any) {
      setErrorMsg(`ตรวจสอบสถานะไม่สำเร็จ: ${err?.message || ''}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh flex flex-col lg:flex-row">
      {/* Atmospheric Hero Panel */}
      <div className="relative lg:w-1/2 min-h-[210px] sm:min-h-[250px] lg:min-h-dvh bg-[#071326] overflow-hidden flex flex-col justify-between p-6 sm:p-8 lg:p-14 text-white">
        <img
          src="/src/assets/images/login_fintech_trust_1797348094853.jpg"
          alt="สถาปัตยกรรมทางการเงินสมัยใหม่"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-55"
        />
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#071326] via-[#0F2547]/75 to-[#071326]/65"
          aria-hidden="true"
        />

        <div className="relative z-10 flex items-center justify-between gap-2">
          <span className="font-display text-xl font-bold tracking-tight text-white">
            SanyaTrust
          </span>
          <span className="text-xs text-sky-200 font-medium text-right">
            ระบบสัญญาอิเล็กทรอนิกส์ส่วนบุคคล
          </span>
        </div>

        <div className="relative z-10 max-w-xl my-5 lg:my-0">
          <h1 className="text-xl sm:text-2xl lg:text-4xl font-bold leading-snug text-white mb-2.5 sm:mb-4">
            จัดทำและบริหารสัญญากู้ยืมเงินระหว่างบุคคลอย่างโปร่งใสตามกฎหมายไทย
          </h1>
          <p className="text-xs sm:text-sm lg:text-base text-slate-200 leading-relaxed mb-5 lg:mb-8">
            รองรับการคำนวณดอกเบี้ยภายใต้เพดานร้อยละ 15 ต่อปีโดยไม่ทบต้น การลงลายมือชื่ออิเล็กทรอนิกส์พร้อมบันทึก Document Hash และเอกสาร PDF มาตรฐาน A4
          </p>

          <div className="hidden sm:grid sm:grid-cols-3 gap-3.5 pt-5 border-t border-white/15">
            <div className="rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 p-3.5">
              <div className="flex items-center gap-2 text-sky-300 text-xs font-semibold mb-1">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>ป.พ.พ. มาตรา 653–655</span>
              </div>
              <p className="text-xs text-slate-200/90">
                ตรวจเพดานดอกเบี้ยและรูปแบบหลักฐานเป็นหนังสือ
              </p>
            </div>
            <div className="rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 p-3.5">
              <div className="flex items-center gap-2 text-sky-300 text-xs font-semibold mb-1">
                <FileCheck2 className="w-4 h-4 shrink-0" />
                <span>พ.ร.บ.ธุรกรรมฯ 2544</span>
              </div>
              <p className="text-xs text-slate-200/90">
                เก็บหลักฐานเจตนา เวลา และค่า Hash ตรวจสอบได้
              </p>
            </div>
            <div className="rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 p-3.5">
              <div className="flex items-center gap-2 text-sky-300 text-xs font-semibold mb-1">
                <Lock className="w-4 h-4 shrink-0" />
                <span>คุ้มครองข้อมูล PDPA</span>
              </div>
              <p className="text-xs text-slate-200/90">
                แยกข้อมูลส่วนบุคคล ปกปิดเลขบัตร และจำกัดสิทธิ์
              </p>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-[11px] sm:text-xs text-slate-300">
          เครื่องมือช่วยร่างสัญญาสำหรับบุคคลธรรมดาเป็นครั้งคราว ควรให้ผู้เชี่ยวชาญตรวจสอบก่อนใช้งานจริง
        </div>
      </div>

      {/* Right Frosted Glass Auth Form Panel */}
      <div className="lg:w-1/2 flex-1 flex items-center justify-center p-4 sm:p-8 lg:p-14">
        <div className="w-full max-w-md glass-panel rounded-3xl p-5 sm:p-8">
          {pendingInviteToken && (
            <div className="mb-5 p-4 rounded-2xl border border-sky-200/80 bg-sky-50/80 backdrop-blur-md text-sky-950 text-sm">
              <p className="font-semibold mb-1">ท่านกำลังเปิดลิงก์เชิญทำสัญญากู้ยืมเงิน</p>
              <p className="text-xs text-sky-900 leading-relaxed">
                กรุณาเข้าสู่ระบบหรือสมัครสมาชิกด้วยบัญชีของท่านก่อน เพื่อเข้าสู่ขั้นตอนยืนยันตัวตนด้วยเลขบัตรประชาชนและรหัสยืนยัน 6 หลัก
              </p>
            </div>
          )}

          {unverifiedUser ? (
            <div className="space-y-4">
              <div className="flex items-center gap-3 text-[#0F2547]">
                <div className="w-10 h-10 rounded-2xl glass-inset flex items-center justify-center shrink-0">
                  <Mail className="w-5 h-5 text-[#0284C7]" />
                </div>
                <h2 className="text-lg font-bold">กรุณายืนยันอีเมลของท่าน</h2>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">
                บัญชี <span className="font-mono text-slate-900 break-all">{unverifiedUser.email}</span>{' '}
                จำเป็นต้องยืนยันอีเมลก่อนเข้าถึงข้อมูลสัญญาเพื่อความปลอดภัย
              </p>

              {errorMsg && (
                <div className="p-3.5 rounded-2xl border border-red-200 bg-red-50/90 text-red-800 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}
              {infoMsg && (
                <div className="p-3.5 rounded-2xl border border-emerald-200 bg-emerald-50/90 text-emerald-800 text-xs flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{infoMsg}</span>
                </div>
              )}

              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleRefreshVerification}
                  className="w-full min-h-[46px] px-4 glass-btn-navy text-sm font-semibold rounded-2xl transition-all disabled:opacity-50 cursor-pointer"
                >
                  ฉันยืนยันอีเมลแล้ว (ตรวจสอบสถานะ)
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleResendVerification}
                  className="w-full min-h-[44px] px-4 glass-btn-ghost text-sm font-medium rounded-2xl transition-all disabled:opacity-50 cursor-pointer"
                >
                  ส่งอีเมลยืนยันอีกครั้ง
                </button>
                <button
                  type="button"
                  onClick={() => void signOut(auth)}
                  className="w-full min-h-[40px] text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  ออกจากระบบและใช้อีเมลอื่น
                </button>
              </div>
            </div>
          ) : (
            <div>
              <div className="mb-6">
                <h2 className="text-xl sm:text-2xl font-bold text-[#0F2547] mb-1.5">
                  {mode === 'login' ? 'เข้าสู่ระบบ SanyaTrust' : 'สมัครสมาชิกใหม่'}
                </h2>
                <p className="text-xs sm:text-sm text-slate-600">
                  เลือกเข้าสู่ระบบได้ทั้งในบทบาทผู้ให้กู้และผู้กู้ภายใต้ความปลอดภัยมาตรฐานสากล
                </p>
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleLogin}
                className="w-full min-h-[48px] flex items-center justify-center gap-3 px-4 rounded-2xl glass-btn-ghost text-sm font-semibold text-slate-800 transition-all disabled:opacity-50 cursor-pointer"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                ดำเนินการต่อด้วยบัญชี Google (แนะนำ)
              </button>

              <div className="relative my-5">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-300/60" />
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="px-3 text-slate-500 bg-white/80 backdrop-blur-sm rounded-lg">
                    หรือใช้อีเมลและรหัสผ่าน
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1 p-1 glass-inset rounded-2xl mb-5">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setErrorMsg(null);
                  }}
                  className={`flex-1 min-h-[40px] text-xs font-semibold rounded-xl transition-all cursor-pointer ${
                    mode === 'login'
                      ? 'bg-white text-[#0F2547] shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  เข้าสู่ระบบ
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setErrorMsg(null);
                  }}
                  className={`flex-1 min-h-[40px] text-xs font-semibold rounded-xl transition-all cursor-pointer ${
                    mode === 'register'
                      ? 'bg-white text-[#0F2547] shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  สมัครสมาชิกใหม่
                </button>
              </div>

              {errorMsg && (
                <div className="mb-4 p-3.5 rounded-2xl border border-red-200 bg-red-50/90 text-red-800 text-xs flex items-start gap-2 leading-relaxed">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}
              {infoMsg && (
                <div className="mb-4 p-3.5 rounded-2xl border border-emerald-200 bg-emerald-50/90 text-emerald-800 text-xs flex items-start gap-2 leading-relaxed">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{infoMsg}</span>
                </div>
              )}

              <form onSubmit={handleEmailSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    อีเมล
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="glass-input"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    รหัสผ่าน
                  </label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="อย่างน้อย 8 ตัวอักษร"
                    className="glass-input"
                  />
                </div>
                {mode === 'register' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      ยืนยันรหัสผ่านอีกครั้ง
                    </label>
                    <input
                      type="password"
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="กรอกรหัสผ่านซ้ำ"
                      className="glass-input"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[48px] px-4 glass-btn-primary text-sm font-semibold rounded-2xl transition-all disabled:opacity-50 cursor-pointer"
                >
                  {loading
                    ? 'กำลังดำเนินการ...'
                    : mode === 'login'
                      ? 'เข้าสู่ระบบด้วยอีเมล'
                      : 'ลงทะเบียนบัญชีผู้ใช้'}
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
