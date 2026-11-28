import {
  ALL_STATUSES,
  Bill,
  Booking,
  BookingStatus,
  PartUsage,
  PaymentMode,
  ServiceItem,
  User,
} from '../types';

export const MAX_BOOKING_SERVICES = 5;
export const MAX_SERVICE_DAYS = 30;
export const MAX_LOGIN_ATTEMPTS = 3;

const CIPHER_KEY = 'SDMCET-VSM-2026';

const COMMON_PASSWORDS = [
  'password',
  'admin123',
  'qwerty',
  'welcome',
  'letmein',
  'abcd1234',
  'pass1234',
  'iloveyou',
  'vehicle',
  'service',
];

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatCurrency(amount: number): string {
  return `Rs. ${round2(amount).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDateDmy(iso: string): string {
  if (!iso || iso.length !== 10) return '-';
  return `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;
}

/* ---------------- Password Encryption & Hashing (matches pwhash.c) ---------------- */

export function encryptPassword(plain: string): string {
  let out = '';
  for (let i = 0; i < plain.length; i++) {
    const c =
      plain.charCodeAt(i) ^
      CIPHER_KEY.charCodeAt(i % CIPHER_KEY.length) ^
      ((i * 31 + 7) & 0xff);
    out += (c & 0xff).toString(16).toUpperCase().padStart(2, '0');
  }
  return out;
}

export function decryptPassword(hexIn: string): string {
  let out = '';
  for (let i = 0; i + 1 < hexIn.length; i += 2) {
    const v = parseInt(hexIn.slice(i, i + 2), 16);
    const idx = i / 2;
    const ch =
      v ^
      CIPHER_KEY.charCodeAt(idx % CIPHER_KEY.length) ^
      ((idx * 31 + 7) & 0xff);
    out += String.fromCharCode(ch & 0xff);
  }
  return out;
}

export function hashText(text: string): string {
  // Deterministic case-insensitive FNV-1a (ignores edge spaces & hyphens, matches pwhash.c)
  const normalized = text.trim().replace(/-/g, '').toLowerCase();
  const salted = `VSM#salt:${normalized}`;
  let h = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < salted.length; i++) {
    h ^= BigInt(salted.charCodeAt(i));
    h = (h * prime) & mask;
  }
  return h.toString(16).padStart(16, '0');
}

export function generateRecoveryCode(): string {
  const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 10; i++) {
    if (i === 5) out += '-';
    out += charset[Math.floor(Math.random() * charset.length)];
  }
  return out;
}

export function verifyPassword(user: User, plain: string): boolean {
  return decryptPassword(user.passEnc) === plain;
}

/* ---------------- Field & Password Validation (matches validation.c) ---------------- */

export function checkPasswordStrength(pw: string, loginId?: string): string[] {
  const problems: string[] = [];
  let up = false;
  let lo = false;
  let dg = false;
  let sp = false;
  let space = false;
  let repeat = false;
  let seq = false;

  for (let i = 0; i < pw.length; i++) {
    const code = pw.charCodeAt(i);
    if (code >= 65 && code <= 90) up = true;
    else if (code >= 97 && code <= 122) lo = true;
    else if (code >= 48 && code <= 57) dg = true;
    else if (/\s/.test(pw[i])) space = true;
    else sp = true;

    if (i + 2 < pw.length) {
      if (pw[i] === pw[i + 1] && pw[i] === pw[i + 2]) repeat = true;
      if (pw.charCodeAt(i + 1) === code + 1 && pw.charCodeAt(i + 2) === code + 2) {
        seq = true;
      }
    }
  }

  const lower = pw.toLowerCase();
  const isCommon = COMMON_PASSWORDS.some((w) => lower.includes(w));

  if (pw.length < 8 || pw.length > 20) problems.push('Must be 8 to 20 characters long');
  if (!up) problems.push('Needs an UPPERCASE letter (A-Z)');
  if (!lo) problems.push('Needs a lowercase letter (a-z)');
  if (!dg) problems.push('Needs a digit (0-9)');
  if (!sp) problems.push('Needs a special character (! @ # $ % & * ...)');
  if (space) problems.push('Must not contain spaces');
  if (repeat) problems.push('Must not repeat a character 3 times in a row (e.g. aaa, 111)');
  if (seq) problems.push('Must not contain sequences like abc or 123');
  if (isCommon) problems.push('Too common (avoid words like password, qwerty, admin123)');
  if (loginId && loginId.length >= 3 && lower.includes(loginId.toLowerCase())) {
    problems.push('Must not contain your User ID');
  }
  return problems;
}

