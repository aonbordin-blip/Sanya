import React, { useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  reload,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  FileCheck2,
  HandCoins,
  Landmark,
  Lock,
  LogIn,
  Mail,
  Phone,
  ShieldCheck,
  User as UserIcon,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import heroAdvisorImg from '../assets/images/hero_advisor_trust_1797419212175.jpg';
import { auth, googleProvider } from '../lib/firebase';

export const PENDING_SIGNUP_STORAGE_KEY = 'sanyatrust_pending_signup_v1';
export const WORKSPACE_MODE_STORAGE_KEY = 'sanyatrust_workspace_mode_v1';

interface AuthScreenProps {
  pendingInviteToken?: string | null;
  pendingLenderUid?: string | null;
  unverifiedUser?: User | null;
  onUserVerified?: () => void;
}

type AuthScreenStep = 'splash' | 'welcome' | 'login' | 'register';

const WELCOME_HIGHLIGHTS = [
  {
    title: 'สร้างสัญญากู้ยืมระหว่างบุคคลโดยตรง',
    subtitle: 'กำหนดวงเงิน ดอกเบี้ยตามกฎหมาย และตารางผ่อนชำระชัดเจน พร้อมส่งลิงก์เชิญผู้กู้ยืนยันตัวตน',
  },
  {
    title: 'ลงนามอิเล็กทรอนิกส์ 2 ฝ่าย & PDF ทางการ',
    subtitle: 'ยืนยันตัวตนด้วยเลขบัตรประชาชน 13 หลัก บันทึกค่าแฮช SHA-256 และดาวน์โหลด PDF มาตรฐาน A4',
  },
  {
    title: 'บันทึกหลักฐานโอนเงินและติดตามปิดบัญชี',
    subtitle: 'ตรวจสอบสลิปการชำระ คำนวณยอดคงเหลืออัตโนมัติ และปิดบัญชีล่วงหน้าแบบลดต้นลดดอก',
  },
];

export const AuthScreen: React.FC<AuthScreenProps> = ({
  pendingInviteToken,
  pendingLenderUid,
  unverifiedUser,
  onUserVerified,
}) => {
  const [step, setStep] = useState<AuthScreenStep>(() =>
    pendingInviteToken ? 'register' : 'splash'
  );
  const [selectedRole, setSelectedRole] = useState<'lender' | 'borrower'>(() => {
    if (pendingInviteToken) return 'borrower';
    try {
      const saved = window.localStorage.getItem(WORKSPACE_MODE_STORAGE_KEY);
      if (saved === 'borrower' || saved === 'lender') return saved;
    } catch {
      // Ignore storage access errors
    }
    return 'lender';
  });
  const [slideIdx, setSlideIdx] = useState(0);

  const handleSelectRole = (nextRole: 'lender' | 'borrower') => {
    setSelectedRole(nextRole);
    try {
      window.localStorage.setItem(WORKSPACE_MODE_STORAGE_KEY, nextRole);
    } catch {
      // Ignore storage fallback
    }
  };
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [showPdpaModal, setShowPdpaModal] = useState(false);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    if (step !== 'splash') return;
    const timer = window.setTimeout(() => {
      setStep('welcome');
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [step]);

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

    if (step === 'register') {
      if (!firstName.trim() || !lastName.trim()) {
        setErrorMsg('กรุณากรอกชื่อจริงและนามสกุลให้ครบถ้วน');
        return;
      }
      if (phone.trim().length < 8) {
        setErrorMsg('กรุณากรอกเบอร์โทรศัพท์ที่ติดต่อได้ให้ถูกต้อง');
        return;
      }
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
      if (step === 'login') {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      } else {
        const fullName = `${firstName.trim()} ${lastName.trim()}`.trim();
        try {
          window.localStorage.setItem(
            PENDING_SIGNUP_STORAGE_KEY,
            JSON.stringify({
              firstName: firstName.trim(),
              lastName: lastName.trim(),
              fullName,
              phone: phone.trim(),
              email: email.trim(),
            })
          );
        } catch {
          // Ignore storage fallback
        }

        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (fullName) {
          await updateProfile(cred.user, { displayName: fullName.slice(0, 120) });
        }
        await sendEmailVerification(cred.user);
        setInfoMsg(
          'สร้างบัญชีสำเร็จ ระบบได้ส่งลิงก์ยืนยันตัวตนไปยังอีเมลของท่านแล้ว กรุณายืนยันอีเมลก่อนเข้าใช้งาน'
        );
      }
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/operation-not-allowed') {
        setErrorMsg(
          'โปรเจกต์ Firebase นี้ยังไม่ได้เปิดใช้งานผู้ให้บริการ Email/Password ใน Firebase Console กรุณาใช้ปุ่มเข้าสู่ระบบด้วย Google'
        );
      } else if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found'
      ) {
        setErrorMsg('อีเมลหรือรหัสผ่านไม่ถูกต้อง');
      } else if (code === 'auth/email-already-in-use') {
        setErrorMsg('อีเมลนี้ถูกใช้งานแล้ว กรุณาเปลี่ยนไปหน้าเข้าสู่ระบบ');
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

  const BrandLockup = ({ centered = true }: { centered?: boolean }) => (
    <div className={`flex flex-col ${centered ? 'items-center text-center' : 'items-start'}`}>
      <img
        src="/app-icon.png?v=2"
        alt="SanyaTrust"
        className="w-16 h-16 rounded-2xl object-cover bg-white p-1 shadow-[0_12px_28px_-10px_rgba(6,43,89,0.28)] border border-[#EAF4FF] mb-2.5"
      />
      <div className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">
        <span className="text-[#062B59]">Sanya</span>
        <span className="text-[#E8B94F]">Trust</span>
      </div>
      <p className="text-xs sm:text-sm font-semibold text-[#062B59]/80 mt-0.5">
        จัดการสัญญากู้ยืมอย่างมั่นใจ
      </p>
    </div>
  );

  // Unverified email gate
  if (unverifiedUser) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center p-4 sm:p-8 bg-[#F5F8FC]">
        <div className="w-full max-w-md bg-white rounded-3xl shadow-xl border border-slate-200/80 overflow-hidden">
          <div className="royal-wave-header px-6 py-5 text-white flex items-center gap-3">
            <Mail className="w-6 h-6 text-[#E8B94F] shrink-0" />
            <div>
              <h2 className="text-lg font-bold">กรุณายืนยันอีเมลของท่าน</h2>
              <p className="text-xs text-sky-100">ขั้นตอนยืนยันตัวตนก่อนใช้งาน SanyaTrust</p>
            </div>
          </div>

          <div className="p-6 space-y-4">
            <p className="text-sm text-slate-600 leading-relaxed">
              บัญชี{' '}
              <span className="font-mono font-semibold text-[#062B59] break-all">
                {unverifiedUser.email}
              </span>{' '}
              จำเป็นต้องยืนยันอีเมลก่อนเข้าใช้งานและจัดการสัญญากู้ยืมระหว่างบุคคล
            </p>

            {errorMsg && (
              <div className="p-3.5 rounded-2xl border border-red-200 bg-red-50 text-red-800 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}
            {infoMsg && (
              <div className="p-3.5 rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{infoMsg}</span>
              </div>
            )}

            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                disabled={loading}
                onClick={handleRefreshVerification}
                className="w-full min-h-[48px] royal-btn text-sm font-semibold rounded-2xl disabled:opacity-50 cursor-pointer"
              >
                ฉันยืนยันอีเมลแล้ว (ตรวจสอบสถานะ)
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={handleResendVerification}
                className="w-full min-h-[46px] royal-outline-btn text-sm font-semibold rounded-2xl disabled:opacity-50 cursor-pointer"
              >
                ส่งอีเมลยืนยันอีกครั้ง
              </button>
              <button
                type="button"
                onClick={() => void signOut(auth)}
                className="w-full min-h-[42px] text-xs font-medium text-slate-500 hover:text-[#062B59] cursor-pointer"
              >
                ออกจากระบบและใช้อีเมลอื่น
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // SCREEN A: Splash Screen
  if (step === 'splash') {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center p-6 bg-gradient-to-br from-[#062B59] via-[#093D7E] to-[#0866D8] text-white relative overflow-hidden">
        <div className="relative z-10 flex flex-col items-center text-center max-w-sm space-y-5">
          <div className="w-24 h-24 rounded-3xl bg-white p-2 shadow-[0_24px_48px_-14px_rgba(0,0,0,0.45)] flex items-center justify-center">
            <img
              src="/app-icon.png?v=2"
              alt="SanyaTrust"
              className="w-full h-full object-cover rounded-2xl"
            />
          </div>
          <div className="space-y-2">
            <div className="font-display text-4xl font-extrabold tracking-tight">
              <span className="text-white">Sanya</span>
              <span className="text-[#E8B94F]">Trust</span>
            </div>
            <div className="w-16 h-1 bg-[#E8B94F] rounded-full mx-auto" />
            <p className="text-base font-semibold text-sky-100">
              จัดการสัญญากู้ยืมอย่างมั่นใจ
            </p>
            <p className="text-xs text-sky-200/90 leading-relaxed">
              ระบบจัดทำ ลงนาม และบริหารสัญญากู้ยืมเงินระหว่างบุคคลโดยตรง
            </p>
          </div>
          <button
            type="button"
            onClick={() => setStep('welcome')}
            className="mt-2 px-7 min-h-[46px] rounded-2xl bg-white text-[#062B59] hover:bg-[#EAF4FF] text-sm font-bold inline-flex items-center gap-2 shadow-lg cursor-pointer transition-colors"
          >
            <span>เริ่มต้นใช้งาน</span>
            <ArrowRight className="w-4 h-4 text-[#0866D8]" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh flex flex-col lg:grid lg:grid-cols-12 bg-[#F5F8FC]">
      {/* Desktop Left Showcase Panel */}
      <div className="hidden lg:flex lg:col-span-6 relative overflow-hidden flex-col justify-between p-12 text-white bg-[#062B59]">
        <div
          className="absolute inset-0 opacity-20 bg-cover bg-center"
          style={{ backgroundImage: `url(${heroAdvisorImg})` }}
          aria-hidden="true"
        />
        <div
          className="absolute inset-0 bg-gradient-to-br from-[#062B59]/96 via-[#083B78]/90 to-[#0866D8]/85"
          aria-hidden="true"
        />

        <div className="relative z-10 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img
              src="/app-icon.png?v=2"
              alt="SanyaTrust"
              className="w-10 h-10 rounded-xl object-cover bg-white p-0.5"
            />
            <div>
              <div className="font-display text-xl font-extrabold tracking-tight">
                <span className="text-white">Sanya</span>
                <span className="text-[#E8B94F]">Trust</span>
              </div>
              <div className="text-xs text-sky-200">จัดการสัญญากู้ยืมอย่างมั่นใจ</div>
            </div>
          </div>
        </div>

        <div className="relative z-10 space-y-6 max-w-xl">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#E8B94F]">
            <ShieldCheck className="w-4 h-4" />
            <span>ระบบจัดทำและบริหารสัญญากู้ยืมเงินระหว่างบุคคลโดยตรง</span>
          </div>
          <h1 className="text-4xl font-bold leading-snug text-white">
            สัญญาชัดเจน โปร่งใส ตรวจสอบยอดชำระได้ทุกงวด
          </h1>
          <p className="text-base text-sky-100 leading-relaxed">
            ผู้ให้กู้สร้างสัญญาและเชิญผู้กู้เข้าร่วมโดยตรง อ่านเงื่อนไขร่วมกัน ลงนามอิเล็กทรอนิกส์ 2 ฝ่าย บันทึกหลักฐานโอนเงิน ตรวจรับสลิป และจัดเก็บเอกสาร PDF อย่างถูกต้องตามกฎหมายไทย
          </p>

          <div className="grid grid-cols-3 gap-3 pt-4 border-t border-white/15">
            <div className="rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 p-3.5">
              <div className="text-[#E8B94F] text-xs font-bold mb-1">ป.พ.พ. 653–655</div>
              <p className="text-xs text-sky-100/90">ดอกเบี้ยไม่เกิน 15%/ปี ไม่คิดทบต้น</p>
            </div>
            <div className="rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 p-3.5">
              <div className="text-[#E8B94F] text-xs font-bold mb-1">ลงนาม 2 ฝ่าย</div>
              <p className="text-xs text-sky-100/90">ยืนยันตัวตนบัตร ปชช. & SHA-256</p>
            </div>
            <div className="rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 p-3.5">
              <div className="text-[#E8B94F] text-xs font-bold mb-1">ติดตามครบวงจร</div>
              <p className="text-xs text-sky-100/90">ตารางผ่อน หลักฐานสลิป & ปิดบัญชี</p>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-xs text-sky-200/80">
          แพลตฟอร์มบริหารสัญญากู้ยืมส่วนบุคคล · SanyaTrust
        </div>
      </div>

      {/* Right Interactive Screen Container */}
      <div className="lg:col-span-6 flex-1 flex flex-col justify-between min-h-dvh">
        {/* SCREEN B: Welcome Screen */}
        {step === 'welcome' && (
          <div className="relative flex-1 flex flex-col justify-between overflow-hidden bg-[#F5F8FC]">
            <div className="px-6 pt-6 flex items-center justify-between max-w-md mx-auto w-full">
              <button
                type="button"
                onClick={() => setStep('splash')}
                className="min-w-[42px] min-h-[42px] flex items-center justify-center rounded-xl text-[#062B59] hover:bg-white cursor-pointer"
                aria-label="แสดงหน้าเริ่มต้น"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <span className="text-xs font-semibold text-slate-500">SanyaTrust Direct Contract</span>
              <div className="w-[42px]" />
            </div>

            <div className="flex-1 flex flex-col justify-between max-w-md mx-auto w-full px-6 pb-8 pt-2">
              <BrandLockup />

              {/* FinTech Service Introduction Card */}
              <div className="my-5 bg-white rounded-3xl overflow-hidden border border-slate-200/80 shadow-[0_18px_40px_-18px_rgba(6,43,89,0.18)]">
                <div className="grid grid-cols-12 items-center min-h-[190px] bg-gradient-to-br from-[#062B59] via-[#093F82] to-[#0866D8] text-white">
                  <div className="col-span-7 p-5 space-y-2">
                    <div className="text-lg sm:text-xl font-extrabold leading-snug">
                      สัญญากู้ยืมเงิน
                      <br />
                      ระหว่างบุคคล
                    </div>
                    <div className="w-16 h-1 rounded-full bg-[#E8B94F]" />
                    <p className="text-[11px] text-sky-100 leading-relaxed">
                      ไม่ใช่นายหน้า ไม่มีตลาดจับคู่ — จัดทำสัญญาตรงกับคู่สัญญาที่ท่านรู้จัก
                    </p>
                  </div>
                  <div className="col-span-5 h-full min-h-[190px] relative">
                    <img
                      src={heroAdvisorImg}
                      alt="SanyaTrust บริหารสัญญากู้ยืม"
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover object-top"
                    />
                    <div
                      className="absolute inset-0 bg-gradient-to-r from-[#083D82] via-transparent to-transparent"
                      aria-hidden="true"
                    />
                  </div>
                </div>

                <div className="p-4 sm:p-5 space-y-3 bg-white">
                  <div className="space-y-1">
                    <h2 className="text-sm font-bold text-[#062B59]">
                      {WELCOME_HIGHLIGHTS[slideIdx].title}
                    </h2>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {WELCOME_HIGHLIGHTS[slideIdx].subtitle}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 pt-1">
                    {WELCOME_HIGHLIGHTS.map((item, idx) => (
                      <button
                        key={item.title}
                        type="button"
                        aria-label={`ข้อมูลแนะนำ ${idx + 1}`}
                        onClick={() => setSlideIdx(idx)}
                        className={`h-2 rounded-full transition-all cursor-pointer ${
                          slideIdx === idx
                            ? 'w-6 bg-[#0866D8]'
                            : 'w-2 bg-slate-300 hover:bg-slate-400'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>

              {(pendingInviteToken || pendingLenderUid) && (
                <div className="mb-4 p-3.5 rounded-2xl bg-[#EAF4FF] border border-[#0866D8]/25 text-xs text-[#062B59] leading-relaxed">
                  {pendingInviteToken
                    ? 'ท่านกำลังเปิดลิงก์เชิญในฐานะผู้กู้ กรุณาเข้าสู่ระบบหรือสมัครสมาชิกเพื่ออ่านและลงนามสัญญา'
                    : 'กรุณาเข้าสู่ระบบหรือสมัครสมาชิกเพื่อจัดการสัญญากู้ยืมในระบบ'}
                </div>
              )}

              {/* Clear Role Selection before Login */}
              <div className="mb-4 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-bold text-[#062B59]">
                  <span>เลือกโหมดเริ่มต้นที่ต้องการเข้าใช้งาน</span>
                  <span className="font-normal text-slate-500">สลับได้ภายหลัง</span>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleSelectRole('lender')}
                    className={`p-3 rounded-2xl border text-left transition-all cursor-pointer space-y-1 ${
                      selectedRole === 'lender'
                        ? 'bg-[#062B59] text-white border-[#062B59] shadow-md'
                        : 'bg-white text-[#062B59] border-slate-200 hover:border-[#062B59]/40'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <Landmark
                        className={`w-4 h-4 shrink-0 ${
                          selectedRole === 'lender' ? 'text-[#E8B94F]' : 'text-[#062B59]'
                        }`}
                      />
                      <span>ฝั่งผู้ให้กู้</span>
                    </div>
                    <p
                      className={`text-[10px] leading-snug ${
                        selectedRole === 'lender' ? 'text-sky-100' : 'text-slate-500'
                      }`}
                    >
                      สร้างสัญญา ส่งคำเชิญ โอนเงิน และตรวจรับสลิป
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectRole('borrower')}
                    className={`p-3 rounded-2xl border text-left transition-all cursor-pointer space-y-1 ${
                      selectedRole === 'borrower'
                        ? 'bg-[#0D9488] text-white border-[#0D9488] shadow-md'
                        : 'bg-white text-[#062B59] border-slate-200 hover:border-[#0D9488]/50'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <HandCoins
                        className={`w-4 h-4 shrink-0 ${
                          selectedRole === 'borrower' ? 'text-white' : 'text-[#0D9488]'
                        }`}
                      />
                      <span>ฝั่งผู้กู้</span>
                    </div>
                    <p
                      className={`text-[10px] leading-snug ${
                        selectedRole === 'borrower' ? 'text-teal-50' : 'text-slate-500'
                      }`}
                    >
                      เปิดลิงก์เชิญ ลงนามสัญญา และแนบสลิปชำระ
                    </p>
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setStep('login');
                  }}
                  className="w-full min-h-[50px] royal-btn rounded-2xl text-sm font-bold flex items-center justify-center gap-2.5 cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  <span>เข้าสู่ระบบ</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setStep('register');
                  }}
                  className="w-full min-h-[50px] royal-outline-btn rounded-2xl text-sm font-bold flex items-center justify-center gap-2.5 cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>สมัครสมาชิก</span>
                </button>

                <button
                  type="button"
                  disabled={loading}
                  onClick={handleGoogleLogin}
                  className="w-full min-h-[46px] bg-white hover:bg-slate-50 border border-slate-200 rounded-2xl text-xs font-semibold text-slate-700 flex items-center justify-center gap-2.5 shadow-xs cursor-pointer"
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
                  <span>ดำเนินการต่อด้วยบัญชี Google</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Register & Login Form */}
        {(step === 'register' || step === 'login') && (
          <div className="flex-1 flex flex-col bg-[#F5F8FC]">
            <div className="royal-wave-header rounded-b-[28px] px-4 py-4 text-white flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setInfoMsg(null);
                  setStep('welcome');
                }}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl hover:bg-white/15 cursor-pointer"
                aria-label="ย้อนกลับ"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <h2 className="text-base sm:text-lg font-bold">
                {step === 'register' ? 'สมัครสมาชิก' : 'เข้าสู่ระบบ'}
              </h2>
              <div className="w-[44px]" />
            </div>

            <div className="flex-1 flex items-start sm:items-center justify-center p-4 sm:p-8">
              <div className="w-full max-w-md bg-white rounded-3xl p-5 sm:p-7 shadow-[0_18px_42px_-18px_rgba(6,43,89,0.18)] border border-slate-200/80">
                <div className="text-center mb-4">
                  <BrandLockup />
                  <p className="text-xs text-slate-500 mt-2">
                    {step === 'register'
                      ? 'สมัครสมาชิกครั้งเดียว ใช้ได้ทั้งฝั่งผู้ให้กู้และฝั่งผู้กู้'
                      : 'เข้าสู่ระบบแล้วเลือกสลับมุมมองผู้ให้กู้ / ผู้กู้ได้ตลอดเวลา'}
                  </p>
                </div>

                {/* Compact Role Intent Toggle inside Login/Register */}
                <div className="mb-4 grid grid-cols-2 gap-1.5 p-1 bg-[#F5F8FC] rounded-2xl border border-slate-200/80">
                  <button
                    type="button"
                    onClick={() => handleSelectRole('lender')}
                    className={`py-2 px-2.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      selectedRole === 'lender'
                        ? 'bg-[#062B59] text-white shadow-xs'
                        : 'text-slate-600 hover:text-[#062B59]'
                    }`}
                  >
                    <Landmark className="w-3.5 h-3.5 text-[#E8B94F]" />
                    <span>เข้าใช้งานฝั่งผู้ให้กู้</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectRole('borrower')}
                    className={`py-2 px-2.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      selectedRole === 'borrower'
                        ? 'bg-[#0D9488] text-white shadow-xs'
                        : 'text-slate-600 hover:text-[#0D9488]'
                    }`}
                  >
                    <HandCoins className="w-3.5 h-3.5" />
                    <span>เข้าใช้งานฝั่งผู้กู้</span>
                  </button>
                </div>

                {pendingInviteToken && (
                  <div className="mb-4 p-3 rounded-2xl bg-[#EAF4FF] border border-[#0866D8]/25 text-xs text-[#062B59] leading-relaxed">
                    มีคำเชิญทำสัญญารออยู่ หลังเข้าสู่ระบบ/ยืนยันอีเมลแล้ว ระบบจะพาท่านไปยังหน้าตรวจสอบสัญญาโดยอัตโนมัติ
                  </div>
                )}

                {errorMsg && (
                  <div className="mb-4 p-3.5 rounded-2xl border border-red-200 bg-red-50 text-red-800 text-xs flex items-start gap-2 leading-relaxed">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                )}
                {infoMsg && (
                  <div className="mb-4 p-3.5 rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs flex items-start gap-2 leading-relaxed">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{infoMsg}</span>
                  </div>
                )}

                <form onSubmit={handleEmailSubmit} className="space-y-3">
                  {step === 'register' && (
                    <>
                      <div className="relative">
                        <UserIcon className="w-4 h-4 text-[#0866D8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          required
                          value={firstName}
                          onChange={(e) => setFirstName(e.target.value)}
                          placeholder="ชื่อจริง *"
                          aria-label="ชื่อจริง"
                          className="glass-input !pl-10"
                        />
                      </div>
                      <div className="relative">
                        <Users className="w-4 h-4 text-[#0866D8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          required
                          value={lastName}
                          onChange={(e) => setLastName(e.target.value)}
                          placeholder="นามสกุล *"
                          aria-label="นามสกุล"
                          className="glass-input !pl-10"
                        />
                      </div>
                      <div className="relative">
                        <Phone className="w-4 h-4 text-[#0866D8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="tel"
                          required
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="เบอร์โทรศัพท์ *"
                          aria-label="เบอร์โทรศัพท์"
                          className="glass-input !pl-10 font-mono"
                        />
                      </div>
                    </>
                  )}

                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#0866D8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="อีเมล *"
                      aria-label="อีเมล"
                      className="glass-input !pl-10"
                    />
                  </div>

                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#0866D8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="รหัสผ่าน (อย่างน้อย 8 ตัวอักษร) *"
                      aria-label="รหัสผ่าน"
                      className="glass-input !pl-10 !pr-11"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-[#062B59] cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  {step === 'register' && (
                    <div className="relative">
                      <Lock className="w-4 h-4 text-[#0866D8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type={showConfirmPassword ? 'text' : 'password'}
                        required
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="ยืนยันรหัสผ่าน *"
                        aria-label="ยืนยันรหัสผ่าน"
                        className="glass-input !pl-10 !pr-11"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword((prev) => !prev)}
                        aria-label={showConfirmPassword ? 'ซ่อนยืนยันรหัสผ่าน' : 'แสดงยืนยันรหัสผ่าน'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-[#062B59] cursor-pointer"
                      >
                        {showConfirmPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full min-h-[48px] royal-btn text-sm font-bold rounded-2xl disabled:opacity-50 cursor-pointer mt-2"
                  >
                    {loading
                      ? 'กำลังดำเนินการ...'
                      : step === 'register'
                        ? 'สมัครสมาชิก'
                        : 'เข้าสู่ระบบ'}
                  </button>
                </form>

                <div className="relative my-4">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-slate-200" />
                  </div>
                  <div className="relative flex justify-center text-xs">
                    <span className="px-3 text-slate-500 bg-white">
                      {step === 'register' ? 'หรือสมัครผ่าน' : 'หรือเข้าสู่ระบบผ่าน'}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={loading}
                  onClick={handleGoogleLogin}
                  className="w-full min-h-[46px] flex items-center justify-center gap-2.5 px-4 rounded-2xl bg-white hover:bg-slate-50 border border-slate-200 text-sm font-semibold text-slate-700 transition-colors cursor-pointer"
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
                  <span>Google</span>
                </button>

                <div className="mt-4 text-center space-y-2">
                  <p className="text-[11px] text-slate-500">
                    เมื่อ{step === 'register' ? 'สมัครสมาชิก' : 'เข้าสู่ระบบ'} ถือว่าคุณยอมรับ{' '}
                    <button
                      type="button"
                      onClick={() => setShowPdpaModal(true)}
                      className="text-[#0866D8] font-semibold underline cursor-pointer"
                    >
                      นโยบายความเป็นส่วนตัว
                    </button>
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg(null);
                      setInfoMsg(null);
                      setStep(step === 'register' ? 'login' : 'register');
                    }}
                    className="text-xs font-semibold text-[#0866D8] hover:underline cursor-pointer"
                  >
                    {step === 'register'
                      ? 'มีบัญชีอยู่แล้ว? เข้าสู่ระบบที่นี่'
                      : 'ยังไม่มีบัญชี? สมัครสมาชิกใหม่'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* PDPA Modal */}
      {showPdpaModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowPdpaModal(false)}
        >
          <div
            className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[#062B59]">
                <FileCheck2 className="w-5 h-5 text-[#0866D8]" />
                <h3 className="text-base font-bold">นโยบายความเป็นส่วนตัว (PDPA)</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPdpaModal(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="ปิดหน้าต่าง"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs text-slate-600 space-y-2 leading-relaxed">
              <p>
                <strong>1. วัตถุประสงค์การจัดเก็บข้อมูล:</strong> SanyaTrust จัดเก็บชื่อ-นามสกุล เลขบัตรประชาชน ที่อยู่ เบอร์โทรศัพท์ และอีเมลเพื่อใช้จัดทำสัญญากู้ยืมเงินระหว่างบุคคล ยืนยันตัวตน และออกใบรับเงินระหว่างคู่สัญญาเท่านั้น
              </p>
              <p>
                <strong>2. ความปลอดภัยของข้อมูล:</strong> ข้อมูลส่วนบุคคลถูกจัดเก็บภายใต้การยืนยันตัวตน Firebase Authentication และการควบคุมสิทธิ์เฉพาะเจ้าของบัญชีและคู่สัญญา พร้อมค่าแฮช SHA-256 ตรวจสอบความถูกต้องของเอกสาร
              </p>
              <p>
                <strong>3. สิทธิของเจ้าของข้อมูล:</strong> ท่านสามารถแก้ไข ส่งออกสำเนา หรือยื่นคำร้องขอใช้สิทธิ PDPA ได้ตลอดเวลาในเมนู โปรไฟล์ &gt; ข้อมูลส่วนตัว
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowPdpaModal(false)}
              className="w-full min-h-[44px] royal-btn rounded-2xl text-xs font-bold cursor-pointer"
            >
              รับทราบและปิดหน้าต่าง
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
