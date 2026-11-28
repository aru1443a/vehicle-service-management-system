/*
 * models.h - record structures (Class Diagram + SRS Section 3.4)
 * Every record starts with an int "id" so one generic function can
 * generate the next unique ID for any table (SYS-03).
 */
#ifndef VSM_MODELS_H
#define VSM_MODELS_H

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/* ---- field sizes (each includes the '\0') ---- */
#define LOGIN_LEN   16      /* user id: 4..15 characters */
#define NAME_LEN    41
#define EMAIL_LEN   51
#define PHONE_LEN   11      /* 10 digits */
#define REG_LEN     13      /* vehicle registration number */
#define TEXT_LEN    101
#define DATE_LEN    11      /* YYYY-MM-DD */
#define PASS_MIN    8
#define PASS_MAX    20
#define PASS_ENC_LEN (PASS_MAX * 2 + 1)   /* encrypted password as hex text */
#define MAX_ATTEMPTS 3

/* ---- table limits (SRS 3.3: up to 500 demo bookings) ---- */
#define MAX_USERS     200
#define MAX_VEHICLES  300
#define MAX_BOOKINGS  500
#define MAX_SERVICES  50
#define MAX_PARTS     100
#define MAX_USAGE     2000
#define MAX_BILLS     500
#define MAX_BOOKING_SERVICES 5   /* services allowed in ONE booking request */
#define MAX_SERVICE_DAYS 30      /* longest duration one service may have (working days) */
#define DATA_VERSION  3          /* layout version written in the header of every .dat file */

typedef enum { ROLE_CUSTOMER = 1, ROLE_STAFF = 2, ROLE_MECHANIC = 3, ROLE_ADMIN = 4 } Role;

/* Booking workflow - SRS Appendix A */
typedef enum {
    ST_PENDING = 0, ST_APPROVED, ST_INSPECTION, ST_ASSIGNED,
    ST_INPROGRESS, ST_COMPLETED, ST_BILLED, ST_CLOSED,
    ST_CANCELLED, ST_REJECTED          /* side exits: never part of the normal forward path */
} Status;
#define STATUS_COUNT 10

extern const char *STATUS_NAME[];
extern const char *ROLE_NAME[];

typedef struct {                 /* D1 User Records */
    int  id;
    char loginId[LOGIN_LEN];     /* the "User ID" typed at login */
    char passEnc[PASS_ENC_LEN];  /* encrypted password (never plain text) */
    char name[NAME_LEN];
    char email[EMAIL_LEN];
    char phone[PHONE_LEN];
    int  role;
    int  active;                 /* ADM-01: 0 = deactivated */
    int  failed;                 /* wrong-password counter */
    int  locked;                 /* 1 = locked after 3 wrong passwords */
    int  secQ;                   /* security question number, 0 = not set */
    unsigned long long secAns;   /* hash of the security answer */
    int  recFails;               /* wrong recovery attempts */
    unsigned long long recCode;  /* admin only: hash of recovery code */
} User;

typedef struct {                 /* D2 Vehicle Records */
    int  id;
    int  ownerId;
    char regNo[REG_LEN];
    char make[NAME_LEN];
    char model[NAME_LEN];
    char type[12];
} Vehicle;

typedef struct {                 /* D4 Service catalog */
    int    id;
    char   name[NAME_LEN];
    char   description[TEXT_LEN];
    double charge;
    int    active;
    int    durationDays;         /* estimated working days for this service (1..MAX_SERVICE_DAYS) */
} Service;

typedef struct {                 /* D4 Part catalog */
    int    id;
    char   name[NAME_LEN];
    double unitPrice;
    int    active;
} Part;

typedef struct {                 /* D3 Booking / job */
    int    id;
    int    customerId;
    int    vehicleId;
    int    serviceCount;         /* 1..MAX_BOOKING_SERVICES services in this ONE booking */
    int    serviceIds[MAX_BOOKING_SERVICES];
    double serviceCharges[MAX_BOOKING_SERVICES]; /* each charge copied at booking time */
    int    mechanicId;           /* 0 until assigned */
    int    status;
    char   bookingDate[DATE_LEN];
    char   completedDate[DATE_LEN];
    double serviceCharge;        /* TOTAL of all selected service charges (QLT-03) */
    char   inspection[TEXT_LEN];
    char   workSummary[TEXT_LEN];
    double labour;
    char   feedback[TEXT_LEN];   /* empty = no feedback yet */
    /* ---- delivery estimate, calculated when the booking is made and then stored ---- */
    int    estDays;              /* working days promised (sum of the service durations + later delays) */
    char   estDate[DATE_LEN];    /* current expected delivery date (YYYY-MM-DD) - an ESTIMATE */
    char   firstEstDate[DATE_LEN]; /* the very first estimate, kept when the estimate is revised */
    int    estRevisions;         /* how many times staff moved the estimate */
    char   estReason[TEXT_LEN];  /* reason given for the latest revision */
    char   reason[TEXT_LEN];     /* why the booking was Rejected / Cancelled */
} Booking;

typedef struct {                 /* parts used on one job */
    int    id;
    int    bookingId;
    int    partId;
    int    qty;
    double unitPrice;            /* price charged on that line (MEC-02) */
} PartUsage;

typedef struct {                 /* D5 Bill */
    int    id;
    int    bookingId;
    double serviceCharge;
    double labour;
    double partsAmount;
    double total;
    char   billDate[DATE_LEN];
    int    paid;                 /* 0 = unpaid, 1 = paid (simulated payment) */
    int    payMode;              /* PAY_UPI .. PAY_CASH, 0 = not paid */
    char   payDate[DATE_LEN];
    char   payRef[16];           /* simulated transaction reference */
} Bill;

/* payment modes (simulated - no real money moves) */
enum { PAY_UPI = 1, PAY_CARD, PAY_NETBANKING, PAY_CASH };

#endif
