import React, { useState } from 'react';
import { DEMO_CREDENTIALS } from '../data/seedData';
import {
  MAX_LOGIN_ATTEMPTS,
  checkPasswordStrength,
  encryptPassword,
  generateRecoveryCode,
  hashText,
  validateEmail,
  validateLoginId,
  validatePhone,
  verifyPassword,
} from '../domain/vsmRules';
import { Role, SECURITY_QUESTIONS, User } from '../types';
import { RoleBadge } from './StatusBadge';

type AuthScreen = 'login' | 'register' | 'forgot-id' | 'forgot-pw' | 'locked' | 'first-admin';

interface AuthPortalProps {
  users: User[];
  onLoginAttempt: (loginId: string, password: string) => void;
  onRegisterUser: (newUser: User, recoveryCodePlain?: string) => void;
  onResetPasswordViaRecovery: (updatedUser: User) => void;
  authError?: string | null;
  lockedAccountLoginId?: string | null;
  onClearAuthError: () => void;
}

export const AuthPortal: React.FC<AuthPortalProps> = ({
  users,
  onLoginAttempt,
  onRegisterUser,
  onResetPasswordViaRecovery,
  authError,
  lockedAccountLoginId,
  onClearAuthError,
}) => {
  const isFirstTimeSetup = users.length === 0;
  const [screen, setScreen] = useState<AuthScreen>(
    isFirstTimeSetup ? 'first-admin' : lockedAccountLoginId ? 'locked' : 'login'
  );

  // Login state
  const [loginId, setLoginId] = useState('cust_arjun01');
  const [password, setPassword] = useState('Arjun@79!M');
  const [showPw, setShowPw] = useState(false);

  // Registration / First-Admin state
  const [regLoginId, setRegLoginId] = useState('');
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPw, setRegConfirmPw] = useState('');
  const [regSecQ, setRegSecQ] = useState(1);
  const [regSecAns, setRegSecAns] = useState('');
  const [regError, setRegError] = useState('');
  const [regSuccess, setRegSuccess] = useState<{
    loginId: string;
    role: Role;
    recoveryCode?: string;
  } | null>(null);

  // Forgot User ID state
  const [fEmail, setFEmail] = useState('');
  const [fPhone, setFPhone] = useState('');
  const [foundAccount, setFoundAccount] = useState<User | null>(null);
  const [fIdError, setFIdError] = useState('');

  // Forgot Password state
  const [fpLoginId, setFpLoginId] = useState('');
  const [fpMethod, setFpMethod] = useState<'question' | 'code'>('question');
  const [fpAnswer, setFpAnswer] = useState('');
  const [fpNewPw, setFpNewPw] = useState('');
  const [fpConfirmPw, setFpConfirmPw] = useState('');
  const [fpError, setFpError] = useState('');
  const [fpSuccess, setFpSuccess] = useState('');

  const switchScreen = (next: AuthScreen) => {
    onClearAuthError();
    setRegError('');
    setFIdError('');
    setFpError('');
    setFpSuccess('');
    setScreen(next);
  };

  const handleLoginSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onLoginAttempt(loginId, password);
  };

  const handleRegisterSubmit = (e: React.FormEvent, role: 'Customer' | 'Admin') => {
    e.preventDefault();
    setRegError('');

    const idErr = validateLoginId(regLoginId);
    if (idErr) {
      setRegError(idErr);
      return;
    }
    if (users.some((u) => u.loginId.toLowerCase() === regLoginId.trim().toLowerCase())) {
      setRegError('That User ID is already taken. Try another.');
      return;
    }
    if (regName.trim().length < 2 || !/^[A-Za-z\s.]+$/.test(regName.trim())) {
      setRegError('Full name must be at least 2 characters (letters, spaces, and dots only).');
      return;
    }
    const emErr = validateEmail(regEmail);
    if (emErr) {
      setRegError(emErr);
      return;
    }
    if (users.some((u) => u.email.toLowerCase() === regEmail.trim().toLowerCase())) {
      setRegError('That email address is already registered.');
      return;
    }
    const phErr = validatePhone(regPhone);
    if (phErr) {
      setRegError(phErr);
      return;
    }
    const pwProblems = checkPasswordStrength(regPassword, regLoginId.trim());
    if (pwProblems.length > 0) {
      setRegError(`Password strength weak: ${pwProblems[0]}`);
      return;
    }
    if (regPassword !== regConfirmPw) {
      setRegError('Passwords do not match.');
      return;
    }
    if (regSecAns.trim().length < 3) {
      setRegError('Security answer must be at least 3 characters.');
      return;
    }

    const nextId = users.reduce((max, u) => Math.max(max, u.id), 0) + 1;
    const recoveryCode = role === 'Admin' ? generateRecoveryCode() : undefined;

    const newUser: User = {
      id: nextId,
      loginId: regLoginId.trim(),
      passEnc: encryptPassword(regPassword),
      name: regName.trim(),
      email: regEmail.trim().toLowerCase(),
      phone: regPhone.trim(),
      role,
      active: true,
      failedAttempts: 0,
      locked: false,
      secQ: regSecQ,
      secAnsHash: hashText(regSecAns),
      recFails: 0,
      recCodeHash: recoveryCode ? hashText(recoveryCode) : undefined,
    };

    onRegisterUser(newUser, recoveryCode);
    setRegSuccess({ loginId: newUser.loginId, role, recoveryCode });
    setLoginId(newUser.loginId);
    setPassword(regPassword);
  };

  const handleForgotIdSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFIdError('');
    setFoundAccount(null);
    const em = fEmail.trim().toLowerCase();
    const ph = fPhone.trim();
    const match = users.find((u) => u.email.toLowerCase() === em && u.phone === ph);
    if (!match) {
      setFIdError('No account matches that email and 10-digit phone combination.');
      return;
    }
    setFoundAccount(match);
  };

  const targetFpUser = users.find((u) => u.loginId === fpLoginId.trim());

  const handleForgotPasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFpError('');
    setFpSuccess('');

    if (!targetFpUser) {
      setFpError('Could not find an account with that User ID.');
      return;
    }
    if (fpMethod === 'question') {
      if (targetFpUser.secQ === 0) {
        setFpError('No security question is set for this account. Ask the Admin to reset your password.');
        return;
      }
      if (targetFpUser.recFails >= MAX_LOGIN_ATTEMPTS) {
        setFpError('Recovery is blocked after 3 wrong answers. Ask the Admin to reset your password.');
        return;
      }
      if (hashText(fpAnswer) !== targetFpUser.secAnsHash) {
        const nextFails = targetFpUser.recFails + 1;
        onResetPasswordViaRecovery({ ...targetFpUser, recFails: nextFails });
        const left = Math.max(0, MAX_LOGIN_ATTEMPTS - nextFails);
        setFpError(`Incorrect security answer. ${left} attempt(s) remaining.`);
        return;
      }
    } else {
      if (targetFpUser.role !== 'Admin' || !targetFpUser.recCodeHash) {
        setFpError('Admin recovery code verification is only available for Admin accounts.');
        return;
      }
      if (hashText(fpAnswer) !== targetFpUser.recCodeHash) {
        setFpError('Invalid Admin recovery code.');
        return;
      }
    }

    const pwProblems = checkPasswordStrength(fpNewPw, targetFpUser.loginId);
    if (pwProblems.length > 0) {
      setFpError(`Weak password: ${pwProblems[0]}`);
      return;
    }
    if (fpNewPw !== fpConfirmPw) {
      setFpError('New password and confirmation do not match.');
      return;
    }

    const updated: User = {
      ...targetFpUser,
      passEnc: encryptPassword(fpNewPw),
      failedAttempts: 0,
      locked: false,
      recFails: 0,
    };
    onResetPasswordViaRecovery(updated);
    setFpSuccess('Password reset and account unlocked! You can now sign in.');
    setLoginId(targetFpUser.loginId);
    setPassword(fpNewPw);
  };

  const activeScreen: AuthScreen = isFirstTimeSetup
    ? 'first-admin'
    : lockedAccountLoginId && screen === 'login'
    ? 'locked'
    : screen;

  return (
    <div className="min-h-screen flex items-center justify-center p-6">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 rounded-xl bg-light-surface-container-lowest/85 backdrop-blur-xl border border-light-outline-variant/60 shadow-sm overflow-hidden">
        {/* Left Frosted Brand & Quick Role Credentials Panel */}
        <div className="lg:col-span-5 bg-gradient-to-br from-light-primary via-light-primary-container to-light-secondary p-6 lg:p-8 text-light-on-primary flex flex-col justify-between gap-6">
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 rounded-md bg-white/15 backdrop-blur-md flex items-center justify-center shadow-sm">
                <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
                  directions_car
                </span>
              </div>
              <div>
                <h1 className="font-headline text-headline-md leading-tight">VehicleCare</h1>
                <p className="font-label text-label-sm text-light-on-primary-container">
                  Vehicle Service &amp; Maintenance System
                </p>
              </div>
            </div>

            <p className="font-body text-body-md text-light-on-primary-container">
              Full-stack automotive service management platform preserving the 8-stage workflow,
              multi-service booking engine, working-day delivery calculator, and 3-attempt login
              security rules.
            </p>
          </div>

          {/* Demo Accounts Quick-Fill */}
          {!isFirstTimeSetup && (
            <div className="flex flex-col gap-2.5">
              <p className="font-label text-label-sm text-light-on-primary-container">
                QUICK-FILL DEMO CREDENTIALS (4 ROLES)
              </p>
              {DEMO_CREDENTIALS.map((cred) => (
                <button
                  key={cred.loginId}
                  type="button"
                  onClick={() => {
                    switchScreen('login');
                    setLoginId(cred.loginId);
                    setPassword(cred.password);
                  }}
                  className="w-full text-left rounded-lg bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/15 px-3.5 py-2.5 transition-colors duration-state-change flex flex-col gap-0.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-label text-label-md text-white">{cred.role}</span>
                    <span className="font-mono text-mono-sm text-light-on-primary-container">
                      {cred.loginId}
                    </span>
                  </div>
                  <span className="font-body text-body-sm text-light-on-primary-container truncate">
                    {cred.name} — {cred.hint}
                  </span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  switchScreen('login');
                  setLoginId('cust_neha02');
                  setPassword('Neha@46!D');
                }}
                className="w-full text-left rounded-lg bg-light-error-container/20 hover:bg-light-error-container/30 border border-white/15 px-3.5 py-2 transition-colors duration-state-change flex items-center justify-between"
              >
                <span className="font-label text-label-sm text-white">Locked Account Demo</span>
                <span className="font-mono text-mono-sm text-light-on-primary-container">
                  cust_neha02 (3 failed tries)
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Right Interactive Form Area */}
        <div className="lg:col-span-7 p-6 lg:p-8 flex flex-col justify-between gap-6">
          {/* Top Mode Tabs */}
          {!isFirstTimeSetup && (
            <div className="flex flex-wrap items-center gap-1.5 border-b border-light-outline-variant/40 pb-3">
              {[
                { id: 'login', label: 'Login' },
                { id: 'register', label: 'Customer Registration' },
                { id: 'forgot-id', label: 'Forgot User ID' },
                { id: 'forgot-pw', label: 'Forgot Password' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => switchScreen(t.id as AuthScreen)}
                  className={`rounded-full px-3.5 py-1.5 font-label text-label-md transition-colors duration-state-change ${
                    activeScreen === t.id
                      ? 'bg-light-primary text-light-on-primary shadow-sm'
                      : 'text-light-on-surface-variant hover:bg-light-surface-container-low'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}

          {/* 1. LOGIN SCREEN */}
          {activeScreen === 'login' && (
            <form onSubmit={handleLoginSubmit} className="flex flex-col gap-5">
              <div>
                <h2 className="font-headline text-headline-md text-light-on-surface">
                  Sign In to VehicleCare
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                  Enter your User ID and password. Accounts lock automatically after 3 consecutive
                  wrong password attempts.
                </p>
              </div>

              {authError && (
                <div
                  role="alert"
                  className="rounded-lg bg-light-error-container border border-light-error/30 px-4 py-3 text-light-on-error-container font-body text-body-sm flex items-center gap-2.5"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    warning
                  </span>
                  <span>{authError}</span>
                </div>
              )}

              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  User ID
                </span>
                <input
                  type="text"
                  required
                  value={loginId}
                  onChange={(e) => setLoginId(e.target.value)}
                  placeholder="e.g. cust_arjun01"
                  className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2.5 font-mono text-mono-md text-light-on-surface focus:border-light-primary focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    Password
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowPw((p) => !p)}
                    className="font-label text-label-sm text-light-primary hover:underline"
                  >
                    {showPw ? 'Hide Password' : 'Show Password'}
                  </button>
                </div>
                <input
                  type={showPw ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                />
              </label>

              <button
                type="submit"
                className="w-full rounded-full bg-light-primary px-5 py-3 font-label text-label-lg text-light-on-primary shadow-sm hover:bg-light-primary-container transition-colors duration-state-change"
              >
                Sign In to Portal
              </button>
            </form>
          )}

          {/* 2. ACCOUNT LOCKED SCREEN */}
          {activeScreen === 'locked' && (
            <div className="flex flex-col gap-5">
              <div className="rounded-xl bg-light-error-container/80 border border-light-error/30 p-5 flex flex-col gap-3">
                <div className="flex items-center gap-3 text-light-error">
                  <span className="material-symbols-outlined text-[28px]" aria-hidden="true">
                    lock
                  </span>
                  <div>
                    <h2 className="font-headline text-headline-md text-light-on-error-container">
                      Account Locked ({lockedAccountLoginId || loginId})
                    </h2>
                    <p className="font-body text-body-sm text-light-on-error-container">
                      Locked after {MAX_LOGIN_ATTEMPTS} consecutive incorrect password attempts.
                    </p>
                  </div>
                </div>
                <p className="font-body text-body-sm text-light-on-error-container">
                  To protect your vehicle and billing records, further sign-in attempts are blocked.
                  You can unlock your account immediately by answering your security question under{' '}
                  <strong>Forgot Password</strong>, or ask the Administrator to unlock it.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setFpLoginId(lockedAccountLoginId || loginId);
                    switchScreen('forgot-pw');
                  }}
                  className="rounded-full bg-light-primary px-5 py-2.5 font-label text-label-lg text-light-on-primary shadow-sm"
                >
                  Recover &amp; Unlock via Forgot Password
                </button>
                <button
                  type="button"
                  onClick={() => switchScreen('login')}
                  className="rounded-full bg-light-surface-container-low border border-light-outline-variant/60 px-4 py-2.5 font-label text-label-md text-light-on-surface"
                >
                  Back to Login
                </button>
              </div>
            </div>
          )}

          {/* 3. CUSTOMER REGISTRATION & FIRST-TIME ADMIN SETUP */}
          {(activeScreen === 'register' || activeScreen === 'first-admin') && (
            <form
              onSubmit={(e) =>
                handleRegisterSubmit(e, activeScreen === 'first-admin' ? 'Admin' : 'Customer')
              }
              className="flex flex-col gap-4"
            >
              <div>
                <h2 className="font-headline text-headline-md text-light-on-surface">
                  {activeScreen === 'first-admin'
                    ? 'First-Time System Setup — Create Admin Account'
                    : 'New Customer Registration'}
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                  {activeScreen === 'first-admin'
                    ? 'No accounts exist yet. Create the primary Admin account and save your one-time Admin Recovery Code.'
                    : 'Create your Customer account to register vehicles and book multi-service maintenance.'}
                </p>
              </div>

              {regError && (
                <div className="rounded-md bg-light-error-container px-4 py-2.5 text-light-on-error-container font-body text-body-sm">
                  {regError}
                </div>
              )}

              {regSuccess && (
                <div className="rounded-lg bg-success-container border border-success/30 p-4 text-on-success-container flex flex-col gap-2">
                  <p className="font-headline text-title-md">
                    {regSuccess.role} Account Created! User ID:{' '}
                    <span className="font-mono">{regSuccess.loginId}</span>
                  </p>
                  {regSuccess.recoveryCode && (
                    <div className="rounded bg-white/80 p-3 border border-success/40">
                      <p className="font-label text-label-sm">
                        ONE-TIME ADMIN RECOVERY CODE (WRITE THIS DOWN):
                      </p>
                      <p className="font-mono text-headline-md text-light-primary mt-0.5">
                        {regSuccess.recoveryCode}
                      </p>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setRegSuccess(null);
                      switchScreen('login');
                    }}
                    className="self-start rounded-full bg-light-primary px-4 py-1.5 font-label text-label-md text-light-on-primary mt-1"
                  >
                    Proceed to Sign In →
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    User ID (4–15 letters/digits/_)
                  </span>
                  <input
                    type="text"
                    required
                    value={regLoginId}
                    onChange={(e) => setRegLoginId(e.target.value)}
                    placeholder="e.g. cust_rahul09"
                    className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-mono text-mono-md"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Full Name
                  </span>
                  <input
                    type="text"
                    required
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder="e.g. Rahul Sharma"
                    className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-md"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Email Address
                  </span>
                  <input
                    type="email"
                    required
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="rahul@example.com"
                    className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-md"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Phone (10 digits, starts 6–9)
                  </span>
                  <input
                    type="tel"
                    required
                    maxLength={10}
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    placeholder="9845012345"
                    className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-mono text-mono-md"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Password (8–20, Upper, lower, digit, special)
                  </span>
                  <input
                    type="password"
                    required
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="e.g. Rahul@79!S"
                    className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-md"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Confirm Password
                  </span>
                  <input
                    type="password"
                    required
                    value={regConfirmPw}
                    onChange={(e) => setRegConfirmPw(e.target.value)}
                    className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-md"
                  />
                </label>
                <label className="flex flex-col gap-1 sm:col-span-2">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Security Question (for password recovery)
                  </span>
                  <select
                    value={regSecQ}
                    onChange={(e) => setRegSecQ(Number(e.target.value))}
                    className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-md"
                  >
                    {SECURITY_QUESTIONS.map((q, idx) => (
                      <option key={q} value={idx + 1}>
                        {idx + 1}. {q}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 sm:col-span-2">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Security Answer (min 3 characters)
                  </span>
                  <input
                    type="text"
                    required
                    value={regSecAns}
                    onChange={(e) => setRegSecAns(e.target.value)}
                    placeholder="Your memorable answer"
                    className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-md"
                  />
                </label>
              </div>

              <button
                type="submit"
                className="w-full rounded-full bg-light-primary px-5 py-2.5 font-label text-label-lg text-light-on-primary shadow-sm hover:bg-light-primary-container"
              >
                {activeScreen === 'first-admin'
                  ? 'Complete First-Time Admin Setup'
                  : 'Register Customer Account'}
              </button>
            </form>
          )}

          {/* 4. FORGOT USER ID */}
          {activeScreen === 'forgot-id' && (
            <form onSubmit={handleForgotIdSubmit} className="flex flex-col gap-4">
              <div>
                <h2 className="font-headline text-headline-md text-light-on-surface">
                  Forgot User ID
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                  Enter the email address and 10-digit phone number registered on your account.
                </p>
              </div>

              {fIdError && (
                <div className="rounded-md bg-light-error-container px-4 py-2.5 text-light-on-error-container font-body text-body-sm">
                  {fIdError}
                </div>
              )}

              {foundAccount && (
                <div className="rounded-lg bg-success-container border border-success/30 p-4 text-on-success-container flex flex-col gap-1.5">
                  <p className="font-headline text-title-md">Account Verified</p>
                  <p className="font-body text-body-sm">
                    Name: <strong>{foundAccount.name}</strong> · Role:{' '}
                    <RoleBadge role={foundAccount.role} />
                  </p>
                  <p className="font-mono text-mono-md">
                    Your User ID: <strong>{foundAccount.loginId}</strong>
                  </p>
                </div>
              )}

              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Registered Email
                </span>
                <input
                  type="email"
                  required
                  value={fEmail}
                  onChange={(e) => setFEmail(e.target.value)}
                  placeholder="arjun.mehta@vehiclecare.in"
                  className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2 font-body text-body-md"
                />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Registered Phone (10 digits)
                </span>
                <input
                  type="tel"
                  required
                  value={fPhone}
                  onChange={(e) => setFPhone(e.target.value)}
                  placeholder="9845048120"
                  className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2 font-mono text-mono-md"
                />
              </label>

              <button
                type="submit"
                className="rounded-full bg-light-primary px-5 py-2.5 font-label text-label-lg text-light-on-primary shadow-sm"
              >
                Recover User ID
              </button>
            </form>
          )}

          {/* 5. FORGOT PASSWORD */}
          {activeScreen === 'forgot-pw' && (
            <form onSubmit={handleForgotPasswordSubmit} className="flex flex-col gap-4">
              <div>
                <h2 className="font-headline text-headline-md text-light-on-surface">
                  Forgot Password &amp; Account Unlock
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                  Verify your identity via your security question (or Admin Recovery Code) to set a
                  new password and clear any login lockout.
                </p>
              </div>

              {fpError && (
                <div className="rounded-md bg-light-error-container px-4 py-2.5 text-light-on-error-container font-body text-body-sm">
                  {fpError}
                </div>
              )}

              {fpSuccess && (
                <div className="rounded-md bg-success-container px-4 py-3 text-on-success-container font-body text-body-sm flex items-center justify-between">
                  <span>{fpSuccess}</span>
                  <button
                    type="button"
                    onClick={() => switchScreen('login')}
                    className="font-label text-label-md underline"
                  >
                    Sign In Now
                  </button>
                </div>
              )}

              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Your User ID
                </span>
                <input
                  type="text"
                  required
                  value={fpLoginId}
                  onChange={(e) => setFpLoginId(e.target.value)}
                  placeholder="e.g. cust_neha02 or admin_rajesh"
                  className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2 font-mono text-mono-md"
                />
              </label>

              {targetFpUser?.role === 'Admin' && (
                <div className="flex items-center gap-3">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Verification Method:
                  </span>
                  <button
                    type="button"
                    onClick={() => setFpMethod('question')}
                    className={`rounded-full px-3 py-1 font-label text-label-sm ${
                      fpMethod === 'question'
                        ? 'bg-light-primary text-light-on-primary'
                        : 'bg-light-surface-container-low text-light-on-surface'
                    }`}
                  >
                    Security Question
                  </button>
                  <button
                    type="button"
                    onClick={() => setFpMethod('code')}
                    className={`rounded-full px-3 py-1 font-label text-label-sm ${
                      fpMethod === 'code'
                        ? 'bg-light-primary text-light-on-primary'
                        : 'bg-light-surface-container-low text-light-on-surface'
                    }`}
                  >
                    Admin Recovery Code
                  </button>
                </div>
              )}

              {targetFpUser && fpMethod === 'question' && (
                <div className="rounded-lg bg-light-surface-container-low/80 border border-light-outline-variant/50 px-4 py-2.5">
                  <p className="font-label text-label-sm text-light-on-surface-variant">
                    Registered Security Question:
                  </p>
                  <p className="font-body text-body-md text-light-on-surface font-medium">
                    {targetFpUser.secQ > 0
                      ? SECURITY_QUESTIONS[targetFpUser.secQ - 1]
                      : 'No security question configured'}
                  </p>
                </div>
              )}

              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  {fpMethod === 'code'
                    ? 'Admin Recovery Code (e.g. K7M2P-9XQ4A)'
                    : 'Your Security Answer'}
                </span>
                <input
                  type="text"
                  required
                  value={fpAnswer}
                  onChange={(e) => setFpAnswer(e.target.value)}
                  placeholder={
                    fpMethod === 'code'
                      ? 'K7M2P-9XQ4A'
                      : 'Demo answers: Bruno (Arjun), Milo (Neha), Dharwad (Admin)'
                  }
                  className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2 font-body text-body-md"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    New Strong Password
                  </span>
                  <input
                    type="password"
                    required
                    value={fpNewPw}
                    onChange={(e) => setFpNewPw(e.target.value)}
                    placeholder="e.g. NewPass@79!"
                    className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2 font-body text-body-md"
                  />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    Confirm New Password
                  </span>
                  <input
                    type="password"
                    required
                    value={fpConfirmPw}
                    onChange={(e) => setFpConfirmPw(e.target.value)}
                    className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2 font-body text-body-md"
                  />
                </label>
              </div>

              <button
                type="submit"
                className="rounded-full bg-light-primary px-5 py-2.5 font-label text-label-lg text-light-on-primary shadow-sm"
              >
                Verify &amp; Reset Password
              </button>
            </form>
          )}

          <p className="font-body text-body-sm text-light-on-surface-variant text-center pt-2 border-t border-light-outline-variant/30">
            VehicleCare Platform · Preserving C VSM Business Rules &amp; Frosted Glass Design System
          </p>
        </div>
      </div>
    </div>
  );
};

/* ---------------- Shared Change Password Component (All 4 Roles) ---------------- */

export const SharedChangePasswordView: React.FC<{
  currentUser: User;
  onUpdatePassword: (newEncryptedHex: string) => void;
}> = ({ currentUser, onUpdatePassword }) => {
  const [oldPw, setOldPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [status, setStatus] = useState<{ type: 'error' | 'success'; msg: string } | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyPassword(currentUser, oldPw)) {
      setStatus({ type: 'error', msg: 'Current password is incorrect.' });
      return;
    }
    if (oldPw === newPw) {
      setStatus({
        type: 'error',
        msg: 'New password must be different from your current password.',
      });
      return;
    }
    const problems = checkPasswordStrength(newPw, currentUser.loginId);
    if (problems.length > 0) {
      setStatus({ type: 'error', msg: `Weak password: ${problems.join(', ')}` });
      return;
    }
    if (newPw !== confirmPw) {
      setStatus({ type: 'error', msg: 'New password and confirmation do not match.' });
      return;
    }
    onUpdatePassword(encryptPassword(newPw));
    setOldPw('');
    setNewPw('');
    setConfirmPw('');
    setStatus({ type: 'success', msg: 'Password changed successfully.' });
  };

  return (
    <div className="flex flex-col gap-6">
      <header className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 px-6 py-4 shadow-sm">
        <h1 className="font-headline text-headline-lg text-light-on-surface">Change Password</h1>
        <p className="font-body text-body-md text-light-on-surface-variant">
          Password rules: 8–20 characters with UPPERCASE, lowercase, digit, and special character;
          no spaces, sequences (abc/123), repeats (aaa), common words, or your User ID.
        </p>
      </header>

      <form
        onSubmit={handleSubmit}
        className="rounded-xl bg-light-surface-container-lowest/80 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-4 max-w-lg"
      >
        {status && (
          <div
            className={`rounded-md px-4 py-2.5 font-body text-body-sm ${
              status.type === 'error'
                ? 'bg-light-error-container text-light-on-error-container'
                : 'bg-success-container text-on-success-container'
            }`}
          >
            {status.msg}
          </div>
        )}

        <label className="flex flex-col gap-1.5">
          <span className="font-label text-label-md text-light-on-surface-variant">
            Current Password
          </span>
          <input
            type="password"
            required
            value={oldPw}
            onChange={(e) => setOldPw(e.target.value)}
            className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2 font-body text-body-md"
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="font-label text-label-md text-light-on-surface-variant">
            New Strong Password
          </span>
          <input
            type="password"
            required
            value={newPw}
            onChange={(e) => setNewPw(e.target.value)}
            className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2 font-body text-body-md"
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="font-label text-label-md text-light-on-surface-variant">
            Confirm New Password
          </span>
          <input
            type="password"
            required
            value={confirmPw}
            onChange={(e) => setConfirmPw(e.target.value)}
            className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2 font-body text-body-md"
          />
        </label>

        <button
          type="submit"
          className="self-start rounded-full bg-light-primary px-6 py-2.5 font-label text-label-lg text-light-on-primary shadow-sm hover:bg-light-primary-container"
        >
          Update Password
        </button>
      </form>
    </div>
  );
};
