import React, { useMemo, useState } from 'react';
import { IMG_CIVIC, IMG_CRETA, IMG_NINJA } from '../data/seedData';
import {
  MAX_BOOKING_SERVICES,
  calculateMultiServiceEstimate,
  canCustomerCancel,
  findOpenDuplicateBooking,
  formatCurrency,
  isStatusOpen,
  isStatusWorkDone,
  normalizeRegNo,
  todayIso,
  validateEmail,
  validatePaymentDetails,
  validatePhone,
  validateRegNo,
} from '../domain/vsmRules';
import {
  Bill,
  Booking,
  CustomerTab,
  PartUsage,
  PaymentMode,
  ServiceItem,
  SparePart,
  User,
  Vehicle,
  VehicleType,
} from '../types';
import { SharedChangePasswordView } from './AuthViews';
import { BookingTimeline } from './BookingTimeline';
import { InvoicePaper } from './InvoicePaper';
import { SafeImage } from './SafeImage';
import { StatusBadge, VehicleTypeBadge } from './StatusBadge';

interface CustomerPortalProps {
  currentUser: User;
  activeTab: CustomerTab;
  onSelectTab: (tab: CustomerTab) => void;
  vehicles: Vehicle[];
  services: ServiceItem[];
  parts: SparePart[];
  partUsage: PartUsage[];
  bookings: Booking[];
  bills: Bill[];
  users: User[];
  onAddVehicle: (v: Omit<Vehicle, 'id'>) => void;
  onUpdateVehicle: (v: Vehicle) => void;
  onCreateBooking: (b: Omit<Booking, 'id'>) => number;
  onCancelBooking: (bookingId: number) => void;
  onPayBill: (billId: number, mode: PaymentMode) => void;
  onGiveFeedback: (bookingId: number, feedback: string, rating: number) => void;
  onUpdateProfile: (u: User) => void;
  onUpdatePassword: (newEnc: string) => void;
}

