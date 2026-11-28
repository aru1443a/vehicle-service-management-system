import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addWorkingDaysExcludingSundays,
  buildDateRangeReport,
  calculateBillTotal,
  calculateMultiServiceEstimate,
  canCloseJob,
  checkPasswordStrength,
  dateWeekday,
  decryptPassword,
  encryptPassword,
  evaluateLogin,
  findOpenDuplicateBooking,
  hashText,
  normalizeRegNo,
  payBillRecord,
  reviseBookingEstimate,
  statusTransitionOk,
  validatePaymentDetails,
} from './vsmRules';
import { Bill, Booking, ServiceItem, User } from '../types';

test('working-day calculation excludes Sundays across month rollover', () => {
  // 2026-11-28 is Saturday. +1 working day skips Sunday 2026-11-29 -> Monday 2026-11-30
  assert.equal(dateWeekday('2026-11-28'), 6);
  assert.equal(dateWeekday('2026-11-29'), 0);
  assert.equal(addWorkingDaysExcludingSundays('2026-11-28', 1), '2026-11-30');
  assert.equal(addWorkingDaysExcludingSundays('2026-11-28', 2), '2026-12-01');
  // 2026-11-26 (Thu) + 4 working days -> Fri(27), Sat(28), skip Sun(29), Mon(30), Tue(Dec 1)
  assert.equal(addWorkingDaysExcludingSundays('2026-11-26', 4), '2026-12-01');
});

test('multi-service estimate sums durations and charges accurately', () => {
  const services: ServiceItem[] = [
    { id: 1, name: 'Oil Change', description: 'Synthetic', charge: 1850, durationDays: 1, active: true },
    { id: 2, name: 'Brake Service', description: 'Pads & rotors', charge: 2400, durationDays: 2, active: true },
    { id: 3, name: 'Wheel Alignment', description: '3D laser', charge: 950, durationDays: 1, active: true },
  ];
  const res = calculateMultiServiceEstimate(services, '2026-11-26');
  assert.equal(res.totalCharge, 5200);
  assert.equal(res.totalWorkingDays, 4);
  assert.equal(res.estDeliveryDate, '2026-12-01');
});

test('status transitions enforce strict forward workflow and side-exit rules', () => {
  assert.equal(statusTransitionOk('Pending', 'Approved'), true);
  assert.equal(statusTransitionOk('Pending', 'Rejected'), true);
  assert.equal(statusTransitionOk('Pending', 'Cancelled'), true);
  assert.equal(statusTransitionOk('Approved', 'Inspection'), true);
  assert.equal(statusTransitionOk('Approved', 'Cancelled'), true);
  assert.equal(statusTransitionOk('Inspection', 'Cancelled'), false);
  assert.equal(statusTransitionOk('In Progress', 'Cancelled'), false);
  assert.equal(statusTransitionOk('Pending', 'Completed'), false);
  assert.equal(statusTransitionOk('Completed', 'Billed'), true);
  assert.equal(statusTransitionOk('Billed', 'Closed'), true);
  assert.equal(statusTransitionOk('Closed', 'Pending'), false);
});

test('delivery estimate revision preserves firstEstDate and requires reason', () => {
  const booking: Booking = {
    id: 1042,
    customerId: 2,
    vehicleId: 1,
    serviceIds: [1, 2],
    serviceCharges: [1850, 2400],
    mechanicId: 4,
    status: 'In Progress',
    bookingDate: '2026-11-26',
    completedDate: '',
    serviceCharge: 4250,
    inspection: 'Calipers worn',
    workSummary: '',
    labour: 0,
    feedback: '',
    estDays: 4,
    estDate: '2026-12-01',
    firstEstDate: '2026-12-01',
    estRevisions: 0,
    estReason: '',
    reason: '',
    stageLogs: [],
  };

  const failNoReason = reviseBookingEstimate(booking, 1, '   ');
  assert.equal(failNoReason.ok, false);

  const ok = reviseBookingEstimate(booking, 1, 'Rear caliper seal awaiting OEM dispatch');
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.updated.firstEstDate, '2026-12-01');
    assert.equal(ok.updated.estDate, '2026-12-02');
    assert.equal(ok.updated.estDays, 5);
    assert.equal(ok.updated.estRevisions, 1);
  }

  const closedBooking: Booking = { ...booking, status: 'Completed' };
  assert.equal(reviseBookingEstimate(closedBooking, 1, 'Delay').ok, false);
});

test('duplicate open booking detection matches service set regardless of order', () => {
  const existing: Booking[] = [
    {
      id: 101,
      customerId: 2,
      vehicleId: 10,
      serviceIds: [3, 1],
      serviceCharges: [950, 1850],
      mechanicId: 0,
      status: 'Pending',
      bookingDate: '2026-11-28',
      completedDate: '',
      serviceCharge: 2800,
      inspection: '',
      workSummary: '',
      labour: 0,
      feedback: '',
      estDays: 2,
      estDate: '2026-12-01',
      firstEstDate: '2026-12-01',
      estRevisions: 0,
      estReason: '',
      reason: '',
      stageLogs: [],
    },
  ];

  assert.ok(findOpenDuplicateBooking(existing, 2, 10, [1, 3]));
  assert.equal(findOpenDuplicateBooking(existing, 2, 10, [1, 2]), undefined);
  const closedList: Booking[] = [{ ...existing[0], status: 'Closed' }];
  assert.equal(findOpenDuplicateBooking(closedList, 2, 10, [1, 3]), undefined);
});