export function normalizeRegNo(raw: string): string {
  return raw.replace(/[\s-]/g, '').toUpperCase();
}

export function validateRegNo(raw: string): string | null {
  const norm = normalizeRegNo(raw);
  if (norm.length < 6 || norm.length > 12) {
    return 'Registration number must be 6 to 12 letters/digits.';
  }
  if (!/^[A-Z0-9]+$/.test(norm)) {
    return 'Registration number may contain only letters and digits.';
  }
  return null;
}

export function validateLoginId(raw: string): string | null {
  const s = raw.trim();
  if (s.length < 4 || s.length > 15) return 'User ID must be 4 to 15 characters.';
  if (!/^[A-Za-z]/.test(s)) return 'User ID must start with a letter.';
  if (!/^[A-Za-z0-9_]+$/.test(s)) return 'User ID may contain only letters, digits, and underscore.';
  return null;
}

export function validatePhone(raw: string): string | null {
  const s = raw.trim();
  if (!/^[6-9]\d{9}$/.test(s)) {
    return 'Phone must be 10 digits starting with 6, 7, 8, or 9.';
  }
  return null;
}

export function validateEmail(raw: string): string | null {
  const s = raw.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s)) {
    return 'Enter a valid email address like name@example.com.';
  }
  return null;
}

/* ---------------- Working-Day Date Arithmetic (matches validation.c) ---------------- */

