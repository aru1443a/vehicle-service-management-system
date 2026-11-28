import React from 'react';
import { formatCurrency, formatDateDmy, round2 } from '../domain/vsmRules';
import {
  Bill,
  Booking,
  PartUsage,
  ServiceItem,
  SparePart,
  User,
  Vehicle,
} from '../types';

interface InvoicePaperProps {
  bill: Bill;
  booking: Booking | undefined;
  customer: User | undefined;
  vehicle: Vehicle | undefined;
  services: ServiceItem[];
  parts: SparePart[];
  partUsage: PartUsage[];
  onPayClick?: () => void;
}

export const InvoicePaper: React.FC<InvoicePaperProps> = ({
  bill,
  booking,
  customer,
  vehicle,
  services,
  parts,
  partUsage,
  onPayClick,
}) => {
  const usedParts = partUsage.filter((u) => u.bookingId === bill.bookingId);

  const handleDownloadPdf = () => {
    window.print();
  };

  return (
    <section className="rounded-xl bg-light-surface-container-lowest/90 backdrop-blur-xl border border-light-outline-variant/60 p-6 lg:p-8 shadow-sm flex flex-col gap-6">
      {/* Invoice Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-light-outline-variant/50 pb-5">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-md bg-light-primary text-light-on-primary flex items-center justify-center shadow-sm">
            <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
              receipt_long
            </span>
          </div>
          <div>
            <p className="font-mono text-mono-md text-light-primary font-semibold">
              INVOICE #INV-2026-{String(bill.id).padStart(3, '0')}
            </p>
            <h2 className="font-headline text-headline-md text-light-on-surface">
              VehicleCare — Final Service Bill
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Issued on {formatDateDmy(bill.billDate)} ({bill.billDate}) · One Combined Bill per Booking
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:items-end gap-2">
          <span
            className={`inline-flex items-center rounded-full px-3.5 py-1 font-label text-label-md ${
              bill.paid
                ? 'bg-success-container text-on-success-container'
                : 'bg-light-error-container text-light-on-error-container'
            }`}
          >
            {bill.paid ? 'PAID IN FULL' : 'UNPAID — PAYMENT DUE'}
          </span>
          {bill.paid && (
            <p className="font-mono text-mono-sm text-light-on-surface-variant">
              Mode: {bill.payMode} · Ref: {bill.payRef} · Date: {bill.payDate}
            </p>
          )}
        </div>
      </div>

      {/* Customer, Vehicle & Booking Metadata Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 rounded-lg bg-light-surface-container-low/70 border border-light-outline-variant/40 p-4">
        <div>
          <p className="font-label text-label-sm text-light-on-surface-variant">CUSTOMER DETAILS</p>
          <p className="font-headline text-title-md text-light-on-surface mt-1">
            {customer?.name || `Customer #${booking?.customerId || '-'}`}
          </p>
          <p className="font-mono text-mono-sm text-light-on-surface-variant">
            ID: {customer?.loginId || booking?.customerId} · Tel: {customer?.phone || '-'}
          </p>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            {customer?.email || ''}
          </p>
        </div>

        <div>
          <p className="font-label text-label-sm text-light-on-surface-variant">VEHICLE DETAILS</p>
          <p className="font-headline text-title-md text-light-on-surface mt-1">
            {vehicle ? `${vehicle.make} ${vehicle.model}` : 'Registered Vehicle'}
          </p>
          <p className="font-mono text-mono-sm text-light-on-surface-variant">
            Reg. No: {vehicle?.regNo || '-'} · Type: {vehicle?.type || '-'}
          </p>
        </div>

        <div>
          <p className="font-label text-label-sm text-light-on-surface-variant">
            BOOKING &amp; DELIVERY
          </p>
          <p className="font-mono text-mono-md text-light-primary font-semibold mt-1">
            Booking #BK-{bill.bookingId}
          </p>
          <p className="font-mono text-mono-sm text-light-on-surface-variant">
            Booked: {booking?.bookingDate || '-'} · Est: {booking?.estDate || '-'}
          </p>
          <p className="font-mono text-mono-sm text-light-on-surface-variant">
            Completed: {booking?.completedDate || bill.billDate}
          </p>
        </div>
      </div>

      {/* 1. Service-Wise Charges Table */}
      <div className="flex flex-col gap-2">
        <h3 className="font-headline text-title-md text-light-on-surface">
          1. Booked Services ({booking?.serviceIds.length || 0} in this booking)
        </h3>
        <div className="overflow-x-auto rounded-lg border border-light-outline-variant/50">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low/80 border-b border-light-outline-variant/50">
              <tr>
                <th className="px-4 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                  Service ID
                </th>
                <th className="px-4 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                  Service Description
                </th>
                <th className="px-4 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                  Charge
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/30">
              {booking ? (
                booking.serviceIds.map((sid, idx) => {
                  const srv = services.find((s) => s.id === sid);
                  const charge = booking.serviceCharges[idx] ?? srv?.charge ?? 0;
                  return (
                    <tr key={`${sid}-${idx}`}>
                      <td className="px-4 py-2.5 font-mono text-mono-sm text-light-on-surface-variant">
                        SRV-{String(sid).padStart(2, '0')}
                      </td>
                      <td className="px-4 py-2.5 font-body text-body-md text-light-on-surface">
                        {srv?.name || `Service #${sid}`}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-mono-md text-light-on-surface tabular-nums text-right">
                        {formatCurrency(charge)}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={3} className="px-4 py-2.5 font-body text-body-sm">
                    Combined Service Package
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 2. Spare Parts Table */}
      <div className="flex flex-col gap-2">
        <h3 className="font-headline text-title-md text-light-on-surface">
          2. Spare Parts &amp; Consumables Used
        </h3>
        <div className="overflow-x-auto rounded-lg border border-light-outline-variant/50">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low/80 border-b border-light-outline-variant/50">
              <tr>
                <th className="px-4 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                  Part ID
                </th>
                <th className="px-4 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                  Part Name
                </th>
                <th className="px-4 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                  Qty
                </th>
                <th className="px-4 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                  Unit Price
                </th>
                <th className="px-4 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                  Line Total
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/30">
              {usedParts.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-3 font-body text-body-sm text-light-on-surface-variant"
                  >
                    No spare parts recorded for this job.
                  </td>
                </tr>
              ) : (
                usedParts.map((u) => {
                  const part = parts.find((p) => p.id === u.partId);
                  return (
                    <tr key={u.id}>
                      <td className="px-4 py-2.5 font-mono text-mono-sm text-light-on-surface-variant">
                        PRT-{String(u.partId).padStart(2, '0')}
                      </td>
                      <td className="px-4 py-2.5 font-body text-body-md text-light-on-surface">
                        {part?.name || `Part #${u.partId}`}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-mono-md text-light-on-surface tabular-nums text-right">
                        {u.qty}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-mono-md text-light-on-surface tabular-nums text-right">
                        {formatCurrency(u.unitPrice)}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-mono-md text-light-on-surface tabular-nums text-right">
                        {formatCurrency(round2(u.qty * u.unitPrice))}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. Final Totals Breakdown */}
      <div className="rounded-lg bg-light-surface-container-low/80 border border-light-outline-variant/50 p-5 flex flex-col gap-2.5">
        <div className="flex items-center justify-between text-body-md">
          <span className="text-light-on-surface-variant">Total Service Charges</span>
          <span className="font-mono text-mono-md text-light-on-surface tabular-nums">
            {formatCurrency(bill.serviceCharge)}
          </span>
        </div>
        <div className="flex items-center justify-between text-body-md">
          <span className="text-light-on-surface-variant">+ Workshop Labour Charges</span>
          <span className="font-mono text-mono-md text-light-on-surface tabular-nums">
            {formatCurrency(bill.labour)}
          </span>
        </div>
        <div className="flex items-center justify-between text-body-md">
          <span className="text-light-on-surface-variant">+ Spare Parts Charges</span>
          <span className="font-mono text-mono-md text-light-on-surface tabular-nums">
            {formatCurrency(bill.partsAmount)}
          </span>
        </div>
        <div className="border-t border-light-outline-variant/60 pt-3 mt-1 flex items-center justify-between">
          <span className="font-headline text-title-lg text-light-on-surface">
            FINAL PAYABLE TOTAL
          </span>
          <span className="font-headline text-headline-lg text-light-primary tabular-nums">
            {formatCurrency(bill.total)}
          </span>
        </div>
      </div>

      {/* Actions: Print, Download PDF, Pay Now */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-full bg-light-surface-container-low border border-light-outline-variant/60 px-4 py-2 font-label text-label-md text-light-on-surface hover:bg-light-surface-container transition-colors duration-state-change"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              print
            </span>
            Print Invoice
          </button>
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-2 rounded-full bg-light-surface-container-low border border-light-outline-variant/60 px-4 py-2 font-label text-label-md text-light-on-surface hover:bg-light-surface-container transition-colors duration-state-change"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              picture_as_pdf
            </span>
            Download PDF
          </button>
        </div>

        {!bill.paid && onPayClick && (
          <button
            type="button"
            onClick={onPayClick}
            className="inline-flex items-center gap-2 rounded-full bg-light-primary px-6 py-2.5 font-label text-label-lg text-light-on-primary shadow-sm hover:bg-light-primary-container transition-colors duration-state-change"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              payments
            </span>
            Pay {formatCurrency(bill.total)} (Simulated)
          </button>
        )}
      </div>
    </section>
  );
};
