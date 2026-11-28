#include "service_center.h"
#include "booking.h"
#include "storage.h"
#include "validation.h"
#include "auth.h"

/* ------------------------------------------------------------ catalogs (SC-04) */
int list_services(int onlyActive) {
    static Service a[MAX_SERVICES];
    int n = load_services(a), count = 0;
    for (int i = 0; i < n; i++) {
        if (onlyActive && !a[i].active) continue;
        if (count == 0) {
            printf("\n%-5s %-22s %-10s %-5s %-8s %s\n", "ID", "Service", "Charge", "Days", "Status", "Description");
            printf("------------------------------------------------------------------------------\n");
        }
        printf("%-5d %-22.22s %-10.2f %-5d %-8s %.30s\n", a[i].id, a[i].name, a[i].charge, a[i].durationDays,
               a[i].active ? "Active" : "Off", a[i].description);
        count++;
    }
    if (count == 0) printf("\nNo services in the catalog.\n");
    else printf("(Days = estimated working days; Sundays are not counted)\n");
    return count;
}

int list_parts(int onlyActive) {
    static Part a[MAX_PARTS];
    int n = load_parts(a), count = 0;
    for (int i = 0; i < n; i++) {
        if (onlyActive && !a[i].active) continue;
        if (count == 0) {
            printf("\n%-5s %-26s %-12s %-8s\n", "ID", "Part", "Unit price", "Status");
            printf("------------------------------------------------------\n");
        }
        printf("%-5d %-26.26s %-12.2f %-8s\n", a[i].id, a[i].name, a[i].unitPrice, a[i].active ? "Active" : "Off");
        count++;
    }
    if (count == 0) printf("\nNo parts in the catalog.\n");
    return count;
}

static void add_service(void) {
    static Service a[MAX_SERVICES];
    int n = load_services(a);
    Service s;
    memset(&s, 0, sizeof s);
    if (n >= MAX_SERVICES) { printf("Service catalog is full.\n"); return; }
    printf("(type # at any prompt to cancel)\n");
    ASK(ask_field("Service name: ", s.name, FLD_TEXT, 40));
    for (int i = 0; i < n; i++)
        if (equals_nocase(a[i].name, s.name)) { printf("A service with this name already exists.\n"); return; }
    ASK(ask_field("Description: ", s.description, FLD_TEXT, 100));
    ASK(ask_double("Service charge (Rs.): ", 1, 1000000, &s.charge));
    ASK(ask_int("Estimated duration in working days (1-30): ", 1, MAX_SERVICE_DAYS, &s.durationDays));
    s.id = db_next_id(a, sizeof(Service), n);
    s.active = 1;
    a[n] = s;
    if (save_services(a, n + 1)) printf("Service added. ID = %d\n", s.id);
}

static void update_service(void) {
    static Service a[MAX_SERVICES];
    int id, idx = -1;
    if (list_services(0) == 0) return;
    ASK(ask_int("\nService ID to update (# to cancel): ", 1, 999999, &id));
    int n = load_services(a);
    for (int i = 0; i < n; i++) if (a[i].id == id) idx = i;
    if (idx < 0) { printf("Invalid service ID.\n"); return; }
    Service s = a[idx];
    printf("Enter new details. (Old bookings keep the charge and delivery estimate they were booked with.)\n");
    ASK(ask_field("Service name: ", s.name, FLD_TEXT, 40));
    for (int i = 0; i < n; i++)
        if (i != idx && equals_nocase(a[i].name, s.name)) { printf("Another service already has this name.\n"); return; }
    ASK(ask_field("Description: ", s.description, FLD_TEXT, 100));
    ASK(ask_double("Service charge (Rs.): ", 1, 1000000, &s.charge));
    ASK(ask_int("Estimated duration in working days (1-30): ", 1, MAX_SERVICE_DAYS, &s.durationDays));
    a[idx] = s;
    if (save_services(a, n)) printf("Service updated.\n");
}

static void toggle_service(void) {
    static Service a[MAX_SERVICES];
    int id, idx = -1;
    if (list_services(0) == 0) return;
    ASK(ask_int("\nService ID to switch Active/Off (# to cancel): ", 1, 999999, &id));
    int n = load_services(a);
    for (int i = 0; i < n; i++) if (a[i].id == id) idx = i;
    if (idx < 0) { printf("Invalid service ID.\n"); return; }
    a[idx].active = !a[idx].active;
    if (save_services(a, n)) printf("Service is now %s.\n", a[idx].active ? "Active" : "Off");
}

