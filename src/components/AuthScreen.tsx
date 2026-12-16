import React, { useState } from 'react';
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

interface AuthScreenProps {
  pendingInviteToken?: string | null;
  pendingLenderUid?: string | null;
  unverifiedUser?: User | null;
  onUserVerified?: () => void;
}

type AuthScreenStep = 'welcome' | 'landing' | 'login' | 'register';

const WELCOME_SLIDES = [
  {
    title: 'เชื่อมั่นได้...ในทุกการเงิน',
    subtitle: 'แพลตฟอร์มสัญญากู้ยืมเงินส่วนบุคคลที่โปร่งใส ยุติธรรม และตรวจสอบได้ทุกขั้นตอน',
  },
  {
    title: 'ถูกต้องตามกฎหมายไทย ป.พ.พ. 653–655',
    subtitle: 'เพดานดอกเบี้ยไม่เกิน 15% ต่อปี ไม่มีค่าธรรมเนียมแฝง และปิดบัญชีก่อนกำหนดลดต้นลดดอก',
  },
  {
    title: 'ลงนามอิเล็กทรอนิกส์พร้อมเอกสาร PDF',
    subtitle: 'บันทึกเวลา เจตนา และค่าแฮช SHA-256 พร้อมดาวน์โหลดสัญญา A4 และใบรับเงินได้ทันที',
  },
  {
    title: 'ยื่นคำขอ อนุมัติ และติดตามสถานะเรียลไทม์',
    subtitle: 'ติดตามครบทั้ง 4 ขั้นตอน ตั้งแต่ส่งคำขอ ตรวจสอบ อนุมัติ จนถึงโอนเงินเข้าบัญชี',
  },
];

