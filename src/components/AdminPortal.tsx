import React, { useMemo, useState } from 'react';
import {
  ALL_STATUSES,
  AdminTab,
  Bill,
  Booking,
  PartUsage,
  Role,
  SECURITY_QUESTIONS,
  ServiceItem,
  SparePart,
  User,
  Vehicle,
} from '../types';
import {
  buildDateRangeReport,
  calculateBillTotal,
  calculatePartsTotal,
  canCloseJob,
  checkPasswordStrength,
  encryptPassword,
  formatCurrency,
  generateRecoveryCode,
  hashText,
  statusTransitionOk,
  todayIso,
  validateEmail,
  validateLoginId,
  validatePhone,
  verifyPassword,
} from '../domain/vsmRules';
import { SharedChangePasswordView } from './AuthViews';
import { InvoicePaper } from './InvoicePaper';
import { RoleBadge, StatusBadge } from './StatusBadge';

interface AdminPortalProps {
  currentUser: User;
  activeTab: AdminTab;
  onSelectTab: (tab: AdminTab) => void;
  users: User[];
  vehicles: Vehicle[];
  services: ServiceItem[];
  parts: SparePart[];
  partUsage: PartUsage[];
  bookings: Booking[];
  bills: Bill[];
  onCreateStaff: (newStaff: Omit<User, 'id'>) => void;
  onUpdateUser: (updated: User) => void;
  onGenerateBill: (newBill: Omit<Bill, 'id'>, updatedBooking: Booking) => void;
  onUpdateBooking: (updated: Booking) => void;
  onResetSystemToSeed: () => void;
  onWipeSystemEmpty: () => void;
}

