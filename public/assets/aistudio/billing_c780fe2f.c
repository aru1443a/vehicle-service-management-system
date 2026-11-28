#include "billing.h"
#include "booking.h"
#include "storage.h"
#include "validation.h"
#include "auth.h"

/* ---------------------------------------------------------------- bill + payment logic */
/* LOGIC-BEGIN */
double bill_calculate(double serviceTotal, double labour, double parts) {
    return round2(serviceTotal + labour + parts);
}

const char *payment_mode_name(int mode) {
    switch (mode) {
        case PAY_UPI:        return "UPI";
        case PAY_CARD:       return "Card";
        case PAY_NETBANKING: return "Net Banking";
        case PAY_CASH:       return "Cash at counter";
        default:             return "-";
    }
}

int payment_details_valid(int mode, const char *text) {
    size_t len = strlen(text);
    if (mode == PAY_UPI) {                       /* name@bank : exactly one '@', not first or last */
        const char *at = strchr(text, '@');
        return at != NULL && at != text && at[1] != '\0' && strchr(at + 1, '@') == NULL;
    }
    if (mode == PAY_CARD) {                      /* 16 digits */
        if (len != 16) return 0;
        for (size_t i = 0; i < len; i++)
            if (text[i] < '0' || text[i] > '9') return 0;
        return 1;
    }
    return mode == PAY_NETBANKING || mode == PAY_CASH;
}

int bill_pay(Bill *b, int mode, const char *date) {
    if (b->paid) return 0;
    if (mode < PAY_UPI || mode > PAY_CASH) return -1;
    b->paid = 1;
    b->payMode = mode;
    snprintf(b->payDate, sizeof b->payDate, "%s", date);
    snprintf(b->payRef, sizeof b->payRef, "TXN%03d%03d", b->id % 1000, b->bookingId % 1000);
    return 1;
}
/* LOGIC-END */

/* parts table of the final bill: Part ID, name, quantity, unit price, line total */
static void print_bill_parts(int bookingId) {
    static PartUsage a[MAX_USAGE];
    int n = load_usage(a), count = 0;
    for (int i = 0; i < n; i++) {
        if (a[i].bookingId != bookingId) continue;
        Part p;
        char pn[NAME_LEN] = "?";
        if (part_by_id(a[i].partId, &p)) strcpy(pn, p.name);
        if (count == 0) printf("  %-7s %-20s %4s %11s %12s\n", "Part ID", "Part name", "Qty", "Unit price", "Amount");
        printf("  %-7d %-20.20s %4d %11.2f %12.2f\n", a[i].partId, pn, a[i].qty, a[i].unitPrice, round2(a[i].qty * a[i].unitPrice));
        count++;
    }
    if (count == 0) printf("  (no spare parts used)\n");
}

