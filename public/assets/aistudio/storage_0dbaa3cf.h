/*
 * storage.h - reading/writing the .dat files and finding records by ID.
 * Each table is one binary file in the folder the program is run from.
 */
#ifndef VSM_STORAGE_H
#define VSM_STORAGE_H
#include "models.h"

#define F_USERS    "users.dat"
#define F_VEHICLES "vehicles.dat"
#define F_BOOKINGS "bookings.dat"
#define F_SERVICES "services.dat"
#define F_PARTS    "parts.dat"
#define F_USAGE    "partusage.dat"
#define F_BILLS    "bills.dat"

/*
 * File format (DATA_VERSION 3): every .dat file starts with a 24-byte header
 *   magic "VSMDAT3", layout version, record size, record count
 * followed by the records. A file WITHOUT this header was written by an older version of the program
 * (see the Legacy... types below). storage_init() converts those files once (keeping a ".legacy.bak" copy).
 * A file with an unknown layout is never read as if it were current and never overwritten.
 */
typedef struct { char magic[8]; int version; int recSize; int count; int reserved; } DbHeader;

enum { DB_MISSING = 0, DB_OK, DB_LEGACY, DB_BAD };          /* result of db_file_state() */
int  db_file_state(const char *file, size_t recSize);         /* what is in this file?     */
const char *storage_last_error(void);                         /* text of the last load/save problem, "" if none */

/* Layouts used by older versions (only needed for migration and its tests) */
typedef struct { int id; char name[NAME_LEN]; char description[TEXT_LEN]; double charge; int active; } LegacyService;
typedef struct {                          /* original single-service project */
    int id, customerId, vehicleId, serviceId, mechanicId, status;
    char bookingDate[DATE_LEN], completedDate[DATE_LEN];
    double serviceCharge;
    char inspection[TEXT_LEN], workSummary[TEXT_LEN];
    double labour;
    char feedback[TEXT_LEN];
} LegacyBooking1;
typedef struct {                          /* multi-service version without delivery estimates */
    int id, customerId, vehicleId, serviceCount, serviceIds[MAX_BOOKING_SERVICES];
    double serviceCharges[MAX_BOOKING_SERVICES];
    int mechanicId, status;
    char bookingDate[DATE_LEN], completedDate[DATE_LEN];
    double serviceCharge;
    char inspection[TEXT_LEN], workSummary[TEXT_LEN];
    double labour;
    char feedback[TEXT_LEN];
} LegacyBooking2;
typedef struct { int id, bookingId; double serviceCharge, labour, partsAmount, total; char billDate[DATE_LEN]; } LegacyBill1;

/* Start-up check: converts old files, then checks every record. Returns 1 if the data can be used;
 * otherwise 0 and 'msg' explains the problem (nothing has been overwritten). */
int  storage_init(char *msg, size_t size);
/* Record-level checks of the current layout (ranges, unique IDs, terminated text). 1 = ok */
int  storage_check_integrity(char *msg, size_t size);

/* generic helpers */
int db_load(const char *file, void *buf, size_t size, int max);   /* returns record count */
int db_save(const char *file, const void *buf, size_t size, int n);/* 1 = ok, 0 = failed  */
int db_next_id(const void *buf, size_t size, int n);               /* max id + 1          */

/* one load/save pair per table */
int load_users(User *a);        int save_users(const User *a, int n);
int load_vehicles(Vehicle *a);  int save_vehicles(const Vehicle *a, int n);
int load_bookings(Booking *a);  int save_bookings(const Booking *a, int n);
int load_services(Service *a);  int save_services(const Service *a, int n);
int load_parts(Part *a);        int save_parts(const Part *a, int n);
int load_usage(PartUsage *a);   int save_usage(const PartUsage *a, int n);
int load_bills(Bill *a);        int save_bills(const Bill *a, int n);

/* find one record (1 = found) */
int user_by_login(const char *loginId, User *out);
int user_by_id(int id, User *out);
int vehicle_by_id(int id, Vehicle *out);
int service_by_id(int id, Service *out);
int part_by_id(int id, Part *out);
int booking_by_id(int id, Booking *out);
int bill_by_booking(int bookingId, Bill *out);
int count_open_jobs(int mechanicId);   /* assigned / in-progress jobs of one mechanic */

/* update / add one record (1 = ok) */
int user_save(const User *u);
int user_add(User *u);              /* assigns u->id */
int booking_save(const Booking *b);

void user_name(int id, char *out);  /* name of a user, or "-" */
void delete_all_data(void);         /* removes every .dat file */

#endif
