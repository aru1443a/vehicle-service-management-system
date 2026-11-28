import React from 'react';
import { BookingStatus, Role, VehicleType } from '../types';

export const StatusBadge: React.FC<{ status: BookingStatus }> = ({ status }) => {
  const styles: Record<BookingStatus, string> = {
    Pending: 'bg-warning-container text-on-warning-container',
    Approved: 'bg-info-container text-on-info-container',
    Inspection: 'bg-info-container text-on-info-container',
    Assigned: 'bg-info-container text-on-info-container',
    'In Progress': 'bg-info-container text-on-info-container',
    Completed: 'bg-success-container text-on-success-container',
    Billed: 'bg-success-container text-on-success-container',
    Closed: 'bg-light-surface-container text-light-on-surface-variant',
    Cancelled: 'bg-light-error-container text-light-on-error-container',
    Rejected: 'bg-light-error-container text-light-on-error-container',
  };

  return (
    <span
      role="status"
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-label text-label-sm whitespace-nowrap shrink-0 ${styles[status]}`}
    >
      {status}
    </span>
  );
};

export const VehicleTypeBadge: React.FC<{ type: VehicleType }> = ({ type }) => {
  const styles: Record<VehicleType, string> = {
    Car: 'bg-info-container text-on-info-container',
    Bike: 'bg-warning-container text-on-warning-container',
    Scooter: 'bg-success-container text-on-success-container',
    Other: 'bg-light-surface-container text-light-on-surface-variant',
  };

  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-label text-label-sm whitespace-nowrap shrink-0 ${styles[type]}`}
    >
      {type}
    </span>
  );
};

export const RoleBadge: React.FC<{ role: Role }> = ({ role }) => {
  const styles: Record<Role, string> = {
    Customer: 'bg-info-container text-on-info-container',
    'Service Center': 'bg-warning-container text-on-warning-container',
    Mechanic: 'bg-success-container text-on-success-container',
    Admin: 'bg-light-primary text-light-on-primary',
  };

  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-label text-label-sm whitespace-nowrap shrink-0 ${styles[role]}`}
    >
      {role}
    </span>
  );
};
