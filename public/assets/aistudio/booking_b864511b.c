#include "booking.h"
#include "storage.h"
#include "validation.h"
#include "service_center.h"
#include "vehicle.h"
#include "auth.h"

/* ---------------------------------------------------------------- booking logic */
/*
 * Delivery-estimate rule (documented in docs/user_manual.md):
 *   estimated working days = sum of the durations of all selected services
 *   (the jobs are done one after another by one mechanic, so the times add up);
 *   expected delivery date = booking date + that many working days (Sunday is the weekly off).
 * Both values are STORED in the booking, so later catalogue changes never move an existing estimate.
 */
/* LOGIC-BEGIN */
int booking_has_service(const Booking *b, int serviceId) {
    for (int i = 0; i < b->serviceCount; i++)
        if (b->serviceIds[i] == serviceId) return 1;
    return 0;
}

double booking_services_total(const Booking *b) {
    double sum = 0;
    for (int i = 0; i < b->serviceCount; i++) sum += b->serviceCharges[i];
    return round2(sum);
}

int booking_add_service(Booking *b, const Service *s) {
    if (s == NULL || !s->active) return ADD_INVALID;
    if (booking_has_service(b, s->id)) return ADD_DUPLICATE;
    if (b->serviceCount >= MAX_BOOKING_SERVICES) return ADD_FULL;
    b->serviceIds[b->serviceCount] = s->id;
    b->serviceCharges[b->serviceCount] = s->charge;
    b->serviceCount++;
    b->serviceCharge = booking_services_total(b);
    b->estDays += s->durationDays;
    return ADD_OK;
}

void booking_set_estimate(Booking *b, const char *startDate) {
    date_add_working_days(startDate, b->estDays, b->estDate);
    strcpy(b->firstEstDate, b->estDate);
    b->estRevisions = 0;
    b->estReason[0] = '\0';
}

int booking_revise_estimate(Booking *b, int extraDays, const char *reason) {
    if (b->status < ST_APPROVED || b->status > ST_INPROGRESS) return 0;   /* only while the job is still being worked on */
    if (extraDays < 1 || extraDays > MAX_SERVICE_DAYS) return 0;
    if (b->estDate[0] == '\0' || reason[0] == '\0') return 0;             /* nothing to revise / no reason given */
    if (b->firstEstDate[0] == '\0') strcpy(b->firstEstDate, b->estDate);
    date_add_working_days(b->estDate, extraDays, b->estDate);
    b->estDays += extraDays;
    b->estRevisions++;
    snprintf(b->estReason, sizeof b->estReason, "%s", reason);
    return 1;
}

/* Appendix A: forward only. Rejected / Cancelled are side exits that are possible only before inspection. */
int status_transition_ok(int from, int to) {
    switch (from) {
        case ST_PENDING:    return to == ST_APPROVED || to == ST_REJECTED || to == ST_CANCELLED;
        case ST_APPROVED:   return to == ST_INSPECTION || to == ST_CANCELLED;
        case ST_INSPECTION: return to == ST_ASSIGNED;
        case ST_ASSIGNED:   return to == ST_INPROGRESS;
        case ST_INPROGRESS: return to == ST_COMPLETED;
        case ST_COMPLETED:  return to == ST_BILLED;
        case ST_BILLED:     return to == ST_CLOSED;
        default:            return 0;
    }
}

int booking_set_status(Booking *b, int to) {
    if (!status_transition_ok(b->status, to)) return 0;
    b->status = to;
    return 1;
}

int status_work_done(int status) { return status == ST_COMPLETED || status == ST_BILLED || status == ST_CLOSED; }

int status_is_open(int status) { return status != ST_CLOSED && status != ST_CANCELLED && status != ST_REJECTED; }