test('billing calculation, simulated payment validation, and close-job rule', () => {
  assert.equal(calculateBillTotal(2800, 650.5, 420.25), 3870.75);
  assert.equal(validatePaymentDetails('UPI', 'arjun@okicici'), null);
  assert.notEqual(validatePaymentDetails('UPI', 'invalid-upi'), null);
  assert.equal(validatePaymentDetails('Card', '4111222233334444'), null);
  assert.notEqual(validatePaymentDetails('Card', '1234'), null);

  const bill: Bill = {
    id: 89,
    bookingId: 1039,
    serviceCharge: 2950,
    labour: 500,
    partsAmount: 450,
    total: 3900,
    billDate: '2026-11-24',
    paid: false,
  };
  const billedBooking = { status: 'Billed' } as Booking;
  assert.equal(canCloseJob(billedBooking, bill).ok, false);

  const paidResult = payBillRecord(bill, 'UPI', '2026-11-28');
  assert.equal(paidResult.ok, true);
  if (paidResult.ok) {
    assert.equal(paidResult.updated.paid, true);
    assert.equal(paidResult.updated.payRef, 'TXN089039');
    assert.equal(canCloseJob(billedBooking, paidResult.updated).ok, true);
  }
});

test('password encryption round-trip, strength checks, and 3-attempt login lockout', () => {
  const enc = encryptPassword('Arjun@2026!');
  assert.equal(decryptPassword(enc), 'Arjun@2026!');
  assert.equal(hashText('K7M2P-9XQ4A'), hashText('k7m2p9xq4a'));

  assert.equal(checkPasswordStrength('K9m#Px7!Q', 'arjun01').length, 0);
  assert.ok(checkPasswordStrength('abc12345', 'arjun01').length > 0);
  assert.ok(checkPasswordStrength('Arjun01@9!', 'arjun01').length > 0);
  assert.equal(normalizeRegNo('ka-25 mc-4812'), 'KA25MC4812');

  let user: User = {
    id: 2,
    loginId: 'cust_arjun01',
    passEnc: encryptPassword('Arjun@79!M'),
    name: 'Arjun Mehta',
    email: 'arjun@vehiclecare.in',
    phone: '9845048120',
    role: 'Customer',
    active: true,
    failedAttempts: 0,
    locked: false,
    secQ: 1,
    secAnsHash: hashText('Bruno'),
    recFails: 0,
  };

  const r1 = evaluateLogin([user], 'cust_arjun01', 'wrong1');
  assert.equal(r1.status, 'invalid');
  assert.equal(r1.attemptsRemaining, 2);
  user = r1.updatedUser!;

  const r2 = evaluateLogin([user], 'cust_arjun01', 'wrong2');
  assert.equal(r2.status, 'invalid');
  assert.equal(r2.attemptsRemaining, 1);
  user = r2.updatedUser!;

  const r3 = evaluateLogin([user], 'cust_arjun01', 'wrong3');
  assert.equal(r3.status, 'locked');
  assert.equal(r3.updatedUser?.locked, true);

  const r4 = evaluateLogin([r3.updatedUser!], 'cust_arjun01', 'Arjun@79!M');
  assert.equal(r4.status, 'locked');
});

test('date-range report aggregates billed, collected, and status counts', () => {
  const bookings: Booking[] = [
    {
      id: 1,
      customerId: 2,
      vehicleId: 1,
      serviceIds: [1],
      serviceCharges: [1500],
      mechanicId: 4,
      status: 'Closed',
      bookingDate: '2026-11-10',
      completedDate: '2026-11-12',
      serviceCharge: 1500,
      inspection: 'OK',
      workSummary: 'Done',
      labour: 300,
      feedback: 'Great',
      estDays: 2,
      estDate: '2026-11-12',
      firstEstDate: '2026-11-12',
      estRevisions: 0,
      estReason: '',
      reason: '',
      stageLogs: [],
    },
  ];
  const bills: Bill[] = [
    {
      id: 1,
      bookingId: 1,
      serviceCharge: 1500,
      labour: 300,
      partsAmount: 200,
      total: 2000,
      billDate: '2026-11-12',
      paid: true,
      payMode: 'UPI',
      payDate: '2026-11-12',
      payRef: 'TXN001001',
    },
  ];
  const rep = buildDateRangeReport(bookings, bills, '2026-11-01', '2026-11-30');
  assert.equal(rep.completedJobs.length, 1);
  assert.equal(rep.totalBilled, 2000);
  assert.equal(rep.totalCollected, 2000);
  assert.equal(rep.statusCounts.Closed, 1);
});