export const AuthScreen: React.FC<AuthScreenProps> = ({
  pendingInviteToken,
  pendingLenderUid,
  unverifiedUser,
  onUserVerified,
}) => {
  const [step, setStep] = useState<AuthScreenStep>(() =>
    pendingInviteToken || pendingLenderUid ? 'register' : 'welcome'
  );
  const [slideIdx, setSlideIdx] = useState(0);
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
          'สร้างบัญชีสำเร็จ ระบบได้ส่งลิงก์ยืนยันตัวตนไปยังอีเมลของท่านแล้ว กรุณายืนยันอีเมลก่อนเข้าใช้งาน (ระบบจะบันทึกชื่อ-สกุล และเบอร์โทรลง Realtime Database ทันทีหลังยืนยันอีเมล)'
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
        className="w-16 h-16 rounded-2xl object-cover bg-white p-1 shadow-[0_10px_28px_-10px_rgba(13,71,184,0.35)] border border-sky-100 mb-2.5"
      />
      <div className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">
        <span className="text-[#0F2547]">Sanya</span>
        <span className="text-[#F59E0B]">Trust</span>
      </div>
      <p className="text-xs sm:text-sm font-semibold text-[#0F2547]/80 mt-0.5">
        เชื่อมั่นได้...ในทุกการเงิน
      </p>
    </div>
  );

  // If unverified email user is waiting verification
  if (unverifiedUser) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center p-4 sm:p-8 bg-gradient-to-b from-[#EFF6FF] via-[#E5F0FF] to-[#DBEAFE]">
        <div className="w-full max-w-md bg-white rounded-3xl shadow-xl border border-sky-100 overflow-hidden">
          <div className="royal-wave-header px-6 py-5 text-white flex items-center gap-3">
            <Mail className="w-6 h-6 text-amber-300 shrink-0" />
            <div>
              <h2 className="text-lg font-bold">กรุณายืนยันอีเมลของท่าน</h2>
              <p className="text-xs text-sky-100">ขั้นตอนยืนยันตัวตนก่อนใช้งาน SanyaTrust</p>
            </div>
          </div>

          <div className="p-6 space-y-4">
            <p className="text-sm text-slate-600 leading-relaxed">
              บัญชี{' '}
              <span className="font-mono font-semibold text-[#0F2547] break-all">
                {unverifiedUser.email}
              </span>{' '}
              จำเป็นต้องยืนยันอีเมลก่อนบันทึกบัญชีลง Realtime Database และเข้าถึงข้อมูลสัญญา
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
                className="w-full min-h-[48px] px-4 royal-btn text-sm font-semibold rounded-2xl disabled:opacity-50 cursor-pointer"
              >
                ฉันยืนยันอีเมลแล้ว (ตรวจสอบสถานะ)
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={handleResendVerification}
                className="w-full min-h-[46px] px-4 royal-outline-btn text-sm font-semibold rounded-2xl disabled:opacity-50 cursor-pointer"
              >
                ส่งอีเมลยืนยันอีกครั้ง
              </button>
              <button
                type="button"
                onClick={() => void signOut(auth)}
                className="w-full min-h-[42px] text-xs font-medium text-slate-500 hover:text-[#0F2547] cursor-pointer"
              >
                ออกจากระบบและใช้อีเมลอื่น
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh flex flex-col lg:grid lg:grid-cols-12 bg-gradient-to-b from-[#F4F9FF] via-[#E8F1FE] to-[#DCEAFE]">
      {/* Desktop Left Showcase Panel (Full 1440px Presence) */}
      <div className="hidden lg:flex lg:col-span-6 relative overflow-hidden flex-col justify-between p-12 text-white royal-wave-header">
        <div
          className="absolute inset-0 opacity-20 bg-cover bg-center"
          style={{ backgroundImage: `url(${heroAdvisorImg})` }}
          aria-hidden="true"
        />
        <div
          className="absolute inset-0 bg-gradient-to-br from-[#071D4E]/92 via-[#0E43AA]/85 to-[#08245F]/95"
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
                <span className="text-[#F59E0B]">Trust</span>
              </div>
              <div className="text-xs text-sky-200">เชื่อมั่นได้...ในทุกการเงิน</div>
            </div>
          </div>
        </div>

        <div className="relative z-10 space-y-6 max-w-xl">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-amber-300">
            <ShieldCheck className="w-4 h-4" />
            <span>แพลตฟอร์มสัญญากู้ยืมเงินระหว่างบุคคลอย่างเป็นทางการ</span>
          </div>
          <h1 className="text-4xl font-bold leading-snug text-white">
            เพื่อนแท้ทางการเงินของคุณ จัดทำและบริหารสัญญาอย่างโปร่งใส
          </h1>
          <p className="text-base text-sky-100 leading-relaxed">
            รองรับครบทุกขั้นตอน ตั้งแต่สมัครสมาชิก ยื่นคำขอสินเชื่อ คำนวณค่างวดคงที่ ปิดก่อนกำหนดลดต้นลดดอก ลงนามอิเล็กทรอนิกส์ จนถึงตารางผ่อนชำระและเอกสาร PDF มาตรฐาน A4
          </p>

          <div className="grid grid-cols-3 gap-3 pt-4 border-t border-white/15">
            <div className="rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 p-3.5">
              <div className="text-amber-300 text-xs font-bold mb-1">ป.พ.พ. 653–655</div>
              <p className="text-xs text-sky-100/90">ดอกเบี้ยไม่เกิน 15%/ปี ไม่คิดทบต้น</p>
            </div>
            <div className="rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 p-3.5">
              <div className="text-amber-300 text-xs font-bold mb-1">พ.ร.บ.ธุรกรรมฯ</div>
              <p className="text-xs text-sky-100/90">ลงนามพร้อมเวลาและค่าแฮช SHA-256</p>
            </div>
            <div className="rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 p-3.5">
              <div className="text-amber-300 text-xs font-bold mb-1">ข้อมูลครบถ้วน</div>
              <p className="text-xs text-sky-100/90">จัดเก็บเป็นหมวดหมู่ใน Realtime DB</p>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-xs text-sky-200/80">
          เครื่องมือร่างสัญญากู้ยืมเงินส่วนบุคคล · SanyaTrust
        </div>
      </div>

      {/* Right Interactive Screen Container (Screens 1, 2, 3) */}
      <div className="lg:col-span-6 flex-1 flex flex-col justify-between min-h-dvh">
        {/* SCREEN 1: Welcome / Splash Carousel */}
        {step === 'welcome' && (
          <div className="relative flex-1 flex flex-col justify-between overflow-hidden bg-gradient-to-b from-[#FFFFFF] via-[#E8F2FF] to-[#CFE3FF]">
            {/* Decorative Sky & Skyline Bottom Wave */}
            <div
              className="pointer-events-none absolute inset-x-0 bottom-0 h-56 sm:h-64"
              aria-hidden="true"
            >
              <svg viewBox="0 0 1440 320" preserveAspectRatio="none" className="w-full h-full">
                <path
                  fill="#BFDBFE"
                  fillOpacity="0.6"
                  d="M0,180L40,180L40,120L85,120L85,180L110,180L110,85L170,85L170,180L210,180L210,130L265,130L265,180L310,180L310,70L380,70L380,180L430,180L430,115L495,115L495,180L540,180L540,60L610,60L610,180L660,180L660,110L730,110L730,180L780,180L780,75L850,75L850,180L900,180L900,125L965,125L965,180L1020,180L1020,80L1090,80L1090,180L1140,180L1140,120L1210,120L1210,180L1260,180L1260,95L1330,95L1330,180L1440,180L1440,320L0,320Z"
                />
                <path
                  fill="#0B3B9E"
                  d="M0,210 C380,125 940,280 1440,150 L1440,320 L0,320 Z"
                />
                <path
                  fill="none"
                  stroke="#F59E0B"
                  strokeWidth="7"
                  d="M0,210 C380,125 940,280 1440,150"
                />
              </svg>
            </div>

            <div className="relative z-10 flex justify-end p-5">
              <button
                type="button"
                onClick={() => setStep('landing')}
                className="text-xs font-semibold text-[#0D47B8] hover:underline min-h-[40px] px-3 cursor-pointer"
              >
                ข้ามไปหน้าเข้าสู่ระบบ
              </button>
            </div>

            <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 py-8 max-w-md mx-auto w-full text-center">
              <BrandLockup />

              <div className="mt-8 bg-white/80 backdrop-blur-md rounded-3xl p-5 border border-white shadow-sm w-full">
                <h2 className="text-base sm:text-lg font-bold text-[#0F2547] mb-1.5">
                  {WELCOME_SLIDES[slideIdx].title}
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  {WELCOME_SLIDES[slideIdx].subtitle}
                </p>
              </div>

              <div className="mt-6 w-full space-y-2.5">
                <button
                  type="button"
                  onClick={() => setStep('landing')}
                  className="w-full min-h-[48px] royal-btn rounded-2xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>เริ่มต้นใช้งาน</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Bottom Carousel Dots */}
            <div className="relative z-10 pb-8 pt-2 flex items-center justify-center gap-2.5">
              {WELCOME_SLIDES.map((s, idx) => (
                <button
                  key={s.title}
                  type="button"
                  aria-label={`สไลด์ที่ ${idx + 1}`}
                  onClick={() => setSlideIdx(idx)}
                  className={`h-2.5 rounded-full transition-all cursor-pointer ${
                    slideIdx === idx ? 'w-7 bg-white' : 'w-2.5 bg-white/50 hover:bg-white/80'
                  }`}
                />
              ))}
            </div>
          </div>
        )}

        {/* SCREEN 2: Auth Landing (เพื่อนแท้ทางการเงินของคุณ + เข้าสู่ระบบ / สมัครสมาชิก) */}
        {step === 'landing' && (
          <div className="relative flex-1 flex flex-col justify-between overflow-hidden bg-gradient-to-b from-[#FFFFFF] via-[#EFF6FF] to-[#DBEAFE]">
            <div className="px-6 pt-6 flex items-center justify-between max-w-md mx-auto w-full">
              <button
                type="button"
                onClick={() => setStep('welcome')}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[#0F2547] hover:bg-white/70 cursor-pointer"
                aria-label="ย้อนกลับ"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <span className="text-xs font-semibold text-slate-500">SanyaTrust Portal</span>
              <div className="w-[44px]" />
            </div>

            <div className="flex-1 flex flex-col justify-between max-w-md mx-auto w-full px-6 pb-8 pt-2">
              <BrandLockup />

              {/* Advisor Hero Showcase matching Screen 2 */}
              <div className="my-5 relative rounded-3xl overflow-hidden bg-gradient-to-br from-[#DBEAFE] via-[#EFF6FF] to-white border border-white shadow-[0_18px_40px_-18px_rgba(13,71,184,0.28)] grid grid-cols-12 items-center min-h-[250px]">
                <div className="col-span-6 p-4 sm:p-5 space-y-2 z-10">
                  <div className="text-xl sm:text-2xl font-extrabold text-[#0F2547] leading-snug">
                    เพื่อนแท้
                    <br />
                    ทางการเงิน
                    <br />
                    ของคุณ
                  </div>
                  <div className="w-20 h-1.5 rounded-full bg-gradient-to-r from-[#F59E0B] to-amber-300" />
                  <p className="text-[11px] text-slate-600 leading-relaxed pt-1">
                    สมัครครั้งเดียว ใช้งานได้ครบทั้งขอกู้ คำนวณค่างวด และรับเอกสาร PDF
                  </p>
                </div>
                <div className="col-span-6 h-full min-h-[250px] relative">
                  <img
                    src={heroAdvisorImg}
                    alt="ที่ปรึกษาทางการเงิน SanyaTrust"
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover object-top"
                  />
                  <div
                    className="absolute inset-0 bg-gradient-to-r from-[#EFF6FF] via-transparent to-transparent"
                    aria-hidden="true"
                  />
                </div>
              </div>

              {(pendingInviteToken || pendingLenderUid) && (
                <div className="mb-4 p-3.5 rounded-2xl bg-sky-50 border border-sky-200 text-xs text-[#0F2547] leading-relaxed">
                  {pendingInviteToken
                    ? 'ท่านกำลังเปิดลิงก์เชิญทำสัญญา กรุณาเข้าสู่ระบบหรือสมัครสมาชิกเพื่อดำเนินการต่อ'
                    : 'ท่านกำลังเปิดลิงก์ยื่นคำขอกู้เงิน กรุณาเข้าสู่ระบบหรือสมัครสมาชิก'}
                </div>
              )}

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

        {/* SCREEN 3: Register & Login Form */}
        {(step === 'register' || step === 'login') && (
          <div className="flex-1 flex flex-col bg-gradient-to-b from-[#F4F9FF] to-[#E6F0FF]">
            {/* Curved Royal Blue Header */}
            <div className="royal-wave-header rounded-b-[28px] px-4 py-4 text-white flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setInfoMsg(null);
                  setStep('landing');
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
              <div className="w-full max-w-md bg-white/90 backdrop-blur-md rounded-3xl p-5 sm:p-7 shadow-[0_18px_42px_-18px_rgba(13,71,184,0.22)] border border-white">
                <div className="text-center mb-5">
                  <BrandLockup />
                  <p className="text-xs text-slate-500 mt-2">
                    {step === 'register'
                      ? 'สมัครสมาชิกได้ง่าย ใช้เวลาเพียงไม่กี่นาที'
                      : 'กรอกอีเมลและรหัสผ่าน หรือเข้าสู่ระบบด้วยบัญชี Google'}
                  </p>
                </div>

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
                        <UserIcon className="w-4 h-4 text-[#0D47B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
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
                        <Users className="w-4 h-4 text-[#0D47B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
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
                        <Phone className="w-4 h-4 text-[#0D47B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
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
                    <Mail className="w-4 h-4 text-[#0D47B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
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
                    <Lock className="w-4 h-4 text-[#0D47B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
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
                      className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-[#0F2547] cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  {step === 'register' && (
                    <div className="relative">
                      <Lock className="w-4 h-4 text-[#0D47B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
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
                        className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-[#0F2547] cursor-pointer"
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
                      className="text-[#0D47B8] font-semibold underline cursor-pointer"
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
                    className="text-xs font-semibold text-[#0D47B8] hover:underline cursor-pointer"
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
              <div className="flex items-center gap-2 text-[#0F2547]">
                <FileCheck2 className="w-5 h-5 text-[#0D47B8]" />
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
                <strong>1. วัตถุประสงค์การจัดเก็บข้อมูล:</strong> SanyaTrust จัดเก็บชื่อ-นามสกุล เลขบัตรประชาชน ที่อยู่ เบอร์โทรศัพท์ อีเมล อาชีพ รายได้ และข้อมูลบัญชีรับโอนเพื่อใช้จัดทำสัญญากู้ยืมเงิน ยืนยันตัวตน และออกใบรับเงินระหว่างคู่สัญญาเท่านั้น
              </p>
              <p>
                <strong>2. ความปลอดภัยของข้อมูล:</strong> ข้อมูลส่วนบุคคลถูกจัดเก็บภายใต้การยืนยันตัวตน Firebase Authentication และการควบคุมสิทธิ์เฉพาะเจ้าของบัญชีและคู่สัญญา พร้อมค่าแฮช SHA-256 ตรวจสอบความถูกต้องของเอกสาร
              </p>
              <p>
                <strong>3. สิทธิของเจ้าของข้อมูล:</strong> ท่านสามารถแก้ไข ส่งออกสำเนา หรือยื่นคำร้องขอใช้สิทธิ PDPA ได้ตลอดเวลาในเมนู โปรไฟล์ของฉัน &gt; ข้อมูลส่วนตัว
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