int booking_same_request(const Booking *a, const Booking *b) {
    if (a->customerId != b->customerId || a->vehicleId != b->vehicleId || a->serviceCount != b->serviceCount) return 0;
    for (int i = 0; i < a->serviceCount; i++)
        if (!booking_has_service(b, a->serviceIds[i])) return 0;
    return 1;
}

int booking_find_open_duplicate(const Booking *all, int n, const Booking *cand) {
    for (int i = 0; i < n; i++)
        if (status_is_open(all[i].status) && booking_same_request(&all[i], cand)) return all[i].id;
    return 0;
}

int parse_service_ids(const char *line, int expected, int *ids, char *err, size_t errSize) {
    char buf[160];
    char *tok[64];
    int count = 0;
    snprintf(buf, sizeof buf, "%s", line);
    for (char *t = strtok(buf, " ,\t"); t != NULL; t = strtok(NULL, " ,\t")) {
        if (count < 64) tok[count] = t;
        count++;
    }
    if (count != expected) {
        snprintf(err, errSize, "Please enter exactly %d service IDs separated by spaces (you entered %d).", expected, count);
        return 0;
    }
    for (int i = 0; i < count; i++) {
        size_t len = strlen(tok[i]);
        if (len == 0 || len > 6 || strspn(tok[i], "0123456789") != len || atoi(tok[i]) < 1) {
            snprintf(err, errSize, "Item %d is not a valid number. Service IDs are whole numbers like 1 2 5.", i + 1);
            return 0;
        }
        ids[i] = atoi(tok[i]);
    }
    for (int i = 1; i < count; i++)
        for (int j = 0; j < i; j++)
            if (ids[i] == ids[j]) {
                snprintf(err, errSize, "Item %d repeats an earlier service (ID %d). Each service can be chosen only once.", i + 1, ids[i]);
                return 0;
            }
    return 1;
}
/* LOGIC-END */

void booking_services_label(const Booking *b, char *out, size_t size) {
    Service s;
    char first[NAME_LEN] = "?";
    if (b->serviceCount > 0 && service_by_id(b->serviceIds[0], &s)) strcpy(first, s.name);
    if (b->serviceCount > 1) snprintf(out, size, "%s +%d more", first, b->serviceCount - 1);
    else snprintf(out, size, "%s", first);
}

void print_estimate_info(const Booking *b) {
    char d1[DATE_LEN], d2[DATE_LEN];
    if (b->status == ST_CANCELLED || b->status == ST_REJECTED) return;
    if (b->estDays <= 0 || b->estDate[0] == '\0') {
        printf("Est. delivery : not available (booked before estimates were introduced)\n");
    } else {
        date_to_dmy(b->estDate, d1);
        printf("Est. delivery : %d working days, expected by %s (ESTIMATE only, not guaranteed)\n", b->estDays, d1);
        if (b->estRevisions > 0) {
            date_to_dmy(b->firstEstDate, d2);
            printf("Revised       : %d time(s); first estimate was %s\n", b->estRevisions, d2);
            printf("  Reason: %s\n", b->estReason);
        }
    }
    if (b->completedDate[0] != '\0') {
        date_to_dmy(b->completedDate, d1);
        printf("Completed on  : %s", d1);
        if (b->estDate[0] != '\0') {
            long late = date_diff_days(b->estDate, b->completedDate);
            if (late > 0) printf("  (%ld day(s) after the estimate)", late);
            else printf("  (on or before the estimate)");
        }
        printf("\n");
    }
}

static int count_active_services(void) {
    static Service a[MAX_SERVICES];
    int n = load_services(a), c = 0;
    for (int i = 0; i < n; i++) if (a[i].active) c++;
    return c;
}

void print_booking_header(void) {
    printf("\n%-5s %-11s %-13s %-20s %-14s %-12s %-11s\n", "ID", "Date", "Vehicle", "Service", "Customer", "Status", "Est. deliv.");
    printf("----------------------------------------------------------------------------------------------\n");
}

