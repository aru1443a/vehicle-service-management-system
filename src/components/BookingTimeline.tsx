import React from 'react';
import { dateDiffDays, formatCurrency } from '../domain/vsmRules';
import {
  Booking,
  ServiceItem,
  User,
  Vehicle,
  WORKFLOW_STAGES,
} from '../types';
import { StatusBadge } from './StatusBadge';

interface BookingTimelineProps {
  booking: Booking | undefined;
  vehicles: Vehicle[];
  services: ServiceItem[];
  users: User[];
  selectableBookings?: Booking[];
  onSelectBookingId?: (id: number) => void;
  showDetailedLogs?: boolean;
}

export const BookingTimeline: React.FC<BookingTimelineProps> = ({
  booking,
  vehicles,
  services,
  users,
  selectableBookings,
  onSelectBookingId,
  showDetailedLogs = false,
}) => {
  if (!booking) {
    return (
      <section className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-3">
        <h2 className="font-headline text-headline-md text-light-on-surface">
          Live Booking Tracking
        </h2>
        <p className="font-body text-body-md text-light-on-surface-variant">
          No active booking selected. Create or select a booking to view its 8-stage progress timeline.
        </p>
      </section>
    );
  }

  const vehicle = vehicles.find((v) => v.id === booking.vehicleId);
  const customer = users.find((u) => u.id === booking.customerId);
  const mechanic = users.find((u) => u.id === booking.mechanicId);

  const bookedServices = booking.serviceIds.map((sid, idx) => {
    const srv = services.find((s) => s.id === sid);
    return {
      id: sid,
      name: srv?.name || `Service #${sid}`,
      charge: booking.serviceCharges[idx] ?? srv?.charge ?? 0,
    };
  });

  const isSideExit = booking.status === 'Cancelled' || booking.status === 'Rejected';
  const currentIndex = isSideExit
    ? -1
    : WORKFLOW_STAGES.findIndex((s) => s.label === booking.status);

  const isRevised =
    booking.estRevisions > 0 &&
    Boolean(booking.firstEstDate) &&
    booking.firstEstDate !== booking.estDate;

  const lateDays =
    booking.completedDate && booking.estDate
      ? dateDiffDays(booking.estDate, booking.completedDate)
      : 0;

  return (
    <section
      id="track"
      className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-5"
    >
      {/* Switcher if multiple bookings */}
      {selectableBookings && selectableBookings.length > 1 && onSelectBookingId && (
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-light-outline-variant/40">
          <span className="font-label text-label-sm text-light-on-surface-variant">
            Select Booking to Track
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {selectableBookings.map((b) => {
              const veh = vehicles.find((v) => v.id === b.vehicleId);
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => onSelectBookingId(b.id)}
                  className={`rounded-full px-3 py-1 font-mono text-mono-sm transition-colors duration-state-change whitespace-nowrap shrink-0 ${
                    b.id === booking.id
                      ? 'bg-light-primary text-light-on-primary shadow-sm'
                      : 'bg-light-surface-container-low text-light-on-surface-variant hover:bg-light-surface-container'
                  }`}
                >
                  #BK-{b.id} · {veh ? veh.model : `Veh #${b.vehicleId}`} ({b.status})
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Header & Dates */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-mono text-mono-md text-light-primary font-semibold">
              #BK-{booking.id}
            </span>
            <StatusBadge status={booking.status} />
            {customer && (
              <span className="font-body text-body-sm text-light-on-surface-variant">
                Customer: <strong>{customer.name}</strong>
              </span>
            )}
          </div>
          <h2 className="font-headline text-headline-md text-light-on-surface">
            {vehicle ? `${vehicle.make} ${vehicle.model}` : `Vehicle #${booking.vehicleId}`} •{' '}
            <span className="font-mono text-title-md text-light-on-surface-variant">
              {vehicle?.regNo || '-'}
            </span>
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            {bookedServices.length} Selected{' '}
            {bookedServices.length === 1 ? 'Service' : 'Services'}:{' '}
            {bookedServices.map((s) => s.name).join(', ')} ({formatCurrency(booking.serviceCharge)})
          </p>
        </div>

        {/* Date Strip */}
        <div className="flex flex-wrap items-center gap-4 rounded-lg bg-light-surface-container-low/80 border border-light-outline-variant/50 px-4 py-3 shrink-0">
          <div>
            <p className="font-label text-label-sm text-light-on-surface-variant">Booking Date</p>
            <p className="font-mono text-mono-md text-light-on-surface tabular-nums">
              {booking.bookingDate}
            </p>
          </div>
          <div className="h-7 w-px bg-light-outline-variant/60" />
          <div>
            <p className="font-label text-label-sm text-light-on-surface-variant">Original Est.</p>
            <p
              className={`font-mono text-mono-md tabular-nums ${
                isRevised
                  ? 'text-light-on-surface-variant line-through'
                  : 'text-light-on-surface font-semibold'
              }`}
            >
              {booking.firstEstDate || booking.estDate || '-'}
            </p>
          </div>
          <div className="h-7 w-px bg-light-outline-variant/60" />
          <div>
            <p
              className={`font-label text-label-sm ${
                isRevised ? 'text-on-warning-container' : 'text-light-on-surface-variant'
              }`}
            >
              {isRevised
                ? `Revised Est. (${booking.estDays}d)`
                : `Est. Delivery (${booking.estDays}d)`}
            </p>
            <p className="font-mono text-mono-md text-light-on-surface font-semibold tabular-nums">
              {booking.estDate || '-'}
            </p>
          </div>
          {booking.completedDate && (
            <>
              <div className="h-7 w-px bg-light-outline-variant/60" />
              <div>
                <p className="font-label text-label-sm text-success">Actual Completion</p>
                <p className="font-mono text-mono-md text-success font-semibold tabular-nums">
                  {booking.completedDate}
                </p>
              </div>
            </>
          )}
        </div>
      </div>

      {/* 8-Step Visual Timeline or Side-Exit Banner */}
      {isSideExit ? (
        <div className="rounded-md bg-light-error-container/70 border border-light-error/30 px-4 py-3 text-light-on-error-container flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              cancel
            </span>
            <span className="font-body text-body-md">
              <strong>Booking {booking.status}:</strong>{' '}
              {booking.reason || `Marked as ${booking.status} prior to inspection.`}
            </span>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 pt-2">
          {WORKFLOW_STAGES.map((stage, idx) => {
            const isCompleted = idx < currentIndex || (booking.status === 'Closed' && idx === 7);
            const isCurrent = idx === currentIndex && booking.status !== 'Closed';

            if (isCompleted) {
              return (
                <div
                  key={stage.step}
                  className="flex flex-col gap-1.5 rounded-md bg-success-container/60 border border-success/20 p-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span
                      className="material-symbols-outlined text-[16px] text-success"
                      style={{ fontVariationSettings: "'FILL' 1" }}
                      aria-hidden="true"
                    >
                      check_circle
                    </span>
                    <span className="font-mono text-mono-sm text-on-success-container">
                      {stage.step}
                    </span>
                  </div>
                  <span className="font-label text-label-sm text-on-success-container truncate">
                    {stage.label}
                  </span>
                </div>
              );
            }

            if (isCurrent) {
              return (
                <div
                  key={stage.step}
                  className="flex flex-col gap-1.5 rounded-md bg-info-container border-2 border-light-primary p-2.5 shadow-sm"
                >
                  <div className="flex items-center justify-between">
                    <span
                      className="material-symbols-outlined text-[16px] text-light-primary"
                      aria-hidden="true"
                    >
                      {stage.icon}
                    </span>
                    <span className="font-mono text-mono-sm text-light-primary">{stage.step}</span>
                  </div>
                  <span className="font-label text-label-sm text-light-primary truncate">
                    {stage.label}
                  </span>
                </div>
              );
            }

            return (
              <div
                key={stage.step}
                className="flex flex-col gap-1.5 rounded-md bg-light-surface-container-low/70 border border-light-outline-variant/40 p-2.5 opacity-65"
              >
                <div className="flex items-center justify-between">
                  <span
                    className="material-symbols-outlined text-[16px] text-light-on-surface-variant"
                    aria-hidden="true"
                  >
                    radio_button_unchecked
                  </span>
                  <span className="font-mono text-mono-sm text-light-on-surface-variant">
                    {stage.step}
                  </span>
                </div>
                <span className="font-label text-label-sm text-light-on-surface-variant truncate">
                  {stage.label}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* Delay Reason & Mechanic Bar */}
      {(booking.estReason || mechanic || booking.completedDate) && !isSideExit && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-md bg-warning-container/70 border border-warning/20 px-4 py-2.5">
          <div className="flex items-center gap-2 text-on-warning-container">
            <span className="material-symbols-outlined text-[18px] shrink-0" aria-hidden="true">
              schedule
            </span>
            <span className="font-body text-body-sm">
              {booking.estReason ? (
                <>
                  <strong>Revision Reason ({booking.estRevisions}x):</strong> {booking.estReason}
                </>
              ) : booking.completedDate ? (
                <>
                  <strong>Completion Note:</strong> Completed on {booking.completedDate}{' '}
                  {lateDays > 0
                    ? `(${lateDays} day(s) after estimate)`
                    : '(on or before expected estimate)'}
                </>
              ) : (
                <>
                  <strong>Estimate Policy:</strong> Expected delivery is an ESTIMATE based on{' '}
                  {booking.estDays} working day(s) excluding Sundays.
                </>
              )}
            </span>
          </div>
          <span className="font-label text-label-sm text-on-warning-container whitespace-nowrap shrink-0">
            Mechanic: {mechanic ? mechanic.name : 'Unassigned'}
          </span>
        </div>
      )}

      {/* Detailed Inspection, Work Summary & Checkpoint Log */}
      {showDetailedLogs && (
        <div className="pt-3 border-t border-light-outline-variant/40 grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-lg bg-light-surface-container-low/60 border border-light-outline-variant/40 p-4 flex flex-col gap-2">
            <h3 className="font-headline text-title-md text-light-on-surface">
              Technical Findings &amp; Work Report
            </h3>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              <strong>Inspection Notes:</strong> {booking.inspection || 'Not recorded yet'}
            </p>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              <strong>Mechanic Work Summary:</strong> {booking.workSummary || 'Not recorded yet'}
            </p>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              <strong>Labour Charges:</strong>{' '}
              <span className="font-mono">{formatCurrency(booking.labour)}</span>
            </p>
            {booking.feedback && (
              <p className="font-body text-body-sm text-on-success-container">
                <strong>Customer Feedback:</strong> “{booking.feedback}”
              </p>
            )}
          </div>

          <div className="rounded-lg bg-light-surface-container-low/60 border border-light-outline-variant/40 p-4 flex flex-col gap-2">
            <h3 className="font-headline text-title-md text-light-on-surface">
              Stage Audit Trail
            </h3>
            <div className="flex flex-col divide-y divide-light-outline-variant/40">
              {[...booking.stageLogs].reverse().map((log, i) => (
                <div
                  key={`${log.stage}-${i}`}
                  className="py-1.5 flex items-center justify-between gap-2 text-body-sm"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-label text-label-sm text-light-primary w-24 shrink-0">
                      {log.stage}
                    </span>
                    <span className="text-light-on-surface truncate">{log.note}</span>
                  </div>
                  <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums shrink-0">
                    {log.timestamp}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
