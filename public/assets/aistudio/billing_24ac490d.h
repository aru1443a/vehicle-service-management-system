/* billing.h - bills and closing jobs (ADM-02, ADM-03, CUS-04) */
#ifndef VSM_BILLING_H
#define VSM_BILLING_H
#include "models.h"

double      bill_calculate(double serviceTotal, double labour, double parts);
int         payment_details_valid(int mode, const char *text);   /* UPI id / card number check */
int         bill_pay(Bill *b, int mode, const char *date);       /* 1 ok, 0 already paid, -1 bad mode */
const char *payment_mode_name(int mode);
void print_bill(const Bill *b);
void generate_bill(const User *admin);   /* Admin: Completed -> Billed (ONE bill for the whole booking) */
void close_job(const User *admin);       /* Admin: Billed -> Closed (bill must be paid) */
void pay_bill(User *u);          /* Customer: simulated payment of the one bill */
void view_my_bill(User *u);      /* Customer views own final bill */

#endif