void print_bill(const Bill *b) {
    Booking bk;
    Vehicle v;
    User cu;
    int haveBooking = booking_by_id(b->bookingId, &bk);
    printf("\n==================================================\n");
    printf("            VEHICLE SERVICE - FINAL BILL\n");
    printf("==================================================\n");
    char dmy[DATE_LEN];
    date_to_dmy(b->billDate, dmy);
    printf("%-11s : %-10d %s : %s\n", "Bill No.", b->id, "Bill date", dmy);
    printf("--------------------------------------------------\n");
    if (!haveBooking) {
        printf("(booking record %d was not found)\n", b->bookingId);
    } else {
        printf("CUSTOMER\n");
        if (user_by_id(bk.customerId, &cu)) {
            printf("%-11s : %s\n%-11s : %d\n%-11s : %s\n", "Name", cu.name, "Customer ID", cu.id, "Contact No.", cu.phone);
        } else {
            printf("%-11s : (customer record not found)\n%-11s : %d\n", "Name", "Customer ID", bk.customerId);
        }
        printf("\nVEHICLE\n");
        if (vehicle_by_id(bk.vehicleId, &v)) {
            printf("%-11s : %s\n%-11s : %s\n%-11s : %s\n%-11s : %s\n", "Reg. No.", v.regNo, "Make", v.make, "Model", v.model, "Type", v.type);
        } else {
            printf("(vehicle record not found)\n");
        }
        printf("\nBOOKING\n");
        char bd[DATE_LEN];
        date_to_dmy(bk.bookingDate, bd);
        printf("%-13s : %d\n%-13s : %s\n", "Booking ID", bk.id, "Booked on", bd);
        print_estimate_info(&bk);
        printf("--------------------------------------------------\n");
        printf("BOOKED SERVICES (%d in this booking)\n", bk.serviceCount);
        printf("  %-4s %-28s %14s\n", "ID", "Service", "Charge (Rs.)");
        for (int i = 0; i < bk.serviceCount; i++) {
            Service sv;
            char sn[NAME_LEN] = "?";
            if (service_by_id(bk.serviceIds[i], &sv)) strcpy(sn, sv.name);
            printf("  %-4d %-28.28s %14.2f\n", bk.serviceIds[i], sn, bk.serviceCharges[i]);
        }
    }
    printf("%-22s : Rs. %10.2f\n", "Total service charges", b->serviceCharge);
    printf("--------------------------------------------------\n");
    printf("LABOUR CHARGES        : Rs. %10.2f\n", b->labour);
    printf("--------------------------------------------------\n");
    printf("SPARE PARTS\n");
    print_bill_parts(b->bookingId);
    printf("%-22s : Rs. %10.2f\n", "Total spare parts", b->partsAmount);
    printf("--------------------------------------------------\n");
    printf("%-22s : Rs. %10.2f\n", "Service Charges", b->serviceCharge);
    printf("%-22s : Rs. %10.2f\n", "+ Labour Charges", b->labour);
    printf("%-22s : Rs. %10.2f\n", "+ Spare Parts Charges", b->partsAmount);
    printf("--------------------------------------------------\n");
    printf("%-22s : Rs. %10.2f\n", "TOTAL BILL", b->total);
    printf("--------------------------------------------------\n");
    printf("%-21s : %s\n", "Payment Status", b->paid ? "PAID" : "UNPAID");
    printf("%-21s : %s\n", "Payment Mode", b->paid ? payment_mode_name(b->payMode) : "-");
    printf("%-21s : %s\n", "Transaction Reference", b->paid ? b->payRef : "-");
    if (b->paid) {
        date_to_dmy(b->payDate, dmy);
        printf("%-21s : %s\n", "Paid on", dmy);
    }
    printf("==================================================\n");
}

void generate_bill(const User *admin) {               /* ADM-02: ONE combined bill per booking */
    static Bill bills[MAX_BILLS];
    Booking b;
    if (!has_role(admin, ROLE_ADMIN)) return;
    if (!pick_booking(ST_COMPLETED, 0, "GENERATE BILL (Completed jobs)", &b)) return;
    int n = load_bills(bills);
    if (n >= MAX_BILLS) { printf("Bill storage is full.\n"); return; }
    if (bill_by_booking(b.id, NULL)) { printf("A bill already exists for this booking.\n"); return; }
    if (b.serviceCount < 1) { printf("This booking has no services - cannot bill it.\n"); return; }

    Bill bl;
    memset(&bl, 0, sizeof bl);
    bl.id = db_next_id(bills, sizeof(Bill), n);
    bl.bookingId = b.id;
    bl.serviceCharge = booking_services_total(&b);      /* the prices stored in the booking, all services together */
    bl.labour = b.labour;
    bl.partsAmount = parts_total(b.id);
    bl.total = bill_calculate(bl.serviceCharge, bl.labour, bl.partsAmount);
    today(bl.billDate);
    print_bill(&bl);

    if (!ask_yes_no("Issue this bill? (y/n): ")) { printf("Bill not issued.\n"); return; }
    if (!booking_set_status(&b, ST_BILLED)) { printf("This booking cannot be billed from its current status.\n"); return; }
    bills[n] = bl;
    if (!save_bills(bills, n + 1)) return;
    if (booking_save(&b)) printf("Bill issued. Booking %d is now Billed.\n", b.id);
}

