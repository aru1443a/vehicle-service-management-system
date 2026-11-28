#include "reports.h"
#include "models.h"
#include "storage.h"
#include "validation.h"
#include "booking.h"
#include "auth.h"

void view_reports(const User *admin) {
    static Booking bk[MAX_BOOKINGS];
    static Bill bl[MAX_BILLS];
    char from[DATE_LEN], to[DATE_LEN];
    if (!has_role(admin, ROLE_ADMIN)) return;
    header("SUMMARY REPORT (date range)");
    printf("(type # to cancel)\n");
    ASK(ask_field("From date (YYYY-MM-DD): ", from, FLD_DATE, 10));
    for (;;) {
        ASK(ask_field("To date   (YYYY-MM-DD): ", to, FLD_DATE, 10));
        if (strcmp(to, from) >= 0) break;
        printf("  'To' date must not be before the 'From' date.\n");
    }

    int bn = load_bookings(bk), ln = load_bills(bl), jobs = 0, bills = 0;
    double revenue = 0, collected = 0;

    printf("\nCOMPLETED JOBS from %s to %s\n", from, to);
    for (int i = 0; i < bn; i++) {
        if (!status_work_done(bk[i].status)) continue;
        if (strcmp(bk[i].completedDate, from) < 0 || strcmp(bk[i].completedDate, to) > 0) continue;
        if (jobs == 0) print_booking_header();
        print_booking_row(&bk[i]);
        jobs++;
    }
    if (jobs == 0) printf("  (none)\n");

    printf("\nISSUED BILLS from %s to %s\n", from, to);
    for (int i = 0; i < ln; i++) {
        if (strcmp(bl[i].billDate, from) < 0 || strcmp(bl[i].billDate, to) > 0) continue;
        if (bills == 0) printf("%-8s %-10s %-12s %12s  %s\n", "Bill ID", "Booking", "Date", "Total (Rs.)", "Payment");
        printf("%-8d %-10d %-12s %12.2f  %s\n", bl[i].id, bl[i].bookingId, bl[i].billDate, bl[i].total, bl[i].paid ? "Paid" : "Unpaid");
        revenue += bl[i].total;
        if (bl[i].paid) collected += bl[i].total;
        bills++;
    }
    if (bills == 0) printf("  (none)\n");

    int perStatus[STATUS_COUNT] = { 0 }, booked = 0;
    for (int i = 0; i < bn; i++) {
        if (strcmp(bk[i].bookingDate, from) < 0 || strcmp(bk[i].bookingDate, to) > 0) continue;
        if (bk[i].status >= ST_PENDING && bk[i].status < STATUS_COUNT) perStatus[bk[i].status]++;
        booked++;
    }
    printf("\nBOOKING STATISTICS (bookings made from %s to %s)\n", from, to);
    for (int st = 0; st < STATUS_COUNT; st++) printf("  %-12s : %d\n", STATUS_NAME[st], perStatus[st]);
    printf("  %-12s : %d\n", "Total", booked);

    printf("\nSUMMARY: %d completed job(s), %d bill(s), total billed Rs. %.2f, paid Rs. %.2f\n", jobs, bills, round2(revenue), round2(collected));
}
