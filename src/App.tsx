/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AdminPortal } from './components/AdminPortal';
import { AuthPortal } from './components/AuthViews';
import { CustomerPortal } from './components/CustomerPortal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MechanicPortal } from './components/MechanicPortal';
import { AnyRoleTab, RoleSidebar } from './components/RoleSidebar';
import { ServiceCenterPortal } from './components/ServiceCenterPortal';
import { createSeedDatabase } from './data/seedData';
import {
  evaluateLogin,
  hashText,
  isStatusOpen,
  payBillRecord,
  todayIso,
} from './domain/vsmRules';
import {
  auth,
  loadCloudWorkspace,
  onAuthStateChanged,
  saveCloudWorkspace,
  signInWithGooglePopup,
  testFirestoreConnection,
} from './firebase';
import {
  AdminTab,
  Bill,
  Booking,
  CustomerTab,
  MechanicTab,
  PartUsage,
  PaymentMode,
  Role,
  SECURITY_QUESTIONS,
  ServiceCenterTab,
  ServiceItem,
  SparePart,
  User,
  Vehicle,
  VsmDatabase,
} from './types';

function VehicleCareApp() {
  const [dbState, setDbState] = useState<VsmDatabase>(() => createSeedDatabase());
  const [currentUserId, setCurrentUserId] = useState<number | null>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('login') === '1') return null;
    return 2; // Default to Arjun Mehta (Customer) so dashboard is immediately interactive
  });
  const [activeTab, setActiveTab] = useState<AnyRoleTab>('dashboard');
  const [authError, setAuthError] = useState<string | null>(null);
  const [lockedAccountLoginId, setLockedAccountLoginId] = useState<string | null>(null);
  const [cloudUserUid, setCloudUserUid] = useState<string | null>(null);
  const [cloudUserEmail, setCloudUserEmail] = useState<string | null>(null);

  // First-login security question setup state for Admin-created staff (secQ === 0)
  const [firstLoginQuestionIdx, setFirstLoginQuestionIdx] = useState<number>(1);
  const [firstLoginAnswer, setFirstLoginAnswer] = useState<string>('');
  const [firstLoginErr, setFirstLoginErr] = useState<string>('');

  // In-memory Bearer token for backend REST API calls
  const sessionTokenRef = useRef<string | null>(null);
  const isBootstrappedRef = useRef<boolean>(false);

  // Test Firestore connection & bootstrap from Express backend on mount
  useEffect(() => {
    testFirestoreConnection();

    fetch('/api/vsm/bootstrap')
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (payload?.db && Array.isArray(payload.db.users)) {
          isBootstrappedRef.current = true;
          setDbState(payload.db as VsmDatabase);
        }
      })
      .catch(() => {
        // Fallback to local seed data if offline
      });
  }, []);

  // Listen to Firebase Auth state for Cloud Firestore synchronization
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        setCloudUserUid(fbUser.uid);
        setCloudUserEmail(fbUser.email);
        try {
          const cloudDb = await loadCloudWorkspace(fbUser.uid);
          if (cloudDb && Array.isArray(cloudDb.users)) {
            setDbState(cloudDb);
          } else {
            await saveCloudWorkspace(fbUser.uid, dbState);
          }
        } catch {
          // Handled inside loadCloudWorkspace/saveCloudWorkspace
        }
      } else {
        setCloudUserUid(null);
        setCloudUserEmail(null);
      }
    });
    return () => unsub();
  }, []);

  // Persist state changes to backend & Cloud Firestore (if signed in with Google)
  const persistDatabase = (nextDb: VsmDatabase) => {
    setDbState(nextDb);

    // Sync to Express server
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (sessionTokenRef.current) {
      headers['Authorization'] = `Bearer ${sessionTokenRef.current}`;
    }
    const endpoint = sessionTokenRef.current ? '/api/vsm/sync' : '/api/vsm/public-sync';
    fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({ db: nextDb }),
    }).catch(() => {});

    // Sync to Cloud Firestore if authenticated
    if (cloudUserUid) {
      saveCloudWorkspace(cloudUserUid, nextDb).catch(() => {});
    }
  };

  const currentUser = useMemo(
    () => dbState.users.find((u) => u.id === currentUserId) || null,
    [dbState.users, currentUserId]
  );

  // Sidebar live notification badges
  const sidebarCounts = useMemo(() => {
    const cid = currentUser?.id || 0;
    const customerActiveBookings = dbState.bookings.filter(
      (b) => b.customerId === cid && isStatusOpen(b.status)
    ).length;
    const myBookingIds = new Set(
      dbState.bookings.filter((b) => b.customerId === cid).map((b) => b.id)
    );
    const customerUnpaidBills = dbState.bills.filter(
      (bl) => myBookingIds.has(bl.bookingId) && !bl.paid
    ).length;

    const scPendingApprovals = dbState.bookings.filter((b) => b.status === 'Pending').length;
    const scInspectionQueue = dbState.bookings.filter((b) => b.status === 'Approved').length;
    const scAssignQueue = dbState.bookings.filter((b) => b.status === 'Inspection').length;

    const mechAssigned = dbState.bookings.filter(
      (b) => b.mechanicId === cid && b.status === 'Assigned'
    ).length;
    const mechInProgress = dbState.bookings.filter(
      (b) => b.mechanicId === cid && b.status === 'In Progress'
    ).length;

    const adminReadyToBill = dbState.bookings.filter(
      (b) => b.status === 'Completed' && !dbState.bills.some((bl) => bl.bookingId === b.id)
    ).length;
    const adminReadyToClose = dbState.bookings.filter((b) => b.status === 'Billed').length;
    const adminLockedUsers = dbState.users.filter((u) => u.locked || u.recFails >= 3).length;

    return {
      customerActiveBookings,
      customerUnpaidBills,
      scPendingApprovals,
      scInspectionQueue,
      scAssignQueue,
      mechAssigned,
      mechInProgress,
      adminReadyToBill,
      adminReadyToClose,
      adminLockedUsers,
    };
  }, [dbState, currentUser]);

  /* ---------------- Auth & Role Switching Handlers ---------------- */

  const handleLoginAttempt = async (loginIdInput: string, passwordInput: string) => {
    setAuthError(null);
    setLockedAccountLoginId(null);

    // Evaluate login locally & via server endpoint
    const result = evaluateLogin(dbState.users, loginIdInput, passwordInput);

    if (result.updatedUser) {
      const nextUsers = dbState.users.map((u) =>
        u.id === result.updatedUser!.id ? result.updatedUser! : u
      );
      persistDatabase({ ...dbState, users: nextUsers });
    }

    // Also request server session token
    try {
      const res = await fetch('/api/vsm/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ loginId: loginIdInput, password: passwordInput }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.token) {
          sessionTokenRef.current = data.token;
        }
      }
    } catch {
      // Offline fallback uses local evaluation
    }

    if (result.status === 'locked') {
      setLockedAccountLoginId(result.user?.loginId || loginIdInput);
      setAuthError(result.message);
      return;
    }

    if (result.status !== 'ok' || !result.user) {
      setAuthError(result.message);
      return;
    }

    setCurrentUserId(result.user.id);
    setActiveTab('dashboard');
  };

  const handleQuickSwitchRole = async (role: Role) => {
    const targetUser = dbState.users.find((u) => u.role === role && u.active && !u.locked);
    if (!targetUser) return;

    setCurrentUserId(targetUser.id);
    setActiveTab('dashboard');

    try {
      const res = await fetch('/api/vsm/switch-role', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.token) {
          sessionTokenRef.current = data.token;
        }
      }
    } catch {
      // Offline fallback
    }
  };

  const handleLogout = () => {
    if (sessionTokenRef.current) {
      fetch('/api/vsm/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${sessionTokenRef.current}` },
      }).catch(() => {});
      sessionTokenRef.current = null;
    }
    setCurrentUserId(null);
    setActiveTab('dashboard');
  };

  const handleConnectCloud = async () => {
    try {
      await signInWithGooglePopup();
    } catch {
      // User closed popup
    }
  };

  /* ---------------- First-Login Security Question Setup (matches auth.c) ---------------- */

  const handleFirstLoginSecSetup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    if (firstLoginAnswer.trim().length < 2) {
      setFirstLoginErr('Answer must be at least 2 characters.');
      return;
    }
    const updatedUser: User = {
      ...currentUser,
      secQ: firstLoginQuestionIdx,
      secAnsHash: hashText(firstLoginAnswer),
      recFails: 0,
    };
    const nextUsers = dbState.users.map((u) => (u.id === updatedUser.id ? updatedUser : u));
    persistDatabase({ ...dbState, users: nextUsers });
    setFirstLoginAnswer('');
    setFirstLoginErr('');
  };

  /* ---------------- Database Mutation Callbacks ---------------- */

  const handleRegisterUser = (newUser: User) => {
    persistDatabase({
      ...dbState,
      users: [...dbState.users, newUser],
    });
  };

  const handleUpdateUser = (updatedUser: User) => {
    persistDatabase({
      ...dbState,
      users: dbState.users.map((u) => (u.id === updatedUser.id ? updatedUser : u)),
    });
  };

  const handleAddVehicle = (vehicle: Omit<Vehicle, 'id'>) => {
    const nextId =
      dbState.vehicles.reduce((max, v) => (v.id > max ? v.id : max), 0) + 1;
    persistDatabase({
      ...dbState,
      vehicles: [...dbState.vehicles, { ...vehicle, id: nextId }],
    });
  };

  const handleUpdateVehicle = (updated: Vehicle) => {
    persistDatabase({
      ...dbState,
      vehicles: dbState.vehicles.map((v) => (v.id === updated.id ? updated : v)),
    });
  };

  const handleCreateBooking = (booking: Omit<Booking, 'id'>): number => {
    const nextId =
      dbState.bookings.reduce((max, b) => (b.id > max ? b.id : max), 0) + 1;
    const created: Booking = { ...booking, id: nextId };
    persistDatabase({
      ...dbState,
      bookings: [created, ...dbState.bookings],
    });
    return nextId;
  };

  const handleUpdateBooking = (updated: Booking) => {
    persistDatabase({
      ...dbState,
      bookings: dbState.bookings.map((b) => (b.id === updated.id ? updated : b)),
    });
  };

  const handleCancelBooking = (bookingId: number) => {
    const target = dbState.bookings.find((b) => b.id === bookingId);
    if (!target) return;
    const updated: Booking = {
      ...target,
      status: 'Cancelled',
      reason: 'Cancelled by customer',
      stageLogs: [
        ...target.stageLogs,
        {
          stage: 'Cancelled',
          timestamp: `${todayIso()} Cancelled`,
          note: 'Booking cancelled by customer.',
        },
      ],
    };
    handleUpdateBooking(updated);
  };

  const handlePayBill = (billId: number, mode: PaymentMode) => {
    const bill = dbState.bills.find((bl) => bl.id === billId);
    if (!bill) return;
    const res = payBillRecord(bill, mode, todayIso());
    if (!res.ok) return;

    const booking = dbState.bookings.find((b) => b.id === bill.bookingId);
    const nextBookings = booking
      ? dbState.bookings.map((b) =>
          b.id === booking.id
            ? {
                ...b,
                stageLogs: [
                  ...b.stageLogs,
                  {
                    stage: b.status,
                    timestamp: `${todayIso()} Payment`,
                    note: `Customer paid Bill #${bill.id} via ${mode} (Ref: ${res.updated.payRef}). Ready for Admin closure.`,
                  },
                ],
              }
            : b
        )
      : dbState.bookings;

    persistDatabase({
      ...dbState,
      bills: dbState.bills.map((bl) => (bl.id === billId ? res.updated : bl)),
      bookings: nextBookings,
    });
  };

  const handleGiveFeedback = (bookingId: number, feedback: string, rating: number) => {
    const target = dbState.bookings.find((b) => b.id === bookingId);
    if (!target || target.status !== 'Closed') return;
    handleUpdateBooking({
      ...target,
      feedback,
      feedbackRating: rating,
    });
  };

  const handleAddService = (service: Omit<ServiceItem, 'id'>) => {
    const nextId =
      dbState.services.reduce((max, s) => (s.id > max ? s.id : max), 0) + 1;
    persistDatabase({
      ...dbState,
      services: [...dbState.services, { ...service, id: nextId }],
    });
  };

  const handleUpdateService = (updated: ServiceItem) => {
    persistDatabase({
      ...dbState,
      services: dbState.services.map((s) => (s.id === updated.id ? updated : s)),
    });
  };

  const handleAddPart = (part: Omit<SparePart, 'id'>) => {
    const nextId =
      dbState.parts.reduce((max, p) => (p.id > max ? p.id : max), 0) + 1;
    persistDatabase({
      ...dbState,
      parts: [...dbState.parts, { ...part, id: nextId }],
    });
  };

  const handleUpdatePart = (updated: SparePart) => {
    persistDatabase({
      ...dbState,
      parts: dbState.parts.map((p) => (p.id === updated.id ? updated : p)),
    });
  };

  const handleAddPartUsage = (usage: Omit<PartUsage, 'id'>) => {
    const nextId =
      dbState.partUsage.reduce((max, u) => (u.id > max ? u.id : max), 0) + 1;
    persistDatabase({
      ...dbState,
      partUsage: [...dbState.partUsage, { ...usage, id: nextId }],
    });
  };

  const handleClearPartUsage = (bookingId: number) => {
    persistDatabase({
      ...dbState,
      partUsage: dbState.partUsage.filter((u) => u.bookingId !== bookingId),
    });
  };

  const handleCreateStaff = (newStaff: Omit<User, 'id'>) => {
    const nextId =
      dbState.users.reduce((max, u) => (u.id > max ? u.id : max), 0) + 1;
    persistDatabase({
      ...dbState,
      users: [...dbState.users, { ...newStaff, id: nextId }],
    });
  };

  const handleGenerateBill = (newBill: Omit<Bill, 'id'>, updatedBooking: Booking) => {
    const nextBillId =
      dbState.bills.reduce((max, bl) => (bl.id > max ? bl.id : max), 0) + 1;
    persistDatabase({
      ...dbState,
      bills: [...dbState.bills, { ...newBill, id: nextBillId }],
      bookings: dbState.bookings.map((b) =>
        b.id === updatedBooking.id ? updatedBooking : b
      ),
    });
  };

  const handleResetSystemToSeed = () => {
    const fresh = createSeedDatabase();
    persistDatabase(fresh);
    fetch('/api/vsm/reseed', { method: 'POST' }).catch(() => {});
  };

  const handleWipeSystemEmpty = () => {
    const emptyDb: VsmDatabase = {
      users: [],
      vehicles: [],
      services: dbState.services,
      parts: dbState.parts,
      partUsage: [],
      bookings: [],
      bills: [],
    };
    persistDatabase(emptyDb);
    setCurrentUserId(null);
  };

  /* ---------------- Render AuthPortal if logged out or system wiped ---------------- */

  if (!currentUser || dbState.users.length === 0) {
    return (
      <AuthPortal
        users={dbState.users}
        onLoginAttempt={handleLoginAttempt}
        onRegisterUser={(user) => {
          handleRegisterUser(user);
        }}
        onResetPasswordViaRecovery={handleUpdateUser}
        authError={authError}
        lockedAccountLoginId={lockedAccountLoginId}
        onClearAuthError={() => {
          setAuthError(null);
          setLockedAccountLoginId(null);
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-light-background text-light-on-background relative overflow-x-hidden">
      {/* Ambient Frosted Glass Background Blobs (matches design/Customer_Dashboard.html) */}
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-24 -left-24 h-96 w-96 rounded-full bg-light-primary/10 blur-3xl" />
        <div className="absolute top-1/3 -right-24 h-[28rem] w-[28rem] rounded-full bg-light-secondary/10 blur-3xl" />
        <div className="absolute -bottom-24 left-1/3 h-96 w-96 rounded-full bg-light-tertiary/10 blur-3xl" />
      </div>

      {/* First-Login Security Question Setup Modal for Admin-Created Staff (secQ === 0) */}
      {currentUser.secQ === 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant p-6 shadow-2xl flex flex-col gap-4">
            <div className="flex items-center gap-2.5">
              <span className="material-symbols-outlined text-light-primary text-[26px]">
                verified_user
              </span>
              <div>
                <h2 className="font-headline text-title-lg text-light-on-surface">
                  First-Time Security Setup
                </h2>
                <p className="font-body text-body-xs text-light-on-surface-variant">
                  Welcome, {currentUser.name}! Set a security question so you can recover your
                  password if you ever forget it.
                </p>
              </div>
            </div>

            {firstLoginErr && (
              <div className="rounded-md bg-light-error-container px-3.5 py-2 font-body text-body-xs text-light-on-error-container">
                {firstLoginErr}
              </div>
            )}

            <form onSubmit={handleFirstLoginSecSetup} className="flex flex-col gap-3.5">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Choose Your Security Question
                </span>
                <select
                  value={firstLoginQuestionIdx}
                  onChange={(e) => setFirstLoginQuestionIdx(Number(e.target.value))}
                  className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-sm"
                >
                  {SECURITY_QUESTIONS.map((q, idx) => (
                    <option key={q} value={idx + 1}>
                      {idx + 1}. {q}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Your Answer (case-insensitive)
                </span>
                <input
                  type="text"
                  required
                  placeholder="Enter your secret answer"
                  value={firstLoginAnswer}
                  onChange={(e) => setFirstLoginAnswer(e.target.value)}
                  className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-sm"
                />
              </label>

              <button
                type="submit"
                className="rounded-full bg-light-primary px-5 py-2.5 font-label text-label-lg text-light-on-primary shadow-sm"
              >
                Save Security Question & Continue
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Main Frosted Glass Layout */}
      <div className="mx-auto max-w-[1600px] p-4 md:p-6 flex flex-col lg:flex-row gap-6">
        <RoleSidebar
          currentUser={currentUser}
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          onLogout={handleLogout}
          onQuickSwitchRole={handleQuickSwitchRole}
          counts={sidebarCounts}
          cloudUserEmail={cloudUserEmail}
          onConnectCloud={handleConnectCloud}
        />

        <main className="flex-1 min-w-0">
          {currentUser.role === 'Customer' && (
            <CustomerPortal
              currentUser={currentUser}
              activeTab={activeTab as CustomerTab}
              onSelectTab={(t) => setActiveTab(t)}
              vehicles={dbState.vehicles}
              services={dbState.services}
              parts={dbState.parts}
              partUsage={dbState.partUsage}
              bookings={dbState.bookings}
              bills={dbState.bills}
              users={dbState.users}
              onAddVehicle={handleAddVehicle}
              onUpdateVehicle={handleUpdateVehicle}
              onCreateBooking={handleCreateBooking}
              onCancelBooking={handleCancelBooking}
              onPayBill={handlePayBill}
              onGiveFeedback={handleGiveFeedback}
              onUpdateProfile={handleUpdateUser}
              onUpdatePassword={(newEnc) =>
                handleUpdateUser({ ...currentUser, passEnc: newEnc })
              }
            />
          )}

          {currentUser.role === 'Service Center' && (
            <ServiceCenterPortal
              currentUser={currentUser}
              activeTab={activeTab as ServiceCenterTab}
              onSelectTab={(t) => setActiveTab(t)}
              users={dbState.users}
              vehicles={dbState.vehicles}
              services={dbState.services}
              parts={dbState.parts}
              partUsage={dbState.partUsage}
              bookings={dbState.bookings}
              onUpdateBooking={handleUpdateBooking}
              onAddService={handleAddService}
              onUpdateService={handleUpdateService}
              onAddPart={handleAddPart}
              onUpdatePart={handleUpdatePart}
              onUpdatePassword={(newEnc) =>
                handleUpdateUser({ ...currentUser, passEnc: newEnc })
              }
            />
          )}

          {currentUser.role === 'Mechanic' && (
            <MechanicPortal
              currentUser={currentUser}
              activeTab={activeTab as MechanicTab}
              onSelectTab={(t) => setActiveTab(t)}
              users={dbState.users}
              vehicles={dbState.vehicles}
              services={dbState.services}
              parts={dbState.parts}
              partUsage={dbState.partUsage}
              bookings={dbState.bookings}
              onUpdateBooking={handleUpdateBooking}
              onAddPartUsage={handleAddPartUsage}
              onClearPartUsage={handleClearPartUsage}
              onUpdatePassword={(newEnc) =>
                handleUpdateUser({ ...currentUser, passEnc: newEnc })
              }
            />
          )}

          {currentUser.role === 'Admin' && (
            <AdminPortal
              currentUser={currentUser}
              activeTab={activeTab as AdminTab}
              onSelectTab={(t) => setActiveTab(t)}
              users={dbState.users}
              vehicles={dbState.vehicles}
              services={dbState.services}
              parts={dbState.parts}
              partUsage={dbState.partUsage}
              bookings={dbState.bookings}
              bills={dbState.bills}
              onCreateStaff={handleCreateStaff}
              onUpdateUser={handleUpdateUser}
              onGenerateBill={handleGenerateBill}
              onUpdateBooking={handleUpdateBooking}
              onResetSystemToSeed={handleResetSystemToSeed}
              onWipeSystemEmpty={handleWipeSystemEmpty}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <VehicleCareApp />
    </ErrorBoundary>
  );
}