void close_job(const User *admin) {                   /* ADM-03 */
    Booking b;
    if (!has_role(admin, ROLE_ADMIN)) return;
    if (!pick_booking(ST_BILLED, 0, "CLOSE JOB (Billed jobs)", &b)) return;
    Bill bl;
    if (!bill_by_booking(b.id, &bl)) { printf("No saved bill found - cannot close.\n"); return; }
    if (!bl.paid) { printf("The bill of Rs. %.2f is not paid yet. The customer must pay it first.\n", bl.total); return; }
    if (!ask_yes_no("Close this job? (y/n): ")) { printf("Not closed.\n"); return; }
    if (!booking_set_status(&b, ST_CLOSED)) { printf("This booking cannot be closed from its current status.\n"); return; }
    if (booking_save(&b)) printf("Booking %d is now Closed. Bill and history are kept.\n", b.id);
}

void pay_bill(User *u) {                              /* simulated payment of the single bill */
    static Booking a[MAX_BOOKINGS];
    static Bill bills[MAX_BILLS];
    int n = load_bookings(a), bn = load_bills(bills), count = 0, id, mode;
    if (!has_role(u, ROLE_CUSTOMER)) return;
    header("PAY BILL (simulated - no real money is taken)");
    for (int i = 0; i < n; i++) {
        Bill t;
        if (a[i].customerId != u->id || a[i].status != ST_BILLED) continue;
        if (!bill_by_booking(a[i].id, &t) || t.paid) continue;
        if (count == 0) printf("\n%-10s %-8s %-10s %12s\n", "Booking", "Bill", "Services", "Total (Rs.)");
        printf("%-10d %-8d %-10d %12.2f\n", a[i].id, t.id, a[i].serviceCount, t.total);
        count++;
    }
    if (count == 0) { printf("\nYou have no unpaid bills.\n"); return; }
    ASK(ask_int("\nBooking ID to pay (# to cancel): ", 1, 999999, &id));
    for (int i = 0; i < bn; i++) {
        if (bills[i].bookingId != id) continue;
        Booking bk;
        if (!booking_by_id(id, &bk) || bk.customerId != u->id || bk.status != ST_BILLED) break;
        if (bills[i].paid) { printf("This bill is already paid.\n"); return; }
        print_bill(&bills[i]);
        printf("\nPayment mode:\n 1. UPI\n 2. Card\n 3. Net Banking\n 4. Cash at counter\n");
        ASK(ask_int("Choose (# to cancel): ", 1, 4, &mode));
        char detail[40] = "";
        if (mode == PAY_UPI || mode == PAY_CARD) {
            for (;;) {
                ASK(ask_raw(mode == PAY_UPI ? "UPI ID (name@bank): " : "Card number (16 digits, not stored): ", detail, sizeof detail));
                if (payment_details_valid(mode, detail)) break;
                printf("  Invalid %s.\n", mode == PAY_UPI ? "UPI ID" : "card number");
            }
        }
        memset(detail, 0, sizeof detail);                 /* payment details are never kept */
        if (!ask_yes_no("Pay the full amount now? (y/n): ")) { printf("Payment cancelled.\n"); return; }
        char d[DATE_LEN];
        today(d);
        printf("Processing payment... ");
        if (bill_pay(&bills[i], mode, d) != 1) { printf("failed.\n"); return; }
        if (!save_bills(bills, bn)) return;
        printf("SUCCESS\nPaid Rs. %.2f by %s. Reference: %s\n", bills[i].total, payment_mode_name(mode), bills[i].payRef);
        return;
    }
    printf("That booking has no unpaid bill of yours.\n");
}

void view_my_bill(User *u) {                          /* CUS-04 */
    static Booking a[MAX_BOOKINGS];
    int n = load_bookings(a), count = 0, id;
    Bill bl;
    if (!has_role(u, ROLE_CUSTOMER)) return;
    header("MY BILLS (FINAL BILL)");
    for (int i = 0; i < n; i++) {
        if (a[i].customerId != u->id || (a[i].status != ST_BILLED && a[i].status != ST_CLOSED)) continue;
        if (count == 0) print_booking_header();
        print_booking_row(&a[i]);
        count++;
    }
    if (count == 0) { printf("\nNo bill has been issued for your bookings yet.\n"); return; }
    ASK(ask_int("\nBooking ID to view the bill (# to cancel): ", 1, 999999, &id));
    for (int i = 0; i < n; i++) {
        if (a[i].id == id && a[i].customerId == u->id && (a[i].status == ST_BILLED || a[i].status == ST_CLOSED) && bill_by_booking(id, &bl)) {
            print_bill(&bl);
            return;
        }
    }
    printf("No bill found for that booking.\n");
}