static void add_part(void) {
    static Part a[MAX_PARTS];
    int n = load_parts(a);
    Part p;
    memset(&p, 0, sizeof p);
    if (n >= MAX_PARTS) { printf("Part catalog is full.\n"); return; }
    printf("(type # at any prompt to cancel)\n");
    ASK(ask_field("Part name: ", p.name, FLD_TEXT, 40));
    for (int i = 0; i < n; i++)
        if (equals_nocase(a[i].name, p.name)) { printf("A part with this name already exists.\n"); return; }
    ASK(ask_double("Unit price (Rs.): ", 1, 1000000, &p.unitPrice));
    p.id = db_next_id(a, sizeof(Part), n);
    p.active = 1;
    a[n] = p;
    if (save_parts(a, n + 1)) printf("Part added. ID = %d\n", p.id);
}

static void update_part(void) {
    static Part a[MAX_PARTS];
    int id, idx = -1;
    if (list_parts(0) == 0) return;
    ASK(ask_int("\nPart ID to update (# to cancel): ", 1, 999999, &id));
    int n = load_parts(a);
    for (int i = 0; i < n; i++) if (a[i].id == id) idx = i;
    if (idx < 0) { printf("Invalid part ID.\n"); return; }
    Part p = a[idx];
    ASK(ask_field("Part name: ", p.name, FLD_TEXT, 40));
    for (int i = 0; i < n; i++)
        if (i != idx && equals_nocase(a[i].name, p.name)) { printf("Another part already has this name.\n"); return; }
    ASK(ask_double("Unit price (Rs.): ", 1, 1000000, &p.unitPrice));
    a[idx] = p;
    if (save_parts(a, n)) printf("Part updated.\n");
}

static void toggle_part(void) {
    static Part a[MAX_PARTS];
    int id, idx = -1;
    if (list_parts(0) == 0) return;
    ASK(ask_int("\nPart ID to switch Active/Off (# to cancel): ", 1, 999999, &id));
    int n = load_parts(a);
    for (int i = 0; i < n; i++) if (a[i].id == id) idx = i;
    if (idx < 0) { printf("Invalid part ID.\n"); return; }
    a[idx].active = !a[idx].active;
    if (save_parts(a, n)) printf("Part is now %s.\n", a[idx].active ? "Active" : "Off");
}

static void catalog_menu(int isService) {
    for (;;) {
        header(isService ? "MANAGE SERVICES" : "MANAGE SPARE PARTS");
        printf("1. View all\n2. Add new\n3. Update\n4. Switch Active/Off\n0. Back\n");
        int c = get_choice(4);
        if (c == 0) return;
        if (isService) {
            if (c == 1) list_services(0); else if (c == 2) add_service();
            else if (c == 3) update_service(); else toggle_service();
        } else {
            if (c == 1) list_parts(0); else if (c == 2) add_part();
            else if (c == 3) update_part(); else toggle_part();
        }
        pause_enter();
    }
}

/* ------------------------------------------------------------ booking steps */
static void review_pending(void) {                    /* SC-01: view pending list */
    static Booking a[MAX_BOOKINGS];
    int n = load_bookings(a), count = 0, id;
    header("PENDING BOOKINGS");
    for (int i = 0; i < n; i++) {
        if (a[i].status != ST_PENDING) continue;
        if (count == 0) print_booking_header();
        print_booking_row(&a[i]);
        count++;
    }
    if (count == 0) { printf("\nNo pending bookings.\n"); return; }
    if (!ask_int("\nBooking ID to review in detail (0 = back): ", 0, 999999, &id) || id == 0) return;
    for (int i = 0; i < n; i++)
        if (a[i].id == id) { print_booking_detail(&a[i]); return; }
    printf("Booking not found.\n");
}

static void approve_booking(void) {                   /* SC-01 */
    Booking b;
    if (!pick_booking(ST_PENDING, 0, "APPROVE BOOKING", &b)) return;
    print_booking_detail(&b);
    if (!ask_yes_no("\nApprove this booking? (y/n): ")) { printf("Not approved.\n"); return; }
    if (!booking_set_status(&b, ST_APPROVED)) { printf("This booking cannot be approved from its current status.\n"); return; }
    if (booking_save(&b)) printf("Booking %d approved.\n", b.id);
}

static void reject_booking(void) {                    /* SC-01: reject with a reason the customer can read */
    Booking b;
    if (!pick_booking(ST_PENDING, 0, "REJECT BOOKING", &b)) return;
    print_booking_detail(&b);
    ASK(ask_field("\nReason for rejection (max 100 chars): ", b.reason, FLD_TEXT, 100));
    if (!ask_yes_no("Reject this booking? (y/n): ")) { printf("Not rejected.\n"); return; }
    if (!booking_set_status(&b, ST_REJECTED)) { printf("This booking cannot be rejected from its current status.\n"); return; }
    if (booking_save(&b)) printf("Booking %d rejected. The customer will see the reason.\n", b.id);
}

