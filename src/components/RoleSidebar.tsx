import React, { useState } from 'react';
import {
  AdminTab,
  CustomerTab,
  MechanicTab,
  Role,
  ServiceCenterTab,
  User,
} from '../types';
import { SafeImage } from './SafeImage';

export type AnyRoleTab = CustomerTab | ServiceCenterTab | MechanicTab | AdminTab;

interface NavItemDef {
  id: AnyRoleTab;
  label: string;
  icon: string;
  badgeCount?: number;
  badgeVariant?: 'primary' | 'warning' | 'error';
}

interface RoleSidebarProps {
  currentUser: User;
  activeTab: AnyRoleTab;
  onSelectTab: (tab: AnyRoleTab) => void;
  onLogout: () => void;
  onQuickSwitchRole: (role: Role) => void;
  counts: {
    customerActiveBookings: number;
    customerUnpaidBills: number;
    scPendingApprovals: number;
    scInspectionQueue: number;
    scAssignQueue: number;
    mechAssigned: number;
    mechInProgress: number;
    adminReadyToBill: number;
    adminReadyToClose: number;
    adminLockedUsers: number;
  };
  cloudUserEmail?: string | null;
  onConnectCloud: () => void;
}

export const RoleSidebar: React.FC<RoleSidebarProps> = ({
  currentUser,
  activeTab,
  onSelectTab,
  onLogout,
  onQuickSwitchRole,
  counts,
  cloudUserEmail,
  onConnectCloud,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  const getNavItems = (role: Role): NavItemDef[] => {
    switch (role) {
      case 'Customer':
        return [
          { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
          { id: 'vehicles', label: 'My Vehicles', icon: 'garage' },
          { id: 'book', label: 'Book a Service', icon: 'add_circle' },
          {
            id: 'bookings',
            label: 'My Bookings',
            icon: 'event_note',
            badgeCount: counts.customerActiveBookings,
            badgeVariant: 'primary',
          },
          { id: 'track', label: 'Track Service', icon: 'timeline' },
          { id: 'history', label: 'Service History', icon: 'history' },
          {
            id: 'billing',
            label: 'Bills & Payments',
            icon: 'receipt_long',
            badgeCount: counts.customerUnpaidBills,
            badgeVariant: 'error',
          },
          { id: 'feedback', label: 'Feedback', icon: 'rate_review' },
          { id: 'profile', label: 'My Profile', icon: 'person' },
          { id: 'password', label: 'Change Password', icon: 'lock_reset' },
        ];
      case 'Service Center':
        return [
          { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
          {
            id: 'pending',
            label: 'Pending Bookings',
            icon: 'pending_actions',
            badgeCount: counts.scPendingApprovals,
            badgeVariant: 'warning',
          },
          { id: 'all-bookings', label: 'All Bookings', icon: 'list_alt' },
          { id: 'approve', label: 'Approve Bookings', icon: 'check_circle' },
          { id: 'reject', label: 'Reject Bookings', icon: 'cancel' },
          {
            id: 'inspection',
            label: 'Vehicle Inspection',
            icon: 'fact_check',
            badgeCount: counts.scInspectionQueue,
            badgeVariant: 'primary',
          },
          {
            id: 'assign',
            label: 'Assign Mechanic',
            icon: 'person_add',
            badgeCount: counts.scAssignQueue,
            badgeVariant: 'primary',
          },
          { id: 'estimates', label: 'Delivery Estimates', icon: 'event_upcoming' },
          { id: 'services', label: 'Service Catalogue', icon: 'handyman' },
          { id: 'parts', label: 'Spare Parts', icon: 'settings_suggest' },
          { id: 'password', label: 'Change Password', icon: 'lock_reset' },
        ];
      case 'Mechanic':
        return [
          { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
          {
            id: 'assigned',
            label: 'My Assigned Jobs',
            icon: 'assignment',
            badgeCount: counts.mechAssigned + counts.mechInProgress,
            badgeVariant: 'primary',
          },
          { id: 'job-details', label: 'Job Details', icon: 'description' },
          {
            id: 'start-work',
            label: 'Start Service Work',
            icon: 'play_circle',
            badgeCount: counts.mechAssigned,
            badgeVariant: 'warning',
          },
          {
            id: 'record-work',
            label: 'Record Work Details',
            icon: 'edit_note',
            badgeCount: counts.mechInProgress,
            badgeVariant: 'primary',
          },
          { id: 'complete-job', label: 'Complete Job', icon: 'task_alt' },
          { id: 'password', label: 'Change Password', icon: 'lock_reset' },
        ];
      case 'Admin':
        return [
          { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
          { id: 'staff', label: 'Staff Management', icon: 'badge' },
          { id: 'create-staff', label: 'Create Staff Account', icon: 'person_add' },
          { id: 'manage-accounts', label: 'Manage Accounts', icon: 'manage_accounts' },
          { id: 'credentials', label: 'User Credentials', icon: 'key' },
          { id: 'reset-password', label: 'Reset Password', icon: 'password' },
          {
            id: 'unlock',
            label: 'Unlock Accounts',
            icon: 'lock_open',
            badgeCount: counts.adminLockedUsers,
            badgeVariant: 'error',
          },
          {
            id: 'generate-bills',
            label: 'Generate Bills',
            icon: 'receipt_long',
            badgeCount: counts.adminReadyToBill,
            badgeVariant: 'warning',
          },
          {
            id: 'close-jobs',
            label: 'Close Jobs',
            icon: 'verified',
            badgeCount: counts.adminReadyToClose,
            badgeVariant: 'primary',
          },
          { id: 'reports', label: 'Reports', icon: 'monitoring' },
          { id: 'security', label: 'Account Security', icon: 'shield_lock' },
          { id: 'reset-system', label: 'Reset System', icon: 'restart_alt' },
        ];
    }
  };

  const navItems = getNavItems(currentUser.role);
  const portalSubtitle: Record<Role, string> = {
    Customer: 'Customer Portal',
    'Service Center': 'Service Center Desk',
    Mechanic: 'Workshop Bay Portal',
    Admin: 'Administration Console',
  };

  const handleNav = (id: AnyRoleTab) => {
    onSelectTab(id);
    setMobileOpen(false);
  };

  return (
    <aside className="w-full lg:w-64 shrink-0 lg:min-h-screen bg-light-surface-container-lowest/75 backdrop-blur-xl border-b lg:border-b-0 lg:border-r border-light-outline-variant/50 p-5 flex flex-col justify-between gap-5">
      <div className="flex flex-col gap-5">
        {/* Brand Header */}
        <div className="flex items-center justify-between gap-3 px-2">
          <button
            type="button"
            onClick={() => handleNav('dashboard')}
            className="flex items-center gap-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary rounded-md"
          >
            <div className="h-10 w-10 rounded-md bg-light-primary text-light-on-primary flex items-center justify-center shadow-sm shrink-0">
              <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
                directions_car
              </span>
            </div>
            <div>
              <p className="font-headline text-title-lg text-light-on-surface leading-tight whitespace-nowrap">
                VehicleCare
              </p>
              <p className="font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                {portalSubtitle[currentUser.role]}
              </p>
            </div>
          </button>

          <button
            type="button"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="lg:hidden h-10 w-10 rounded-full bg-light-surface-container-low text-light-on-surface flex items-center justify-center border border-light-outline-variant/50"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              {mobileOpen ? 'close' : 'menu'}
            </span>
          </button>
        </div>

        {/* Quick 4-Role Switcher for instant multi-role workflow testing */}
        <div
          className={`${
            mobileOpen ? 'flex' : 'hidden'
          } lg:flex flex-col gap-1.5 rounded-lg bg-light-surface-container-low/80 border border-light-outline-variant/50 p-2`}
        >
          <span className="font-label text-label-sm text-light-on-surface-variant px-1.5">
            Switch Role View
          </span>
          <div className="grid grid-cols-2 gap-1">
            {(['Customer', 'Service Center', 'Mechanic', 'Admin'] as Role[]).map((r) => {
              const activeRole = currentUser.role === r;
              return (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    onQuickSwitchRole(r);
                    setMobileOpen(false);
                  }}
                  className={`rounded-md px-2 py-1.5 font-label text-label-sm transition-colors duration-state-change truncate ${
                    activeRole
                      ? 'bg-light-primary text-light-on-primary shadow-sm'
                      : 'text-light-on-surface-variant hover:bg-light-surface-container hover:text-light-on-surface'
                  }`}
                >
                  {r === 'Service Center' ? 'Service Ctr' : r}
                </button>
              );
            })}
          </div>
        </div>

        {/* Navigation Links */}
        <nav
          aria-label={`${currentUser.role} navigation`}
          className={`${mobileOpen ? 'flex' : 'hidden'} lg:flex flex-col gap-1`}
        >
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            const showBadge = typeof item.badgeCount === 'number' && item.badgeCount > 0;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`w-full flex items-center justify-between rounded-full px-4 transition-colors duration-state-change text-left whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary ${
                  isActive
                    ? 'bg-light-primary text-light-on-primary py-2.5 shadow-sm'
                    : 'py-2 text-light-on-surface-variant hover:bg-light-surface-container-low/80 hover:text-light-on-surface'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <span className="material-symbols-outlined text-[18px] shrink-0" aria-hidden="true">
                    {item.icon}
                  </span>
                  <span className={isActive ? 'font-label text-label-lg' : 'font-body text-body-md'}>
                    {item.label}
                  </span>
                </span>

                {showBadge && (
                  <span
                    role="status"
                    className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 font-mono text-mono-sm tabular-nums ${
                      isActive
                        ? 'bg-light-on-primary text-light-primary'
                        : item.badgeVariant === 'error'
                        ? 'bg-light-error-container text-light-error'
                        : item.badgeVariant === 'warning'
                        ? 'bg-warning-container text-on-warning-container'
                        : 'bg-light-primary text-light-on-primary'
                    }`}
                  >
                    <span className="text-label-sm">{item.badgeCount}</span>
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* User Footer & Cloud Firestore Status */}
      <div
        className={`${
          mobileOpen ? 'flex' : 'hidden'
        } lg:flex pt-4 border-t border-light-outline-variant/50 flex-col gap-3`}
      >
        <div className="flex items-center gap-3 px-2">
          <SafeImage
            src={currentUser.avatarUrl || ''}
            alt={currentUser.name}
            fallbackIcon="person"
            className="h-9 w-9 rounded-full object-cover border border-light-outline-variant/60 shrink-0"
          />
          <div className="min-w-0">
            <p className="font-label text-label-lg text-light-on-surface truncate">
              {currentUser.name}
            </p>
            <p className="font-mono text-mono-sm text-light-on-surface-variant truncate">
              {currentUser.loginId}
            </p>
          </div>
        </div>

        {/* Firestore Cloud Backup / Sync button */}
        <button
          type="button"
          onClick={onConnectCloud}
          className="flex items-center justify-between gap-2 rounded-lg bg-light-surface-container-low/80 border border-light-outline-variant/50 px-3 py-2 text-left hover:bg-light-surface-container transition-colors duration-state-change"
        >
          <span className="flex items-center gap-2 min-w-0">
            <span
              className={`material-symbols-outlined text-[16px] ${
                cloudUserEmail ? 'text-success' : 'text-light-primary'
              }`}
              aria-hidden="true"
            >
              {cloudUserEmail ? 'cloud_done' : 'cloud_sync'}
            </span>
            <span className="font-label text-label-sm text-light-on-surface truncate">
              {cloudUserEmail ? `Firestore: ${cloudUserEmail}` : 'Connect Google Firestore'}
            </span>
          </span>
        </button>

        <button
          type="button"
          onClick={onLogout}
          className="flex items-center gap-3 rounded-full px-4 py-2 text-light-error hover:bg-light-error-container/50 transition-colors duration-state-change text-left whitespace-nowrap shrink-0"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            logout
          </span>
          <span className="font-label text-label-md">Logout</span>
        </button>
      </div>
    </aside>
  );
};