void print_booking_row(const Booking *b) {
    Vehicle v;
    char reg[REG_LEN] = "?", sn[NAME_LEN + 12], cn[NAME_LEN], est[DATE_LEN] = "-";
    if (vehicle_by_id(b->vehicleId, &v)) strcpy(reg, v.regNo);
    booking_services_label(b, sn, sizeof sn);
    user_name(b->customerId, cn);
    if (status_is_open(b->status) && b->estDate[0] != '\0') date_to_dmy(b->estDate, est);
    printf("%-5d %-11s %-13s %-24.24s %-14.14s %-12s %-11s\n",
           b->id, b->bookingDate, reg, sn, cn, STATUS_NAME[b->status], est);
}

double parts_total(int bookingId) {
    static PartUsage a[MAX_USAGE];
    int n = load_usage(a);
    double sum = 0;
    for (int i = 0; i < n; i++)
        if (a[i].bookingId == bookingId) sum += a[i].qty * a[i].unitPrice;
    return round2(sum);
}

void print_parts_lines(int bookingId) {
    static PartUsage a[MAX_USAGE];
    int n = load_usage(a), count = 0;
    for (int i = 0; i < n; i++) {
        if (a[i].bookingId != bookingId) continue;
        Part p;
        char pn[NAME_LEN] = "?";
        if (part_by_id(a[i].partId, &p)) strcpy(pn, p.name);
        printf("    %-22.22s  %3d x %9.2f = %10.2f\n", pn, a[i].qty, a[i].unitPrice, a[i].qty * a[i].unitPrice);
        count++;
    }
    if (count == 0) printf("    (no parts recorded)\n");
}

void print_booking_detail(const Booking *b) {
    Vehicle v;
    char cn[NAME_LEN], mn[NAME_LEN];
    user_name(b->customerId, cn);
    user_name(b->mechanicId, mn);
    printf("\n--- Booking %d ---\n", b->id);
    printf("Status      : %s\n", STATUS_NAME[b->status]);
    printf("Booked on   : %s\n", b->bookingDate);
    printf("Customer    : %s\n", cn);
    if (vehicle_by_id(b->vehicleId, &v))
        printf("Vehicle     : %s - %s %s (%s)\n", v.regNo, v.make, v.model, v.type);
    else
        printf("Vehicle     : (vehicle record not found)\n");
    printf("Services    : %d in this booking\n", b->serviceCount);
    for (int i = 0; i < b->serviceCount; i++) {
        Service s;
        char sn[NAME_LEN] = "?";
        if (service_by_id(b->serviceIds[i], &s)) strcpy(sn, s.name);
        printf("    %d. %-24.24s Rs. %9.2f\n", i + 1, sn, b->serviceCharges[i]);
    }
    printf("Service total: Rs. %.2f\n", b->serviceCharge);
    print_estimate_info(b);
    if (b->status == ST_REJECTED)  printf("Rejected    : %s\n", b->reason);
    if (b->status == ST_CANCELLED) printf("Cancelled   : %s\n", b->reason);
    printf("Mechanic    : %s\n", mn);
    printf("Inspection  : %s\n", b->inspection[0] ? b->inspection : "-");
    printf("Work summary: %s\n", b->workSummary[0] ? b->workSummary : "-");
    printf("Labour      : Rs. %.2f\n", b->labour);
    printf("Parts used  :\n");
    print_parts_lines(b->id);
    if (b->feedback[0]) printf("Feedback    : %s\n", b->feedback);
}

