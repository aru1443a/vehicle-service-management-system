import React, { useMemo, useState } from 'react';
import {
  MAX_SERVICE_DAYS,
  canReviseEstimate,
  formatCurrency,
  reviseBookingEstimate,
  statusTransitionOk,
  todayIso,
} from '../domain/vsmRules';
import {
  ALL_STATUSES,
  Booking,
  BookingStatus,
  PartUsage,
  ServiceCenterTab,
  ServiceItem,
  SparePart,
  User,
  Vehicle,
} from '../types';
import { SharedChangePasswordView } from './AuthViews';
import { BookingTimeline } from './BookingTimeline';
import { StatusBadge, VehicleTypeBadge } from './StatusBadge';

interface ServiceCenterPortalProps {
  currentUser: User;
  activeTab: ServiceCenterTab;
  onSelectTab: (tab: ServiceCenterTab) => void;
  users: User[];
  vehicles: Vehicle[];
  services: ServiceItem[];
  parts: SparePart[];
  partUsage: PartUsage[];
  bookings: Booking[];
  onUpdateBooking: (updated: Booking) => void;
  onAddService: (service: Omit<ServiceItem, 'id'>) => void;
  onUpdateService: (service: ServiceItem) => void;
  onAddPart: (part: Omit<SparePart, 'id'>) => void;
  onUpdatePart: (part: SparePart) => void;
  onUpdatePassword: (newEnc: string) => void;
}

