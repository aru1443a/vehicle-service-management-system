/* booking.h - bookings: customer requests, delivery estimates, status rules, shared printing helpers
 * (CUS-03..05, CUS-06, SC-01..03) */
#ifndef VSM_BOOKING_H
#define VSM_BOOKING_H
#include "models.h"

/* result codes of booking_add_service() */
enum { ADD_OK = 1, ADD_INVALID = 0, ADD_DUPLICATE = -1, ADD_FULL = -2 };

/* ---- business logic (no screen input/output; unit-tested and mutation-tested) ---- */
int    booking_add_service(Booking *b, const Service *s);   /* adds one service: price + days are copied into the booking */
int    booking_has_service(const Booking *b, int serviceId);
double booking_services_total(const Booking *b);           /* sum of all service charges      */
void   booking_set_estimate(Booking *b, const char *startDate); /* estDate = startDate + estDays working days; remembers it as the first estimate */
int    booking_revise_estimate(Booking *b, int extraDays, const char *reason); /* 1 = moved later, 0 = not allowed */
int    status_transition_ok(int from, int to);              /* the only allowed status changes */
int    booking_set_status(Booking *b, int to);              /* changes status only if the transition is allowed */
int    status_work_done(int status);                        /* Completed, Billed or Closed      */
int    status_is_open(int status);                          /* not Closed, Cancelled or Rejected */
int    booking_same_request(const Booking *a, const Booking *b); /* same customer, vehicle and set of services */
int    booking_find_open_duplicate(const Booking *all, int n, const Booking *cand); /* id of an open identical booking, 0 = none */
/* "1 2 5" -> ids. 1 = ok; 0 = refused and 'err' says why (count, number format, repeats) */
int    parse_service_ids(const char *line, int expected, int *ids, char *err, size_t errSize);

/* ---- display helpers ---- */
void   booking_services_label(const Booking *b, char *out, size_t size); /* "Oil Change +2 more" */
void   print_estimate_info(const Booking *b);               /* estimate / revision / completion lines (Est. delivery ...) */
void   print_booking_header(void);
void   print_booking_row(const Booking *b);
void   print_booking_detail(const Booking *b);
void   print_parts_lines(int bookingId);
double parts_total(int bookingId);
/* lists bookings in one status (mechanicId 0 = any mechanic), asks for an ID, returns 1 if chosen */
int    pick_booking(int status, int mechanicId, const char *title, Booking *out);
/* same for every booking whose status lies between 'from' and 'to' (inclusive) */
int    pick_booking_range(int from, int to, const char *title, Booking *out);

void   request_service(User *u);    /* creates a Pending booking (count first, then all IDs in one line) */
void   view_my_bookings(User *u);   /* booking status             */
void   cancel_booking(User *u);     /* customer cancels a Pending / Approved booking */
void   service_history(User *u);    /* completed jobs per vehicle */
void   give_feedback(User *u);      /* one feedback per Closed job */

#endif