int pick_booking_range(int from, int to, const char *title, Booking *out) {
    static Booking a[MAX_BOOKINGS];
    int n = load_bookings(a), count = 0, id;
    header(title);
    for (int i = 0; i < n; i++) {
        if (a[i].status < from || a[i].status > to) continue;
        if (count == 0) print_booking_header();
        print_booking_row(&a[i]);
        count++;
    }
    if (count == 0) {
        if (from == to) printf("\nNo bookings are in the '%s' stage.\n", STATUS_NAME[from]);
        else printf("\nNo bookings are between the '%s' and '%s' stages.\n", STATUS_NAME[from], STATUS_NAME[to]);
        return 0;
    }
    if (!ask_int("\nEnter Booking ID (# to cancel): ", 1, 999999, &id)) { printf("Cancelled.\n"); return 0; }
    for (int i = 0; i < n; i++) {
        if (a[i].id == id && a[i].status >= from && a[i].status <= to) { *out = a[i]; return 1; }
    }
    printf("That Booking ID is not in the list above.\n");
    return 0;
}

int pick_booking(int status, int mechanicId, const char *title, Booking *out) {
    static Booking a[MAX_BOOKINGS];
    int n = load_bookings(a), count = 0, id;
    header(title);
    for (int i = 0; i < n; i++) {
        if (a[i].status != status) continue;
        if (mechanicId != 0 && a[i].mechanicId != mechanicId) continue;
        if (count == 0) print_booking_header();
        print_booking_row(&a[i]);
        count++;
    }
    if (count == 0) { printf("\nNo bookings are in the '%s' stage.\n", STATUS_NAME[status]); return 0; }
    if (!ask_int("\nEnter Booking ID (# to cancel): ", 1, 999999, &id)) { printf("Cancelled.\n"); return 0; }
    for (int i = 0; i < n; i++) {
        if (a[i].id == id && a[i].status == status && (mechanicId == 0 || a[i].mechanicId == mechanicId)) {
            *out = a[i];
            return 1;
        }
    }
    printf("That Booking ID is not in the list above.\n");
    return 0;
}

/* ------------------------------------------------------------ customer side */
static void print_estimate_block(const Booking *b) {
    char d[DATE_LEN];
    date_to_dmy(b->estDate, d);
    printf("Estimated Delivery Time: %d working days\n", b->estDays);
    printf("Expected Delivery Date : %s\n", d);
    printf("This is an ESTIMATE, not a guaranteed delivery date. The real time depends on the inspection,\n"
           "spare-part availability, workload and repair complexity. Sundays are not counted.\n");
}