export function dateToDays(iso: string): number {
  const y0 = parseInt(iso.slice(0, 4), 10);
  const m = parseInt(iso.slice(5, 7), 10);
  const d = parseInt(iso.slice(8, 10), 10);
  const y = m <= 2 ? y0 - 1 : y0;
  const era = Math.floor((y >= 0 ? y : y - 399) / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

export function daysToDate(days: number): string {
  const z = days + 719468;
  const era = Math.floor((z >= 0 ? z : z - 146096) / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor(
    (doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365
  );
  let y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp + (mp < 10 ? 3 : -9);
  if (m <= 2) y += 1;
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function dateWeekday(iso: string): number {
  const w = (dateToDays(iso) + 4) % 7; // 0 = Sunday ... 6 = Saturday
  return w < 0 ? w + 7 : w;
}

export function addWorkingDaysExcludingSundays(startIso: string, workingDays: number): string {
  let d = dateToDays(startIso);
  let remaining = workingDays;
  while (remaining > 0) {
    d += 1;
    const candidate = daysToDate(d);
    if (dateWeekday(candidate) !== 0) {
      remaining -= 1;
    }
  }
  return daysToDate(d);
}

export function dateDiffDays(fromIso: string, toIso: string): number {
  return dateToDays(toIso) - dateToDays(fromIso);
}

/* ---------------- Booking Workflow & Calculations (matches booking.c) ---------------- */

export function statusTransitionOk(from: BookingStatus, to: BookingStatus): boolean {
  switch (from) {
    case 'Pending':
      return to === 'Approved' || to === 'Rejected' || to === 'Cancelled';
    case 'Approved':
      return to === 'Inspection' || to === 'Cancelled';
    case 'Inspection':
      return to === 'Assigned';
    case 'Assigned':
      return to === 'In Progress';
    case 'In Progress':
      return to === 'Completed';
    case 'Completed':
      return to === 'Billed';
    case 'Billed':
      return to === 'Closed';
    default:
      return false;
  }
}

export function isStatusOpen(status: BookingStatus): boolean {
  return status !== 'Closed' && status !== 'Cancelled' && status !== 'Rejected';
}

export function isStatusWorkDone(status: BookingStatus): boolean {
  return status === 'Completed' || status === 'Billed' || status === 'Closed';
}

export function canCustomerCancel(status: BookingStatus): boolean {
  return statusTransitionOk(status, 'Cancelled');
}

export function canReviseEstimate(status: BookingStatus): boolean {
  return (
    status === 'Approved' ||
    status === 'Inspection' ||
    status === 'Assigned' ||
    status === 'In Progress'
  );
}

export function calculateMultiServiceEstimate(
  selectedServices: ServiceItem[],
  bookingDate: string
): {
  totalCharge: number;
  totalWorkingDays: number;
  estDeliveryDate: string;
} {
  const totalCharge = round2(selectedServices.reduce((sum, s) => sum + s.charge, 0));
  const totalWorkingDays = selectedServices.reduce((sum, s) => sum + s.durationDays, 0);
  const estDeliveryDate =
    totalWorkingDays > 0
      ? addWorkingDaysExcludingSundays(bookingDate, totalWorkingDays)
      : bookingDate;
  return { totalCharge, totalWorkingDays, estDeliveryDate };
}

export function findOpenDuplicateBooking(
  bookings: Booking[],
  customerId: number,
  vehicleId: number,
  serviceIds: number[]
): Booking | undefined {
  const sortedTarget = [...serviceIds].sort((a, b) => a - b);
  return bookings.find((b) => {
    if (!isStatusOpen(b.status)) return false;
    if (b.customerId !== customerId || b.vehicleId !== vehicleId) return false;
    if (b.serviceIds.length !== sortedTarget.length) return false;
    const sortedExisting = [...b.serviceIds].sort((a, b2) => a - b2);
    return sortedExisting.every((id, idx) => id === sortedTarget[idx]);
  });
}

export function reviseBookingEstimate(
  booking: Booking,
  extraDays: number,
  reason: string
): { ok: true; updated: Booking } | { ok: false; error: string } {
  if (!canReviseEstimate(booking.status)) {
    return {
      ok: false,
      error: 'Delivery estimate can only be revised for Approved through In Progress bookings.',
    };
  }
  if (!Number.isInteger(extraDays) || extraDays < 1 || extraDays > MAX_SERVICE_DAYS) {
    return { ok: false, error: `Extra working days must be between 1 and ${MAX_SERVICE_DAYS}.` };
  }
  const cleanReason = reason.trim();
  if (!cleanReason) {
    return { ok: false, error: 'A reason for the delay is required.' };
  }
  const nextEstDate = addWorkingDaysExcludingSundays(booking.estDate, extraDays);
  const updated: Booking = {
    ...booking,
    firstEstDate: booking.firstEstDate || booking.estDate,
    estDate: nextEstDate,
    estDays: booking.estDays + extraDays,
    estRevisions: booking.estRevisions + 1,
    estReason: cleanReason,
    stageLogs: [
      ...booking.stageLogs,
      {
        stage: booking.status,
        timestamp: `${todayIso()} Updated`,
        note: `Delivery revised by +${extraDays} working day(s) to ${nextEstDate}: ${cleanReason}`,
      },
    ],
  };
  return { ok: true, updated };
}

/* ---------------- Billing & Payments (matches billing.c) ---------------- */

export function calculatePartsTotal(partUsage: PartUsage[], bookingId: number): number {
  return round2(
    partUsage
      .filter((u) => u.bookingId === bookingId)
      .reduce((sum, u) => sum + u.qty * u.unitPrice, 0)
  );
}

export function calculateBillTotal(
  serviceCharge: number,
  labour: number,
  partsAmount: number
): number {
  return round2(serviceCharge + labour + partsAmount);
}

export function validatePaymentDetails(mode: PaymentMode, detail: string): string | null {
  const s = detail.trim();
  if (mode === 'UPI') {
    const at = s.indexOf('@');
    if (at <= 0 || at === s.length - 1 || s.indexOf('@', at + 1) !== -1 || /\s/.test(s)) {
      return 'Enter a valid UPI ID in the format name@bank.';
    }
    return null;
  }
  if (mode === 'Card') {
    const digits = s.replace(/[\s-]/g, '');
    if (!/^\d{16}$/.test(digits)) {
      return 'Card number must be exactly 16 digits (simulated — not stored).';
    }
    return null;
  }
  return null;
}

export function generatePayRef(billId: number, bookingId: number): string {
  return `TXN${String(billId % 1000).padStart(3, '0')}${String(bookingId % 1000).padStart(3, '0')}`;
}

export function payBillRecord(
  bill: Bill,
  mode: PaymentMode,
  payDate: string
): { ok: true; updated: Bill } | { ok: false; error: string } {
  if (bill.paid) {
    return { ok: false, error: 'This bill is already paid.' };
  }
  return {
    ok: true,
    updated: {
      ...bill,
      paid: true,
      payMode: mode,
      payDate,
      payRef: generatePayRef(bill.id, bill.bookingId),
    },
  };
}

export function canCloseJob(booking: Booking, bill?: Bill): { ok: boolean; error?: string } {
  if (booking.status !== 'Billed') {
    return { ok: false, error: 'Only Billed jobs can be closed.' };
  }
  if (!bill) {
    return { ok: false, error: 'No saved bill found for this booking.' };
  }
  if (!bill.paid) {
    return {
      ok: false,
      error: `The bill of ${formatCurrency(bill.total)} is unpaid. Customer must pay first.`,
    };
  }
  return { ok: true };
}

/* ---------------- Login Lockout Logic (matches auth.c) ---------------- */

export interface LoginResult {
  status: 'ok' | 'invalid' | 'locked' | 'deactivated';
  user?: User;
  updatedUser?: User;
  attemptsRemaining?: number;
  message: string;
}

export function evaluateLogin(
  users: User[],
  loginIdInput: string,
  passwordInput: string
): LoginResult {
  const cleanId = loginIdInput.trim();
  const user = users.find((u) => u.loginId === cleanId);
  if (!user) {
    return { status: 'invalid', message: 'Invalid User ID or password.' };
  }
  if (user.locked) {
    return {
      status: 'locked',
      user,
      message: `This account is LOCKED after ${MAX_LOGIN_ATTEMPTS} failed password attempts.`,
    };
  }
  if (!user.active) {
    return {
      status: 'deactivated',
      user,
      message: 'This account is deactivated. Please contact the Admin.',
    };
  }
  if (!verifyPassword(user, passwordInput)) {
    const failedAttempts = user.failedAttempts + 1;
    const locked = failedAttempts >= MAX_LOGIN_ATTEMPTS;
    const updatedUser: User = { ...user, failedAttempts, locked };
    if (locked) {
      return {
        status: 'locked',
        user: updatedUser,
        updatedUser,
        attemptsRemaining: 0,
        message: `Wrong password. Account is now LOCKED after ${MAX_LOGIN_ATTEMPTS} failed attempts.`,
      };
    }
    const left = MAX_LOGIN_ATTEMPTS - failedAttempts;
    return {
      status: 'invalid',
      user: updatedUser,
      updatedUser,
      attemptsRemaining: left,
      message: `Invalid User ID or password. ${left} attempt${left === 1 ? '' : 's'} left before lockout.`,
    };
  }

  const updatedUser: User = { ...user, failedAttempts: 0 };
  return {
    status: 'ok',
    user: updatedUser,
    updatedUser,
    message: `Welcome back, ${user.name}!`,
  };
}

/* ---------------- Reporting (matches reports.c) ---------------- */

export interface ReportSummary {
  completedJobs: Booking[];
  issuedBills: Bill[];
  totalBilled: number;
  totalCollected: number;
  statusCounts: Record<BookingStatus, number>;
  totalBookedInRange: number;
}

export function buildDateRangeReport(
  bookings: Booking[],
  bills: Bill[],
  fromIso: string,
  toIso: string
): ReportSummary {
  const completedJobs = bookings.filter(
    (b) =>
      isStatusWorkDone(b.status) &&
      b.completedDate >= fromIso &&
      b.completedDate <= toIso
  );

  const issuedBills = bills.filter(
    (bl) => bl.billDate >= fromIso && bl.billDate <= toIso
  );

  const totalBilled = round2(issuedBills.reduce((sum, bl) => sum + bl.total, 0));
  const totalCollected = round2(
    issuedBills.filter((bl) => bl.paid).reduce((sum, bl) => sum + bl.total, 0)
  );

  const statusCounts = {} as Record<BookingStatus, number>;
  for (const st of ALL_STATUSES) {
    statusCounts[st] = 0;
  }

  let totalBookedInRange = 0;
  for (const b of bookings) {
    if (b.bookingDate >= fromIso && b.bookingDate <= toIso) {
      statusCounts[b.status] += 1;
      totalBookedInRange += 1;
    }
  }

  return {
    completedJobs,
    issuedBills,
    totalBilled,
    totalCollected,
    statusCounts,
    totalBookedInRange,
  };
}