export const CustomerPortal: React.FC<CustomerPortalProps> = ({
  currentUser,
  activeTab,
  onSelectTab,
  vehicles,
  services,
  parts,
  partUsage,
  bookings,
  bills,
  users,
  onAddVehicle,
  onUpdateVehicle,
  onCreateBooking,
  onCancelBooking,
  onPayBill,
  onGiveFeedback,
  onUpdateProfile,
  onUpdatePassword,
}) => {
  // Strictly isolate records to the authenticated customer
  const myVehicles = useMemo(
    () => vehicles.filter((v) => v.ownerId === currentUser.id),
    [vehicles, currentUser.id]
  );
  const myBookings = useMemo(
    () => bookings.filter((b) => b.customerId === currentUser.id),
    [bookings, currentUser.id]
  );
  const myBills = useMemo(
    () =>
      bills.filter((bl) =>
        myBookings.some((b) => b.id === bl.bookingId)
      ),
    [bills, myBookings]
  );

  const [trackedBookingId, setTrackedBookingId] = useState<number>(
    myBookings.find((b) => isStatusOpen(b.status))?.id || myBookings[0]?.id || 0
  );
  const [preselectedVehicleId, setPreselectedVehicleId] = useState<number>(
    myVehicles[0]?.id || 0
  );
  const [selectedBillId, setSelectedBillId] = useState<number>(
    myBills.find((b) => !b.paid)?.id || myBills[0]?.id || 0
  );

  // Vehicle form state
  const [showVehForm, setShowVehForm] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<Vehicle | null>(null);
  const [vRegNo, setVRegNo] = useState('');
  const [vMake, setVMake] = useState('');
  const [vModel, setVModel] = useState('');
  const [vType, setVType] = useState<VehicleType>('Car');
  const [vYear, setVYear] = useState(2024);
  const [vError, setVError] = useState('');

  // Multi-Service Booking Wizard state
  const [bookVehicleId, setBookVehicleId] = useState<number>(myVehicles[0]?.id || 0);
  const [desiredServiceCount, setDesiredServiceCount] = useState<number>(2);
  const [selectedServiceIds, setSelectedServiceIds] = useState<number[]>([1, 3]);
  const [bookDate, setBookDate] = useState<string>(todayIso());
  const [bookError, setBookError] = useState<string>('');
  const [confirmedBooking, setConfirmedBooking] = useState<Booking | null>(null);

  // Simulated Payment Modal state
  const [payingBill, setPayingBill] = useState<Bill | null>(null);
  const [payMode, setPayMode] = useState<PaymentMode>('UPI');
  const [payDetail, setPayDetail] = useState('arjun@okicici');
  const [payError, setPayError] = useState('');

  // Feedback state
  const closedWithoutFeedback = myBookings.filter(
    (b) => b.status === 'Closed' && !b.feedback
  );
  const [fbBookingId, setFbBookingId] = useState<number>(
    closedWithoutFeedback[0]?.id || 0
  );
  const [fbText, setFbText] = useState('');
  const [fbRating, setFbRating] = useState(5);
  const [fbError, setFbError] = useState('');

  // Profile state
  const [profName, setProfName] = useState(currentUser.name);
  const [profEmail, setProfEmail] = useState(currentUser.email);
  const [profPhone, setProfPhone] = useState(currentUser.phone);
  const [profMsg, setProfMsg] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const activeServices = useMemo(() => services.filter((s) => s.active), [services]);
  const maxAllowedServices = Math.min(MAX_BOOKING_SERVICES, activeServices.length || 1);

  const activeBookings = myBookings.filter(
    (b) => isStatusOpen(b.status) && b.status !== 'Billed'
  );
  const completedBookings = myBookings.filter((b) => isStatusWorkDone(b.status));
  const unpaidBills = myBills.filter((bl) => !bl.paid);
  const pendingPaymentTotal = unpaidBills.reduce((sum, bl) => sum + bl.total, 0);

  const trackedBooking =
    myBookings.find((b) => b.id === trackedBookingId) ||
    activeBookings[0] ||
    myBookings[0];

  /* ---------------- Handlers ---------------- */

  const openAddVehicle = () => {
    setEditingVehicle(null);
    setVRegNo('');
    setVMake('');
    setVModel('');
    setVType('Car');
    setVYear(2024);
    setVError('');
    setShowVehForm(true);
  };

  const openEditVehicle = (v: Vehicle) => {
    setEditingVehicle(v);
    setVRegNo(v.regNo);
    setVMake(v.make);
    setVModel(v.model);
    setVType(v.type);
    setVYear(v.year || 2023);
    setVError('');
    setShowVehForm(true);
  };

  const handleVehicleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setVError('');
    const regErr = validateRegNo(vRegNo);
    if (regErr) {
      setVError(regErr);
      return;
    }
    const cleanReg = normalizeRegNo(vRegNo);
    const duplicate = vehicles.some(
      (v) => v.regNo === cleanReg && v.id !== editingVehicle?.id
    );
    if (duplicate) {
      setVError('This registration number is already registered in the system.');
      return;
    }
    if (!vMake.trim() || !vModel.trim()) {
      setVError('Make and Model are required.');
      return;
    }

    const defaultImg =
      vType === 'Bike' || vType === 'Scooter'
        ? IMG_NINJA
        : cleanReg.includes('UV')
        ? IMG_CRETA
        : IMG_CIVIC;

    if (editingVehicle) {
      onUpdateVehicle({
        ...editingVehicle,
        regNo: cleanReg,
        make: vMake.trim(),
        model: vModel.trim(),
        type: vType,
        year: vYear,
      });
    } else {
      onAddVehicle({
        ownerId: currentUser.id,
        regNo: cleanReg,
        make: vMake.trim(),
        model: vModel.trim(),
        type: vType,
        year: vYear,
        imageUrl: defaultImg,
      });
    }
    setShowVehForm(false);
  };

  const toggleServiceSelection = (serviceId: number) => {
    setBookError('');
    setSelectedServiceIds((prev) => {
      if (prev.includes(serviceId)) {
        return prev.filter((id) => id !== serviceId);
      }
      if (prev.length >= desiredServiceCount) {
        setBookError(
          `You chose ${desiredServiceCount} service(s) in Step 2. Increase the service count (up to ${maxAllowedServices}) or deselect another card first.`
        );
        return prev;
      }
      return [...prev, serviceId];
    });
  };

  const chosenServiceObjects = useMemo(
    () =>
      selectedServiceIds
        .map((id) => activeServices.find((s) => s.id === id))
        .filter((s): s is ServiceItem => Boolean(s)),
    [selectedServiceIds, activeServices]
  );

  const estimateCalc = useMemo(
    () => calculateMultiServiceEstimate(chosenServiceObjects, bookDate),
    [chosenServiceObjects, bookDate]
  );

  const handleConfirmMultiServiceBooking = (e: React.FormEvent) => {
    e.preventDefault();
    setBookError('');
    const targetVehId = bookVehicleId || preselectedVehicleId || myVehicles[0]?.id;
    const veh = myVehicles.find((v) => v.id === targetVehId);
    if (!veh) {
      setBookError('Add a vehicle first under My Vehicles.');
      return;
    }
    if (chosenServiceObjects.length !== desiredServiceCount) {
      setBookError(
        `Please select exactly ${desiredServiceCount} service(s) as specified in Step 2 (currently ${chosenServiceObjects.length} selected).`
      );
      return;
    }

    const dup = findOpenDuplicateBooking(
      bookings,
      currentUser.id,
      veh.id,
      chosenServiceObjects.map((s) => s.id)
    );
    if (dup) {
      setBookError(
        `You already have an open booking (#BK-${dup.id}) for ${veh.regNo} with these exact services.`
      );
      return;
    }

    const payload: Omit<Booking, 'id'> = {
      customerId: currentUser.id,
      vehicleId: veh.id,
      serviceIds: chosenServiceObjects.map((s) => s.id),
      serviceCharges: chosenServiceObjects.map((s) => s.charge),
      mechanicId: 0,
      status: 'Pending',
      bookingDate: bookDate,
      completedDate: '',
      serviceCharge: estimateCalc.totalCharge,
      inspection: '',
      workSummary: '',
      labour: 0,
      feedback: '',
      estDays: estimateCalc.totalWorkingDays,
      estDate: estimateCalc.estDeliveryDate,
      firstEstDate: estimateCalc.estDeliveryDate,
      estRevisions: 0,
      estReason: '',
      reason: '',
      stageLogs: [
        {
          stage: 'Pending',
          timestamp: `${bookDate} Submitted`,
          note: `Booked ${chosenServiceObjects.length} service(s) via Customer Portal.`,
        },
      ],
    };

    const newId = onCreateBooking(payload);
    setConfirmedBooking({ ...payload, id: newId });
    setTrackedBookingId(newId);
  };

  const handleSimulatedPaySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingBill) return;
    setPayError('');
    if (payMode === 'UPI' || payMode === 'Card') {
      const err = validatePaymentDetails(payMode, payDetail);
      if (err) {
        setPayError(err);
        return;
      }
    }
    onPayBill(payingBill.id, payMode);
    setSelectedBillId(payingBill.id);
    setPayingBill(null);
    setPayDetail('');
  };

  /* ---------------- Render Views ---------------- */

  if (activeTab === 'password') {
    return (
      <SharedChangePasswordView
        currentUser={currentUser}
        onUpdatePassword={onUpdatePassword}
      />
    );
  }

  if (activeTab === 'vehicles') {
    return (
      <div className="flex flex-col gap-6">
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 px-6 py-4 shadow-sm">
          <div>
            <h1 className="font-headline text-headline-lg text-light-on-surface">
              My Registered Vehicles
            </h1>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Add or update your cars, bikes, scooters, and other vehicles.
            </p>
          </div>
          <button
            type="button"
            onClick={openAddVehicle}
            className="inline-flex items-center gap-2 rounded-full bg-light-primary px-5 py-2.5 font-label text-label-lg text-light-on-primary shadow-sm hover:bg-light-primary-container"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              add
            </span>
            Add Vehicle
          </button>
        </header>

        {showVehForm && (
          <form
            onSubmit={handleVehicleSubmit}
            className="rounded-xl bg-light-surface-container-lowest/85 backdrop-blur-xl border border-light-outline-variant/60 p-6 shadow-sm flex flex-col gap-4"
          >
            <h2 className="font-headline text-headline-md text-light-on-surface">
              {editingVehicle ? `Update Vehicle #${editingVehicle.id}` : 'Add New Vehicle'}
            </h2>
            {vError && (
              <div className="rounded-md bg-light-error-container px-4 py-2.5 text-light-on-error-container font-body text-body-sm">
                {vError}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Registration No. (6–12 chars)
                </span>
                <input
                  type="text"
                  required
                  value={vRegNo}
                  onChange={(e) => setVRegNo(e.target.value)}
                  placeholder="KA25AB1234"
                  className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-mono text-mono-md uppercase"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Brand / Make
                </span>
                <input
                  type="text"
                  required
                  value={vMake}
                  onChange={(e) => setVMake(e.target.value)}
                  placeholder="e.g. Honda"
                  className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-md"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Model
                </span>
                <input
                  type="text"
                  required
                  value={vModel}
                  onChange={(e) => setVModel(e.target.value)}
                  placeholder="e.g. City ZX"
                  className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-md"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Vehicle Type
                </span>
                <select
                  value={vType}
                  onChange={(e) => setVType(e.target.value as VehicleType)}
                  className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-md"
                >
                  <option value="Car">Car</option>
                  <option value="Bike">Bike</option>
                  <option value="Scooter">Scooter</option>
                  <option value="Other">Other</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Mfg. Year
                </span>
                <input
                  type="number"
                  min={1995}
                  max={2027}
                  value={vYear}
                  onChange={(e) => setVYear(Number(e.target.value))}
                  className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-mono text-mono-md"
                />
              </label>
            </div>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowVehForm(false)}
                className="rounded-full px-4 py-2 font-label text-label-md text-light-on-surface-variant"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-full bg-light-primary px-5 py-2 font-label text-label-lg text-light-on-primary"
              >
                {editingVehicle ? 'Save Changes' : 'Save Vehicle'}
              </button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {myVehicles.map((v) => (
            <article
              key={v.id}
              className="rounded-lg bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-4 shadow-sm flex flex-col justify-between gap-4"
            >
              <div className="flex flex-col gap-3">
                <SafeImage
                  src={v.imageUrl || IMG_CIVIC}
                  alt={`${v.make} ${v.model}`}
                  fallbackIcon={v.type === 'Bike' || v.type === 'Scooter' ? 'two_wheeler' : 'directions_car'}
                  className="w-full h-36 object-cover rounded-md"
                />
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-headline text-title-lg text-light-on-surface">
                      {v.make} {v.model}
                    </h3>
                    <p className="font-mono text-mono-md text-light-on-surface-variant">
                      {v.regNo} · ID #{v.id}
                    </p>
                  </div>
                  <VehicleTypeBadge type={v.type} />
                </div>
              </div>
              <footer className="flex items-center justify-between pt-3 border-t border-light-outline-variant/40">
                <button
                  type="button"
                  onClick={() => openEditVehicle(v)}
                  className="font-label text-label-md text-light-primary hover:underline"
                >
                  Update Vehicle
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBookVehicleId(v.id);
                    setPreselectedVehicleId(v.id);
                    onSelectTab('book');
                  }}
                  className="rounded-full bg-light-primary px-3.5 py-1.5 font-label text-label-md text-light-on-primary hover:bg-light-primary-container"
                >
                  Book Service
                </button>
              </footer>
            </article>
          ))}
        </div>
      </div>
    );
  }

  if (activeTab === 'book') {
    const activeVehId = bookVehicleId || preselectedVehicleId || myVehicles[0]?.id;
    const selectedVehicle = myVehicles.find((v) => v.id === activeVehId);

    return (
      <div className="flex flex-col gap-6">
        <header className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 px-6 py-4 shadow-sm">
          <h1 className="font-headline text-headline-lg text-light-on-surface">
            Multi-Service Booking (1–5 Services in One Booking)
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Select your vehicle, choose how many services to bundle (1–5), and review your combined
            working-day delivery estimate (Sundays excluded).
          </p>
        </header>

        {confirmedBooking ? (
          <section className="rounded-xl bg-success-container/80 border border-success/40 p-6 shadow-sm flex flex-col gap-4">
            <div className="flex items-center gap-3 text-success">
              <span className="material-symbols-outlined text-[28px]" aria-hidden="true">
                verified
              </span>
              <div>
                <h2 className="font-headline text-headline-md text-on-success-container">
                  Booking Confirmed — #BK-{confirmedBooking.id}
                </h2>
                <p className="font-body text-body-sm text-on-success-container">
                  Your multi-service request has been submitted with status{' '}
                  <strong>Pending</strong>. You will receive ONE combined bill upon completion.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-lg bg-white/80 p-4 border border-success/30 text-light-on-surface">
              <div>
                <p className="font-label text-label-sm text-light-on-surface-variant">Vehicle</p>
                <p className="font-headline text-title-md">
                  {selectedVehicle?.make} {selectedVehicle?.model} ({selectedVehicle?.regNo})
                </p>
              </div>
              <div>
                <p className="font-label text-label-sm text-light-on-surface-variant">
                  Selected Services ({confirmedBooking.serviceIds.length})
                </p>
                <p className="font-mono text-mono-md font-semibold">
                  {formatCurrency(confirmedBooking.serviceCharge)}
                </p>
              </div>
              <div>
                <p className="font-label text-label-sm text-light-on-surface-variant">
                  Estimated Delivery ({confirmedBooking.estDays} Working Days)
                </p>
                <p className="font-mono text-mono-md text-light-primary font-semibold">
                  {confirmedBooking.estDate} (Excl. Sundays)
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setConfirmedBooking(null);
                  onSelectTab('track');
                }}
                className="rounded-full bg-light-primary px-5 py-2.5 font-label text-label-lg text-light-on-primary"
              >
                Track Booking #BK-{confirmedBooking.id}
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmedBooking(null);
                  onSelectTab('dashboard');
                }}
                className="rounded-full bg-white px-5 py-2.5 font-label text-label-md text-light-on-surface border border-light-outline-variant"
              >
                Return to Dashboard
              </button>
            </div>
          </section>
        ) : (
          <form
            onSubmit={handleConfirmMultiServiceBooking}
            className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start"
          >
            <div className="lg:col-span-2 flex flex-col gap-6">
              {/* Step 1: Select Vehicle */}
              <section className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-4">
                <h2 className="font-headline text-headline-md text-light-on-surface">
                  01. Select Registered Vehicle
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {myVehicles.map((v) => {
                    const isSel = v.id === activeVehId;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setBookVehicleId(v.id)}
                        className={`rounded-lg p-4 text-left border transition-colors duration-state-change flex flex-col gap-1.5 ${
                          isSel
                            ? 'bg-info-container/80 border-2 border-light-primary shadow-sm'
                            : 'bg-light-surface-container-low/60 border-light-outline-variant/50 hover:bg-light-surface-container'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-headline text-title-md text-light-on-surface truncate">
                            {v.make} {v.model}
                          </span>
                          <VehicleTypeBadge type={v.type} />
                        </div>
                        <span className="font-mono text-mono-sm text-light-on-surface-variant">
                          {v.regNo}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Step 2: How many services? (1..5) */}
              <section className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="font-headline text-headline-md text-light-on-surface">
                      02. How many services do you want to add to this booking?
                    </h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      One booking supports 1 to {maxAllowedServices} services under a single
                      Booking ID and single final bill.
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {[1, 2, 3, 4, 5]
                      .filter((n) => n <= maxAllowedServices)
                      .map((num) => (
                        <button
                          key={num}
                          type="button"
                          onClick={() => {
                            setDesiredServiceCount(num);
                            setBookError('');
                            if (selectedServiceIds.length > num) {
                              setSelectedServiceIds((prev) => prev.slice(0, num));
                            }
                          }}
                          className={`h-10 w-10 rounded-full font-mono text-mono-md font-semibold transition-colors ${
                            desiredServiceCount === num
                              ? 'bg-light-primary text-light-on-primary shadow-sm'
                              : 'bg-light-surface-container-low text-light-on-surface hover:bg-light-surface-container'
                          }`}
                        >
                          {num}
                        </button>
                      ))}
                  </div>
                </div>
              </section>

              {/* Step 3: Selectable Service Cards */}
              <section className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-headline text-headline-md text-light-on-surface">
                    03. Select {desiredServiceCount} Service{' '}
                    {desiredServiceCount === 1 ? 'Package' : 'Packages'}
                  </h2>
                  <span className="font-mono text-mono-sm text-light-primary font-semibold">
                    {chosenServiceObjects.length} of {desiredServiceCount} selected
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {activeServices.map((srv) => {
                    const checked = selectedServiceIds.includes(srv.id);
                    return (
                      <button
                        key={srv.id}
                        type="button"
                        onClick={() => toggleServiceSelection(srv.id)}
                        className={`rounded-lg p-4 text-left border transition-colors duration-state-change flex flex-col justify-between gap-2 ${
                          checked
                            ? 'bg-info-container/70 border-2 border-light-primary shadow-sm'
                            : 'bg-light-surface-container-lowest/80 border-light-outline-variant/50 hover:bg-light-surface-container-low'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2.5">
                            <span
                              className={`material-symbols-outlined text-[20px] mt-0.5 ${
                                checked ? 'text-light-primary' : 'text-light-on-surface-variant'
                              }`}
                              style={checked ? { fontVariationSettings: "'FILL' 1" } : undefined}
                              aria-hidden="true"
                            >
                              {checked ? 'check_box' : 'check_box_outline_blank'}
                            </span>
                            <div>
                              <p className="font-label text-label-lg text-light-on-surface">
                                {srv.name}
                              </p>
                              <p className="font-mono text-mono-sm text-light-on-surface-variant">
                                ID #{srv.id} · {srv.durationDays}{' '}
                                {srv.durationDays === 1 ? 'working day' : 'working days'}
                              </p>
                            </div>
                          </div>
                          <span className="font-mono text-mono-md text-light-primary font-semibold tabular-nums shrink-0">
                            {formatCurrency(srv.charge)}
                          </span>
                        </div>
                        <p className="font-body text-body-sm text-light-on-surface-variant pl-7">
                          {srv.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </section>
            </div>

            {/* Step 4, 5 & 6: Booking Summary & Confirmation Panel */}
            <aside className="rounded-xl bg-light-surface-container-lowest/85 backdrop-blur-xl border border-light-outline-variant/60 p-6 shadow-sm flex flex-col gap-5 lg:sticky lg:top-6">
              <div>
                <h2 className="font-headline text-headline-md text-light-on-surface">
                  Booking Summary
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                  Customer: <strong>{currentUser.name}</strong> ({currentUser.loginId})
                </p>
                {selectedVehicle && (
                  <p className="font-mono text-mono-sm text-light-primary mt-0.5">
                    Vehicle: {selectedVehicle.make} {selectedVehicle.model} ({selectedVehicle.regNo})
                  </p>
                )}
              </div>

              {bookError && (
                <div className="rounded-md bg-light-error-container px-3.5 py-2.5 text-light-on-error-container font-body text-body-sm">
                  {bookError}
                </div>
              )}

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Booking Date
                </span>
                <input
                  type="date"
                  value={bookDate}
                  onChange={(e) => setBookDate(e.target.value)}
                  className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-1.5 font-mono text-mono-md"
                />
              </label>

              <div className="flex flex-col gap-2.5 border-y border-light-outline-variant/40 py-4">
                {chosenServiceObjects.length === 0 ? (
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Select {desiredServiceCount} service(s) from the cards on the left.
                  </p>
                ) : (
                  chosenServiceObjects.map((s) => (
                    <div key={s.id} className="flex items-center justify-between gap-2">
                      <div>
                        <p className="font-body text-body-md text-light-on-surface">{s.name}</p>
                        <p className="font-mono text-mono-sm text-light-on-surface-variant">
                          +{s.durationDays} working day(s)
                        </p>
                      </div>
                      <span className="font-mono text-mono-md text-light-on-surface tabular-nums">
                        {formatCurrency(s.charge)}
                      </span>
                    </div>
                  ))
                )}
              </div>

              <div className="rounded-lg bg-light-surface-container-low/80 border border-light-outline-variant/40 p-3.5 flex flex-col gap-2">
                <div className="flex items-center justify-between text-body-sm">
                  <span className="text-light-on-surface-variant">Combined Working Days</span>
                  <span className="font-mono text-mono-md text-light-on-surface font-semibold tabular-nums">
                    {estimateCalc.totalWorkingDays} working days
                  </span>
                </div>
                <div className="flex items-center justify-between text-body-sm">
                  <span className="text-light-on-surface-variant">
                    Expected Delivery (Excl. Sun)
                  </span>
                  <span className="font-mono text-mono-md text-light-primary font-semibold tabular-nums">
                    {estimateCalc.estDeliveryDate}
                  </span>
                </div>
                <p className="font-body text-body-sm text-light-on-surface-variant pt-1 border-t border-light-outline-variant/30">
                  Note: Expected delivery is an ESTIMATE based on sequential service durations;
                  Sundays are excluded.
                </p>
              </div>

              <div className="flex items-center justify-between">
                <span className="font-label text-label-lg text-light-on-surface-variant">
                  Total Service Charges
                </span>
                <span className="font-headline text-headline-md text-light-on-surface tabular-nums">
                  {formatCurrency(estimateCalc.totalCharge)}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onSelectTab('dashboard')}
                  className="rounded-full px-4 py-2.5 font-label text-label-md text-light-on-surface-variant hover:bg-light-surface-container-low"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 rounded-full bg-light-primary px-5 py-2.5 font-label text-label-lg text-light-on-primary shadow-sm hover:bg-light-primary-container"
                >
                  Confirm Booking
                </button>
              </div>
            </aside>
          </form>
        )}
      </div>
    );
  }

  if (activeTab === 'track') {
    return (
      <div className="flex flex-col gap-6">
        <header className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 px-6 py-4 shadow-sm">
          <h1 className="font-headline text-headline-lg text-light-on-surface">
            Track Live Service Progress
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Real-time 8-stage timeline with original vs. revised delivery estimates and technical
            work logs.
          </p>
        </header>
        <BookingTimeline
          booking={trackedBooking}
          vehicles={vehicles}
          services={services}
          users={users}
          selectableBookings={myBookings}
          onSelectBookingId={setTrackedBookingId}
          showDetailedLogs={true}
        />
      </div>
    );
  }

  if (activeTab === 'bookings' || activeTab === 'history') {
    const list =
      activeTab === 'history'
        ? myBookings.filter((b) => isStatusWorkDone(b.status))
        : myBookings;

    return (
      <div className="flex flex-col gap-6">
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 px-6 py-4 shadow-sm">
          <div>
            <h1 className="font-headline text-headline-lg text-light-on-surface">
              {activeTab === 'history' ? 'Completed Service History' : 'My Bookings'}
            </h1>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {activeTab === 'history'
                ? 'Archive of completed, billed, and closed service jobs across your vehicles.'
                : 'Cancel is permitted only while a booking is in Pending or Approved status.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSelectTab('book')}
            className="rounded-full bg-light-primary px-5 py-2.5 font-label text-label-lg text-light-on-primary shadow-sm"
          >
            Book a Service
          </button>
        </header>

        <div className="w-full overflow-x-auto rounded-lg bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 shadow-sm">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low/70 border-b border-light-outline-variant/50">
              <tr>
                <th className="px-5 py-3.5 font-label text-label-md text-light-on-surface-variant">
                  Booking ID
                </th>
                <th className="px-5 py-3.5 font-label text-label-md text-light-on-surface-variant">
                  Vehicle
                </th>
                <th className="px-5 py-3.5 font-label text-label-md text-light-on-surface-variant">
                  Services
                </th>
                <th className="px-5 py-3.5 font-label text-label-md text-light-on-surface-variant">
                  Est. / Completed
                </th>
                <th className="px-5 py-3.5 font-label text-label-md text-light-on-surface-variant">
                  Status
                </th>
                <th className="px-5 py-3.5 font-label text-label-md text-light-on-surface-variant text-right">
                  Action
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/40">
              {list.map((b) => {
                const veh = vehicles.find((v) => v.id === b.vehicleId);
                const bill = myBills.find((bl) => bl.bookingId === b.id);
                return (
                  <tr key={b.id} className="hover:bg-light-surface-container-low/50">
                    <td className="px-5 py-3.5 font-mono text-mono-md text-light-primary">
                      #BK-{b.id}
                    </td>
                    <td className="px-5 py-3.5 font-body text-body-md text-light-on-surface">
                      {veh ? `${veh.make} ${veh.model} (${veh.regNo})` : `Vehicle #${b.vehicleId}`}
                    </td>
                    <td className="px-5 py-3.5 font-body text-body-sm text-light-on-surface-variant">
                      {b.serviceIds.length} service(s) · {formatCurrency(b.serviceCharge)}
                      {b.workSummary && (
                        <p className="text-light-on-surface mt-0.5">Work: {b.workSummary}</p>
                      )}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-mono-sm text-light-on-surface tabular-nums">
                      Est: {b.estDate}
                      {b.completedDate && <p className="text-success">Done: {b.completedDate}</p>}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge status={b.status} />
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            setTrackedBookingId(b.id);
                            onSelectTab('track');
                          }}
                          className="font-label text-label-md text-light-primary hover:underline"
                        >
                          Track
                        </button>
                        {canCustomerCancel(b.status) && (
                          <button
                            type="button"
                            onClick={() => onCancelBooking(b.id)}
                            className="font-label text-label-md text-light-error hover:underline"
                          >
                            Cancel
                          </button>
                        )}
                        {bill && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedBillId(bill.id);
                              onSelectTab('billing');
                            }}
                            className="font-label text-label-md text-success hover:underline"
                          >
                            {bill.paid ? 'View Bill' : 'Pay Bill'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (activeTab === 'billing') {
    const activeBill = myBills.find((b) => b.id === selectedBillId) || myBills[0];
    const relatedBooking = myBookings.find((b) => b.id === activeBill?.bookingId);
    const relatedVehicle = vehicles.find((v) => v.id === relatedBooking?.vehicleId);

    return (
      <div className="flex flex-col gap-6">
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 px-6 py-4 shadow-sm">
          <div>
            <h1 className="font-headline text-headline-lg text-light-on-surface">
              Bills &amp; Simulated Payments
            </h1>
            <p className="font-body text-body-md text-light-on-surface-variant">
              One combined final invoice per completed booking. Simulated payment settles the full
              bill immediately.
            </p>
          </div>
          <div className="rounded-lg bg-light-surface-container-low/80 border border-light-outline-variant/50 px-4 py-2.5 flex items-center gap-3">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              Pending Total
            </span>
            <span className="font-headline text-title-lg text-light-error tabular-nums">
              {formatCurrency(pendingPaymentTotal)}
            </span>
          </div>
        </header>

        {myBills.length === 0 ? (
          <div className="rounded-xl bg-light-surface-container-lowest/75 border border-light-outline-variant/50 p-8 text-center">
            <p className="font-headline text-title-lg">No bills issued yet</p>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
              Bills appear here once a mechanic marks a job Completed and the Admin generates the
              final bill.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-4 flex flex-col gap-3">
              {myBills.map((bl) => {
                const bk = myBookings.find((b) => b.id === bl.bookingId);
                const veh = vehicles.find((v) => v.id === bk?.vehicleId);
                const isSel = bl.id === activeBill?.id;
                return (
                  <button
                    key={bl.id}
                    type="button"
                    onClick={() => setSelectedBillId(bl.id)}
                    className={`w-full text-left rounded-lg p-4 border transition-colors flex flex-col gap-1.5 ${
                      isSel
                        ? 'bg-info-container/80 border-2 border-light-primary shadow-sm'
                        : 'bg-light-surface-container-lowest/75 border-light-outline-variant/50 hover:bg-light-surface-container-low'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-mono-md text-light-primary font-semibold">
                        #INV-2026-{String(bl.id).padStart(3, '0')}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-label text-label-sm ${
                          bl.paid
                            ? 'bg-success-container text-on-success-container'
                            : 'bg-light-error-container text-light-on-error-container'
                        }`}
                      >
                        {bl.paid ? 'Paid' : 'Unpaid'}
                      </span>
                    </div>
                    <p className="font-headline text-title-md text-light-on-surface">
                      {veh ? `${veh.make} ${veh.model}` : `Booking #BK-${bl.bookingId}`}
                    </p>
                    <div className="flex items-center justify-between font-mono text-mono-sm text-light-on-surface-variant">
                      <span>Booking #BK-{bl.bookingId}</span>
                      <span className="font-semibold text-light-on-surface">
                        {formatCurrency(bl.total)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-8">
              {activeBill && (
                <InvoicePaper
                  bill={activeBill}
                  booking={relatedBooking}
                  customer={currentUser}
                  vehicle={relatedVehicle}
                  services={services}
                  parts={parts}
                  partUsage={partUsage}
                  onPayClick={() => {
                    setPayingBill(activeBill);
                    setPayError('');
                  }}
                />
              )}
            </div>
          </div>
        )}

        {/* Simulated Payment Modal */}
        {payingBill && (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 bg-light-on-surface/40 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <form
              onSubmit={handleSimulatedPaySubmit}
              className="w-full max-w-md rounded-xl bg-light-surface-container-lowest border border-light-outline-variant p-6 shadow-lg flex flex-col gap-4"
            >
              <div>
                <p className="font-mono text-mono-sm text-light-primary">
                  SIMULATED PAYMENT — NO REAL MONEY IS CHARGED
                </p>
                <h3 className="font-headline text-headline-md text-light-on-surface">
                  Pay Bill #INV-2026-{String(payingBill.id).padStart(3, '0')}
                </h3>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                  Full Payable Amount:{' '}
                  <strong className="font-mono text-light-on-surface">
                    {formatCurrency(payingBill.total)}
                  </strong>
                </p>
              </div>

              {payError && (
                <div className="rounded-md bg-light-error-container px-3.5 py-2 text-light-on-error-container font-body text-body-sm">
                  {payError}
                </div>
              )}

              <div className="flex flex-col gap-2">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Select Payment Mode
                </span>
                {(['UPI', 'Card', 'Net Banking', 'Cash at counter'] as PaymentMode[]).map((m) => (
                  <label
                    key={m}
                    className={`flex items-center gap-3 rounded-lg border px-3.5 py-2.5 cursor-pointer ${
                      payMode === m
                        ? 'bg-info-container/70 border-light-primary'
                        : 'border-light-outline-variant/60'
                    }`}
                  >
                    <input
                      type="radio"
                      name="payMode"
                      checked={payMode === m}
                      onChange={() => {
                        setPayMode(m);
                        setPayDetail(m === 'UPI' ? 'arjun@okicici' : m === 'Card' ? '4111222233334444' : '');
                      }}
                      className="accent-light-primary"
                    />
                    <span className="font-body text-body-md text-light-on-surface">{m}</span>
                  </label>
                ))}
              </div>

              {(payMode === 'UPI' || payMode === 'Card') && (
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    {payMode === 'UPI'
                      ? 'Simulated UPI Handle (name@bank — never stored)'
                      : 'Simulated 16-Digit Card Number (never stored)'}
                  </span>
                  <input
                    type="text"
                    required
                    value={payDetail}
                    onChange={(e) => setPayDetail(e.target.value)}
                    className="rounded-md border border-light-outline-variant px-3 py-2 font-mono text-mono-md"
                  />
                </label>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setPayingBill(null)}
                  className="rounded-full px-4 py-2 font-label text-label-md text-light-on-surface-variant"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-full bg-light-primary px-5 py-2 font-label text-label-lg text-light-on-primary shadow-sm"
                >
                  Confirm Full Payment
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  if (activeTab === 'feedback') {
    const closedWithFeedback = myBookings.filter((b) => b.status === 'Closed' && b.feedback);
    return (
      <div className="flex flex-col gap-6">
        <header className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 px-6 py-4 shadow-sm">
          <h1 className="font-headline text-headline-lg text-light-on-surface">
            Customer Feedback (Closed Jobs)
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            One feedback review (max 100 characters) can be submitted for each Closed service job.
          </p>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 items-start">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setFbError('');
              const targetId = fbBookingId || closedWithoutFeedback[0]?.id;
              if (!targetId) {
                setFbError('No closed job is currently waiting for feedback.');
                return;
              }
              if (!fbText.trim() || fbText.trim().length > 100) {
                setFbError('Feedback must be between 1 and 100 characters.');
                return;
              }
              onGiveFeedback(targetId, fbText.trim(), fbRating);
              setFbText('');
            }}
            className="lg:col-span-2 rounded-xl bg-light-surface-container-lowest/80 border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-4"
          >
            <h2 className="font-headline text-headline-md">Submit Feedback</h2>
            {fbError && (
              <div className="rounded-md bg-light-error-container px-3.5 py-2 text-light-on-error-container font-body text-body-sm">
                {fbError}
              </div>
            )}
            {closedWithoutFeedback.length === 0 ? (
              <p className="font-body text-body-sm text-light-on-surface-variant">
                All of your closed jobs already have feedback recorded.
              </p>
            ) : (
              <>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Select Closed Job
                  </span>
                  <select
                    value={fbBookingId || closedWithoutFeedback[0]?.id}
                    onChange={(e) => setFbBookingId(Number(e.target.value))}
                    className="rounded-md border border-light-outline-variant px-3 py-2 font-body text-body-md"
                  >
                    {closedWithoutFeedback.map((b) => {
                      const veh = vehicles.find((v) => v.id === b.vehicleId);
                      return (
                        <option key={b.id} value={b.id}>
                          #BK-{b.id} — {veh ? `${veh.make} ${veh.model}` : 'Vehicle'}
                        </option>
                      );
                    })}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Rating ({fbRating}/5)
                  </span>
                  <input
                    type="range"
                    min={1}
                    max={5}
                    value={fbRating}
                    onChange={(e) => setFbRating(Number(e.target.value))}
                    className="accent-light-primary"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Your Feedback (max 100 chars)
                  </span>
                  <textarea
                    rows={3}
                    maxLength={100}
                    required
                    value={fbText}
                    onChange={(e) => setFbText(e.target.value)}
                    placeholder="Share your service experience..."
                    className="rounded-md border border-light-outline-variant px-3 py-2 font-body text-body-md"
                  />
                </label>

                <button
                  type="submit"
                  className="rounded-full bg-light-primary px-5 py-2.5 font-label text-label-lg text-light-on-primary"
                >
                  Save Feedback
                </button>
              </>
            )}
          </form>

          <div className="lg:col-span-3 flex flex-col gap-3">
            <h2 className="font-headline text-headline-md">
              Recorded Feedback ({closedWithFeedback.length})
            </h2>
            {closedWithFeedback.map((b) => {
              const veh = vehicles.find((v) => v.id === b.vehicleId);
              return (
                <article
                  key={b.id}
                  className="rounded-lg bg-light-surface-container-lowest/75 border border-light-outline-variant/50 p-4 shadow-sm flex flex-col gap-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-mono-md text-light-primary font-semibold">
                      #BK-{b.id} · {veh ? `${veh.make} ${veh.model}` : ''}
                    </span>
                    <span className="font-mono text-mono-sm text-light-on-surface-variant">
                      Completed {b.completedDate}
                    </span>
                  </div>
                  <p className="font-body text-body-md text-light-on-surface">“{b.feedback}”</p>
                </article>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  if (activeTab === 'profile') {
    return (
      <div className="flex flex-col gap-6">
        <header className="rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 px-6 py-4 shadow-sm">
          <h1 className="font-headline text-headline-lg text-light-on-surface">My Profile</h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Update your name, registered email, and 10-digit phone number.
          </p>
        </header>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setProfMsg(null);
            const emErr = validateEmail(profEmail);
            if (emErr) {
              setProfMsg({ type: 'error', text: emErr });
              return;
            }
            if (
              users.some(
                (u) =>
                  u.id !== currentUser.id &&
                  u.email.toLowerCase() === profEmail.trim().toLowerCase()
              )
            ) {
              setProfMsg({ type: 'error', text: 'That email is already registered.' });
              return;
            }
            const phErr = validatePhone(profPhone);
            if (phErr) {
              setProfMsg({ type: 'error', text: phErr });
              return;
            }
            onUpdateProfile({
              ...currentUser,
              name: profName.trim(),
              email: profEmail.trim().toLowerCase(),
              phone: profPhone.trim(),
            });
            setProfMsg({ type: 'success', text: 'Profile updated.' });
          }}
          className="rounded-xl bg-light-surface-container-lowest/80 border border-light-outline-variant/50 p-6 shadow-sm flex flex-col gap-4 max-w-xl"
        >
          {profMsg && (
            <div
              className={`rounded-md px-4 py-2.5 font-body text-body-sm ${
                profMsg.type === 'error'
                  ? 'bg-light-error-container text-light-on-error-container'
                  : 'bg-success-container text-on-success-container'
              }`}
            >
              {profMsg.text}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                User ID (Immutable)
              </span>
              <input
                type="text"
                disabled
                value={currentUser.loginId}
                className="rounded-md border border-light-outline-variant/50 bg-light-surface-container-low px-3 py-2 font-mono text-mono-md"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Full Name
              </span>
              <input
                type="text"
                required
                value={profName}
                onChange={(e) => setProfName(e.target.value)}
                className="rounded-md border border-light-outline-variant px-3 py-2 font-body text-body-md"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Email</span>
              <input
                type="email"
                required
                value={profEmail}
                onChange={(e) => setProfEmail(e.target.value)}
                className="rounded-md border border-light-outline-variant px-3 py-2 font-body text-body-md"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Phone (10 digits)
              </span>
              <input
                type="tel"
                required
                maxLength={10}
                value={profPhone}
                onChange={(e) => setProfPhone(e.target.value)}
                className="rounded-md border border-light-outline-variant px-3 py-2 font-mono text-mono-md"
              />
            </label>
          </div>

          <button
            type="submit"
            className="self-start rounded-full bg-light-primary px-6 py-2.5 font-label text-label-lg text-light-on-primary shadow-sm"
          >
            Save Profile
          </button>
        </form>
      </div>
    );
  }

  /* ---------------- DEFAULT: CUSTOMER DASHBOARD (Faithful Stitch Reproduction) ---------------- */
  const firstName = currentUser.name.split(' ')[0] || currentUser.name;
  const carCount = myVehicles.filter((v) => v.type === 'Car').length;
  const bikeCount = myVehicles.filter((v) => v.type !== 'Car').length;
  const inProgressCount = activeBookings.filter((b) =>
    ['In Progress', 'Inspection', 'Assigned', 'Completed'].includes(b.status)
  ).length;
  const pendingApprovalCount = activeBookings.filter((b) =>
    ['Pending', 'Approved'].includes(b.status)
  ).length;

  return (
    <div className="flex flex-col gap-6">
      {/* Topbar */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 px-6 py-4 shadow-sm">
        <div>
          <h1 className="font-headline text-headline-lg text-light-on-surface">
            Welcome back, {firstName}
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Monitor your registered vehicles, live service progress, and upcoming delivery
            estimates.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onSelectTab('billing')}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-light-surface-container-lowest/80 backdrop-blur-md border border-light-outline-variant/60 px-4 py-2.5 text-light-on-surface shadow-sm transition-colors duration-state-change hover:bg-light-surface-container-lowest"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              payments
            </span>
            <span className="font-label text-label-lg">Pay Pending Bill</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('book')}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-light-primary px-5 py-2.5 text-light-on-primary shadow-sm transition-colors duration-state-change hover:bg-light-primary-container"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              add_circle
            </span>
            <span className="font-label text-label-lg">Book a Service</span>
          </button>
        </div>
      </header>

      {/* 4 KPI Widgets */}
      <section
        aria-label="Customer overview metrics"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch"
      >
        <article className="h-full rounded-lg bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-5 shadow-sm flex flex-col justify-between gap-3">
          <header className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-label text-label-md text-light-on-surface-variant">
                Total Vehicles
              </h2>
              <p className="font-headline text-display-lg text-light-on-surface tabular-nums mt-1">
                {String(myVehicles.length).padStart(2, '0')}
              </p>
            </div>
            <div className="h-11 w-11 rounded-md bg-info-container/80 text-info flex items-center justify-center">
              <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
                directions_car
              </span>
            </div>
          </header>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            {carCount} Cars &amp; {bikeCount} Motorcycle registered
          </p>
        </article>

        <article className="h-full rounded-lg bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-5 shadow-sm flex flex-col justify-between gap-3">
          <header className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-label text-label-md text-light-on-surface-variant">
                Active Bookings
              </h2>
              <p className="font-headline text-display-lg text-light-on-surface tabular-nums mt-1">
                {String(activeBookings.length).padStart(2, '0')}
              </p>
            </div>
            <div className="h-11 w-11 rounded-md bg-warning-container/90 text-warning flex items-center justify-center">
              <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
                build_circle
              </span>
            </div>
          </header>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            {inProgressCount} In Progress • {pendingApprovalCount} Pending Approval
          </p>
        </article>

        <article className="h-full rounded-lg bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-5 shadow-sm flex flex-col justify-between gap-3">
          <header className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-label text-label-md text-light-on-surface-variant">
                Completed Services
              </h2>
              <p className="font-headline text-display-lg text-light-on-surface tabular-nums mt-1">
                {String(completedBookings.length).padStart(2, '0')}
              </p>
            </div>
            <div className="h-11 w-11 rounded-md bg-success-container/90 text-success flex items-center justify-center">
              <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
                task_alt
              </span>
            </div>
          </header>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            All closed with verified invoices
          </p>
        </article>

        <article className="h-full rounded-lg bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-5 shadow-sm flex flex-col justify-between gap-3">
          <header className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-label text-label-md text-light-on-surface-variant">
                Pending Payments
              </h2>
              <p className="font-headline text-display-lg text-light-error tabular-nums mt-1">
                {formatCurrency(pendingPaymentTotal)}
              </p>
            </div>
            <div className="h-11 w-11 rounded-md bg-light-error-container/90 text-light-error flex items-center justify-center">
              <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
                receipt_long
              </span>
            </div>
          </header>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            {unpaidBills.length > 0
              ? `${unpaidBills.length} billed job (#INV-2026-${String(unpaidBills[0].id).padStart(3, '0')}) awaiting payment`
              : 'All service bills settled'}
          </p>
        </article>
      </section>

      {/* Live 8-Stage Booking Tracking Timeline */}
      <BookingTimeline
        booking={trackedBooking}
        vehicles={vehicles}
        services={services}
        users={users}
        selectableBookings={myBookings.filter((b) => b.status !== 'Closed')}
        onSelectBookingId={setTrackedBookingId}
      />

      {/* My Registered Vehicles Grid */}
      <section className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="font-headline text-headline-md text-light-on-surface">
            My Registered Vehicles
          </h2>
          <button
            type="button"
            onClick={() => onSelectTab('book')}
            className="font-label text-label-md text-light-primary hover:underline"
          >
            Book for any vehicle →
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-stretch">
          {myVehicles.map((v) => {
            const activeJob = myBookings.find(
              (b) => b.vehicleId === v.id && isStatusOpen(b.status)
            );
            const unpaidBill = activeJob
              ? myBills.find((bl) => bl.bookingId === activeJob.id && !bl.paid)
              : undefined;

            return (
              <article
                key={v.id}
                className="h-full rounded-lg bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 p-4 shadow-sm flex flex-col justify-between gap-4"
              >
                <div className="flex flex-col gap-3">
                  <SafeImage
                    src={v.imageUrl || IMG_CIVIC}
                    alt={`${v.make} ${v.model}`}
                    fallbackIcon={v.type === 'Bike' ? 'two_wheeler' : 'directions_car'}
                    className="w-full h-36 object-cover rounded-md"
                  />
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-headline text-title-lg text-light-on-surface">
                        {v.make} {v.model}
                      </h3>
                      <p className="font-mono text-mono-md text-light-on-surface-variant">
                        {v.regNo}
                      </p>
                    </div>
                    <VehicleTypeBadge type={v.type} />
                  </div>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    {unpaidBill
                      ? `Service completed • Invoice #INV-2026-${String(unpaidBill.id).padStart(3, '0')} ready`
                      : activeJob
                      ? `Currently in workshop (#BK-${activeJob.id}) • Est. ${activeJob.estDate}`
                      : 'Ready for periodic maintenance check'}
                  </p>
                </div>

                <footer className="flex items-center justify-between pt-3 border-t border-light-outline-variant/40">
                  {unpaidBill ? (
                    <>
                      <span className="font-label text-label-sm text-light-error">
                        Bill Unpaid ({formatCurrency(unpaidBill.total)})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedBillId(unpaidBill.id);
                          onSelectTab('billing');
                        }}
                        className="rounded-full bg-light-primary px-3.5 py-1.5 font-label text-label-md text-light-on-primary"
                      >
                        View &amp; Pay
                      </button>
                    </>
                  ) : activeJob ? (
                    <>
                      <span className="font-label text-label-sm text-info">{activeJob.status}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setTrackedBookingId(activeJob.id);
                          onSelectTab('track');
                        }}
                        className="rounded-full bg-light-surface-container-low px-3.5 py-1.5 font-label text-label-md text-light-on-surface"
                      >
                        Track Job
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="font-label text-label-sm text-success">Ready</span>
                      <button
                        type="button"
                        onClick={() => {
                          setBookVehicleId(v.id);
                          setPreselectedVehicleId(v.id);
                          onSelectTab('book');
                        }}
                        className="rounded-full bg-light-primary px-3.5 py-1.5 font-label text-label-md text-light-on-primary"
                      >
                        Book Service
                      </button>
                    </>
                  )}
                </footer>
              </article>
            );
          })}
        </div>
      </section>

      {/* Recent Bookings Table */}
      <section className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="font-headline text-headline-md text-light-on-surface">
            My Bookings &amp; Service History
          </h2>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Cancel allowed only on Pending or Approved bookings
          </span>
        </div>
        <div className="w-full overflow-x-auto rounded-lg bg-light-surface-container-lowest/75 backdrop-blur-xl border border-light-outline-variant/50 shadow-sm">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low/70 border-b border-light-outline-variant/50">
              <tr>
                <th className="px-5 py-3.5 font-label text-label-md text-light-on-surface-variant">
                  Booking ID
                </th>
                <th className="px-5 py-3.5 font-label text-label-md text-light-on-surface-variant">
                  Vehicle
                </th>
                <th className="px-5 py-3.5 font-label text-label-md text-light-on-surface-variant">
                  Services
                </th>
                <th className="px-5 py-3.5 font-label text-label-md text-light-on-surface-variant">
                  Est. Delivery
                </th>
                <th className="px-5 py-3.5 font-label text-label-md text-light-on-surface-variant">
                  Status
                </th>
                <th className="px-5 py-3.5 font-label text-label-md text-light-on-surface-variant text-right">
                  Action
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/40">
              {myBookings.slice(0, 6).map((b) => {
                const veh = vehicles.find((v) => v.id === b.vehicleId);
                const bill = myBills.find((bl) => bl.bookingId === b.id);
                return (
                  <tr
                    key={b.id}
                    className="hover:bg-light-surface-container-low/50 transition-colors duration-state-change"
                  >
                    <td className="px-5 py-3.5 font-mono text-mono-md text-light-primary tabular-nums">
                      #BK-{b.id}
                    </td>
                    <td className="px-5 py-3.5 font-body text-body-md text-light-on-surface">
                      {veh ? `${veh.make} ${veh.model} (${veh.regNo})` : `Vehicle #${b.vehicleId}`}
                    </td>
                    <td className="px-5 py-3.5 font-body text-body-md text-light-on-surface-variant">
                      {b.serviceIds.length} services ({formatCurrency(b.serviceCharge)})
                    </td>
                    <td className="px-5 py-3.5 font-mono text-mono-md text-light-on-surface tabular-nums">
                      {b.estDate}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge status={b.status} />
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {canCustomerCancel(b.status) ? (
                        <button
                          type="button"
                          onClick={() => onCancelBooking(b.id)}
                          className="font-label text-label-md text-light-error hover:underline"
                        >
                          Cancel
                        </button>
                      ) : bill && !bill.paid ? (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedBillId(bill.id);
                            onSelectTab('billing');
                          }}
                          className="font-label text-label-md text-light-primary hover:underline"
                        >
                          Pay Bill
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setTrackedBookingId(b.id);
                            onSelectTab('track');
                          }}
                          className="font-label text-label-md text-light-primary hover:underline"
                        >
                          Track
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