void request_service(User *u) {                       /* CUS-03 */
    static Booking a[MAX_BOOKINGS];
    int vid, want, ids[MAX_BOOKING_SERVICES];
    char line[120], err[200];
    Vehicle v;
    Booking b;
    if (!has_role(u, ROLE_CUSTOMER)) return;
    header("REQUEST A SERVICE");
    if (show_my_vehicles(u->id) == 0) { printf("Add a vehicle first (Manage Vehicles).\n"); return; }
    ASK(ask_int("\nVehicle ID for the service (# to cancel): ", 1, 999999, &vid));
    if (!vehicle_by_id(vid, &v) || v.ownerId != u->id) { printf("That is not one of your vehicles.\n"); return; }

    int n = load_bookings(a);
    if (n >= MAX_BOOKINGS) { printf("Booking storage is full. Please contact the service center.\n"); return; }
    int active = count_active_services();
    if (active == 0 || list_services(1) == 0) { printf("\nNo services are available yet. Please contact the service center.\n"); return; }

    /* step 1: how many services (one booking carries them all) */
    printf("\nOne booking can carry up to %d services. They share ONE booking ID and ONE bill.\n", MAX_BOOKING_SERVICES);
    for (;;) {
        ASK(ask_int("\nHow many services do you want to add to this booking? (# to cancel): ", 1, 99, &want));
        if (want > MAX_BOOKING_SERVICES) { printf("  A booking can have at most %d services.\n", MAX_BOOKING_SERVICES); continue; }
        if (want > active) { printf("  Only %d service(s) are available right now.\n", active); continue; }
        break;
    }

    /* step 2: all service IDs in ONE line, checked completely before anything is saved */
    list_services(1);
    for (;;) {
        char prompt[100];
        snprintf(prompt, sizeof prompt, "\nEnter %d service ID%s separated by spaces (# to cancel): ", want, want == 1 ? "" : "s");
        ASK(ask_raw(prompt, line, sizeof line));
        if (!parse_service_ids(line, want, ids, err, sizeof err)) { printf("  %s\n", err); continue; }
        int ok = 1;
        for (int k = 0; k < want && ok; k++) {
            Service s;
            if (!service_by_id(ids[k], &s)) { printf("  Service ID %d does not exist.\n", ids[k]); ok = 0; }
            else if (!s.active) { printf("  Service ID %d is not available at the moment.\n", ids[k]); ok = 0; }
        }
        if (ok) break;
    }

    memset(&b, 0, sizeof b);
    for (int k = 0; k < want; k++) {
        Service s;
        if (!service_by_id(ids[k], &s) || booking_add_service(&b, &s) != ADD_OK) { printf("Could not build the booking. Nothing was saved.\n"); return; }
    }
    b.customerId = u->id;
    b.vehicleId = vid;
    b.status = ST_PENDING;
    today(b.bookingDate);
    booking_set_estimate(&b, b.bookingDate);

    int dup = booking_find_open_duplicate(a, n, &b);
    if (dup) { printf("\nYou already have an open booking (ID %d) for this vehicle with exactly the same services.\nA duplicate booking was not created.\n", dup); return; }

    header("BOOKING SUMMARY");
    printf("Vehicle : %s (%s %s)\n\n  %-4s %-26s %5s %14s\n", v.regNo, v.make, v.model, "ID", "Service", "Days", "Charge (Rs.)");
    for (int k = 0; k < b.serviceCount; k++) {
        Service s;
        char sn[NAME_LEN] = "?";
        int days = 0;
        if (service_by_id(b.serviceIds[k], &s)) { strcpy(sn, s.name); days = s.durationDays; }
        printf("  %-4d %-26.26s %5d %14.2f\n", b.serviceIds[k], sn, days, b.serviceCharges[k]);
    }
    printf("\nTotal Service Charges : Rs. %.2f\n", b.serviceCharge);
    print_estimate_block(&b);
    if (!ask_yes_no("\nConfirm booking? (y/n): ")) { printf("Booking cancelled. Nothing was saved.\n"); return; }

    b.id = db_next_id(a, sizeof(Booking), n);
    a[n] = b;
    if (save_bookings(a, n + 1)) {
        printf("\nBOOKING CONFIRMED!\n\n");
        printf("Booking ID             : %d\n", b.id);
        printf("Vehicle                : %s\n", v.regNo);
        printf("Selected Services      : %d\n", b.serviceCount);
        printf("Total Service Charges  : Rs. %.2f\n", b.serviceCharge);
        printf("Status                 : Pending\n\n");
        print_estimate_block(&b);
        printf("\nThe service center will review it soon. You will get ONE bill for the whole booking.\n");
    }
}

void view_my_bookings(User *u) {                      /* CUS-04 */
    static Booking a[MAX_BOOKINGS];
    int n = load_bookings(a), count = 0, id;
    if (!has_role(u, ROLE_CUSTOMER)) return;
    header("MY BOOKINGS");
    for (int i = 0; i < n; i++) {
        if (a[i].customerId != u->id) continue;
        if (count == 0) print_booking_header();
        print_booking_row(&a[i]);
        count++;
    }
    if (count == 0) { printf("\nYou have no bookings yet.\n"); return; }
    if (!ask_int("\nEnter a Booking ID for full details (0 = back): ", 0, 999999, &id) || id == 0) return;
    for (int i = 0; i < n; i++)
        if (a[i].id == id && a[i].customerId == u->id) { print_booking_detail(&a[i]); return; }
    printf("That is not one of your bookings.\n");
}

