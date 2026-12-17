import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { X } from 'lucide-react';
import { ActionFeedbackPopup, type ActionFeedbackPopupData } from './components/ActionFeedbackPopup';
import { AuthScreen, PENDING_SIGNUP_STORAGE_KEY } from './components/AuthScreen';
import { BorrowerLayout } from './components/borrower/BorrowerLayout';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LenderLayout } from './components/lender/LenderLayout';
import { OfflineIndicator } from './components/PWAInstallBanner';
import { PDPA_CONSENT_VERSION, PdpaConsentModal } from './components/PdpaConsentModal';
import { RtdbPermissionGuide } from './components/RtdbPermissionGuide';
import { SanyaBrandSplash } from './components/SanyaBrandSplash';
import { clearAppCaches } from './main';
import { auth, formatFirestoreErrorMessage } from './lib/firebase';
import {
  ensureUserAccountInRtdb,
  fetchAuthoritativeRole,
  getAuthIdToken,
  loadUserPrivatePII,
  loadUserProfile,
  processOverdue7DaysAlerts,
  saveUserPrivatePII,
  saveUserProfile,
  subscribeAllBorrowers,
  subscribeContractsInstallmentsAndPayments,
  subscribeIncomingLoanRequests,
  subscribeMyLoanRequests,
  subscribePaymentChannels,
  subscribePersonDirectory,
  subscribeUserContractRecords,
  subscribeUserContracts,
  subscribeUserNotifications,
} from './lib/firestoreService';
import { findOverdueOver7DaysInstallments } from './lib/thaiLegal';
import type {
  AppNotification,
  BorrowerRegistryRecord,
  LenderPaymentChannel,
  LoanContract,
  LoanInstallment,
  LoanPayment,
  LoanRequest,
  PersonDirectoryEntry,
  UserContractRecord,
  UserPrivatePII,
  UserPublicProfile,
  UserRole,
} from './types/loan';

interface PendingSignupPayload {
  firstName?: string;
  lastName?: string;
  phone?: string;
  email?: string;
}

function MainApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authRefreshTick, setAuthRefreshTick] = useState(0);

  const [roleResolved, setRoleResolved] = useState(false);
  const [profileResolved, setProfileResolved] = useState(false);
  const [verifiedRole, setVerifiedRole] = useState<UserRole>('borrower');
  const [primaryLenderUid, setPrimaryLenderUid] = useState<string | null>(null);

  const [profile, setProfile] = useState<UserPublicProfile | null>(null);
  const [pii, setPii] = useState<UserPrivatePII | null>(null);
  const [contracts, setContracts] = useState<LoanContract[]>([]);
  const [contractRecords, setContractRecords] = useState<UserContractRecord[]>([]);
  const [people, setPeople] = useState<PersonDirectoryEntry[]>([]);
  const [borrowers, setBorrowers] = useState<BorrowerRegistryRecord[]>([]);
  const [loanRequests, setLoanRequests] = useState<LoanRequest[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [paymentChannels, setPaymentChannels] = useState<LenderPaymentChannel[]>([]);
  const [installmentsMap, setInstallmentsMap] = useState<Record<string, LoanInstallment[]>>({});
  const [paymentsMap, setPaymentsMap] = useState<Record<string, LoanPayment[]>>({});
  const [dataLoading, setDataLoading] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [savingPdpaConsent, setSavingPdpaConsent] = useState(false);
  const [legacyLinkNotice, setLegacyLinkNotice] = useState(false);
  const [pdpaFeedbackPopup, setPdpaFeedbackPopup] = useState<ActionFeedbackPopupData | null>(null);

  const [pendingInviteToken, setPendingInviteToken] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('invite');
  });

  const [initialContractId] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('contract');
  });

  const [pendingLenderUid, setPendingLenderUid] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('lender');
  });

  const [sessionWarning, setSessionWarning] = useState(false);
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState(false);
  const handledLegacyLinkRef = useRef(false);
  const processedOverdueAlertKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const refreshProfileAndPii = useCallback(async () => {
    if (!user || !user.emailVerified) return;
    try {
      const [prof, priv] = await Promise.all([
        loadUserProfile(user.uid),
        loadUserPrivatePII(user.uid),
      ]);
      setProfile(prof);
      setPii(priv);
    } catch (err: unknown) {
      setSyncError(`ไม่สามารถโหลดข้อมูลโปรไฟล์ได้: ${formatFirestoreErrorMessage(err)}`);
    }
  }, [user]);

  const uid = user?.uid;
  const emailVerified = Boolean(user?.emailVerified);

  useEffect(() => {
    if (!authReady) return;
    if (!uid || !emailVerified || !user) {
      setRoleResolved(false);
      setProfileResolved(false);
      setVerifiedRole('borrower');
      setPrimaryLenderUid(null);
      setProfile(null);
      setPii(null);
      setContracts([]);
      setContractRecords([]);
      setPeople([]);
      setBorrowers([]);
      setLoanRequests([]);
      setNotifications([]);
      setPaymentChannels([]);
      setInstallmentsMap({});
      setPaymentsMap({});
      return;
    }

    let cancelled = false;
    let unsubContracts: (() => void) | null = null;
    let unsubRecords: (() => void) | null = null;
    let unsubPeople: (() => void) | null = null;
    let unsubNotifs: (() => void) | null = null;
    let unsubBorrowers: (() => void) | null = null;
    let unsubLoanRequests: (() => void) | null = null;

    setRoleResolved(false);
    setProfileResolved(false);
    setDataLoading(true);
    setSyncError(null);

    void (async () => {
      try {
        let idToken = '';
        try {
          idToken = await getAuthIdToken();
        } catch {
          idToken = '';
        }

        const roleResp = await fetchAuthoritativeRole(idToken, {
          uid,
          email: user.email,
          emailVerified: user.emailVerified,
        });
        if (cancelled) return;

        setVerifiedRole(roleResp.role);
        setPrimaryLenderUid(roleResp.primaryLenderUid || null);
        setRoleResolved(true);

        const ensuredProfile = await ensureUserAccountInRtdb({
          uid,
          email: user.email || '',
          displayName: user.displayName || '',
          authProvider: user.providerData?.[0]?.providerId || 'password',
          authoritativeRole: roleResp.role,
          bootstrapAsPrimaryLender: roleResp.bootstrapEligible,
        });

        let [loadedProf, loadedPii] = await Promise.all([
          ensuredProfile ? Promise.resolve(ensuredProfile) : loadUserProfile(uid),
          loadUserPrivatePII(uid),
        ]);

        // Hydrate registration fields saved during AuthScreen signup (never promote borrower role)
        try {
          const pendingRaw = window.localStorage.getItem(PENDING_SIGNUP_STORAGE_KEY);
          if (pendingRaw) {
            const parsed = JSON.parse(pendingRaw) as PendingSignupPayload;
            const full =
              `${parsed.firstName || ''} ${parsed.lastName || ''}`.trim() ||
              user.displayName ||
              loadedProf?.displayName ||
              'ผู้ใช้งาน';
            const cleanPhone = (parsed.phone || '').trim();
            if (full || cleanPhone) {
              await saveUserProfile(
                uid,
                {
                  displayName: full,
                  rolePreference: roleResp.role,
                  pdpaAccepted: loadedProf?.pdpaAccepted ?? false,
                  pdpaCollectionAccepted: loadedProf?.pdpaCollectionAccepted ?? false,
                  pdpaDisclosureAccepted: loadedProf?.pdpaDisclosureAccepted ?? false,
                  ...(loadedProf?.pdpaAcceptedAt
                    ? { pdpaAcceptedAt: loadedProf.pdpaAcceptedAt }
                    : {}),
                  ...(loadedProf?.pdpaConsentVersion
                    ? { pdpaConsentVersion: loadedProf.pdpaConsentVersion }
                    : {}),
                  sessionTimeoutMinutes: loadedProf?.sessionTimeoutMinutes || 30,
                },
                !loadedProf
              );
              await saveUserPrivatePII(
                uid,
                {
                  fullName: full,
                  firstName: parsed.firstName || '',
                  lastName: parsed.lastName || '',
                  rawNationalId: '',
                  existingNationalId: loadedPii?.nationalId || '',
                  existingNationalIdMasked: loadedPii?.nationalIdMasked || '',
                  existingNationalIdHash: loadedPii?.nationalIdHash || '',
                  registeredAddress: loadedPii?.registeredAddress || '',
                  currentAddress: loadedPii?.currentAddress || '',
                  phone: cleanPhone || loadedPii?.phone || '',
                  email: parsed.email || user.email || loadedPii?.email || '',
                },
                !loadedPii
              );
              window.localStorage.removeItem(PENDING_SIGNUP_STORAGE_KEY);
              const [refreshedProf, refreshedPii] = await Promise.all([
                loadUserProfile(uid),
                loadUserPrivatePII(uid),
              ]);
              loadedProf = refreshedProf || loadedProf;
              loadedPii = refreshedPii || loadedPii;
            }
          }
        } catch {
          // Non-blocking signup hydration
        }

        if (cancelled) return;
        setProfile(loadedProf);
        setPii(loadedPii);
        setProfileResolved(true);

        if (pendingLenderUid && !handledLegacyLinkRef.current) {
          handledLegacyLinkRef.current = true;
          setPendingLenderUid(null);
          setLegacyLinkNotice(true);
        }

        if (roleResp.role === 'lender') {
          unsubBorrowers = subscribeAllBorrowers(
            uid,
            (list) => {
              if (!cancelled) setBorrowers(list);
            },
            () => {
              // Non-blocking fallback to directory/contracts
            }
          );
          unsubLoanRequests = subscribeIncomingLoanRequests(
            (list) => {
              if (!cancelled) setLoanRequests(list);
            },
            () => {
              // Non-blocking
            }
          );
        } else {
          setBorrowers([]);
          unsubLoanRequests = subscribeMyLoanRequests(
            uid,
            (list) => {
              if (!cancelled) setLoanRequests(list);
            },
            () => {
              // Non-blocking
            }
          );
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setRoleResolved(true);
          setProfileResolved(true);
          setSyncError(
            `ไม่สามารถเชื่อมต่อข้อมูลบัญชีผู้ใช้ได้: ${formatFirestoreErrorMessage(err)}`
          );
        }
      }
    })();

    unsubContracts = subscribeUserContracts(
      uid,
      (list) => {
        if (!cancelled) {
          setContracts(list);
          setDataLoading(false);
        }
      },
      (err: unknown) => {
        if (!cancelled) {
          setDataLoading(false);
          setSyncError(`ไม่สามารถซิงค์รายการสัญญาได้: ${formatFirestoreErrorMessage(err)}`);
        }
      }
    );

    unsubRecords = subscribeUserContractRecords(
      uid,
      (recs) => {
        if (!cancelled) setContractRecords(recs);
      },
      () => {
        // Non-blocking
      }
    );

    unsubPeople = subscribePersonDirectory(
      uid,
      (dir) => {
        if (!cancelled) setPeople(dir);
      },
      () => {
        // Non-blocking
      }
    );

    unsubNotifs = subscribeUserNotifications(
      uid,
      (items) => {
        if (!cancelled) setNotifications(items);
      },
      (err: unknown) => {
        if (!cancelled) {
          setSyncError(`ไม่สามารถซิงค์การแจ้งเตือนได้: ${formatFirestoreErrorMessage(err)}`);
        }
      }
    );

    return () => {
      cancelled = true;
      unsubContracts?.();
      unsubRecords?.();
      unsubPeople?.();
      unsubNotifs?.();
      unsubBorrowers?.();
      unsubLoanRequests?.();
    };
  }, [authReady, uid, emailVerified, user, authRefreshTick, pendingLenderUid]);

  const contractIdsKey = contracts
    .filter((c) => c.status !== 'draft')
    .map((c) => c.id)
    .sort()
    .join(',');

  // Keep installmentsMap & paymentsMap synchronized in real-time across all accessible contracts
  useEffect(() => {
    if (!uid || !emailVerified || !roleResolved) return;
    const contractIds = contractIdsKey ? contractIdsKey.split(',') : [];
    if (contractIds.length === 0) {
      setInstallmentsMap({});
      setPaymentsMap({});
      return;
    }

    const unsub = subscribeContractsInstallmentsAndPayments(
      contractIds,
      (instMap) => setInstallmentsMap(instMap),
      (payMap) => setPaymentsMap(payMap)
    );

    return () => {
      unsub();
    };
  }, [uid, emailVerified, roleResolved, contractIdsKey]);

  // Real-time subscription to lender receiving payment channels (bank + QR code)
  useEffect(() => {
    if (!uid || !emailVerified || !roleResolved) return;
    const unsub = subscribePaymentChannels((channels) => {
      setPaymentChannels(channels);
    });
    return () => {
      unsub();
    };
  }, [uid, emailVerified, roleResolved]);

  // Automatic >7-day overdue alert & system logging for both lender and borrower
  useEffect(() => {
    processedOverdueAlertKeysRef.current.clear();
  }, [uid]);

  useEffect(() => {
    if (contracts.length === 0) {
      processedOverdueAlertKeysRef.current.clear();
    }
  }, [contracts.length]);

  useEffect(() => {
    if (!uid || !emailVerified || !roleResolved || contracts.length === 0) return;
    const candidates = findOverdueOver7DaysInstallments(contracts, installmentsMap);
    const pending = candidates.filter((c) => {
      const key = `${c.contract.id}:${c.installment.id}`;
      return !processedOverdueAlertKeysRef.current.has(key);
    });
    if (pending.length === 0) return;

    for (const c of pending) {
      processedOverdueAlertKeysRef.current.add(`${c.contract.id}:${c.installment.id}`);
    }

    void processOverdue7DaysAlerts({
      currentUid: uid,
      contracts,
      installmentsMap,
    }).catch(() => {
      for (const c of pending) {
        processedOverdueAlertKeysRef.current.delete(`${c.contract.id}:${c.installment.id}`);
      }
    });
  }, [uid, emailVerified, roleResolved, contracts, installmentsMap]);

  const handleSignOut = useCallback(async () => {
    await clearAppCaches();
    await signOut(auth);
  }, []);

  // Session Inactivity Timeout (PDPA Security)
  const lastActivityRef = useRef<number>(Date.now());
  useEffect(() => {
    if (!user || !user.emailVerified) return;
    const timeoutMs = (profile?.sessionTimeoutMinutes || 30) * 60 * 1000;

    const resetActivity = () => {
      lastActivityRef.current = Date.now();
      setSessionWarning(false);
    };

    const events = ['mousedown', 'keydown', 'touchstart', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, resetActivity, { passive: true }));

    const timer = window.setInterval(() => {
      const idle = Date.now() - lastActivityRef.current;
      if (idle >= timeoutMs) {
        setSessionWarning(false);
        setSessionExpiredNotice(true);
        void handleSignOut();
      } else if (idle >= timeoutMs - 2 * 60 * 1000) {
        setSessionWarning(true);
      }
    }, 15000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, resetActivity));
      window.clearInterval(timer);
    };
  }, [user, profile?.sessionTimeoutMinutes, handleSignOut]);

  const handleAcceptPdpaInitial = async (consent: {
    collectionAccepted: boolean;
    disclosureAccepted: boolean;
  }) => {
    if (!user) return;
    setSyncError(null);
    setSavingPdpaConsent(true);
    try {
      await saveUserProfile(
        user.uid,
        {
          displayName:
            profile?.displayName ||
            pii?.fullName ||
            user.displayName ||
            user.email?.split('@')[0] ||
            'ผู้ใช้งาน',
          rolePreference: verifiedRole,
          pdpaAccepted: consent.collectionAccepted && consent.disclosureAccepted,
          pdpaCollectionAccepted: consent.collectionAccepted,
          pdpaDisclosureAccepted: consent.disclosureAccepted,
          pdpaConsentVersion: PDPA_CONSENT_VERSION,
          pdpaAcceptedAt: new Date().toISOString(),
          sessionTimeoutMinutes: profile?.sessionTimeoutMinutes || 30,
        },
        !profile
      );
      await refreshProfileAndPii();
      setPdpaFeedbackPopup({
        variant: 'next_step',
        badgeText: 'PDPA พ.ศ. 2562',
        title: 'ยืนยันความยินยอม PDPA สำเร็จแล้ว',
        message: 'ระบบบันทึกการให้ความยินยอมเก็บรวบรวมและเปิดเผยข้อมูลส่วนบุคคลลงในบัญชีของท่านเรียบร้อยแล้ว',
        nextStepTitle: 'ขั้นตอนถัดไป',
        nextStepText:
          verifiedRole === 'borrower'
            ? 'ท่านสามารถกด "ยื่นคำขอกู้เงินใหม่" หรือกรอกรหัสคำเชิญสัญญาจากผู้ให้กู้เพื่ออ่านและลงลายมือชื่อได้ทันที'
            : 'ท่านสามารถสร้างสัญญา พิจารณาคำขอกู้ และจัดการระบบผู้กู้ได้ทันที',
        dismissLabel: 'เริ่มใช้งานระบบ',
      });
    } catch (err: unknown) {
      setSyncError(`ไม่สามารถบันทึกการยินยอม PDPA ได้: ${formatFirestoreErrorMessage(err)}`);
    } finally {
      setSavingPdpaConsent(false);
    }
  };

  if (!authReady) {
    return (
      <SanyaBrandSplash
        mode="loading"
        statusText="กำลังตรวจสอบสถานะการเข้าสู่ระบบ"
        subText="กรุณารอสักครู่ ระบบกำลังเชื่อมต่อกับ อุ่นใจ ให้ยืม อย่างปลอดภัย..."
      />
    );
  }

  if (!user || !user.emailVerified) {
    return (
      <div>
        {sessionExpiredNotice && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 py-2.5 text-xs text-amber-950 text-center">
            เซสชันของคุณหมดอายุเนื่องจากไม่มีการใช้งานตามนโยบายความปลอดภัย กรุณาเข้าสู่ระบบใหม่อีกครั้ง
          </div>
        )}
        <AuthScreen
          pendingInviteToken={pendingInviteToken}
          pendingLenderUid={pendingLenderUid}
          unverifiedUser={user && !user.emailVerified ? user : null}
          onUserVerified={() => setAuthRefreshTick((t) => t + 1)}
        />
        <OfflineIndicator />
      </div>
    );
  }

  if (!roleResolved || !profileResolved) {
    return (
      <SanyaBrandSplash
        mode="loading"
        statusText="กำลังเตรียมพื้นที่ปลอดภัยของคุณ"
        subText="กำลังตรวจสอบสิทธิ์บัญชีและซิงค์ข้อมูลสัญญากู้ยืมล่าสุด..."
      />
    );
  }

  const hasExistingAccountData =
    contracts.length > 0 ||
    contractRecords.length > 0 ||
    Boolean(profile?.pdpaAcceptedAt) ||
    Boolean(pii?.nationalIdHash);

  const hasCompletedPdpa =
    Boolean(profile?.pdpaAccepted) &&
    profile?.pdpaCollectionAccepted !== false &&
    profile?.pdpaDisclosureAccepted !== false;

  const shouldShowPdpaModal =
    profileResolved &&
    !dataLoading &&
    !hasCompletedPdpa &&
    !hasExistingAccountData;

  return (
    <div className="min-h-dvh flex flex-col bg-transparent">
      {sessionWarning && (
        <div className="no-print bg-amber-50 border-b border-amber-200 px-4 sm:px-6 py-2.5 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-3">
          <span>
            แจ้งเตือนความปลอดภัย: ระบบจะออกจากระบบอัตโนมัติภายใน 2 นาทีหากไม่มีการใช้งาน
          </span>
          <button
            type="button"
            onClick={() => {
              lastActivityRef.current = Date.now();
              setSessionWarning(false);
            }}
            className="px-3 min-h-[36px] bg-amber-700 text-white rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            ใช้งานต่อ
          </button>
        </div>
      )}

      {legacyLinkNotice && (
        <div className="no-print bg-[#EAF4FF] border-b border-[#0866D8]/25 px-4 sm:px-6 py-2.5 text-xs text-[#062B59] flex items-center justify-between gap-3">
          <span>
            อุ่นใจ ให้ยืม ใช้ระบบจัดทำสัญญาและส่งคำเชิญผู้กู้โดยตรง หากท่านเป็นผู้กู้ กรุณาขอรับลิงก์เชิญเฉพาะสัญญา (?invite=...) จากผู้ให้กู้ของท่าน
          </span>
          <button
            type="button"
            onClick={() => setLegacyLinkNotice(false)}
            aria-label="ปิดข้อความแจ้ง"
            className="p-1 text-[#062B59] hover:bg-white rounded-lg cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {syncError && (
        <div className="no-print bg-red-50 border-b border-red-200 px-4 sm:px-6 py-3 text-xs text-red-800 flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1 break-words leading-relaxed">
            <div>{syncError}</div>
            {(syncError.includes('Realtime Database') ||
              syncError.includes('database.rules.json')) && (
              <RtdbPermissionGuide
                onRetry={() => {
                  setSyncError(null);
                  setAuthRefreshTick((t) => t + 1);
                }}
              />
            )}
          </div>
          <button
            type="button"
            onClick={() => setSyncError(null)}
            aria-label="ปิดการแจ้งเตือน"
            className="p-1 text-red-600 hover:text-red-800 shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {shouldShowPdpaModal && (
          <PdpaConsentModal
            userName={
              profile?.displayName ||
              pii?.fullName ||
              user.displayName ||
              user.email?.split('@')[0] ||
              'ผู้ใช้งาน'
            }
            role={verifiedRole}
            saving={savingPdpaConsent}
            error={syncError}
            onConfirm={handleAcceptPdpaInitial}
          />
        )}

      {verifiedRole === 'lender' ? (
        <LenderLayout
          user={user}
          profile={profile}
          pii={pii}
          contracts={contracts}
          contractRecords={contractRecords}
          people={people}
          borrowers={borrowers}
          loanRequests={loanRequests}
          installmentsMap={installmentsMap}
          paymentsMap={paymentsMap}
          notifications={notifications}
          loadingContracts={dataLoading}
          onRefreshProfile={refreshProfileAndPii}
          onSignOut={() => void handleSignOut()}
        />
      ) : (
        <BorrowerLayout
          user={user}
          profile={profile}
          pii={pii}
          contracts={contracts}
          myLoanRequests={loanRequests}
          paymentChannels={paymentChannels}
          primaryLenderUid={primaryLenderUid}
          installmentsMap={installmentsMap}
          paymentsMap={paymentsMap}
          notifications={notifications}
          loadingContracts={dataLoading}
          initialInviteToken={pendingInviteToken}
          initialContractId={initialContractId}
          onClearInitialInvite={() => {
            setPendingInviteToken(null);
            const url = new URL(window.location.href);
            url.searchParams.delete('invite');
            url.searchParams.delete('lender');
            window.history.replaceState({}, '', url.toString());
          }}
          onRefreshProfile={refreshProfileAndPii}
          onSignOut={() => void handleSignOut()}
        />
      )}

      <OfflineIndicator />
      <ActionFeedbackPopup
        popup={pdpaFeedbackPopup}
        onClose={() => setPdpaFeedbackPopup(null)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