export const AdminPortal: React.FC<AdminPortalProps> = ({
  currentUser,
  activeTab,
  onSelectTab,
  users,
  vehicles,
  services,
  parts,
  partUsage,
  bookings,
  bills,
  onCreateStaff,
  onUpdateUser,
  onGenerateBill,
  onUpdateBooking,
  onResetSystemToSeed,
  onWipeSystemEmpty,
}) => {
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  // Create Staff state
  const [staffRole, setStaffRole] = useState<'Service Center' | 'Mechanic'>('Service Center');
  const [staffLoginId, setStaffLoginId] = useState('');
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffPassword, setStaffPassword] = useState('');

  // Credentials role filter
  const [credRoleFilter, setCredRoleFilter] = useState<'ALL' | Role>('ALL');

  // Admin reset user password state
  const [resetTargetUserId, setResetTargetUserId] = useState<number>(users[0]?.id || 0);
  const [resetNewPw, setResetNewPw] = useState('');

  // Generate bill state
  const [selectedBillBookingId, setSelectedBillBookingId] = useState<number>(0);

  // Reports date range state
  const [reportFrom, setReportFrom] = useState<string>('2026-03-01');
  const [reportTo, setReportTo] = useState<string>(todayIso());

  // Security state (Recovery code & security question)
  const [generatedRecoveryCode, setGeneratedRecoveryCode] = useState<string | null>(null);
  const [secQuestionIdx, setSecQuestionIdx] = useState<number>(currentUser.secQ || 1);
  const [secAnswerInput, setSecAnswerInput] = useState<string>('');

  // Reset system confirmation state
  const [adminConfirmPw, setAdminConfirmPw] = useState('');
  const [resetWord, setResetWord] = useState('');
  const [resetMode, setResetMode] = useState<'reseed' | 'wipe'>('reseed');

  const showBanner = (type: 'success' | 'error', msg: string) => {
    setBanner({ type, msg });
  };

  // 8 KPI Widgets (matches Admin dashboard specification)
  const kpis = useMemo(() => {
    const totalUsers = users.length;
    const customers = users.filter((u) => u.role === 'Customer').length;
    const serviceCenterStaff = users.filter((u) => u.role === 'Service Center').length;
    const mechanics = users.filter((u) => u.role === 'Mechanic').length;
    const totalBookings = bookings.length;
    const completedBookings = bookings.filter((b) => b.status === 'Completed').length;
    const closedJobs = bookings.filter((b) => b.status === 'Closed').length;
    const pendingBills = bills.filter((bl) => !bl.paid).length;
    return {
      totalUsers,
      customers,
      serviceCenterStaff,
      mechanics,
      totalBookings,
      completedBookings,
      closedJobs,
      pendingBills,
    };
  }, [users, bookings, bills]);

  const staffAccounts = useMemo(
    () => users.filter((u) => u.role === 'Service Center' || u.role === 'Mechanic'),
    [users]
  );

  const lockedAccounts = useMemo(
    () => users.filter((u) => u.locked || u.recFails >= 3),
    [users]
  );

  const completedUnbilledBookings = useMemo(
    () =>
      bookings.filter(
        (b) => b.status === 'Completed' && !bills.some((bl) => bl.bookingId === b.id)
      ),
    [bookings, bills]
  );

  const billedBookings = useMemo(
    () => bookings.filter((b) => b.status === 'Billed'),
    [bookings]
  );

  const getCustomer = (id: number) => users.find((u) => u.id === id);
  const getVehicle = (id: number) => vehicles.find((v) => v.id === id);
  const getMechanicName = (id: number) =>
    users.find((u) => u.id === id)?.name || (id ? `Mechanic #${id}` : 'Unassigned');

  /* ---------------- Admin Handlers (matches admin.c & billing.c) ---------------- */

  const handleCreateStaffSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const idErr = validateLoginId(staffLoginId);
    if (idErr) {
      showBanner('error', idErr);
      return;
    }
    if (users.some((u) => u.loginId.toLowerCase() === staffLoginId.trim().toLowerCase())) {
      showBanner('error', 'That User ID is already taken.');
      return;
    }
    if (staffName.trim().length < 2 || !/^[A-Za-z\s.]+$/.test(staffName.trim())) {
      showBanner('error', 'Full name must be at least 2 letters (letters, spaces, and dots only).');
      return;
    }
    const emErr = validateEmail(staffEmail);
    if (emErr) {
      showBanner('error', emErr);
      return;
    }
    if (users.some((u) => u.email.toLowerCase() === staffEmail.trim().toLowerCase())) {
      showBanner('error', 'That email address is already registered.');
      return;
    }
    const phErr = validatePhone(staffPhone);
    if (phErr) {
      showBanner('error', phErr);
      return;
    }
    const pwProblems = checkPasswordStrength(staffPassword, staffLoginId.trim());
    if (pwProblems.length > 0) {
      showBanner('error', `Weak password: ${pwProblems.join(', ')}`);
      return;
    }

    // Per admin.c: secQ = 0 so the staff member sets their own security question on first login
    onCreateStaff({
      loginId: staffLoginId.trim(),
      passEnc: encryptPassword(staffPassword),
      name: staffName.trim(),
      email: staffEmail.trim().toLowerCase(),
      phone: staffPhone.trim(),
      role: staffRole,
      active: true,
      failedAttempts: 0,
      locked: false,
      secQ: 0,
      secAnsHash: '',
      recFails: 0,
    });

    setStaffLoginId('');
    setStaffName('');
    setStaffEmail('');
    setStaffPhone('');
    setStaffPassword('');
    showBanner(
      'success',
      `${staffRole} account created! The staff member will be prompted to set their security question on first login.`
    );
  };

  const handleAdminResetPassword = (e: React.FormEvent) => {
    e.preventDefault();
    const target = users.find((u) => u.id === resetTargetUserId) || users[0];
    if (!target) {
      showBanner('error', 'User not found.');
      return;
    }
    const problems = checkPasswordStrength(resetNewPw, target.loginId);
    if (problems.length > 0) {
      showBanner('error', `Weak password: ${problems.join(', ')}`);
      return;
    }
    onUpdateUser({
      ...target,
      passEnc: encryptPassword(resetNewPw),
      failedAttempts: 0,
      locked: false,
      recFails: 0,
    });
    setResetNewPw('');
    showBanner(
      'success',
      `Password updated and account unlocked for ${target.name} (@${target.loginId}).`
    );
  };

  const handleUnlockUser = (target: User) => {
    onUpdateUser({
      ...target,
      locked: false,
      failedAttempts: 0,
      recFails: 0,
    });
    showBanner('success', `Account @${target.loginId} (${target.name}) has been UNLOCKED.`);
  };

  const handleIssueBill = (booking: Booking) => {
    if (!statusTransitionOk(booking.status, 'Billed')) {
      showBanner('error', 'Only Completed bookings can be billed.');
      return;
    }
    if (bills.some((bl) => bl.bookingId === booking.id)) {
      showBanner('error', `A bill already exists for Booking #${booking.id}.`);
      return;
    }
    const partsAmount = calculatePartsTotal(partUsage, booking.id);
    const total = calculateBillTotal(booking.serviceCharge, booking.labour, partsAmount);
    const today = todayIso();

    const newBill: Omit<Bill, 'id'> = {
      bookingId: booking.id,
      serviceCharge: booking.serviceCharge,
      labour: booking.labour,
      partsAmount,
      total,
      billDate: today,
      paid: false,
    };

    const updatedBooking: Booking = {
      ...booking,
      status: 'Billed',
      stageLogs: [
        ...booking.stageLogs,
        {
          stage: 'Billed',
          timestamp: `${today} Billed`,
          note: `Final combined invoice issued by Admin (${formatCurrency(total)}). Waiting for customer payment.`,
        },
      ],
    };

    onGenerateBill(newBill, updatedBooking);
    showBanner(
      'success',
      `Final Bill issued for Booking #${booking.id} (${formatCurrency(total)}). Booking status is now Billed.`
    );
  };

  const handleCloseJob = (booking: Booking) => {
    const bill = bills.find((bl) => bl.bookingId === booking.id);
    const check = canCloseJob(booking, bill);
    if (!check.ok) {
      showBanner('error', check.error || 'Cannot close job.');
      return;
    }
    const updated: Booking = {
      ...booking,
      status: 'Closed',
      stageLogs: [
        ...booking.stageLogs,
        {
          stage: 'Closed',
          timestamp: `${todayIso()} Closed`,
          note: `Payment verified (${bill?.payRef || bill?.payMode}). Job officially closed by Admin.`,
        },
      ],
    };
    onUpdateBooking(updated);
    showBanner('success', `Booking #${booking.id} is now CLOSED. Customer can leave feedback.`);
  };

  const handleGenerateNewRecoveryCode = () => {
    const plainCode = generateRecoveryCode();
    onUpdateUser({
      ...currentUser,
      recCodeHash: hashText(plainCode),
      recFails: 0,
    });
    setGeneratedRecoveryCode(plainCode);
    showBanner(
      'success',
      'New one-time Admin Recovery Code generated. Save it now — any previous recovery code is invalidated.'
    );
  };

  const handleUpdateSecurityQuestion = (e: React.FormEvent) => {
    e.preventDefault();
    if (secAnswerInput.trim().length < 2) {
      showBanner('error', 'Security answer must be at least 2 characters.');
      return;
    }
    onUpdateUser({
      ...currentUser,
      secQ: secQuestionIdx,
      secAnsHash: hashText(secAnswerInput),
      recFails: 0,
    });
    setSecAnswerInput('');
    showBanner('success', 'Admin security question and answer updated.');
  };

  const handleResetSystemSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyPassword(currentUser, adminConfirmPw)) {
      showBanner('error', 'Incorrect Admin password. System reset aborted.');
      return;
    }
    if (resetWord !== 'RESET') {
      showBanner('error', 'You must type RESET in all-capitals to confirm.');
      return;
    }
    setAdminConfirmPw('');
    setResetWord('');
    if (resetMode === 'wipe') {
      onWipeSystemEmpty();
    } else {
      onResetSystemToSeed();
      showBanner('success', 'System database restored to initial demonstration seed state.');
    }
  };

  const reportData = useMemo(
    () => buildDateRangeReport(bookings, bills, reportFrom, reportTo),
    [bookings, bills, reportFrom, reportTo]
  );

  return (
    <div className="flex flex-col gap-6">
      {/* Top Frosted Glass Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 px-6 py-4 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-light-primary/10 px-2.5 py-0.5 font-mono text-label-sm font-semibold text-light-primary">
              SYSTEM ADMINISTRATION & BILLING
            </span>
            <span className="font-mono text-label-sm text-light-on-surface-variant">
              @{currentUser.loginId}
            </span>
          </div>
          <h1 className="font-headline text-headline-lg text-light-on-surface mt-0.5">
            Admin Governance & Billing Console
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onSelectTab('generate-bills')}
            className="inline-flex items-center gap-1.5 rounded-full bg-light-primary px-4 py-2 font-label text-label-md text-light-on-primary shadow-sm hover:bg-light-primary-container transition-all"
          >
            <span className="material-symbols-outlined text-[18px]">receipt_long</span>
            Generate Bills ({completedUnbilledBookings.length})
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('close-jobs')}
            className="inline-flex items-center gap-1.5 rounded-full bg-light-surface-container-high px-4 py-2 font-label text-label-md text-light-on-surface hover:bg-light-surface-container-highest transition-all"
          >
            <span className="material-symbols-outlined text-[18px]">verified</span>
            Close Paid Jobs ({billedBookings.length})
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('unlock')}
            className="inline-flex items-center gap-1.5 rounded-full bg-light-surface-container-high px-4 py-2 font-label text-label-md text-light-on-surface hover:bg-light-surface-container-highest transition-all"
          >
            <span className="material-symbols-outlined text-[18px]">lock_open</span>
            Locked Accounts ({lockedAccounts.length})
          </button>
        </div>
      </header>

      {/* Banner */}
      {banner && (
        <div
          className={`flex items-center justify-between rounded-xl px-5 py-3 border shadow-sm ${
            banner.type === 'success'
              ? 'bg-success-container/90 border-success/30 text-on-success-container'
              : 'bg-light-error-container/90 border-light-error/30 text-light-on-error-container'
          }`}
        >
          <div className="flex items-center gap-2.5 font-body text-body-md">
            <span className="material-symbols-outlined text-[20px]">
              {banner.type === 'success' ? 'check_circle' : 'error'}
            </span>
            <span>{banner.msg}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="rounded-full p-1 hover:bg-black/5"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>
      )}

      {/* ---------------- TAB: DASHBOARD ---------------- */}
      {activeTab === 'dashboard' && (
        <div className="flex flex-col gap-6">
          {/* 8 KPI Widgets */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {
                label: 'Total Users',
                value: kpis.totalUsers,
                icon: 'group',
                tone: 'text-light-primary bg-light-primary/10',
                tab: 'credentials' as AdminTab,
              },
              {
                label: 'Customers',
                value: kpis.customers,
                icon: 'person',
                tone: 'text-light-secondary bg-light-secondary-container',
                tab: 'credentials' as AdminTab,
              },
              {
                label: 'Service Center Staff',
                value: kpis.serviceCenterStaff,
                icon: 'support_agent',
                tone: 'text-light-primary bg-light-primary-fixed',
                tab: 'staff' as AdminTab,
              },
              {
                label: 'Mechanics',
                value: kpis.mechanics,
                icon: 'engineering',
                tone: 'text-light-tertiary bg-light-tertiary-fixed',
                tab: 'staff' as AdminTab,
              },
              {
                label: 'Total Bookings',
                value: kpis.totalBookings,
                icon: 'event_note',
                tone: 'text-light-primary bg-light-primary/10',
                tab: 'reports' as AdminTab,
              },
              {
                label: 'Completed Bookings',
                value: kpis.completedBookings,
                icon: 'task_alt',
                tone: 'text-warning bg-warning-container',
                tab: 'generate-bills' as AdminTab,
              },
              {
                label: 'Closed Jobs',
                value: kpis.closedJobs,
                icon: 'verified',
                tone: 'text-success bg-success-container',
                tab: 'close-jobs' as AdminTab,
              },
              {
                label: 'Pending Bills',
                value: kpis.pendingBills,
                icon: 'payments',
                tone: 'text-light-error bg-light-error-container',
                tab: 'close-jobs' as AdminTab,
              },
            ].map((card) => (
              <button
                key={card.label}
                type="button"
                onClick={() => onSelectTab(card.tab)}
                className="text-left rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between gap-3"
              >
                <div className="flex items-center justify-between">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    {card.label}
                  </span>
                  <span
                    className={`w-10 h-10 rounded-lg flex items-center justify-center ${card.tone}`}
                  >
                    <span className="material-symbols-outlined text-[22px]">{card.icon}</span>
                  </span>
                </div>
                <div className="font-headline text-display-sm font-bold text-light-on-surface">
                  {card.value}
                </div>
              </button>
            ))}
          </div>

          {/* Ready-to-Bill & Ready-to-Close Queues */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Completed Jobs Awaiting Billing */}
            <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-headline text-title-lg text-light-on-surface">
                    Completed Jobs Ready for Billing ({completedUnbilledBookings.length})
                  </h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Combine service package + mechanic labour + spare parts into one final bill
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectTab('generate-bills')}
                  className="font-label text-label-md text-light-primary hover:underline"
                >
                  Billing Desk
                </button>
              </div>

              {completedUnbilledBookings.length === 0 ? (
                <div className="rounded-lg bg-light-surface-container-low p-6 text-center font-body text-body-md text-light-on-surface-variant">
                  No completed bookings waiting for bill generation.
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {completedUnbilledBookings.map((b) => {
                    const partsAmt = calculatePartsTotal(partUsage, b.id);
                    const totalAmt = calculateBillTotal(b.serviceCharge, b.labour, partsAmt);
                    return (
                      <div
                        key={b.id}
                        className="rounded-lg bg-light-surface-container-low p-4 border border-light-outline-variant/40 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-label-md font-bold text-light-primary">
                              Booking #{b.id}
                            </span>
                            <StatusBadge status={b.status} />
                          </div>
                          <p className="font-body text-body-sm text-light-on-surface mt-1">
                            {getCustomer(b.customerId)?.name} • {getVehicle(b.vehicleId)?.regNo}
                          </p>
                          <p className="font-mono text-label-sm text-light-on-surface-variant mt-0.5">
                            Services: {formatCurrency(b.serviceCharge)} + Labour:{' '}
                            {formatCurrency(b.labour)} + Parts: {formatCurrency(partsAmt)} ={' '}
                            <strong className="text-light-primary">
                              {formatCurrency(totalAmt)}
                            </strong>
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleIssueBill(b)}
                          className="rounded-full bg-light-primary px-4 py-1.5 font-label text-label-sm text-light-on-primary shadow-sm"
                        >
                          Issue Final Bill
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Billed Jobs Awaiting Payment & Closure */}
            <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-headline text-title-lg text-light-on-surface">
                    Billed Jobs Awaiting Closure ({billedBookings.length})
                  </h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Jobs can only be transitioned from Billed to Closed once the bill is PAID
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectTab('close-jobs')}
                  className="font-label text-label-md text-light-primary hover:underline"
                >
                  Closure Desk
                </button>
              </div>

              {billedBookings.length === 0 ? (
                <div className="rounded-lg bg-light-surface-container-low p-6 text-center font-body text-body-md text-light-on-surface-variant">
                  No Billed bookings pending closure.
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {billedBookings.map((b) => {
                    const bill = bills.find((bl) => bl.bookingId === b.id);
                    return (
                      <div
                        key={b.id}
                        className="rounded-lg bg-light-surface-container-low p-4 border border-light-outline-variant/40 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-label-md font-bold text-light-primary">
                              Booking #{b.id}
                            </span>
                            <span
                              className={`rounded-md px-2 py-0.5 font-mono text-label-sm font-bold ${
                                bill?.paid
                                  ? 'bg-success-container text-on-success-container'
                                  : 'bg-warning-container text-on-warning-container'
                              }`}
                            >
                              {bill?.paid ? `PAID (${bill.payMode})` : 'UNPAID'}
                            </span>
                          </div>
                          <p className="font-body text-body-sm text-light-on-surface mt-1">
                            {getCustomer(b.customerId)?.name} • Bill #{bill?.id} (
                            {formatCurrency(bill?.total || 0)})
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCloseJob(b)}
                          className={`rounded-full px-4 py-1.5 font-label text-label-sm ${
                            bill?.paid
                              ? 'bg-success text-white shadow-sm'
                              : 'bg-light-surface-container-high text-light-on-surface-variant'
                          }`}
                        >
                          {bill?.paid ? 'Close Job' : 'Await Payment'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ---------------- TAB: STAFF MANAGEMENT / MANAGE ACCOUNTS ---------------- */}
      {(activeTab === 'staff' || activeTab === 'manage-accounts') && (
        <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-headline text-title-lg text-light-on-surface">
                Staff Account Directory ({staffAccounts.length})
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Manage Service Center Staff and Mechanics. Deactivating an account blocks login
                while preserving historical service records.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelectTab('create-staff')}
              className="rounded-full bg-light-primary px-4 py-2 font-label text-label-md text-light-on-primary shadow-sm"
            >
              + Create Staff Account
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant/60 font-label text-label-sm uppercase text-light-on-surface-variant">
                  <th className="py-3 px-3">ID</th>
                  <th className="py-3 px-3">User ID</th>
                  <th className="py-3 px-3">Role</th>
                  <th className="py-3 px-3">Full Name</th>
                  <th className="py-3 px-3">Email</th>
                  <th className="py-3 px-3">Phone</th>
                  <th className="py-3 px-3">Account Status</th>
                  <th className="py-3 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant/30 font-body text-body-sm">
                {staffAccounts.map((st) => (
                  <tr key={st.id} className="hover:bg-light-surface-container-low/60">
                    <td className="py-3 px-3 font-mono font-bold text-light-primary">#{st.id}</td>
                    <td className="py-3 px-3 font-mono">@{st.loginId}</td>
                    <td className="py-3 px-3">
                      <RoleBadge role={st.role} />
                    </td>
                    <td className="py-3 px-3 font-semibold text-light-on-surface">{st.name}</td>
                    <td className="py-3 px-3 text-light-on-surface-variant">{st.email}</td>
                    <td className="py-3 px-3 font-mono">{st.phone}</td>
                    <td className="py-3 px-3">
                      <span
                        className={`inline-flex rounded-md px-2.5 py-0.5 font-label text-label-sm ${
                          st.locked
                            ? 'bg-light-error-container text-light-on-error-container'
                            : st.active
                            ? 'bg-success-container text-on-success-container'
                            : 'bg-light-surface-container-high text-light-on-surface-variant'
                        }`}
                      >
                        {st.locked ? 'LOCKED' : st.active ? 'Active' : 'Deactivated'}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateUser({ ...st, active: !st.active });
                          showBanner(
                            'success',
                            `Staff account @${st.loginId} is now ${
                              !st.active ? 'ACTIVE' : 'DEACTIVATED'
                            }.`
                          );
                        }}
                        className={`rounded-full px-3.5 py-1 font-label text-label-sm ${
                          st.active
                            ? 'bg-light-error-container text-light-on-error-container'
                            : 'bg-success-container text-on-success-container'
                        }`}
                      >
                        {st.active ? 'Deactivate' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ---------------- TAB: CREATE STAFF ACCOUNT ---------------- */}
      {activeTab === 'create-staff' && (
        <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm max-w-2xl flex flex-col gap-5">
          <div>
            <h2 className="font-headline text-title-lg text-light-on-surface">
              Create Service Center or Mechanic Staff Account
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              New staff accounts are initialized with <code>secQ = 0</code> so the staff member is
              prompted to choose their own security question upon first login.
            </p>
          </div>

          <form onSubmit={handleCreateStaffSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="sm:col-span-2 flex flex-col gap-1.5">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Staff Role
              </span>
              <div className="flex items-center gap-3">
                {(['Service Center', 'Mechanic'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setStaffRole(r)}
                    className={`rounded-xl px-4 py-2.5 font-label text-label-md border transition-all ${
                      staffRole === r
                        ? 'bg-light-primary text-light-on-primary border-light-primary shadow-sm'
                        : 'bg-light-surface-container-low text-light-on-surface border-light-outline-variant/50'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Login User ID (4–15 chars)
              </span>
              <input
                type="text"
                required
                placeholder="e.g. mech_suresh03"
                value={staffLoginId}
                onChange={(e) => setStaffLoginId(e.target.value)}
                className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2 font-mono text-body-md"
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Full Name
              </span>
              <input
                type="text"
                required
                placeholder="e.g. Suresh Kulkarni"
                value={staffName}
                onChange={(e) => setStaffName(e.target.value)}
                className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2 font-body text-body-md"
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Email Address
              </span>
              <input
                type="email"
                required
                placeholder="suresh.k@vehiclecare.in"
                value={staffEmail}
                onChange={(e) => setStaffEmail(e.target.value)}
                className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2 font-body text-body-md"
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-light-on-surface-variant">
                10-Digit Mobile Phone
              </span>
              <input
                type="text"
                required
                maxLength={10}
                placeholder="9845011223"
                value={staffPhone}
                onChange={(e) => setStaffPhone(e.target.value)}
                className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2 font-mono text-body-md"
              />
            </label>

            <label className="sm:col-span-2 flex flex-col gap-1.5">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Initial Strong Password
              </span>
              <input
                type="password"
                required
                placeholder="e.g. Mech@79!S"
                value={staffPassword}
                onChange={(e) => setStaffPassword(e.target.value)}
                className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2 font-body text-body-md"
              />
            </label>

            <div className="sm:col-span-2 flex items-center gap-3 pt-2">
              <button
                type="submit"
                className="rounded-full bg-light-primary px-6 py-2.5 font-label text-label-lg text-light-on-primary shadow-sm"
              >
                Create {staffRole} Account
              </button>
              <button
                type="button"
                onClick={() => onSelectTab('staff')}
                className="rounded-full bg-light-surface-container-high px-5 py-2.5 font-label text-label-md text-light-on-surface"
              >
                View Staff List
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ---------------- TAB: USER CREDENTIALS ---------------- */}
      {activeTab === 'credentials' && (
        <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-headline text-title-lg text-light-on-surface">
                User Account & Credential Security Directory ({users.length})
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Passwords are stored encrypted and never exposed in plain text. Administrators can
                reset passwords or unlock accounts without viewing user passwords.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(['ALL', 'Customer', 'Service Center', 'Mechanic', 'Admin'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setCredRoleFilter(r)}
                  className={`rounded-md px-3 py-1.5 font-label text-label-sm transition-all ${
                    credRoleFilter === r
                      ? 'bg-light-primary text-light-on-primary'
                      : 'bg-light-surface-container-low text-light-on-surface-variant'
                  }`}
                >
                  {r === 'ALL' ? 'Everyone' : `${r}s`}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant/60 font-label text-label-sm uppercase text-light-on-surface-variant">
                  <th className="py-3 px-3">ID</th>
                  <th className="py-3 px-3">User ID</th>
                  <th className="py-3 px-3">Role</th>
                  <th className="py-3 px-3">Full Name</th>
                  <th className="py-3 px-3">Email & Phone</th>
                  <th className="py-3 px-3">Encrypted Hash</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 text-right">Security Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant/30 font-body text-body-sm">
                {users
                  .filter((u) => credRoleFilter === 'ALL' || u.role === credRoleFilter)
                  .map((u) => (
                    <tr key={u.id} className="hover:bg-light-surface-container-low/60">
                      <td className="py-3 px-3 font-mono font-bold text-light-primary">#{u.id}</td>
                      <td className="py-3 px-3 font-mono font-semibold">@{u.loginId}</td>
                      <td className="py-3 px-3">
                        <RoleBadge role={u.role} />
                      </td>
                      <td className="py-3 px-3 text-light-on-surface">{u.name}</td>
                      <td className="py-3 px-3 text-body-xs text-light-on-surface-variant">
                        <div>{u.email}</div>
                        <div className="font-mono">{u.phone}</div>
                      </td>
                      <td className="py-3 px-3 font-mono text-label-sm text-light-on-surface-variant">
                        <span className="inline-flex items-center gap-1 rounded bg-light-surface-container-low px-2 py-0.5">
                          <span className="material-symbols-outlined text-[14px]">lock</span>
                          •••••••• ({u.passEnc.slice(0, 8)}…)
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`inline-flex rounded-md px-2.5 py-0.5 font-label text-label-sm ${
                            u.locked
                              ? 'bg-light-error-container text-light-on-error-container'
                              : u.active
                              ? 'bg-success-container text-on-success-container'
                              : 'bg-light-surface-container-high text-light-on-surface-variant'
                          }`}
                        >
                          {u.locked ? 'LOCKED' : u.active ? 'Active' : 'Deactivated'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setResetTargetUserId(u.id);
                            onSelectTab('reset-password');
                          }}
                          className="rounded-full bg-light-surface-container-high px-3 py-1 font-label text-label-sm text-light-primary hover:bg-light-primary hover:text-white transition-all"
                        >
                          Reset Password
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ---------------- TAB: RESET PASSWORD ---------------- */}
      {activeTab === 'reset-password' && (
        <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm max-w-xl flex flex-col gap-5">
          <div>
            <h2 className="font-headline text-title-lg text-light-on-surface">
              Reset Any User’s Password
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Setting a new strong password also unlocks the user account and clears failed login /
              recovery counters.
            </p>
          </div>

          <form onSubmit={handleAdminResetPassword} className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Select User Account
              </span>
              <select
                value={resetTargetUserId}
                onChange={(e) => setResetTargetUserId(Number(e.target.value))}
                className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2.5 font-body text-body-md"
              >
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    #{u.id} — @{u.loginId} ({u.name} • {u.role}){u.locked ? ' [LOCKED]' : ''}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-light-on-surface-variant">
                New Strong Password
              </span>
              <input
                type="password"
                required
                placeholder="8–20 chars, upper, lower, digit, special"
                value={resetNewPw}
                onChange={(e) => setResetNewPw(e.target.value)}
                className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2 font-body text-body-md"
              />
            </label>

            <button
              type="submit"
              className="self-start rounded-full bg-light-primary px-6 py-2.5 font-label text-label-lg text-light-on-primary shadow-sm"
            >
              Reset Password & Unlock Account
            </button>
          </form>
        </div>
      )}

      {/* ---------------- TAB: UNLOCK ACCOUNTS ---------------- */}
      {activeTab === 'unlock' && (
        <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-4">
          <div>
            <h2 className="font-headline text-title-lg text-light-on-surface">
              Unlock Locked Accounts ({lockedAccounts.length})
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Accounts are locked automatically after 3 consecutive failed login attempts or 3
              failed recovery attempts.
            </p>
          </div>

          {lockedAccounts.length === 0 ? (
            <div className="rounded-lg bg-light-surface-container-low p-8 text-center font-body text-body-md text-light-on-surface-variant">
              No user accounts are currently locked.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {lockedAccounts.map((u) => (
                <div
                  key={u.id}
                  className="rounded-xl bg-light-error-container/30 border border-light-error/30 p-5 flex items-center justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-title-sm font-bold text-light-on-surface">
                        @{u.loginId}
                      </span>
                      <RoleBadge role={u.role} />
                    </div>
                    <p className="font-headline text-title-sm text-light-on-surface mt-1">
                      {u.name}
                    </p>
                    <p className="font-mono text-label-sm text-light-error mt-0.5">
                      Failed logins: {u.failedAttempts}/3 • Recovery fails: {u.recFails}/3
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleUnlockUser(u)}
                    className="rounded-full bg-light-primary px-4 py-2 font-label text-label-md text-light-on-primary shadow-sm"
                  >
                    Unlock Account
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ---------------- TAB: GENERATE BILLS ---------------- */}
      {activeTab === 'generate-bills' && (
        <div className="flex flex-col gap-6">
          <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-4">
            <div>
              <h2 className="font-headline text-title-lg text-light-on-surface">
                Generate Final Combined Bill ({completedUnbilledBookings.length} Ready)
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Issues a single consolidated invoice per Completed booking (Service Package +
                Mechanic Labour + Spare Parts Used) and advances the booking to Billed.
              </p>
            </div>

            {completedUnbilledBookings.length === 0 ? (
              <div className="rounded-lg bg-light-surface-container-low p-6 font-body text-body-md text-light-on-surface-variant">
                All completed bookings have already been billed.
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center gap-3">
                  <select
                    value={selectedBillBookingId || completedUnbilledBookings[0]?.id || 0}
                    onChange={(e) => setSelectedBillBookingId(Number(e.target.value))}
                    className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2.5 font-body text-body-md"
                  >
                    {completedUnbilledBookings.map((b) => (
                      <option key={b.id} value={b.id}>
                        Booking #{b.id} — {getCustomer(b.customerId)?.name} •{' '}
                        {getVehicle(b.vehicleId)?.regNo}
                      </option>
                    ))}
                  </select>

                  {(() => {
                    const target =
                      completedUnbilledBookings.find((b) => b.id === selectedBillBookingId) ||
                      completedUnbilledBookings[0];
                    if (!target) return null;
                    return (
                      <button
                        type="button"
                        onClick={() => handleIssueBill(target)}
                        className="rounded-full bg-light-primary px-6 py-2.5 font-label text-label-lg text-light-on-primary shadow-sm"
                      >
                        Issue Final Combined Bill for Booking #{target.id}
                      </button>
                    );
                  })()}
                </div>

                {(() => {
                  const target =
                    completedUnbilledBookings.find((b) => b.id === selectedBillBookingId) ||
                    completedUnbilledBookings[0];
                  if (!target) return null;
                  const partsAmount = calculatePartsTotal(partUsage, target.id);
                  const previewBill: Bill = {
                    id: bills.length + 1,
                    bookingId: target.id,
                    serviceCharge: target.serviceCharge,
                    labour: target.labour,
                    partsAmount,
                    total: calculateBillTotal(target.serviceCharge, target.labour, partsAmount),
                    billDate: todayIso(),
                    paid: false,
                  };
                  return (
                    <InvoicePaper
                      bill={previewBill}
                      booking={target}
                      customer={getCustomer(target.customerId)}
                      vehicle={getVehicle(target.vehicleId)}
                      services={services}
                      parts={parts}
                      partUsage={partUsage.filter((u) => u.bookingId === target.id)}
                    />
                  );
                })()}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ---------------- TAB: CLOSE JOBS ---------------- */}
      {activeTab === 'close-jobs' && (
        <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-4">
          <div>
            <h2 className="font-headline text-title-lg text-light-on-surface">
              Close Billed Jobs ({billedBookings.length})
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Strict business rule: a Billed booking can only transition to Closed after the
              customer has paid the bill in full.
            </p>
          </div>

          {billedBookings.length === 0 ? (
            <div className="rounded-lg bg-light-surface-container-low p-8 text-center font-body text-body-md text-light-on-surface-variant">
              No bookings are currently in Billed status.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-light-outline-variant/60 font-label text-label-sm uppercase text-light-on-surface-variant">
                    <th className="py-3 px-3">Booking ID</th>
                    <th className="py-3 px-3">Customer</th>
                    <th className="py-3 px-3">Vehicle</th>
                    <th className="py-3 px-3">Bill #</th>
                    <th className="py-3 px-3">Total Amount</th>
                    <th className="py-3 px-3">Payment Status</th>
                    <th className="py-3 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant/30 font-body text-body-sm">
                  {billedBookings.map((b) => {
                    const bill = bills.find((bl) => bl.bookingId === b.id);
                    return (
                      <tr key={b.id} className="hover:bg-light-surface-container-low/60">
                        <td className="py-3 px-3 font-mono font-bold text-light-primary">
                          #{b.id}
                        </td>
                        <td className="py-3 px-3">{getCustomer(b.customerId)?.name}</td>
                        <td className="py-3 px-3">{getVehicle(b.vehicleId)?.regNo}</td>
                        <td className="py-3 px-3 font-mono">#{bill?.id || '-'}</td>
                        <td className="py-3 px-3 font-mono font-semibold">
                          {formatCurrency(bill?.total || 0)}
                        </td>
                        <td className="py-3 px-3">
                          {bill?.paid ? (
                            <span className="inline-flex rounded-md bg-success-container px-2.5 py-0.5 font-mono text-label-sm font-bold text-on-success-container">
                              PAID ({bill.payMode} • {bill.payRef})
                            </span>
                          ) : (
                            <span className="inline-flex rounded-md bg-warning-container px-2.5 py-0.5 font-mono text-label-sm font-bold text-on-warning-container">
                              UNPAID — Customer payment pending
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleCloseJob(b)}
                            className={`rounded-full px-4 py-1.5 font-label text-label-sm ${
                              bill?.paid
                                ? 'bg-success text-white shadow-sm'
                                : 'bg-light-surface-container-high text-light-on-surface-variant'
                            }`}
                          >
                            Close Job
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ---------------- TAB: REPORTS ---------------- */}
      {activeTab === 'reports' && (
        <div className="flex flex-col gap-6">
          <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-headline text-title-lg text-light-on-surface">
                Service & Revenue Reports (Date-Range Analytics)
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Filter completed jobs, issued invoices, revenue collected, and booking status counts
                between any two dates
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  From Date
                </span>
                <input
                  type="date"
                  value={reportFrom}
                  onChange={(e) => setReportFrom(e.target.value)}
                  className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-1.5 font-mono text-body-sm"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  To Date
                </span>
                <input
                  type="date"
                  value={reportTo}
                  onChange={(e) => setReportTo(e.target.value)}
                  className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-1.5 font-mono text-body-sm"
                />
              </label>
            </div>
          </div>

          {/* Revenue Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-5 shadow-sm">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Completed Jobs in Range
              </span>
              <div className="font-headline text-display-sm font-bold text-light-on-surface mt-2">
                {reportData.completedJobs.length}
              </div>
            </div>
            <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-5 shadow-sm">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Bills Issued in Range
              </span>
              <div className="font-headline text-display-sm font-bold text-light-on-surface mt-2">
                {reportData.issuedBills.length}
              </div>
            </div>
            <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-5 shadow-sm">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Total Billed Amount
              </span>
              <div className="font-mono text-headline-md font-bold text-light-primary mt-2">
                {formatCurrency(reportData.totalBilled)}
              </div>
            </div>
            <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-5 shadow-sm">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Total Paid / Collected
              </span>
              <div className="font-mono text-headline-md font-bold text-success mt-2">
                {formatCurrency(reportData.totalCollected)}
              </div>
            </div>
          </div>

          {/* Booking Status Breakdown */}
          <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-4">
            <h3 className="font-headline text-title-md text-light-on-surface">
              Bookings by Status ({reportData.totalBookedInRange} booked between {reportFrom} and{' '}
              {reportTo})
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {ALL_STATUSES.map((st) => (
                <div
                  key={st}
                  className="rounded-lg bg-light-surface-container-low p-3.5 border border-light-outline-variant/40 flex items-center justify-between"
                >
                  <StatusBadge status={st} />
                  <span className="font-mono text-title-md font-bold text-light-on-surface">
                    {reportData.statusCounts[st]}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ---------------- TAB: ACCOUNT SECURITY ---------------- */}
      {activeTab === 'security' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="flex flex-col gap-6">
            {/* One-Time Admin Recovery Code Generator */}
            <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-4">
              <div>
                <h2 className="font-headline text-title-lg text-light-on-surface">
                  One-Time Admin Recovery Code
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Generate a fresh <code>XXXXX-XXXXX</code> recovery code for emergency Admin
                  password recovery. Generating a new code immediately replaces the previous one.
                </p>
              </div>

              {generatedRecoveryCode && (
                <div className="rounded-xl bg-warning-container/80 border border-warning p-4 flex flex-col gap-1">
                  <span className="font-label text-label-sm uppercase font-bold text-on-warning-container">
                    Save Your New One-Time Recovery Code Now
                  </span>
                  <span className="font-mono text-headline-md font-bold tracking-wider text-light-on-surface">
                    {generatedRecoveryCode}
                  </span>
                  <span className="font-body text-body-xs text-on-warning-container">
                    This code is only shown once and is stored as an irreversible salted hash.
                  </span>
                </div>
              )}

              <button
                type="button"
                onClick={handleGenerateNewRecoveryCode}
                className="self-start rounded-full bg-light-primary px-5 py-2.5 font-label text-label-md text-light-on-primary shadow-sm"
              >
                Generate New Recovery Code
              </button>
            </div>

            {/* Update Admin Security Question */}
            <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-4">
              <div>
                <h2 className="font-headline text-title-lg text-light-on-surface">
                  Update Admin Security Question
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Current Question:{' '}
                  <strong>
                    {currentUser.secQ >= 1
                      ? SECURITY_QUESTIONS[currentUser.secQ - 1]
                      : 'Not configured'}
                  </strong>
                </p>
              </div>

              <form onSubmit={handleUpdateSecurityQuestion} className="flex flex-col gap-3.5">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Select Security Question
                  </span>
                  <select
                    value={secQuestionIdx}
                    onChange={(e) => setSecQuestionIdx(Number(e.target.value))}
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
                    New Security Answer (case-insensitive)
                  </span>
                  <input
                    type="text"
                    required
                    placeholder="Enter new answer"
                    value={secAnswerInput}
                    onChange={(e) => setSecAnswerInput(e.target.value)}
                    className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-sm"
                  />
                </label>

                <button
                  type="submit"
                  className="self-start rounded-full bg-light-secondary px-5 py-2 font-label text-label-md text-white shadow-sm"
                >
                  Save Security Question
                </button>
              </form>
            </div>
          </div>

          <SharedChangePasswordView
            currentUser={currentUser}
            onUpdatePassword={(newEnc) => {
              onUpdateUser({ ...currentUser, passEnc: newEnc });
            }}
          />
        </div>
      )}

      {/* ---------------- TAB: RESET SYSTEM ---------------- */}
      {activeTab === 'reset-system' && (
        <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-error/50 p-6 shadow-sm max-w-2xl flex flex-col gap-5">
          <div className="flex items-start gap-3">
            <span className="material-symbols-outlined text-light-error text-[28px]">
              warning
            </span>
            <div>
              <h2 className="font-headline text-title-lg text-light-on-surface">
                Reset System Database (Protected Operation)
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Matches <code>admin_reset_system</code> in <code>admin.c</code>: requires your
                current Admin password and typing <code>RESET</code> in all-capitals.
              </p>
            </div>
          </div>

          <form onSubmit={handleResetSystemSubmit} className="flex flex-col gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setResetMode('reseed')}
                className={`text-left rounded-xl p-4 border transition-all ${
                  resetMode === 'reseed'
                    ? 'bg-light-primary/10 border-light-primary'
                    : 'bg-light-surface-container-low border-light-outline-variant/50'
                }`}
              >
                <div className="font-headline text-title-sm text-light-on-surface">
                  Restore Demo Seed Data
                </div>
                <p className="font-body text-body-xs text-light-on-surface-variant mt-1">
                  Resets all bookings, bills, vehicles, catalogues, and demo accounts to clean
                  initial state.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setResetMode('wipe')}
                className={`text-left rounded-xl p-4 border transition-all ${
                  resetMode === 'wipe'
                    ? 'bg-light-error-container/50 border-light-error'
                    : 'bg-light-surface-container-low border-light-outline-variant/50'
                }`}
              >
                <div className="font-headline text-title-sm text-light-error">
                  Wipe All Records (First-Time Admin Setup)
                </div>
                <p className="font-body text-body-xs text-light-on-surface-variant mt-1">
                  Deletes all users and records and launches the First-Time Admin Setup screen.
                </p>
              </button>
            </div>

            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Confirm Your Admin Password (@{currentUser.loginId})
              </span>
              <input
                type="password"
                required
                placeholder="Enter current Admin password"
                value={adminConfirmPw}
                onChange={(e) => setAdminConfirmPw(e.target.value)}
                className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2 font-body text-body-md"
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Type <code>RESET</code> in all-capitals to confirm
              </span>
              <input
                type="text"
                required
                placeholder="RESET"
                value={resetWord}
                onChange={(e) => setResetWord(e.target.value)}
                className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2 font-mono text-body-md"
              />
            </label>

            <button
              type="submit"
              className="self-start rounded-full bg-light-error px-6 py-2.5 font-label text-label-lg text-white shadow-sm hover:opacity-90"
            >
              Execute System Reset
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