export const ServiceCenterPortal: React.FC<ServiceCenterPortalProps> = ({
  currentUser,
  activeTab,
  onSelectTab,
  users,
  vehicles,
  services,
  parts,
  bookings,
  onUpdateBooking,
  onAddService,
  onUpdateService,
  onAddPart,
  onUpdatePart,
  onUpdatePassword,
}) => {
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [detailBookingId, setDetailBookingId] = useState<number | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Reject state
  const [rejectBookingId, setRejectBookingId] = useState<number>(0);
  const [rejectReason, setRejectReason] = useState<string>('');

  // Inspection state
  const [inspectBookingId, setInspectBookingId] = useState<number>(0);
  const [inspectNotes, setInspectNotes] = useState<string>('');

  // Assign mechanic state
  const [assignBookingId, setAssignBookingId] = useState<number>(0);
  const [selectedMechanicId, setSelectedMechanicId] = useState<number>(0);

  // Estimate revision state
  const [reviseBookingId, setReviseBookingId] = useState<number>(0);
  const [extraDays, setExtraDays] = useState<number>(2);
  const [delayReason, setDelayReason] = useState<string>('');

  // Service catalogue state
  const [srvName, setSrvName] = useState('');
  const [srvDesc, setSrvDesc] = useState('');
  const [srvCharge, setSrvCharge] = useState('');
  const [srvDays, setSrvDays] = useState('1');
  const [editingService, setEditingService] = useState<ServiceItem | null>(null);

  // Spare parts state
  const [partName, setPartName] = useState('');
  const [partPrice, setPartPrice] = useState('');
  const [editingPart, setEditingPart] = useState<SparePart | null>(null);

  const showBanner = (type: 'success' | 'error', msg: string) => {
    setBanner({ type, msg });
  };

  // KPI metrics (matches service_center.c requirements)
  const kpis = useMemo(() => {
    const totalBookings = bookings.length;
    const pendingApprovals = bookings.filter((b) => b.status === 'Pending').length;
    const approvedBookings = bookings.filter((b) => b.status === 'Approved').length;
    const underInspection = bookings.filter((b) => b.status === 'Inspection').length;
    const activeJobs = bookings.filter(
      (b) => b.status === 'Assigned' || b.status === 'In Progress'
    ).length;
    const completedJobs = bookings.filter(
      (b) => b.status === 'Completed' || b.status === 'Billed' || b.status === 'Closed'
    ).length;
    return {
      totalBookings,
      pendingApprovals,
      approvedBookings,
      underInspection,
      activeJobs,
      completedJobs,
    };
  }, [bookings]);

  const pendingBookings = useMemo(
    () => bookings.filter((b) => b.status === 'Pending'),
    [bookings]
  );

  const approvedBookings = useMemo(
    () => bookings.filter((b) => b.status === 'Approved'),
    [bookings]
  );

  const inspectionBookings = useMemo(
    () => bookings.filter((b) => b.status === 'Inspection'),
    [bookings]
  );

  const revisableBookings = useMemo(
    () => bookings.filter((b) => canReviseEstimate(b.status)),
    [bookings]
  );

  const activeMechanics = useMemo(
    () => users.filter((u) => u.role === 'Mechanic' && u.active),
    [users]
  );

  const getCustomerName = (customerId: number) =>
    users.find((u) => u.id === customerId)?.name || `Customer #${customerId}`;

  const getVehicleLabel = (vehicleId: number) => {
    const v = vehicles.find((vh) => vh.id === vehicleId);
    return v ? `${v.regNo} (${v.make} ${v.model})` : `Vehicle #${vehicleId}`;
  };

  const getServicesLabel = (serviceIds: number[]) =>
    serviceIds
      .map((sid) => services.find((s) => s.id === sid)?.name || `Service #${sid}`)
      .join(', ');

  const getMechanicName = (mechanicId: number) => {
    if (!mechanicId) return 'Unassigned';
    return users.find((u) => u.id === mechanicId)?.name || `Mechanic #${mechanicId}`;
  };

  const getMechanicOpenJobCount = (mechanicId: number) =>
    bookings.filter(
      (b) =>
        b.mechanicId === mechanicId &&
        (b.status === 'Assigned' || b.status === 'In Progress')
    ).length;

  /* ---------------- Workflow Actions (matches service_center.c) ---------------- */

  const handleApproveBooking = (booking: Booking) => {
    if (!statusTransitionOk(booking.status, 'Approved')) {
      showBanner('error', 'Only Pending bookings can be approved.');
      return;
    }
    const updated: Booking = {
      ...booking,
      status: 'Approved',
      stageLogs: [
        ...booking.stageLogs,
        {
          stage: 'Approved',
          timestamp: `${todayIso()} Approved`,
          note: `Booking approved by Service Center (${currentUser.name}). Ready for vehicle inspection.`,
        },
      ],
    };
    onUpdateBooking(updated);
    showBanner('success', `Booking #${booking.id} has been APPROVED.`);
  };

  const handleRejectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = rejectBookingId || pendingBookings[0]?.id || 0;
    const booking = bookings.find((b) => b.id === targetId);
    if (!booking) {
      showBanner('error', 'Select a Pending booking to reject.');
      return;
    }
    if (!statusTransitionOk(booking.status, 'Rejected')) {
      showBanner('error', 'Only Pending bookings can be rejected.');
      return;
    }
    const cleanReason = rejectReason.trim();
    if (!cleanReason || cleanReason.length > 100) {
      showBanner('error', 'Rejection reason is required (1 to 100 characters).');
      return;
    }
    const updated: Booking = {
      ...booking,
      status: 'Rejected',
      reason: cleanReason,
      stageLogs: [
        ...booking.stageLogs,
        {
          stage: 'Rejected',
          timestamp: `${todayIso()} Rejected`,
          note: `Rejected by Service Center: ${cleanReason}`,
        },
      ],
    };
    onUpdateBooking(updated);
    setRejectReason('');
    setRejectBookingId(0);
    showBanner('success', `Booking #${booking.id} has been REJECTED.`);
  };

  const handleInspectionSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = inspectBookingId || approvedBookings[0]?.id || 0;
    const booking = bookings.find((b) => b.id === targetId);
    if (!booking) {
      showBanner('error', 'Select an Approved booking to record inspection.');
      return;
    }
    if (!statusTransitionOk(booking.status, 'Inspection')) {
      showBanner('error', 'Only Approved bookings can move to Inspection.');
      return;
    }
    const cleanNotes = inspectNotes.trim();
    if (!cleanNotes || cleanNotes.length > 100) {
      showBanner('error', 'Inspection findings are required (1 to 100 characters).');
      return;
    }
    const updated: Booking = {
      ...booking,
      status: 'Inspection',
      inspection: cleanNotes,
      stageLogs: [
        ...booking.stageLogs,
        {
          stage: 'Inspection',
          timestamp: `${todayIso()} Inspected`,
          note: `Vehicle inspection recorded: ${cleanNotes}`,
        },
      ],
    };
    onUpdateBooking(updated);
    setInspectNotes('');
    setInspectBookingId(0);
    showBanner('success', `Inspection saved for Booking #${booking.id}. Status is now Inspection.`);
  };

  const handleAssignMechanicSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const targetBookingId = assignBookingId || inspectionBookings[0]?.id || 0;
    const booking = bookings.find((b) => b.id === targetBookingId);
    if (!booking) {
      showBanner('error', 'Select an Inspection booking to assign a mechanic.');
      return;
    }
    if (!statusTransitionOk(booking.status, 'Assigned')) {
      showBanner('error', 'Only bookings in Inspection can be assigned to a mechanic.');
      return;
    }
    const targetMechId = selectedMechanicId || activeMechanics[0]?.id || 0;
    const mech = activeMechanics.find((m) => m.id === targetMechId);
    if (!mech) {
      showBanner('error', 'Please select an active mechanic.');
      return;
    }
    const updated: Booking = {
      ...booking,
      mechanicId: mech.id,
      status: 'Assigned',
      stageLogs: [
        ...booking.stageLogs,
        {
          stage: 'Assigned',
          timestamp: `${todayIso()} Assigned`,
          note: `Assigned to Mechanic ${mech.name} (${mech.loginId}).`,
        },
      ],
    };
    onUpdateBooking(updated);
    setAssignBookingId(0);
    showBanner('success', `Mechanic ${mech.name} assigned to Booking #${booking.id}.`);
  };

  const handleReviseEstimateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = reviseBookingId || revisableBookings[0]?.id || 0;
    const booking = bookings.find((b) => b.id === targetId);
    if (!booking) {
      showBanner('error', 'Select an active booking (Approved through In Progress).');
      return;
    }
    if (delayReason.trim().length > 100) {
      showBanner('error', 'Reason for delay must be 100 characters or fewer.');
      return;
    }
    const res = reviseBookingEstimate(booking, extraDays, delayReason);
    if (res.ok === false) {
      showBanner('error', res.error);
      return;
    }
    onUpdateBooking(res.updated);
    setDelayReason('');
    showBanner(
      'success',
      `Booking #${booking.id} delivery revised to ${res.updated.estDate} (+${extraDays} working days, Sundays excluded).`
    );
  };

  const handleAddServiceSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const name = srvName.trim();
    const desc = srvDesc.trim();
    const charge = parseFloat(srvCharge);
    const days = parseInt(srvDays, 10);

    if (!name || name.length > 35) {
      showBanner('error', 'Service name must be 1 to 35 characters.');
      return;
    }
    if (!desc || desc.length > 90) {
      showBanner('error', 'Service description must be 1 to 90 characters.');
      return;
    }
    if (isNaN(charge) || charge < 1 || charge > 500000) {
      showBanner('error', 'Service charge must be between Rs. 1 and Rs. 5,00,000.');
      return;
    }
    if (isNaN(days) || days < 1 || days > MAX_SERVICE_DAYS) {
      showBanner('error', `Estimated working days must be 1 to ${MAX_SERVICE_DAYS}.`);
      return;
    }

    onAddService({
      name,
      description: desc,
      charge,
      durationDays: days,
      active: true,
    });
    setSrvName('');
    setSrvDesc('');
    setSrvCharge('');
    setSrvDays('1');
    showBanner('success', `Service "${name}" added to catalogue.`);
  };

  const handleAddPartSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const name = partName.trim();
    const price = parseFloat(partPrice);
    if (!name || name.length > 35) {
      showBanner('error', 'Spare part name must be 1 to 35 characters.');
      return;
    }
    if (isNaN(price) || price < 1 || price > 500000) {
      showBanner('error', 'Unit price must be between Rs. 1 and Rs. 5,00,000.');
      return;
    }
    onAddPart({
      name,
      unitPrice: price,
      active: true,
    });
    setPartName('');
    setPartPrice('');
    showBanner('success', `Spare part "${name}" added to catalogue.`);
  };

  const detailBooking = bookings.find((b) => b.id === detailBookingId) || null;

  return (
    <div className="flex flex-col gap-6">
      {/* Top Frosted Glass Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 px-6 py-4 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-light-primary/10 px-2.5 py-0.5 font-mono text-label-sm font-semibold text-light-primary">
              SERVICE CENTER OPERATIONS
            </span>
            <span className="font-mono text-label-sm text-light-on-surface-variant">
              @{currentUser.loginId}
            </span>
          </div>
          <h1 className="font-headline text-headline-lg text-light-on-surface mt-0.5">
            Service Center Control Desk
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onSelectTab('pending')}
            className="inline-flex items-center gap-1.5 rounded-full bg-light-primary px-4 py-2 font-label text-label-md text-light-on-primary shadow-sm hover:bg-light-primary-container transition-all"
          >
            <span className="material-symbols-outlined text-[18px]">pending_actions</span>
            Pending ({kpis.pendingApprovals})
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('inspection')}
            className="inline-flex items-center gap-1.5 rounded-full bg-light-surface-container-high px-4 py-2 font-label text-label-md text-light-on-surface hover:bg-light-surface-container-highest transition-all"
          >
            <span className="material-symbols-outlined text-[18px]">fact_check</span>
            Inspect ({kpis.approvedBookings})
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('assign')}
            className="inline-flex items-center gap-1.5 rounded-full bg-light-surface-container-high px-4 py-2 font-label text-label-md text-light-on-surface hover:bg-light-surface-container-highest transition-all"
          >
            <span className="material-symbols-outlined text-[18px]">engineering</span>
            Assign Mechanic ({kpis.underInspection})
          </button>
        </div>
      </header>

      {/* Feedback Banner */}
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
          {/* 6 KPI Widgets */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
            {[
              {
                label: 'Total Bookings',
                value: kpis.totalBookings,
                icon: 'event_note',
                tone: 'text-light-primary bg-light-primary/10',
                tab: 'all-bookings' as ServiceCenterTab,
              },
              {
                label: 'Pending Approvals',
                value: kpis.pendingApprovals,
                icon: 'pending_actions',
                tone: 'text-warning bg-warning-container',
                tab: 'pending' as ServiceCenterTab,
              },
              {
                label: 'Approved Bookings',
                value: kpis.approvedBookings,
                icon: 'thumb_up',
                tone: 'text-light-primary bg-light-primary-fixed',
                tab: 'inspection' as ServiceCenterTab,
              },
              {
                label: 'Under Inspection',
                value: kpis.underInspection,
                icon: 'fact_check',
                tone: 'text-light-tertiary bg-light-tertiary-fixed',
                tab: 'assign' as ServiceCenterTab,
              },
              {
                label: 'Active Jobs',
                value: kpis.activeJobs,
                icon: 'build_circle',
                tone: 'text-light-secondary bg-light-secondary-container',
                tab: 'estimates' as ServiceCenterTab,
              },
              {
                label: 'Completed Jobs',
                value: kpis.completedJobs,
                icon: 'task_alt',
                tone: 'text-success bg-success-container',
                tab: 'all-bookings' as ServiceCenterTab,
              },
            ].map((card) => (
              <button
                key={card.label}
                type="button"
                onClick={() => onSelectTab(card.tab)}
                className="text-left rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-4 shadow-sm hover:shadow-md transition-all flex flex-col justify-between gap-3"
              >
                <div className="flex items-center justify-between">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    {card.label}
                  </span>
                  <span
                    className={`w-9 h-9 rounded-lg flex items-center justify-center ${card.tone}`}
                  >
                    <span className="material-symbols-outlined text-[20px]">{card.icon}</span>
                  </span>
                </div>
                <div className="font-headline text-display-sm font-bold text-light-on-surface">
                  {card.value}
                </div>
              </button>
            ))}
          </div>

          {/* Action Queue Panels */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Pending Approvals Queue */}
            <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-headline text-title-lg text-light-on-surface">
                    Pending Bookings Awaiting Approval
                  </h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Approve or reject new service requests from customers
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectTab('pending')}
                  className="font-label text-label-md text-light-primary hover:underline"
                >
                  View Queue
                </button>
              </div>

              {pendingBookings.length === 0 ? (
                <div className="rounded-lg bg-light-surface-container-low p-6 text-center font-body text-body-md text-light-on-surface-variant">
                  All caught up! No pending booking requests.
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {pendingBookings.map((b) => (
                    <div
                      key={b.id}
                      className="rounded-lg bg-light-surface-container-low/90 border border-light-outline-variant/40 p-4 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-label-md font-bold text-light-primary">
                            #{b.id}
                          </span>
                          <span className="font-headline text-title-sm text-light-on-surface">
                            {getVehicleLabel(b.vehicleId)}
                          </span>
                          <StatusBadge status={b.status} />
                        </div>
                        <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                          Customer: {getCustomerName(b.customerId)} • {getServicesLabel(b.serviceIds)}
                        </p>
                        <p className="font-mono text-label-sm text-light-on-surface-variant mt-0.5">
                          Booked: {b.bookingDate} • Est. Delivery: {b.estDate} ({b.estDays} working
                          days) • {formatCurrency(b.serviceCharge)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleApproveBooking(b)}
                          className="rounded-full bg-light-primary px-3.5 py-1.5 font-label text-label-md text-light-on-primary hover:bg-light-primary-container"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRejectBookingId(b.id);
                            onSelectTab('reject');
                          }}
                          className="rounded-full bg-light-error-container px-3.5 py-1.5 font-label text-label-md text-light-on-error-container hover:opacity-90"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Inspection & Mechanic Assignment Queue */}
            <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-headline text-title-lg text-light-on-surface">
                    Inspection & Mechanic Assignment Queue
                  </h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Record vehicle inspection notes and dispatch to mechanics
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectTab('assign')}
                  className="font-label text-label-md text-light-primary hover:underline"
                >
                  Dispatch Desk
                </button>
              </div>

              {[...approvedBookings, ...inspectionBookings].length === 0 ? (
                <div className="rounded-lg bg-light-surface-container-low p-6 text-center font-body text-body-md text-light-on-surface-variant">
                  No bookings waiting for inspection or mechanic assignment.
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {[...approvedBookings, ...inspectionBookings].map((b) => (
                    <div
                      key={b.id}
                      className="rounded-lg bg-light-surface-container-low/90 border border-light-outline-variant/40 p-4 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-label-md font-bold text-light-primary">
                            #{b.id}
                          </span>
                          <span className="font-headline text-title-sm text-light-on-surface">
                            {getVehicleLabel(b.vehicleId)}
                          </span>
                          <StatusBadge status={b.status} />
                        </div>
                        <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                          {getServicesLabel(b.serviceIds)}
                        </p>
                        {b.inspection && (
                          <p className="font-body text-body-xs text-light-primary mt-1">
                            Inspection: “{b.inspection}”
                          </p>
                        )}
                      </div>
                      <div>
                        {b.status === 'Approved' ? (
                          <button
                            type="button"
                            onClick={() => {
                              setInspectBookingId(b.id);
                              onSelectTab('inspection');
                            }}
                            className="rounded-full bg-light-primary px-3.5 py-1.5 font-label text-label-md text-light-on-primary"
                          >
                            Record Inspection
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setAssignBookingId(b.id);
                              onSelectTab('assign');
                            }}
                            className="rounded-full bg-light-secondary px-3.5 py-1.5 font-label text-label-md text-white"
                          >
                            Assign Mechanic
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Full Recent Bookings Table */}
          <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="font-headline text-title-lg text-light-on-surface">
                  Recent Service Bookings
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Click any booking to inspect its 8-stage workflow log and delivery timeline
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelectTab('all-bookings')}
                className="rounded-full bg-light-surface-container-high px-4 py-1.5 font-label text-label-md text-light-on-surface"
              >
                All Bookings ({bookings.length})
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-light-outline-variant/60 font-label text-label-sm uppercase text-light-on-surface-variant">
                    <th className="py-3 px-3">ID</th>
                    <th className="py-3 px-3">Customer</th>
                    <th className="py-3 px-3">Vehicle</th>
                    <th className="py-3 px-3">Services</th>
                    <th className="py-3 px-3">Mechanic</th>
                    <th className="py-3 px-3">Est. Delivery</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant/30 font-body text-body-sm">
                  {bookings.slice(0, 8).map((b) => (
                    <tr key={b.id} className="hover:bg-light-surface-container-low/60">
                      <td className="py-3 px-3 font-mono font-bold text-light-primary">#{b.id}</td>
                      <td className="py-3 px-3 text-light-on-surface">
                        {getCustomerName(b.customerId)}
                      </td>
                      <td className="py-3 px-3 text-light-on-surface">
                        {getVehicleLabel(b.vehicleId)}
                      </td>
                      <td className="py-3 px-3 text-light-on-surface-variant max-w-xs truncate">
                        {getServicesLabel(b.serviceIds)}
                      </td>
                      <td className="py-3 px-3 text-light-on-surface-variant">
                        {getMechanicName(b.mechanicId)}
                      </td>
                      <td className="py-3 px-3 font-mono text-label-sm">
                        {b.estDate}
                        {b.estRevisions > 0 && (
                          <span className="ml-1 text-warning font-semibold">
                            (+{b.estRevisions} rev)
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <StatusBadge status={b.status} />
                      </td>
                      <td className="py-3 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => setDetailBookingId(b.id)}
                          className="rounded-full bg-light-surface-container-high px-3 py-1 font-label text-label-sm text-light-primary hover:bg-light-primary hover:text-white transition-all"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ---------------- TAB: PENDING / APPROVE BOOKINGS ---------------- */}
      {(activeTab === 'pending' || activeTab === 'approve') && (
        <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-headline text-title-lg text-light-on-surface">
                Pending Bookings Awaiting Approval ({pendingBookings.length})
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Transition Pending bookings to Approved or Reject with reason
              </p>
            </div>
          </div>

          {pendingBookings.length === 0 ? (
            <div className="rounded-lg bg-light-surface-container-low p-8 text-center font-body text-body-md text-light-on-surface-variant">
              No pending bookings waiting for approval.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-light-outline-variant/60 font-label text-label-sm uppercase text-light-on-surface-variant">
                    <th className="py-3 px-3">ID</th>
                    <th className="py-3 px-3">Customer</th>
                    <th className="py-3 px-3">Vehicle</th>
                    <th className="py-3 px-3">Selected Services</th>
                    <th className="py-3 px-3">Service Charge</th>
                    <th className="py-3 px-3">Est. Delivery</th>
                    <th className="py-3 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant/30 font-body text-body-sm">
                  {pendingBookings.map((b) => (
                    <tr key={b.id} className="hover:bg-light-surface-container-low/60">
                      <td className="py-3 px-3 font-mono font-bold text-light-primary">#{b.id}</td>
                      <td className="py-3 px-3">{getCustomerName(b.customerId)}</td>
                      <td className="py-3 px-3">{getVehicleLabel(b.vehicleId)}</td>
                      <td className="py-3 px-3">{getServicesLabel(b.serviceIds)}</td>
                      <td className="py-3 px-3 font-mono">{formatCurrency(b.serviceCharge)}</td>
                      <td className="py-3 px-3 font-mono">
                        {b.estDate} ({b.estDays}d)
                      </td>
                      <td className="py-3 px-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleApproveBooking(b)}
                            className="rounded-full bg-light-primary px-4 py-1.5 font-label text-label-sm text-light-on-primary hover:bg-light-primary-container"
                          >
                            Approve Booking
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRejectBookingId(b.id);
                              onSelectTab('reject');
                            }}
                            className="rounded-full bg-light-error-container px-3.5 py-1.5 font-label text-label-sm text-light-on-error-container"
                          >
                            Reject
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ---------------- TAB: REJECT BOOKINGS ---------------- */}
      {activeTab === 'reject' && (
        <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm max-w-2xl flex flex-col gap-5">
          <div>
            <h2 className="font-headline text-title-lg text-light-on-surface">
              Reject a Pending Booking
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Only Pending bookings can be rejected. A mandatory reason (max 100 chars) is stored on
              the booking record for the customer.
            </p>
          </div>

          {pendingBookings.length === 0 ? (
            <div className="rounded-lg bg-light-surface-container-low p-6 font-body text-body-md text-light-on-surface-variant">
              There are currently no Pending bookings to reject.
            </div>
          ) : (
            <form onSubmit={handleRejectSubmit} className="flex flex-col gap-4">
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Select Pending Booking
                </span>
                <select
                  value={rejectBookingId || pendingBookings[0]?.id || 0}
                  onChange={(e) => setRejectBookingId(Number(e.target.value))}
                  className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2.5 font-body text-body-md"
                >
                  {pendingBookings.map((b) => (
                    <option key={b.id} value={b.id}>
                      #{b.id} — {getCustomerName(b.customerId)} • {getVehicleLabel(b.vehicleId)} (
                      {getServicesLabel(b.serviceIds)})
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Reason for Rejection (max 100 chars)
                </span>
                <textarea
                  rows={3}
                  maxLength={100}
                  required
                  placeholder="e.g. Specialized Body Shop bay is booked this week; please reschedule."
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2 font-body text-body-md"
                />
                <span className="font-mono text-label-sm text-light-on-surface-variant self-end">
                  {rejectReason.length}/100
                </span>
              </label>

              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  className="rounded-full bg-light-error px-6 py-2.5 font-label text-label-lg text-white shadow-sm hover:opacity-90"
                >
                  Confirm Rejection
                </button>
                <button
                  type="button"
                  onClick={() => onSelectTab('pending')}
                  className="rounded-full bg-light-surface-container-high px-5 py-2.5 font-label text-label-md text-light-on-surface"
                >
                  Back to Pending
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* ---------------- TAB: ALL BOOKINGS ---------------- */}
      {activeTab === 'all-bookings' && (
        <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-headline text-title-lg text-light-on-surface">
                All Service Bookings ({bookings.length})
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Complete service register across all 10 lifecycle statuses
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {['ALL', ...ALL_STATUSES].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-md px-3 py-1.5 font-label text-label-sm transition-all ${
                    statusFilter === st
                      ? 'bg-light-primary text-light-on-primary shadow-sm'
                      : 'bg-light-surface-container-low text-light-on-surface-variant hover:bg-light-surface-container-high'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant/60 font-label text-label-sm uppercase text-light-on-surface-variant">
                  <th className="py-3 px-3">ID</th>
                  <th className="py-3 px-3">Customer</th>
                  <th className="py-3 px-3">Vehicle</th>
                  <th className="py-3 px-3">Services</th>
                  <th className="py-3 px-3">Mechanic</th>
                  <th className="py-3 px-3">Service Fee</th>
                  <th className="py-3 px-3">Booked</th>
                  <th className="py-3 px-3">Est. Delivery</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 text-right">View</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant/30 font-body text-body-sm">
                {bookings
                  .filter((b) => statusFilter === 'ALL' || b.status === statusFilter)
                  .map((b) => (
                    <tr key={b.id} className="hover:bg-light-surface-container-low/60">
                      <td className="py-3 px-3 font-mono font-bold text-light-primary">#{b.id}</td>
                      <td className="py-3 px-3">{getCustomerName(b.customerId)}</td>
                      <td className="py-3 px-3">{getVehicleLabel(b.vehicleId)}</td>
                      <td className="py-3 px-3 max-w-xs">{getServicesLabel(b.serviceIds)}</td>
                      <td className="py-3 px-3">{getMechanicName(b.mechanicId)}</td>
                      <td className="py-3 px-3 font-mono">{formatCurrency(b.serviceCharge)}</td>
                      <td className="py-3 px-3 font-mono text-label-sm">{b.bookingDate}</td>
                      <td className="py-3 px-3 font-mono text-label-sm">
                        {b.estDate}
                        {b.estRevisions > 0 && (
                          <span className="block text-[11px] text-warning">
                            Orig: {b.firstEstDate} (+{b.estRevisions} rev)
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <StatusBadge status={b.status} />
                      </td>
                      <td className="py-3 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => setDetailBookingId(b.id)}
                          className="rounded-full bg-light-surface-container-high px-3 py-1 font-label text-label-sm text-light-primary hover:bg-light-primary hover:text-white transition-all"
                        >
                          Details
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ---------------- TAB: VEHICLE INSPECTION ---------------- */}
      {activeTab === 'inspection' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-4">
            <div>
              <h2 className="font-headline text-title-lg text-light-on-surface">
                Record Vehicle Inspection
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Select an Approved booking, enter physical & diagnostic findings (max 100 chars),
                and move status to Inspection.
              </p>
            </div>

            {approvedBookings.length === 0 ? (
              <div className="rounded-lg bg-light-surface-container-low p-6 font-body text-body-md text-light-on-surface-variant">
                No Approved bookings are waiting for inspection. Approve a Pending booking first.
              </div>
            ) : (
              <form onSubmit={handleInspectionSubmit} className="flex flex-col gap-4">
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    Select Approved Booking
                  </span>
                  <select
                    value={inspectBookingId || approvedBookings[0]?.id || 0}
                    onChange={(e) => setInspectBookingId(Number(e.target.value))}
                    className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2.5 font-body text-body-md"
                  >
                    {approvedBookings.map((b) => (
                      <option key={b.id} value={b.id}>
                        #{b.id} — {getVehicleLabel(b.vehicleId)} • {getCustomerName(b.customerId)}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    Inspection Findings (max 100 chars)
                  </span>
                  <textarea
                    rows={3}
                    maxLength={100}
                    required
                    placeholder="e.g. Front brake pads at 20% thickness; engine oil dark; cabin filter clogged."
                    value={inspectNotes}
                    onChange={(e) => setInspectNotes(e.target.value)}
                    className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2 font-body text-body-md"
                  />
                  <span className="font-mono text-label-sm text-light-on-surface-variant self-end">
                    {inspectNotes.length}/100
                  </span>
                </label>

                <button
                  type="submit"
                  className="self-start rounded-full bg-light-primary px-6 py-2.5 font-label text-label-lg text-light-on-primary shadow-sm hover:bg-light-primary-container"
                >
                  Save Inspection & Advance Stage
                </button>
              </form>
            )}
          </div>

          <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-4">
            <h3 className="font-headline text-title-md text-light-on-surface">
              Recent Inspection Records
            </h3>
            <div className="flex flex-col gap-3">
              {bookings
                .filter((b) => b.inspection)
                .slice(0, 6)
                .map((b) => (
                  <div
                    key={b.id}
                    className="rounded-lg bg-light-surface-container-low p-3.5 border border-light-outline-variant/40"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-label-md font-bold text-light-primary">
                        Booking #{b.id} • {getVehicleLabel(b.vehicleId)}
                      </span>
                      <StatusBadge status={b.status} />
                    </div>
                    <p className="font-body text-body-sm text-light-on-surface mt-1.5">
                      “{b.inspection}”
                    </p>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* ---------------- TAB: ASSIGN MECHANIC ---------------- */}
      {activeTab === 'assign' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-4">
            <div>
              <h2 className="font-headline text-title-lg text-light-on-surface">
                Assign Mechanic to Inspected Vehicle
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Select a booking in Inspection status and dispatch it to an active workshop
                mechanic.
              </p>
            </div>

            {inspectionBookings.length === 0 ? (
              <div className="rounded-lg bg-light-surface-container-low p-6 font-body text-body-md text-light-on-surface-variant">
                No bookings are currently in Inspection status. Complete vehicle inspection first.
              </div>
            ) : (
              <form onSubmit={handleAssignMechanicSubmit} className="flex flex-col gap-4">
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    Select Inspected Booking
                  </span>
                  <select
                    value={assignBookingId || inspectionBookings[0]?.id || 0}
                    onChange={(e) => setAssignBookingId(Number(e.target.value))}
                    className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2.5 font-body text-body-md"
                  >
                    {inspectionBookings.map((b) => (
                      <option key={b.id} value={b.id}>
                        #{b.id} — {getVehicleLabel(b.vehicleId)} • Findings: {b.inspection}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    Select Active Mechanic
                  </span>
                  <select
                    value={selectedMechanicId || activeMechanics[0]?.id || 0}
                    onChange={(e) => setSelectedMechanicId(Number(e.target.value))}
                    className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2.5 font-body text-body-md"
                  >
                    {activeMechanics.map((m) => (
                      <option key={m.id} value={m.id}>
                        #{m.id} — {m.name} (@{m.loginId}) • Open jobs:{' '}
                        {getMechanicOpenJobCount(m.id)}
                      </option>
                    ))}
                  </select>
                </label>

                <button
                  type="submit"
                  className="self-start rounded-full bg-light-primary px-6 py-2.5 font-label text-label-lg text-light-on-primary shadow-sm hover:bg-light-primary-container"
                >
                  Assign Mechanic & Dispatch
                </button>
              </form>
            )}
          </div>

          {/* Active Mechanics Workload Table */}
          <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-4">
            <div>
              <h3 className="font-headline text-title-md text-light-on-surface">
                Active Mechanics & Current Open Workload
              </h3>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Real-time count of Assigned + In Progress jobs per mechanic
              </p>
            </div>

            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant/60 font-label text-label-sm uppercase text-light-on-surface-variant">
                  <th className="py-2.5 px-3">ID</th>
                  <th className="py-2.5 px-3">User ID</th>
                  <th className="py-2.5 px-3">Mechanic Name</th>
                  <th className="py-2.5 px-3">Open Jobs</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant/30 font-body text-body-sm">
                {activeMechanics.map((m) => (
                  <tr key={m.id}>
                    <td className="py-2.5 px-3 font-mono font-bold text-light-primary">#{m.id}</td>
                    <td className="py-2.5 px-3 font-mono">@{m.loginId}</td>
                    <td className="py-2.5 px-3 font-semibold text-light-on-surface">{m.name}</td>
                    <td className="py-2.5 px-3">
                      <span className="inline-flex items-center rounded-md bg-light-primary/10 px-2.5 py-0.5 font-mono text-label-sm font-bold text-light-primary">
                        {getMechanicOpenJobCount(m.id)} open
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ---------------- TAB: DELIVERY ESTIMATES ---------------- */}
      {activeTab === 'estimates' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-4">
            <div>
              <h2 className="font-headline text-title-lg text-light-on-surface">
                Revise Expected Delivery Date (Report Delay)
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Available for bookings in Approved through In Progress. Adds 1–30 working days
                (Sundays excluded) while preserving the original delivery estimate.
              </p>
            </div>

            {revisableBookings.length === 0 ? (
              <div className="rounded-lg bg-light-surface-container-low p-6 font-body text-body-md text-light-on-surface-variant">
                No active bookings eligible for delivery revision.
              </div>
            ) : (
              <form onSubmit={handleReviseEstimateSubmit} className="flex flex-col gap-4">
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    Select Active Booking
                  </span>
                  <select
                    value={reviseBookingId || revisableBookings[0]?.id || 0}
                    onChange={(e) => setReviseBookingId(Number(e.target.value))}
                    className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2.5 font-body text-body-md"
                  >
                    {revisableBookings.map((b) => (
                      <option key={b.id} value={b.id}>
                        #{b.id} [{b.status}] — {getVehicleLabel(b.vehicleId)} • Current Est:{' '}
                        {b.estDate} ({b.estDays}d)
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    Extra Working Days Needed (1 to 30, Sundays skipped)
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    required
                    value={extraDays}
                    onChange={(e) => setExtraDays(Number(e.target.value))}
                    className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2 font-mono text-body-md"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    Reason for Delay (shown to customer, max 100 chars)
                  </span>
                  <textarea
                    rows={3}
                    maxLength={100}
                    required
                    placeholder="e.g. Waiting for OEM caliper seal kit shipment from regional depot."
                    value={delayReason}
                    onChange={(e) => setDelayReason(e.target.value)}
                    className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2 font-body text-body-md"
                  />
                </label>

                <button
                  type="submit"
                  className="self-start rounded-full bg-light-primary px-6 py-2.5 font-label text-label-lg text-light-on-primary shadow-sm hover:bg-light-primary-container"
                >
                  Push Delivery Estimate
                </button>
              </form>
            )}
          </div>

          <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-4">
            <h3 className="font-headline text-title-md text-light-on-surface">
              Current Delivery Schedule & Revision History
            </h3>
            <div className="flex flex-col gap-3">
              {revisableBookings.map((b) => (
                <div
                  key={b.id}
                  className="rounded-lg bg-light-surface-container-low p-4 border border-light-outline-variant/40 flex flex-col gap-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-label-md font-bold text-light-primary">
                      Booking #{b.id} • {getVehicleLabel(b.vehicleId)}
                    </span>
                    <StatusBadge status={b.status} />
                  </div>
                  <div className="grid grid-cols-2 gap-2 font-mono text-label-sm mt-1">
                    <div>
                      <span className="text-light-on-surface-variant">Original Estimate: </span>
                      <span className="font-semibold text-light-on-surface">{b.firstEstDate}</span>
                    </div>
                    <div>
                      <span className="text-light-on-surface-variant">Current Estimate: </span>
                      <span className="font-bold text-light-primary">
                        {b.estDate} ({b.estDays} working days)
                      </span>
                    </div>
                  </div>
                  {b.estRevisions > 0 && (
                    <p className="font-body text-body-xs text-warning mt-1">
                      Revised {b.estRevisions} time(s) — Latest reason: “{b.estReason}”
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ---------------- TAB: SERVICE CATALOGUE ---------------- */}
      {activeTab === 'services' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Catalogue Table */}
          <div className="lg:col-span-2 rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-4">
            <div>
              <h2 className="font-headline text-title-lg text-light-on-surface">
                Service Catalogue ({services.length})
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Updating a service price or duration applies to future bookings; existing bookings
                preserve their captured price and working days.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-light-outline-variant/60 font-label text-label-sm uppercase text-light-on-surface-variant">
                    <th className="py-3 px-3">ID</th>
                    <th className="py-3 px-3">Service Name & Description</th>
                    <th className="py-3 px-3">Charge</th>
                    <th className="py-3 px-3">Est. Days</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant/30 font-body text-body-sm">
                  {services.map((s) => (
                    <tr key={s.id} className="hover:bg-light-surface-container-low/60">
                      <td className="py-3 px-3 font-mono font-bold text-light-primary">#{s.id}</td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-light-on-surface">{s.name}</div>
                        <div className="text-body-xs text-light-on-surface-variant">
                          {s.description}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono">{formatCurrency(s.charge)}</td>
                      <td className="py-3 px-3 font-mono">
                        {s.durationDays} {s.durationDays === 1 ? 'day' : 'days'}
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`inline-flex rounded-md px-2 py-0.5 font-label text-label-sm ${
                            s.active
                              ? 'bg-success-container text-on-success-container'
                              : 'bg-light-surface-container-high text-light-on-surface-variant'
                          }`}
                        >
                          {s.active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingService(s)}
                            className="rounded-full bg-light-surface-container-high px-3 py-1 font-label text-label-sm text-light-on-surface hover:bg-light-primary hover:text-white"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateService({ ...s, active: !s.active });
                              showBanner(
                                'success',
                                `Service "${s.name}" is now ${!s.active ? 'ACTIVE' : 'INACTIVE'}.`
                              );
                            }}
                            className="rounded-full bg-light-surface-container-high px-3 py-1 font-label text-label-sm text-light-on-surface-variant"
                          >
                            {s.active ? 'Deactivate' : 'Activate'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Add / Edit Service Form */}
          <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-4 self-start">
            {editingService ? (
              <>
                <h3 className="font-headline text-title-md text-light-on-surface">
                  Update Service #{editingService.id}
                </h3>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    onUpdateService(editingService);
                    showBanner('success', `Service #${editingService.id} updated.`);
                    setEditingService(null);
                  }}
                  className="flex flex-col gap-3.5"
                >
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      Service Name
                    </span>
                    <input
                      type="text"
                      required
                      maxLength={35}
                      value={editingService.name}
                      onChange={(e) =>
                        setEditingService({ ...editingService, name: e.target.value })
                      }
                      className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-sm"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      Description
                    </span>
                    <textarea
                      rows={2}
                      required
                      maxLength={90}
                      value={editingService.description}
                      onChange={(e) =>
                        setEditingService({ ...editingService, description: e.target.value })
                      }
                      className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-sm"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      Service Charge (Rs.)
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={500000}
                      step="0.01"
                      required
                      value={editingService.charge}
                      onChange={(e) =>
                        setEditingService({
                          ...editingService,
                          charge: Number(e.target.value),
                        })
                      }
                      className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-mono text-body-sm"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      Estimated Working Days (1–30)
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      required
                      value={editingService.durationDays}
                      onChange={(e) =>
                        setEditingService({
                          ...editingService,
                          durationDays: Number(e.target.value),
                        })
                      }
                      className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-mono text-body-sm"
                    />
                  </label>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="submit"
                      className="rounded-full bg-light-primary px-5 py-2 font-label text-label-md text-light-on-primary"
                    >
                      Save Changes
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingService(null)}
                      className="rounded-full bg-light-surface-container-high px-4 py-2 font-label text-label-md text-light-on-surface"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              </>
            ) : (
              <>
                <h3 className="font-headline text-title-md text-light-on-surface">
                  Add New Service to Catalogue
                </h3>
                <form onSubmit={handleAddServiceSubmit} className="flex flex-col gap-3.5">
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      Service Name
                    </span>
                    <input
                      type="text"
                      required
                      maxLength={35}
                      placeholder="e.g. Hybrid Battery Health Check"
                      value={srvName}
                      onChange={(e) => setSrvName(e.target.value)}
                      className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-sm"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      Description
                    </span>
                    <textarea
                      rows={2}
                      required
                      maxLength={90}
                      placeholder="Short summary of work included"
                      value={srvDesc}
                      onChange={(e) => setSrvDesc(e.target.value)}
                      className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-sm"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      Service Charge (Rs.)
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={500000}
                      step="0.01"
                      required
                      placeholder="1800"
                      value={srvCharge}
                      onChange={(e) => setSrvCharge(e.target.value)}
                      className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-mono text-body-sm"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      Estimated Working Days (1–30)
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      required
                      value={srvDays}
                      onChange={(e) => setSrvDays(e.target.value)}
                      className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-mono text-body-sm"
                    />
                  </label>
                  <button
                    type="submit"
                    className="self-start rounded-full bg-light-primary px-5 py-2 font-label text-label-md text-light-on-primary shadow-sm"
                  >
                    Add Service
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {/* ---------------- TAB: SPARE PARTS CATALOGUE ---------------- */}
      {activeTab === 'parts' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-4">
            <div>
              <h2 className="font-headline text-title-lg text-light-on-surface">
                Spare Parts Inventory Catalogue ({parts.length})
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Mechanics select active spare parts when recording workshop repairs. Unit prices are
                locked at time of entry on a job.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-light-outline-variant/60 font-label text-label-sm uppercase text-light-on-surface-variant">
                    <th className="py-3 px-3">Part ID</th>
                    <th className="py-3 px-3">Spare Part Name</th>
                    <th className="py-3 px-3">Unit Price</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant/30 font-body text-body-sm">
                  {parts.map((p) => (
                    <tr key={p.id} className="hover:bg-light-surface-container-low/60">
                      <td className="py-3 px-3 font-mono font-bold text-light-primary">#{p.id}</td>
                      <td className="py-3 px-3 font-semibold text-light-on-surface">{p.name}</td>
                      <td className="py-3 px-3 font-mono">{formatCurrency(p.unitPrice)}</td>
                      <td className="py-3 px-3">
                        <span
                          className={`inline-flex rounded-md px-2 py-0.5 font-label text-label-sm ${
                            p.active
                              ? 'bg-success-container text-on-success-container'
                              : 'bg-light-surface-container-high text-light-on-surface-variant'
                          }`}
                        >
                          {p.active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingPart(p)}
                            className="rounded-full bg-light-surface-container-high px-3 py-1 font-label text-label-sm text-light-on-surface hover:bg-light-primary hover:text-white"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onUpdatePart({ ...p, active: !p.active });
                              showBanner(
                                'success',
                                `Part "${p.name}" is now ${!p.active ? 'ACTIVE' : 'INACTIVE'}.`
                              );
                            }}
                            className="rounded-full bg-light-surface-container-high px-3 py-1 font-label text-label-sm text-light-on-surface-variant"
                          >
                            {p.active ? 'Deactivate' : 'Activate'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-4 self-start">
            {editingPart ? (
              <>
                <h3 className="font-headline text-title-md text-light-on-surface">
                  Update Spare Part #{editingPart.id}
                </h3>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    onUpdatePart(editingPart);
                    showBanner('success', `Part #${editingPart.id} updated.`);
                    setEditingPart(null);
                  }}
                  className="flex flex-col gap-3.5"
                >
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      Part Name
                    </span>
                    <input
                      type="text"
                      required
                      maxLength={35}
                      value={editingPart.name}
                      onChange={(e) => setEditingPart({ ...editingPart, name: e.target.value })}
                      className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-sm"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      Unit Price (Rs.)
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={500000}
                      step="0.01"
                      required
                      value={editingPart.unitPrice}
                      onChange={(e) =>
                        setEditingPart({ ...editingPart, unitPrice: Number(e.target.value) })
                      }
                      className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-mono text-body-sm"
                    />
                  </label>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="submit"
                      className="rounded-full bg-light-primary px-5 py-2 font-label text-label-md text-light-on-primary"
                    >
                      Save Part
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingPart(null)}
                      className="rounded-full bg-light-surface-container-high px-4 py-2 font-label text-label-md text-light-on-surface"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              </>
            ) : (
              <>
                <h3 className="font-headline text-title-md text-light-on-surface">
                  Add New Spare Part
                </h3>
                <form onSubmit={handleAddPartSubmit} className="flex flex-col gap-3.5">
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      Spare Part Name
                    </span>
                    <input
                      type="text"
                      required
                      maxLength={35}
                      placeholder="e.g. Iridium Spark Plug (Single)"
                      value={partName}
                      onChange={(e) => setPartName(e.target.value)}
                      className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-sm"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      Unit Price (Rs.)
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={500000}
                      step="0.01"
                      required
                      placeholder="650"
                      value={partPrice}
                      onChange={(e) => setPartPrice(e.target.value)}
                      className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-mono text-body-sm"
                    />
                  </label>
                  <button
                    type="submit"
                    className="self-start rounded-full bg-light-primary px-5 py-2 font-label text-label-md text-light-on-primary shadow-sm"
                  >
                    Add Spare Part
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {/* ---------------- TAB: CHANGE PASSWORD ---------------- */}
      {activeTab === 'password' && (
        <SharedChangePasswordView
          currentUser={currentUser}
          onUpdatePassword={onUpdatePassword}
        />
      )}

      {/* Booking Details Modal */}
      {detailBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant p-6 shadow-2xl flex flex-col gap-5">
            <div className="flex items-center justify-between border-b border-light-outline-variant/50 pb-4">
              <div>
                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-title-md font-bold text-light-primary">
                    Booking #{detailBooking.id}
                  </span>
                  <StatusBadge status={detailBooking.status} />
                </div>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                  Customer: {getCustomerName(detailBooking.customerId)} • Vehicle:{' '}
                  {getVehicleLabel(detailBooking.vehicleId)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailBookingId(null)}
                className="rounded-full p-2 hover:bg-light-surface-container-high"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 font-body text-body-sm">
              <div className="rounded-lg bg-light-surface-container-low p-3">
                <span className="font-label text-label-sm text-light-on-surface-variant block">
                  Selected Services ({detailBooking.serviceIds.length})
                </span>
                <span className="font-semibold text-light-on-surface">
                  {getServicesLabel(detailBooking.serviceIds)}
                </span>
                <span className="font-mono text-label-sm text-light-primary block mt-1">
                  {formatCurrency(detailBooking.serviceCharge)}
                </span>
              </div>
              <div className="rounded-lg bg-light-surface-container-low p-3">
                <span className="font-label text-label-sm text-light-on-surface-variant block">
                  Assigned Mechanic
                </span>
                <span className="font-semibold text-light-on-surface">
                  {getMechanicName(detailBooking.mechanicId)}
                </span>
                {detailBooking.inspection && (
                  <span className="text-body-xs text-light-on-surface-variant block mt-1">
                    Inspection: {detailBooking.inspection}
                  </span>
                )}
              </div>
              <div className="rounded-lg bg-light-surface-container-low p-3">
                <span className="font-label text-label-sm text-light-on-surface-variant block">
                  Delivery Schedule
                </span>
                <span className="font-mono font-bold text-light-on-surface">
                  Est: {detailBooking.estDate} ({detailBooking.estDays}d)
                </span>
                <span className="font-mono text-label-sm text-light-on-surface-variant block mt-1">
                  Original: {detailBooking.firstEstDate} • Revisions: {detailBooking.estRevisions}
                </span>
              </div>
            </div>

            <BookingTimeline
              booking={detailBooking}
              vehicles={vehicles}
              services={services}
              users={users}
              showDetailedLogs={true}
            />
          </div>
        </div>
      )}
    </div>
  );
};
