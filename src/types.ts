export type Role = 'Customer' | 'Service Center' | 'Mechanic' | 'Admin';

export type VehicleType = 'Car' | 'Bike' | 'Scooter' | 'Other';

export type BookingStatus =
  | 'Pending'
  | 'Approved'
  | 'Inspection'
  | 'Assigned'
  | 'In Progress'
  | 'Completed'
  | 'Billed'
  | 'Closed'
  | 'Cancelled'
  | 'Rejected';

export type PaymentMode = 'UPI' | 'Card' | 'Net Banking' | 'Cash at counter';

export const WORKFLOW_STAGES: {
  step: string;
  label: Exclude<BookingStatus, 'Cancelled' | 'Rejected'>;
  icon: string;
}[] = [
  { step: '01', label: 'Pending', icon: 'hourglass_top' },
  { step: '02', label: 'Approved', icon: 'thumb_up' },
  { step: '03', label: 'Inspection', icon: 'search_check' },
  { step: '04', label: 'Assigned', icon: 'person_check' },
  { step: '05', label: 'In Progress', icon: 'engineering' },
  { step: '06', label: 'Completed', icon: 'task_alt' },
  { step: '07', label: 'Billed', icon: 'receipt_long' },
  { step: '08', label: 'Closed', icon: 'verified' },
];

export const ALL_STATUSES: BookingStatus[] = [
  'Pending',
  'Approved',
  'Inspection',
  'Assigned',
  'In Progress',
  'Completed',
  'Billed',
  'Closed',
  'Cancelled',
  'Rejected',
];

export const SECURITY_QUESTIONS: string[] = [
  "What is your pet's name?",
  "What is your mother's maiden name?",
  'What was the name of your first school?',
  "What is your favourite teacher's name?",
  'In which city were you born?',
];

export interface User {
  id: number;
  loginId: string;
  passEnc: string; // Encrypted hex string (matches pwhash.c)
  name: string;
  email: string;
  phone: string; // 10 digits
  role: Role;
  active: boolean;
  failedAttempts: number;
  locked: boolean;
  secQ: number; // 0 = not set yet (admin-created staff), 1..5 = index into SECURITY_QUESTIONS
  secAnsHash: string;
  recFails: number;
  recCodeHash?: string; // Admin only
  avatarUrl?: string;
  address?: string;
  preferredBranch?: string;
}

export interface Vehicle {
  id: number;
  ownerId: number;
  regNo: string; // e.g., KA25MC4812
  make: string;
  model: string;
  type: VehicleType;
  year?: number;
  odometerKm?: number;
  imageUrl?: string;
}

export interface ServiceItem {
  id: number;
  name: string;
  description: string;
  charge: number;
  durationDays: number; // 1..30 working days
  active: boolean;
  category?: string;
}

export interface SparePart {
  id: number;
  name: string;
  unitPrice: number;
  active: boolean;
}

export interface PartUsage {
  id: number;
  bookingId: number;
  partId: number;
  qty: number;
  unitPrice: number; // captured at time of use
}

export interface StageLogEntry {
  stage: BookingStatus;
  timestamp: string;
  note: string;
}

export interface Booking {
  id: number;
  customerId: number;
  vehicleId: number;
  serviceIds: number[]; // 1..5 services
  serviceCharges: number[]; // prices captured at booking time
  mechanicId: number; // 0 until assigned
  status: BookingStatus;
  bookingDate: string; // YYYY-MM-DD
  completedDate: string; // YYYY-MM-DD or ''
  serviceCharge: number; // sum of serviceCharges
  inspection: string;
  workSummary: string;
  labour: number;
  feedback: string; // one feedback per closed job
  feedbackRating?: number;
  estDays: number; // sum of service durations + delay revisions
  estDate: string; // YYYY-MM-DD current expected delivery
  firstEstDate: string; // YYYY-MM-DD original expected delivery
  estRevisions: number;
  estReason: string; // reason for latest delay revision
  reason: string; // reason for Rejected / Cancelled
  stageLogs: StageLogEntry[];
}

export interface Bill {
  id: number;
  bookingId: number;
  serviceCharge: number;
  labour: number;
  partsAmount: number;
  total: number;
  billDate: string; // YYYY-MM-DD
  paid: boolean;
  payMode?: PaymentMode;
  payDate?: string;
  payRef?: string; // e.g. TXN001042
}

export interface VsmDatabase {
  users: User[];
  vehicles: Vehicle[];
  services: ServiceItem[];
  parts: SparePart[];
  partUsage: PartUsage[];
  bookings: Booking[];
  bills: Bill[];
}

export type CustomerTab =
  | 'dashboard'
  | 'vehicles'
  | 'book'
  | 'bookings'
  | 'track'
  | 'history'
  | 'billing'
  | 'feedback'
  | 'profile'
  | 'password';

export type ServiceCenterTab =
  | 'dashboard'
  | 'pending'
  | 'all-bookings'
  | 'approve'
  | 'reject'
  | 'inspection'
  | 'assign'
  | 'estimates'
  | 'services'
  | 'parts'
  | 'password';

export type MechanicTab =
  | 'dashboard'
  | 'assigned'
  | 'job-details'
  | 'start-work'
  | 'record-work'
  | 'complete-job'
  | 'password';

export type AdminTab =
  | 'dashboard'
  | 'staff'
  | 'create-staff'
  | 'manage-accounts'
  | 'credentials'
  | 'reset-password'
  | 'unlock'
  | 'generate-bills'
  | 'close-jobs'
  | 'reports'
  | 'security'
  | 'reset-system';
