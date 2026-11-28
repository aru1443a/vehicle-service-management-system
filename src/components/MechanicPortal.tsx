import React, { useMemo, useState } from 'react';
import {
  calculatePartsTotal,
  formatCurrency,
  statusTransitionOk,
  todayIso,
} from '../domain/vsmRules';
import {
  Booking,
  MechanicTab,
  PartUsage,
  ServiceItem,
  SparePart,
  User,
  Vehicle,
} from '../types';
import { SharedChangePasswordView } from './AuthViews';
import { BookingTimeline } from './BookingTimeline';
import { StatusBadge, VehicleTypeBadge } from './StatusBadge';

interface MechanicPortalProps {
  currentUser: User;
  activeTab: MechanicTab;
  onSelectTab: (tab: MechanicTab) => void;
  users: User[];
  vehicles: Vehicle[];
  services: ServiceItem[];
  parts: SparePart[];
  partUsage: PartUsage[];
  bookings: Booking[];
  onUpdateBooking: (updated: Booking) => void;
  onAddPartUsage: (usage: Omit<PartUsage, 'id'>) => void;
  onClearPartUsage: (bookingId: number) => void;
  onUpdatePassword: (newEnc: string) => void;
}

export const MechanicPortal: React.FC<MechanicPortalProps> = ({
  currentUser,
  activeTab,
  onSelectTab,
  users,
  vehicles,
  services,
  parts,
  partUsage,
  bookings,
  onUpdateBooking,
  onAddPartUsage,
  onClearPartUsage,
  onUpdatePassword,
}) => {
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  // Strictly scoped to this logged-in mechanic (matches mechanic.c)
  const myJobs = useMemo(
    () => bookings.filter((b) => b.mechanicId === currentUser.id),
    [bookings, currentUser.id]
  );

  const assignedOnlyJobs = useMemo(
    () => myJobs.filter((b) => b.status === 'Assigned'),
    [myJobs]
  );

  const inProgressJobs = useMemo(
    () => myJobs.filter((b) => b.status === 'In Progress'),
    [myJobs]
  );

  const completedJobs = useMemo(
    () =>
      myJobs.filter(
        (b) => b.status === 'Completed' || b.status === 'Billed' || b.status === 'Closed'
      ),
    [myJobs]
  );

  const [selectedJobId, setSelectedJobId] = useState<number>(myJobs[0]?.id || 0);
  const [workBookingId, setWorkBookingId] = useState<number>(inProgressJobs[0]?.id || 0);
  const [workSummary, setWorkSummary] = useState<string>('');
  const [labourInput, setLabourInput] = useState<string>('');
  const [selectedPartId, setSelectedPartId] = useState<number>(0);
  const [partQty, setPartQty] = useState<number>(1);
  const [completeBookingId, setCompleteBookingId] = useState<number>(inProgressJobs[0]?.id || 0);

  const showBanner = (type: 'success' | 'error', msg: string) => {
    setBanner({ type, msg });
  };

  // 4 KPI Widgets (matches Mechanic dashboard requirements)
  const kpis = useMemo(() => {
    const assignedCount = assignedOnlyJobs.length;
    const inProgressCount = inProgressJobs.length;
    const completedCount = completedJobs.length;
    const upcomingDeliveries = myJobs.filter(
      (b) => b.status === 'Assigned' || b.status === 'In Progress'
    ).length;
    return {
      assignedCount,
      inProgressCount,
      completedCount,
      upcomingDeliveries,
    };
  }, [assignedOnlyJobs, inProgressJobs, completedJobs, myJobs]);

  const activeParts = useMemo(() => parts.filter((p) => p.active), [parts]);

  const getCustomer = (customerId: number) => users.find((u) => u.id === customerId);
  const getVehicle = (vehicleId: number) => vehicles.find((v) => v.id === vehicleId);

  const getServicesList = (serviceIds: number[]) =>
    serviceIds
      .map((sid) => services.find((s) => s.id === sid)?.name || `Service #${sid}`)
      .join(', ');

  /* ---------------- Mechanic Actions (matches mechanic.c) ---------------- */

  const handleStartWork = (job: Booking) => {
    if (job.mechanicId !== currentUser.id) {
      showBanner('error', 'You can only start jobs assigned to your account.');
      return;
    }
    if (!statusTransitionOk(job.status, 'In Progress')) {
      showBanner('error', 'Job must be in Assigned status before starting work.');
      return;
    }
    const updated: Booking = {
      ...job,
      status: 'In Progress',
      stageLogs: [
        ...job.stageLogs,
        {
          stage: 'In Progress',
          timestamp: `${todayIso()} Workshop`,
          note: `Mechanic ${currentUser.name} started service & repair work.`,
        },
      ],
    };
    onUpdateBooking(updated);
    setWorkBookingId(job.id);
    setWorkSummary(job.workSummary || '');
    setLabourInput(String(job.labour || 0));
    showBanner('success', `Service work started on Booking #${job.id}. Status is now In Progress.`);
  };

  const activeWorkBooking =
    inProgressJobs.find((b) => b.id === workBookingId) || inProgressJobs[0] || null;

  const handleSelectWorkBooking = (id: number) => {
    setWorkBookingId(id);
    const found = inProgressJobs.find((b) => b.id === id);
    if (found) {
      setWorkSummary(found.workSummary || '');
      setLabourInput(String(found.labour || ''));
    }
  };

  const handleSaveWorkSummaryAndLabour = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkBooking) {
      showBanner('error', 'Select an In Progress job first.');
      return;
    }
    const summaryText = (workSummary || activeWorkBooking.workSummary).trim();
    if (!summaryText || summaryText.length > 100) {
      showBanner('error', 'Work summary is required (1 to 100 characters).');
      return;
    }
    const labourVal = parseFloat(labourInput !== '' ? labourInput : String(activeWorkBooking.labour));
    if (isNaN(labourVal) || labourVal < 0 || labourVal > 500000) {
      showBanner('error', 'Labour charge must be between Rs. 0 and Rs. 5,00,000.');
      return;
    }

    const updated: Booking = {
      ...activeWorkBooking,
      workSummary: summaryText,
      labour: labourVal,
      stageLogs: [
        ...activeWorkBooking.stageLogs,
        {
          stage: 'In Progress',
          timestamp: `${todayIso()} Work Logged`,
          note: `Work recorded: "${summaryText}" • Labour: ${formatCurrency(labourVal)}`,
        },
      ],
    };
    onUpdateBooking(updated);
    showBanner('success', `Work summary and labour charges saved for Booking #${activeWorkBooking.id}.`);
  };

  const handleAddSparePartToJob = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkBooking) {
      showBanner('error', 'Select an In Progress job first.');
      return;
    }
    const targetPartId = selectedPartId || activeParts[0]?.id || 0;
    const part = activeParts.find((p) => p.id === targetPartId);
    if (!part) {
      showBanner('error', 'Select an active spare part from the catalogue.');
      return;
    }
    if (!Number.isInteger(partQty) || partQty < 1 || partQty > 100) {
      showBanner('error', 'Quantity must be between 1 and 100.');
      return;
    }
    onAddPartUsage({
      bookingId: activeWorkBooking.id,
      partId: part.id,
      qty: partQty,
      unitPrice: part.unitPrice,
    });
    showBanner(
      'success',
      `Added ${partQty} x ${part.name} (${formatCurrency(part.unitPrice)} each) to Booking #${activeWorkBooking.id}.`
    );
  };

  const handleCompleteJob = (job: Booking) => {
    if (job.mechanicId !== currentUser.id) {
      showBanner('error', 'You can only complete jobs assigned to you.');
      return;
    }
    if (!statusTransitionOk(job.status, 'Completed')) {
      showBanner('error', 'Only In Progress jobs can be marked Completed.');
      return;
    }
    if (!job.workSummary || !job.workSummary.trim()) {
      showBanner(
        'error',
        'Please record Work Details (work summary & labour) before marking this job Completed.'
      );
      return;
    }
    const today = todayIso();
    const updated: Booking = {
      ...job,
      status: 'Completed',
      completedDate: today,
      stageLogs: [
        ...job.stageLogs,
        {
          stage: 'Completed',
          timestamp: `${today} Completed`,
          note: `Mechanic ${currentUser.name} completed all repair work. Ready for Admin billing.`,
        },
      ],
    };
    onUpdateBooking(updated);
    showBanner('success', `Booking #${job.id} marked as COMPLETED on ${today}.`);
  };

  const activeDetailJob =
    myJobs.find((b) => b.id === selectedJobId) || myJobs[0] || null;

  return (
    <div className="flex flex-col gap-6">
      {/* Top Frosted Glass Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 px-6 py-4 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-light-primary/10 px-2.5 py-0.5 font-mono text-label-sm font-semibold text-light-primary">
              WORKSHOP BAY WORKSPACE
            </span>
            <span className="font-mono text-label-sm text-light-on-surface-variant">
              Mechanic: {currentUser.name} (@{currentUser.loginId})
            </span>
          </div>
          <h1 className="font-headline text-headline-lg text-light-on-surface mt-0.5">
            Mechanic Service Bay
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onSelectTab('start-work')}
            className="inline-flex items-center gap-1.5 rounded-full bg-light-primary px-4 py-2 font-label text-label-md text-light-on-primary shadow-sm hover:bg-light-primary-container transition-all"
          >
            <span className="material-symbols-outlined text-[18px]">play_circle</span>
            Start Work ({kpis.assignedCount})
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('record-work')}
            className="inline-flex items-center gap-1.5 rounded-full bg-light-surface-container-high px-4 py-2 font-label text-label-md text-light-on-surface hover:bg-light-surface-container-highest transition-all"
          >
            <span className="material-symbols-outlined text-[18px]">edit_note</span>
            Record Work & Parts ({kpis.inProgressCount})
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('complete-job')}
            className="inline-flex items-center gap-1.5 rounded-full bg-light-surface-container-high px-4 py-2 font-label text-label-md text-light-on-surface hover:bg-light-surface-container-highest transition-all"
          >
            <span className="material-symbols-outlined text-[18px]">task_alt</span>
            Complete Job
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
          {/* 4 KPI Widgets */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {
                label: 'Assigned Jobs',
                value: kpis.assignedCount,
                sub: 'Waiting to start in bay',
                icon: 'assignment',
                tone: 'text-light-primary bg-light-primary/10',
                tab: 'start-work' as MechanicTab,
              },
              {
                label: 'Jobs In Progress',
                value: kpis.inProgressCount,
                sub: 'Active repair & parts logging',
                icon: 'engineering',
                tone: 'text-warning bg-warning-container',
                tab: 'record-work' as MechanicTab,
              },
              {
                label: 'Completed Jobs',
                value: kpis.completedCount,
                sub: 'Finished by you',
                icon: 'task_alt',
                tone: 'text-success bg-success-container',
                tab: 'assigned' as MechanicTab,
              },
              {
                label: 'Upcoming Deliveries',
                value: kpis.upcomingDeliveries,
                sub: 'Active bay commitments',
                icon: 'event_upcoming',
                tone: 'text-light-secondary bg-light-secondary-container',
                tab: 'assigned' as MechanicTab,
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
                <div>
                  <div className="font-headline text-display-sm font-bold text-light-on-surface">
                    {card.value}
                  </div>
                  <p className="font-body text-body-xs text-light-on-surface-variant mt-0.5">
                    {card.sub}
                  </p>
                </div>
              </button>
            ))}
          </div>

          {/* Active Workshop Bay Cards */}
          <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-headline text-title-lg text-light-on-surface">
                  My Active Workshop Bay Queue
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Only bookings assigned to @{currentUser.loginId} are displayed here
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelectTab('assigned')}
                className="font-label text-label-md text-light-primary hover:underline"
              >
                View All Assigned ({myJobs.length})
              </button>
            </div>

            {myJobs.length === 0 ? (
              <div className="rounded-lg bg-light-surface-container-low p-8 text-center font-body text-body-md text-light-on-surface-variant">
                No jobs are currently assigned to you.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {myJobs.map((job) => {
                  const vehicle = getVehicle(job.vehicleId);
                  const customer = getCustomer(job.customerId);
                  const partsCost = calculatePartsTotal(partUsage, job.id);
                  return (
                    <div
                      key={job.id}
                      className="rounded-xl bg-light-surface-container-low/90 border border-light-outline-variant/50 p-5 flex flex-col justify-between gap-4"
                    >
                      <div className="flex flex-col gap-2">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-title-sm font-bold text-light-primary">
                              Job #{job.id}
                            </span>
                            {vehicle && <VehicleTypeBadge type={vehicle.type} />}
                          </div>
                          <StatusBadge status={job.status} />
                        </div>

                        <h3 className="font-headline text-title-md text-light-on-surface">
                          {vehicle
                            ? `${vehicle.regNo} — ${vehicle.make} ${vehicle.model}`
                            : `Vehicle #${job.vehicleId}`}
                        </h3>

                        <p className="font-body text-body-sm text-light-on-surface-variant">
                          Customer: {customer?.name || `#${job.customerId}`} ({customer?.phone || '-'})
                        </p>

                        <div className="rounded-lg bg-light-surface-container-lowest/80 p-3 border border-light-outline-variant/40 text-body-xs flex flex-col gap-1">
                          <div>
                            <span className="font-semibold text-light-on-surface">Services: </span>
                            <span className="text-light-on-surface-variant">
                              {getServicesList(job.serviceIds)}
                            </span>
                          </div>
                          <div>
                            <span className="font-semibold text-light-on-surface">
                              Inspection Notes:{' '}
                            </span>
                            <span className="text-light-on-surface-variant">
                              {job.inspection || 'Not recorded'}
                            </span>
                          </div>
                          {job.workSummary && (
                            <div>
                              <span className="font-semibold text-light-primary">Work Done: </span>
                              <span className="text-light-on-surface">{job.workSummary}</span>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-light-outline-variant/40">
                        <div className="font-mono text-label-sm text-light-on-surface-variant">
                          Est. Delivery: <strong className="text-light-on-surface">{job.estDate}</strong> •
                          Labour: {formatCurrency(job.labour)} • Parts: {formatCurrency(partsCost)}
                        </div>
                        <div className="flex items-center gap-2">
                          {job.status === 'Assigned' && (
                            <button
                              type="button"
                              onClick={() => handleStartWork(job)}
                              className="rounded-full bg-light-primary px-3.5 py-1.5 font-label text-label-sm text-light-on-primary"
                            >
                              Start Work
                            </button>
                          )}
                          {job.status === 'In Progress' && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  handleSelectWorkBooking(job.id);
                                  onSelectTab('record-work');
                                }}
                                className="rounded-full bg-light-primary px-3.5 py-1.5 font-label text-label-sm text-light-on-primary"
                              >
                                Record Work
                              </button>
                              <button
                                type="button"
                                onClick={() => handleCompleteJob(job)}
                                className="rounded-full bg-success px-3.5 py-1.5 font-label text-label-sm text-white"
                              >
                                Complete
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedJobId(job.id);
                              onSelectTab('job-details');
                            }}
                            className="rounded-full bg-light-surface-container-high px-3 py-1.5 font-label text-label-sm text-light-on-surface"
                          >
                            Details
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ---------------- TAB: MY ASSIGNED JOBS ---------------- */}
      {activeTab === 'assigned' && (
        <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-4">
          <div>
            <h2 className="font-headline text-title-lg text-light-on-surface">
              My Assigned Jobs ({myJobs.length})
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              All jobs assigned to you across Assigned, In Progress, Completed, Billed, and Closed
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant/60 font-label text-label-sm uppercase text-light-on-surface-variant">
                  <th className="py-3 px-3">Booking ID</th>
                  <th className="py-3 px-3">Vehicle</th>
                  <th className="py-3 px-3">Services</th>
                  <th className="py-3 px-3">Est. Delivery</th>
                  <th className="py-3 px-3">Labour</th>
                  <th className="py-3 px-3">Spare Parts</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant/30 font-body text-body-sm">
                {myJobs.map((job) => {
                  const v = getVehicle(job.vehicleId);
                  const pTotal = calculatePartsTotal(partUsage, job.id);
                  return (
                    <tr key={job.id} className="hover:bg-light-surface-container-low/60">
                      <td className="py-3 px-3 font-mono font-bold text-light-primary">
                        #{job.id}
                      </td>
                      <td className="py-3 px-3">
                        {v ? `${v.regNo} (${v.make} ${v.model})` : `#${job.vehicleId}`}
                      </td>
                      <td className="py-3 px-3 max-w-xs">{getServicesList(job.serviceIds)}</td>
                      <td className="py-3 px-3 font-mono">{job.estDate}</td>
                      <td className="py-3 px-3 font-mono">{formatCurrency(job.labour)}</td>
                      <td className="py-3 px-3 font-mono">{formatCurrency(pTotal)}</td>
                      <td className="py-3 px-3">
                        <StatusBadge status={job.status} />
                      </td>
                      <td className="py-3 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedJobId(job.id);
                            onSelectTab('job-details');
                          }}
                          className="rounded-full bg-light-surface-container-high px-3.5 py-1 font-label text-label-sm text-light-primary hover:bg-light-primary hover:text-white transition-all"
                        >
                          Open Job Card
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ---------------- TAB: JOB DETAILS ---------------- */}
      {activeTab === 'job-details' && (
        <div className="flex flex-col gap-6">
          <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-headline text-title-lg text-light-on-surface">
                  Workshop Job Card & Technical Sheet
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Full vehicle specification, customer instructions, parts consumed, and stage logs
                </p>
              </div>
              <select
                value={activeDetailJob?.id || 0}
                onChange={(e) => setSelectedJobId(Number(e.target.value))}
                className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2 font-body text-body-md"
              >
                {myJobs.map((j) => {
                  const v = getVehicle(j.vehicleId);
                  return (
                    <option key={j.id} value={j.id}>
                      Job #{j.id} [{j.status}] — {v?.regNo || `Vehicle #${j.vehicleId}`}
                    </option>
                  );
                })}
              </select>
            </div>

            {!activeDetailJob ? (
              <div className="rounded-lg bg-light-surface-container-low p-6 text-center">
                No assigned job found.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* Customer Card */}
                  <div className="rounded-lg bg-light-surface-container-low p-4 border border-light-outline-variant/40">
                    <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                      Customer Info
                    </span>
                    <div className="font-headline text-title-md text-light-on-surface mt-1">
                      {getCustomer(activeDetailJob.customerId)?.name}
                    </div>
                    <div className="font-mono text-label-sm text-light-on-surface-variant mt-0.5">
                      Phone: {getCustomer(activeDetailJob.customerId)?.phone}
                    </div>
                  </div>

                  {/* Vehicle Card */}
                  <div className="rounded-lg bg-light-surface-container-low p-4 border border-light-outline-variant/40">
                    <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                      Vehicle Details
                    </span>
                    <div className="font-headline text-title-md text-light-on-surface mt-1">
                      {getVehicle(activeDetailJob.vehicleId)?.regNo} —{' '}
                      {getVehicle(activeDetailJob.vehicleId)?.make}{' '}
                      {getVehicle(activeDetailJob.vehicleId)?.model}
                    </div>
                    <div className="font-mono text-label-sm text-light-on-surface-variant mt-0.5">
                      Type: {getVehicle(activeDetailJob.vehicleId)?.type} • Est. Delivery:{' '}
                      {activeDetailJob.estDate}
                    </div>
                  </div>

                  {/* Charges Summary */}
                  <div className="rounded-lg bg-light-surface-container-low p-4 border border-light-outline-variant/40">
                    <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                      Workshop Charges Logged
                    </span>
                    <div className="font-mono text-body-sm text-light-on-surface mt-1">
                      Service Package: {formatCurrency(activeDetailJob.serviceCharge)}
                    </div>
                    <div className="font-mono text-body-sm text-light-on-surface">
                      Labour: {formatCurrency(activeDetailJob.labour)} • Parts:{' '}
                      {formatCurrency(calculatePartsTotal(partUsage, activeDetailJob.id))}
                    </div>
                  </div>
                </div>

                {/* Inspection & Work Report */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-lg bg-light-surface-container-low p-4 border border-light-outline-variant/40">
                    <span className="font-label text-label-sm uppercase text-light-on-surface-variant block mb-1">
                      Service Center Inspection Findings
                    </span>
                    <p className="font-body text-body-md text-light-on-surface">
                      {activeDetailJob.inspection || 'No inspection notes recorded.'}
                    </p>
                  </div>
                  <div className="rounded-lg bg-light-surface-container-low p-4 border border-light-outline-variant/40">
                    <span className="font-label text-label-sm uppercase text-light-on-surface-variant block mb-1">
                      Mechanic Work Report
                    </span>
                    <p className="font-body text-body-md text-light-on-surface">
                      {activeDetailJob.workSummary || 'Not recorded yet.'}
                    </p>
                  </div>
                </div>

                <BookingTimeline
                  booking={activeDetailJob}
                  vehicles={vehicles}
                  services={services}
                  users={users}
                  showDetailedLogs={true}
                />
              </>
            )}
          </div>
        </div>
      )}

      {/* ---------------- TAB: START SERVICE WORK ---------------- */}
      {activeTab === 'start-work' && (
        <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-4">
          <div>
            <h2 className="font-headline text-title-lg text-light-on-surface">
              Start Service Work ({assignedOnlyJobs.length} Assigned)
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Transition your Assigned bookings to In Progress when the vehicle enters your service
              bay.
            </p>
          </div>

          {assignedOnlyJobs.length === 0 ? (
            <div className="rounded-lg bg-light-surface-container-low p-8 text-center font-body text-body-md text-light-on-surface-variant">
              No bookings in Assigned status waiting to be started.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {assignedOnlyJobs.map((job) => {
                const v = getVehicle(job.vehicleId);
                return (
                  <div
                    key={job.id}
                    className="rounded-xl bg-light-surface-container-low p-5 border border-light-outline-variant/50 flex flex-col justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-title-sm font-bold text-light-primary">
                          Booking #{job.id}
                        </span>
                        <StatusBadge status={job.status} />
                      </div>
                      <h3 className="font-headline text-title-md text-light-on-surface mt-1">
                        {v ? `${v.regNo} — ${v.make} ${v.model}` : `Vehicle #${job.vehicleId}`}
                      </h3>
                      <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                        Services: {getServicesList(job.serviceIds)}
                      </p>
                      <p className="font-body text-body-xs text-light-primary mt-1">
                        Inspection: “{job.inspection || 'None'}”
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleStartWork(job)}
                      className="self-start rounded-full bg-light-primary px-5 py-2 font-label text-label-md text-light-on-primary shadow-sm hover:bg-light-primary-container"
                    >
                      Start Service Work Now
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ---------------- TAB: RECORD WORK DETAILS ---------------- */}
      {activeTab === 'record-work' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Work Summary & Labour Form */}
          <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-4">
            <div>
              <h2 className="font-headline text-title-lg text-light-on-surface">
                Record Work Summary & Labour Charges
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Available for jobs currently In Progress. Work summary is required before a job can
                be marked Completed.
              </p>
            </div>

            {inProgressJobs.length === 0 ? (
              <div className="rounded-lg bg-light-surface-container-low p-6 font-body text-body-md text-light-on-surface-variant">
                You have no jobs In Progress right now. Start an Assigned job first.
              </div>
            ) : (
              <form onSubmit={handleSaveWorkSummaryAndLabour} className="flex flex-col gap-4">
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    Select In-Progress Job
                  </span>
                  <select
                    value={activeWorkBooking?.id || 0}
                    onChange={(e) => handleSelectWorkBooking(Number(e.target.value))}
                    className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2.5 font-body text-body-md"
                  >
                    {inProgressJobs.map((j) => {
                      const v = getVehicle(j.vehicleId);
                      return (
                        <option key={j.id} value={j.id}>
                          #{j.id} — {v ? `${v.regNo} (${v.make} ${v.model})` : `#${j.vehicleId}`}
                        </option>
                      );
                    })}
                  </select>
                </label>

                {activeWorkBooking && (
                  <div className="rounded-lg bg-light-surface-container-low p-3.5 text-body-xs">
                    <div>
                      <strong>Requested Services:</strong>{' '}
                      {getServicesList(activeWorkBooking.serviceIds)}
                    </div>
                    <div className="mt-1">
                      <strong>Inspection Findings:</strong> {activeWorkBooking.inspection}
                    </div>
                  </div>
                )}

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    Work Summary / Repair Report (max 100 chars)
                  </span>
                  <textarea
                    rows={3}
                    maxLength={100}
                    required
                    placeholder="e.g. Replaced synthetic engine oil, oil filter, and resurfaced front brake discs."
                    value={workSummary !== '' ? workSummary : activeWorkBooking?.workSummary || ''}
                    onChange={(e) => setWorkSummary(e.target.value)}
                    className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2 font-body text-body-md"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    Labour Charges (Rs.)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={500000}
                    step="0.01"
                    required
                    placeholder="750"
                    value={
                      labourInput !== '' ? labourInput : String(activeWorkBooking?.labour ?? 0)
                    }
                    onChange={(e) => setLabourInput(e.target.value)}
                    className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2 font-mono text-body-md"
                  />
                </label>

                <button
                  type="submit"
                  className="self-start rounded-full bg-light-primary px-6 py-2.5 font-label text-label-lg text-light-on-primary shadow-sm hover:bg-light-primary-container"
                >
                  Save Work & Labour Details
                </button>
              </form>
            )}
          </div>

          {/* Spare Parts Usage Panel */}
          <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-headline text-title-lg text-light-on-surface">
                  Spare Parts Used on Job {activeWorkBooking ? `#${activeWorkBooking.id}` : ''}
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Add parts from the active inventory catalogue; unit price is captured at time of
                  use.
                </p>
              </div>
              {activeWorkBooking &&
                partUsage.some((u) => u.bookingId === activeWorkBooking.id) && (
                  <button
                    type="button"
                    onClick={() => {
                      onClearPartUsage(activeWorkBooking.id);
                      showBanner(
                        'success',
                        `Cleared all spare parts on Booking #${activeWorkBooking.id}.`
                      );
                    }}
                    className="rounded-full bg-light-error-container px-3.5 py-1.5 font-label text-label-sm text-light-on-error-container"
                  >
                    Clear All Parts
                  </button>
                )}
            </div>

            {activeWorkBooking ? (
              <>
                <form
                  onSubmit={handleAddSparePartToJob}
                  className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
                >
                  <label className="sm:col-span-2 flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      Select Spare Part
                    </span>
                    <select
                      value={selectedPartId || activeParts[0]?.id || 0}
                      onChange={(e) => setSelectedPartId(Number(e.target.value))}
                      className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-sm"
                    >
                      {activeParts.map((p) => (
                        <option key={p.id} value={p.id}>
                          #{p.id} — {p.name} ({formatCurrency(p.unitPrice)})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      Qty (1–100)
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      required
                      value={partQty}
                      onChange={(e) => setPartQty(Number(e.target.value))}
                      className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-mono text-body-sm"
                    />
                  </label>
                  <button
                    type="submit"
                    className="sm:col-span-3 justify-self-start rounded-full bg-light-secondary px-5 py-2 font-label text-label-md text-white shadow-sm"
                  >
                    + Add Spare Part to Job #{activeWorkBooking.id}
                  </button>
                </form>

                {/* Parts Table */}
                <div className="border-t border-light-outline-variant/50 pt-3">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-light-outline-variant/50 font-label text-label-sm uppercase text-light-on-surface-variant">
                        <th className="py-2 px-2">Part Name</th>
                        <th className="py-2 px-2">Qty</th>
                        <th className="py-2 px-2">Unit Price</th>
                        <th className="py-2 px-2 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline-variant/30 font-body text-body-sm">
                      {partUsage
                        .filter((u) => u.bookingId === activeWorkBooking.id)
                        .map((u) => {
                          const pName =
                            parts.find((p) => p.id === u.partId)?.name || `Part #${u.partId}`;
                          return (
                            <tr key={u.id}>
                              <td className="py-2 px-2">{pName}</td>
                              <td className="py-2 px-2 font-mono">{u.qty}</td>
                              <td className="py-2 px-2 font-mono">
                                {formatCurrency(u.unitPrice)}
                              </td>
                              <td className="py-2 px-2 font-mono text-right font-semibold">
                                {formatCurrency(u.qty * u.unitPrice)}
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                  <div className="flex items-center justify-between mt-3 pt-2 border-t border-light-outline-variant/50 font-mono text-label-md">
                    <span>Total Spare Parts Cost:</span>
                    <strong className="text-light-primary">
                      {formatCurrency(calculatePartsTotal(partUsage, activeWorkBooking.id))}
                    </strong>
                  </div>
                </div>
              </>
            ) : (
              <div className="rounded-lg bg-light-surface-container-low p-6 font-body text-body-md text-light-on-surface-variant">
                Select an In Progress job to log spare parts.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ---------------- TAB: COMPLETE JOB ---------------- */}
      {activeTab === 'complete-job' && (
        <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-5 max-w-3xl">
          <div>
            <h2 className="font-headline text-title-lg text-light-on-surface">
              Mark Service Job Completed
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Transitions an In Progress job to Completed and stamps today’s completion date so
              Admin can generate the final customer bill.
            </p>
          </div>

          {inProgressJobs.length === 0 ? (
            <div className="rounded-lg bg-light-surface-container-low p-6 font-body text-body-md text-light-on-surface-variant">
              No In Progress jobs waiting for completion.
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Select In-Progress Job to Complete
                </span>
                <select
                  value={completeBookingId || inProgressJobs[0]?.id || 0}
                  onChange={(e) => setCompleteBookingId(Number(e.target.value))}
                  className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2.5 font-body text-body-md"
                >
                  {inProgressJobs.map((j) => {
                    const v = getVehicle(j.vehicleId);
                    return (
                      <option key={j.id} value={j.id}>
                        #{j.id} — {v?.regNo} • Work Summary:{' '}
                        {j.workSummary ? j.workSummary : '(Not recorded yet)'}
                      </option>
                    );
                  })}
                </select>
              </label>

              {(() => {
                const target =
                  inProgressJobs.find((j) => j.id === completeBookingId) || inProgressJobs[0];
                if (!target) return null;
                const pTotal = calculatePartsTotal(partUsage, target.id);
                return (
                  <div className="rounded-xl bg-light-surface-container-low p-5 border border-light-outline-variant/50 flex flex-col gap-3">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-title-sm font-bold text-light-primary">
                        Booking #{target.id} Readiness Summary
                      </span>
                      <StatusBadge status={target.status} />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono text-label-sm">
                      <div>
                        Service Fee: <strong>{formatCurrency(target.serviceCharge)}</strong>
                      </div>
                      <div>
                        Labour: <strong>{formatCurrency(target.labour)}</strong>
                      </div>
                      <div>
                        Spare Parts: <strong>{formatCurrency(pTotal)}</strong>
                      </div>
                    </div>
                    <div className="font-body text-body-sm">
                      <strong>Work Report: </strong>
                      {target.workSummary ? (
                        <span className="text-light-on-surface">{target.workSummary}</span>
                      ) : (
                        <span className="text-light-error font-semibold">
                          Missing — record work details first!
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 pt-2">
                      <button
                        type="button"
                        onClick={() => handleCompleteJob(target)}
                        className="rounded-full bg-success px-6 py-2.5 font-label text-label-lg text-white shadow-sm hover:opacity-90"
                      >
                        Mark Job Completed
                      </button>
                      {!target.workSummary && (
                        <button
                          type="button"
                          onClick={() => {
                            handleSelectWorkBooking(target.id);
                            onSelectTab('record-work');
                          }}
                          className="rounded-full bg-light-primary px-4 py-2 font-label text-label-md text-light-on-primary"
                        >
                          Go to Record Work Details
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {/* ---------------- TAB: CHANGE PASSWORD ---------------- */}
      {activeTab === 'password' && (
        <SharedChangePasswordView
          currentUser={currentUser}
          onUpdatePassword={onUpdatePassword}
        />
      )}
    </div>
  );
};