void cancel_booking(User *u) {                        /* customer cancels before inspection */
    static Booking a[MAX_BOOKINGS];
    int n = load_bookings(a), count = 0, id;
    if (!has_role(u, ROLE_CUSTOMER)) return;
    header("CANCEL A BOOKING");
    for (int i = 0; i < n; i++) {
        if (a[i].customerId != u->id || !status_transition_ok(a[i].status, ST_CANCELLED)) continue;
        if (count == 0) print_booking_header();
        print_booking_row(&a[i]);
        count++;
    }
    if (count == 0) { printf("\nYou have no bookings that can be cancelled (only Pending or Approved ones).\n"); return; }
    ASK(ask_int("\nBooking ID to cancel (# to go back): ", 1, 999999, &id));
    for (int i = 0; i < n; i++) {
        if (a[i].id != id || a[i].customerId != u->id || !status_transition_ok(a[i].status, ST_CANCELLED)) continue;
        if (!ask_yes_no("Cancel this booking? (y/n): ")) { printf("Booking kept.\n"); return; }
        booking_set_status(&a[i], ST_CANCELLED);
        snprintf(a[i].reason, sizeof a[i].reason, "Cancelled by the customer");
        if (save_bookings(a, n)) printf("Booking %d is cancelled.\n", id);
        return;
    }
    printf("That booking cannot be cancelled (not yours, or work has already started).\n");
}

void service_history(User *u) {                       /* CUS-05 */
    static Vehicle vs[MAX_VEHICLES];
    static Booking bs[MAX_BOOKINGS];
    int vn = load_vehicles(vs), bn = load_bookings(bs), found = 0;
    if (!has_role(u, ROLE_CUSTOMER)) return;
    header("MY SERVICE HISTORY");
    for (int i = 0; i < vn; i++) {
        if (vs[i].ownerId != u->id) continue;
        int shown = 0;
        for (int j = 0; j < bn; j++) {
            if (bs[j].vehicleId != vs[i].id || !status_work_done(bs[j].status)) continue;
            if (!shown) printf("\nVehicle %s (%s %s)\n", vs[i].regNo, vs[i].make, vs[i].model);
            Bill bl;
            char sn[NAME_LEN + 12];
            booking_services_label(&bs[j], sn, sizeof sn);
            printf("  Booking %d | %s | completed %s | %s", bs[j].id, sn, bs[j].completedDate, STATUS_NAME[bs[j].status]);
            if (bill_by_booking(bs[j].id, &bl)) printf(" | Bill Rs. %.2f (%s)", bl.total, bl.paid ? "Paid" : "Unpaid");
            printf("\n    Work: %s\n", bs[j].workSummary);
            shown = 1;
            found = 1;
        }
    }
    if (!found) printf("\nNo completed services yet.\n");
}

void give_feedback(User *u) {
    static Booking a[MAX_BOOKINGS];
    int n = load_bookings(a), count = 0, id;
    if (!has_role(u, ROLE_CUSTOMER)) return;
    header("GIVE FEEDBACK");
    for (int i = 0; i < n; i++) {
        if (a[i].customerId != u->id || a[i].status != ST_CLOSED || a[i].feedback[0]) continue;
        if (count == 0) print_booking_header();
        print_booking_row(&a[i]);
        count++;
    }
    if (count == 0) { printf("\nNo closed jobs are waiting for your feedback.\n"); return; }
    ASK(ask_int("\nBooking ID (# to cancel): ", 1, 999999, &id));
    for (int i = 0; i < n; i++) {
        if (a[i].id == id && a[i].customerId == u->id && a[i].status == ST_CLOSED && !a[i].feedback[0]) {
            ASK(ask_field("Your feedback (max 100 characters): ", a[i].feedback, FLD_TEXT, 100));
            if (save_bookings(a, n)) printf("Thank you! Feedback saved.\n");
            return;
        }
    }
    printf("That booking is not available for feedback (one feedback per closed job).\n");
}
