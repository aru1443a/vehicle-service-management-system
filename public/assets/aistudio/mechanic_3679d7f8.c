#include "mechanic.h"
#include "booking.h"
#include "service_center.h"
#include "storage.h"
#include "validation.h"
#include "auth.h"

static void view_my_jobs(User *u) {                   /* MEC-01 */
    static Booking a[MAX_BOOKINGS];
    int n = load_bookings(a), count = 0, id;
    header("MY ASSIGNED JOBS");
    for (int i = 0; i < n; i++) {
        if (a[i].mechanicId != u->id) continue;
        if (count == 0) print_booking_header();
        print_booking_row(&a[i]);
        count++;
    }
    if (count == 0) { printf("\nNo jobs are assigned to you.\n"); return; }
    if (!ask_int("\nBooking ID for details (0 = back): ", 0, 999999, &id) || id == 0) return;
    for (int i = 0; i < n; i++)
        if (a[i].id == id && a[i].mechanicId == u->id) { print_booking_detail(&a[i]); return; }
    printf("That job is not assigned to you.\n");
}

static void start_work(User *u) {                     /* Assigned -> In Progress */
    Booking b;
    if (!pick_booking(ST_ASSIGNED, u->id, "START SERVICE WORK (Assigned jobs)", &b)) return;
    print_booking_detail(&b);
    if (!booking_set_status(&b, ST_INPROGRESS)) { printf("This job cannot be started from its current status.\n"); return; }
    if (booking_save(&b)) printf("Booking %d is now In Progress.\n", b.id);
}

static void record_work(User *u) {                    /* MEC-02 */
    static PartUsage us[MAX_USAGE];
    Booking b;
    if (!pick_booking(ST_INPROGRESS, u->id, "RECORD WORK DETAILS (In Progress jobs)", &b)) return;

    printf("\nCurrent details of this job:\n");
    print_booking_detail(&b);
    printf("\n(type # at any prompt to cancel)\n");
    ASK(ask_field("Work summary (max 100 chars): ", b.workSummary, FLD_TEXT, 100));
    ASK(ask_double("Labour amount (Rs., 0 allowed): ", 0, 1000000, &b.labour));
    if (!booking_save(&b)) return;
    printf("Work summary and labour saved.\n");

    int n = load_usage(us);
    int existing = 0;
    for (int i = 0; i < n; i++) if (us[i].bookingId == b.id) existing++;
    if (existing > 0 && ask_yes_no("Parts are already recorded. Clear them and re-enter? (y/n): ")) {
        int k = 0;
        for (int i = 0; i < n; i++) if (us[i].bookingId != b.id) us[k++] = us[i];
        n = k;
        if (!save_usage(us, n)) return;
        printf("Old part lines cleared.\n");
    }

    while (ask_yes_no("Add a part used on this job? (y/n): ")) {
        int pid, qty;
        Part p;
        if (list_parts(1) == 0) { printf("No parts available in the catalog.\n"); break; }
        if (!ask_int("Part ID (# to stop): ", 1, 999999, &pid)) break;
        if (!part_by_id(pid, &p) || !p.active) { printf("Invalid part ID.\n"); continue; }
        if (!ask_int("Quantity (1-100): ", 1, 100, &qty)) break;
        if (n >= MAX_USAGE) { printf("Part-usage storage is full.\n"); break; }
        PartUsage line;
        line.id = db_next_id(us, sizeof(PartUsage), n);
        line.bookingId = b.id;
        line.partId = pid;
        line.qty = qty;
        line.unitPrice = p.unitPrice;                 /* price captured now */
        us[n] = line;
        if (save_usage(us, n + 1)) { n++; printf("Added: %s x %d @ Rs. %.2f\n", p.name, qty, p.unitPrice); }
    }
}

static void complete_job(User *u) {                   /* MEC-03 */
    Booking b;
    if (!pick_booking(ST_INPROGRESS, u->id, "COMPLETE JOB (In Progress jobs)", &b)) return;
    if (b.workSummary[0] == '\0') {
        printf("Cannot complete: record the work summary first (menu option 3).\n");
        return;
    }
    print_booking_detail(&b);
    if (!ask_yes_no("\nMark this job as Completed? (y/n): ")) { printf("Not completed.\n"); return; }
    if (!booking_set_status(&b, ST_COMPLETED)) { printf("This job cannot be completed from its current status.\n"); return; }
    today(b.completedDate);                           /* actual completion date */
    if (booking_save(&b)) printf("Booking %d is now Completed. The Admin can bill it.\n", b.id);
}

void mechanic_menu(User *u) {
    if (!has_role(u, ROLE_MECHANIC)) return;
    for (;;) {
        header("MECHANIC MENU");
        printf("Logged in: %s\n\n", u->name);
        printf(" 1. View my assigned jobs\n 2. Start service work\n 3. Record work details (summary, labour, parts)\n"
               " 4. Complete job\n 5. Change password\n 0. Logout\n");
        switch (get_choice(5)) {
            case 1: view_my_jobs(u); break;
            case 2: start_work(u); break;
            case 3: record_work(u); break;
            case 4: complete_job(u); break;
            case 5: change_password(u); break;
            case 0: printf("Logged out.\n"); return;
        }
        pause_enter();
    }
}