static void record_inspection(void) {                 /* SC-02 */
    Booking b;
    if (!pick_booking(ST_APPROVED, 0, "RECORD INSPECTION (Approved bookings)", &b)) return;
    ASK(ask_field("Inspection findings (max 100 chars): ", b.inspection, FLD_TEXT, 100));
    if (!booking_set_status(&b, ST_INSPECTION)) { printf("This booking cannot be inspected from its current status.\n"); return; }
    if (booking_save(&b)) printf("Inspection saved. Booking %d status: Inspection.\n", b.id);
}

static void assign_mechanic(void) {                   /* SC-03 */
    static User us[MAX_USERS];
    Booking b;
    int mid, count = 0;
    if (!pick_booking(ST_INSPECTION, 0, "ASSIGN MECHANIC (Inspected bookings)", &b)) return;
    int n = load_users(us);
    printf("\nActive mechanics:\n%-5s %-16s %-24s %s\n", "ID", "User ID", "Name", "Open jobs");
    for (int i = 0; i < n; i++)
        if (us[i].role == ROLE_MECHANIC && us[i].active) {
            printf("%-5d %-16s %-24.24s %d\n", us[i].id, us[i].loginId, us[i].name, count_open_jobs(us[i].id));
            count++;
        }
    if (count == 0) { printf("No active mechanic exists. Ask the Admin to create one.\n"); return; }
    ASK(ask_int("\nMechanic ID (# to cancel): ", 1, 999999, &mid));
    User m;
    if (!user_by_id(mid, &m) || m.role != ROLE_MECHANIC || !m.active) { printf("Invalid mechanic ID.\n"); return; }
    if (!booking_set_status(&b, ST_ASSIGNED)) { printf("This booking cannot be assigned from its current status.\n"); return; }
    b.mechanicId = mid;
    if (booking_save(&b)) printf("Booking %d assigned to %s. Status: Assigned.\n", b.id, m.name);
}

static void update_estimate(void) {                   /* delivery delayed: move the estimate later, keep the first one */
    Booking b;
    int extra;
    char reason[TEXT_LEN];
    if (!pick_booking_range(ST_APPROVED, ST_INPROGRESS, "UPDATE DELIVERY ESTIMATE (jobs not yet completed)", &b)) return;
    printf("\nCurrent estimate:\n");
    print_estimate_info(&b);
    if (b.estDate[0] == '\0') { printf("This booking has no stored estimate, so it cannot be revised.\n"); return; }
    ASK(ask_int("\nExtra working days to add (1-30, # to cancel): ", 1, MAX_SERVICE_DAYS, &extra));
    ASK(ask_field("Reason for the delay (max 100 chars): ", reason, FLD_TEXT, 100));
    if (!ask_yes_no("Update the estimate? (y/n): ")) { printf("Estimate not changed.\n"); return; }
    if (!booking_revise_estimate(&b, extra, reason)) { printf("The estimate could not be revised.\n"); return; }
    if (booking_save(&b)) {
        printf("Estimate updated.\n");
        print_estimate_info(&b);
    }
}

static void view_all_bookings(void) {
    static Booking a[MAX_BOOKINGS];
    int n = load_bookings(a), id;
    header("ALL BOOKINGS");
    if (n == 0) { printf("\nNo bookings yet.\n"); return; }
    print_booking_header();
    for (int i = 0; i < n; i++) print_booking_row(&a[i]);
    if (!ask_int("\nBooking ID for full details (0 = back): ", 0, 999999, &id) || id == 0) return;
    for (int i = 0; i < n; i++)
        if (a[i].id == id) { print_booking_detail(&a[i]); return; }
    printf("Booking not found.\n");
}

void service_center_menu(User *u) {
    if (!has_role(u, ROLE_STAFF)) return;
    for (;;) {
        header("SERVICE CENTER MENU");
        printf("Logged in: %s\n\n", u->name);
        printf(" 1. Review pending bookings\n 2. Approve booking\n 3. Reject booking\n 4. Record inspection findings\n"
               " 5. Assign mechanic\n 6. Update delivery estimate (delays)\n 7. View all bookings\n"
               " 8. Manage services (charge, days)\n 9. Manage spare parts\n10. Change password\n 0. Logout\n");
        switch (get_choice(10)) {
            case 1: review_pending(); break;
            case 2: approve_booking(); break;
            case 3: reject_booking(); break;
            case 4: record_inspection(); break;
            case 5: assign_mechanic(); break;
            case 6: update_estimate(); break;
            case 7: view_all_bookings(); break;
            case 8: catalog_menu(1); continue;
            case 9: catalog_menu(0); continue;
            case 10: change_password(u); break;
            case 0: printf("Logged out.\n"); return;
        }
        pause_enter();
    }
}
