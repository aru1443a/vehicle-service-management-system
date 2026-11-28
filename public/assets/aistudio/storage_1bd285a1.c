#include "storage.h"
#include "validation.h"
#include <ctype.h>
#ifdef _WIN32
  #include <io.h>
#endif

static char g_error[200] = "";
const char *storage_last_error(void) { return g_error; }

#define DB_MAGIC "VSMDAT3"

/* reads and checks the header of 'file'. Returns the DB_ state; *count gets the record count if DB_OK */
static int read_header(const char *file, size_t recSize, int *count, long *fileSize) {
    FILE *fp = fopen(file, "rb");
    DbHeader h;
    if (fp == NULL) return DB_MISSING;
    fseek(fp, 0, SEEK_END);
    long sz = ftell(fp);
    rewind(fp);
    if (fileSize) *fileSize = sz;
    if (sz == 0) { fclose(fp); return DB_MISSING; }                 /* empty file = no data */
    size_t got = fread(&h, sizeof h, 1, fp);
    fclose(fp);
    if (got != 1 || memcmp(h.magic, DB_MAGIC, sizeof DB_MAGIC) != 0) return DB_LEGACY;
    if (h.version != DATA_VERSION || (size_t)h.recSize != recSize || h.count < 0) return DB_BAD;
    if (sz != (long)sizeof h + (long)h.count * (long)recSize) return DB_BAD;     /* truncated or padded */
    if (count) *count = h.count;
    return DB_OK;
}

int db_file_state(const char *file, size_t recSize) { return read_header(file, recSize, NULL, NULL); }

int db_load(const char *file, void *buf, size_t size, int max) {
    int count = 0, st = read_header(file, size, &count, NULL);
    if (st == DB_MISSING) return 0;                       /* file not created yet = no records */
    if (st != DB_OK || count > max) {
        snprintf(g_error, sizeof g_error, "%s is not in the current data format (or is damaged); it was not read.", file);
        return 0;
    }
    FILE *fp = fopen(file, "rb");
    if (fp == NULL) return 0;
    fseek(fp, (long)sizeof(DbHeader), SEEK_SET);
    int n = (int)fread(buf, size, (size_t)count, fp);
    fclose(fp);
    if (n != count) {
        snprintf(g_error, sizeof g_error, "%s could not be read completely.", file);
        return 0;
    }
    return n;
}

/* writes header + records to file.tmp, then replaces 'file' - a crash can never leave a half-written data file */
static int write_atomic(const char *file, const void *buf, size_t size, int n) {
    char tmp[80];
    DbHeader h;
    snprintf(tmp, sizeof tmp, "%s.tmp", file);
    memset(&h, 0, sizeof h);
    memcpy(h.magic, DB_MAGIC, sizeof DB_MAGIC);
    h.version = DATA_VERSION; h.recSize = (int)size; h.count = n;
    FILE *fp = fopen(tmp, "wb");
    if (fp == NULL) { printf("ERROR: cannot write %s. Nothing was saved.\n", file); return 0; }
    int ok = fwrite(&h, sizeof h, 1, fp) == 1;
    if (ok && n > 0) ok = (int)fwrite(buf, size, (size_t)n, fp) == n;
    if (fflush(fp) != 0) ok = 0;
    if (fclose(fp) != 0) ok = 0;
    if (!ok) { remove(tmp); printf("ERROR: could not save %s completely. The old file is unchanged.\n", file); return 0; }
#ifdef _WIN32
    remove(file);                                          /* Windows rename() cannot replace an existing file */
#endif
    if (rename(tmp, file) != 0) { remove(tmp); printf("ERROR: could not replace %s. The old file is unchanged.\n", file); return 0; }
    return 1;
}

int db_save(const char *file, const void *buf, size_t size, int n) {
    int st = db_file_state(file, size);
    if (st == DB_LEGACY || st == DB_BAD) {                 /* never overwrite data we cannot read */
        printf("ERROR: %s has an unknown format. It was NOT overwritten. Nothing was saved.\n", file);
        return 0;
    }
    return write_atomic(file, buf, size, n);
}

int db_next_id(const void *buf, size_t size, int n) {
    int max = 0;
    for (int i = 0; i < n; i++) {
        int id = *(const int *)((const char *)buf + (size_t)i * size);
        if (id > max) max = id;
    }
    return max + 1;
}

int load_users(User *a)       { return db_load(F_USERS, a, sizeof(User), MAX_USERS); }
int save_users(const User *a, int n)       { return db_save(F_USERS, a, sizeof(User), n); }
int load_vehicles(Vehicle *a) { return db_load(F_VEHICLES, a, sizeof(Vehicle), MAX_VEHICLES); }
int save_vehicles(const Vehicle *a, int n) { return db_save(F_VEHICLES, a, sizeof(Vehicle), n); }
int load_bookings(Booking *a) { return db_load(F_BOOKINGS, a, sizeof(Booking), MAX_BOOKINGS); }
int save_bookings(const Booking *a, int n) { return db_save(F_BOOKINGS, a, sizeof(Booking), n); }
int load_services(Service *a) { return db_load(F_SERVICES, a, sizeof(Service), MAX_SERVICES); }
int save_services(const Service *a, int n) { return db_save(F_SERVICES, a, sizeof(Service), n); }
int load_parts(Part *a)       { return db_load(F_PARTS, a, sizeof(Part), MAX_PARTS); }
int save_parts(const Part *a, int n)       { return db_save(F_PARTS, a, sizeof(Part), n); }
int load_usage(PartUsage *a)  { return db_load(F_USAGE, a, sizeof(PartUsage), MAX_USAGE); }
int save_usage(const PartUsage *a, int n)  { return db_save(F_USAGE, a, sizeof(PartUsage), n); }
int load_bills(Bill *a)       { return db_load(F_BILLS, a, sizeof(Bill), MAX_BILLS); }
int save_bills(const Bill *a, int n)       { return db_save(F_BILLS, a, sizeof(Bill), n); }

int user_by_login(const char *loginId, User *out) {
    static User a[MAX_USERS];
    int n = load_users(a);
    for (int i = 0; i < n; i++)
        if (strcmp(a[i].loginId, loginId) == 0) { if (out) *out = a[i]; return 1; }
    return 0;
}

int user_by_id(int id, User *out) {
    static User a[MAX_USERS];
    int n = load_users(a);
    for (int i = 0; i < n; i++)
        if (a[i].id == id) { if (out) *out = a[i]; return 1; }
    return 0;
}

int vehicle_by_id(int id, Vehicle *out) {
    static Vehicle a[MAX_VEHICLES];
    int n = load_vehicles(a);
    for (int i = 0; i < n; i++)
        if (a[i].id == id) { if (out) *out = a[i]; return 1; }
    return 0;
}

int service_by_id(int id, Service *out) {
    static Service a[MAX_SERVICES];
    int n = load_services(a);
    for (int i = 0; i < n; i++)
        if (a[i].id == id) { if (out) *out = a[i]; return 1; }
    return 0;
}

int part_by_id(int id, Part *out) {
    static Part a[MAX_PARTS];
    int n = load_parts(a);
    for (int i = 0; i < n; i++)
        if (a[i].id == id) { if (out) *out = a[i]; return 1; }
    return 0;
}

int booking_by_id(int id, Booking *out) {
    static Booking a[MAX_BOOKINGS];
    int n = load_bookings(a);
    for (int i = 0; i < n; i++)
        if (a[i].id == id) { if (out) *out = a[i]; return 1; }
    return 0;
}

int bill_by_booking(int bookingId, Bill *out) {
    static Bill a[MAX_BILLS];
    int n = load_bills(a);
    for (int i = 0; i < n; i++)
        if (a[i].bookingId == bookingId) { if (out) *out = a[i]; return 1; }
    return 0;
}

int user_save(const User *u) {
    static User a[MAX_USERS];
    int n = load_users(a);
    for (int i = 0; i < n; i++)
        if (a[i].id == u->id) { a[i] = *u; return save_users(a, n); }
    return 0;
}

int user_add(User *u) {
    static User a[MAX_USERS];
    int n = load_users(a);
    if (n >= MAX_USERS) { printf("User storage is full.\n"); return 0; }
    u->id = db_next_id(a, sizeof(User), n);
    a[n] = *u;
    return save_users(a, n + 1);
}

int booking_save(const Booking *b) {
    static Booking a[MAX_BOOKINGS];
    int n = load_bookings(a);
    for (int i = 0; i < n; i++)
        if (a[i].id == b->id) { a[i] = *b; return save_bookings(a, n); }
    return 0;
}

void user_name(int id, char *out) {
    User u;
    if (id > 0 && user_by_id(id, &u)) strcpy(out, u.name);
    else strcpy(out, "-");
}

int count_open_jobs(int mechanicId) {
    static Booking a[MAX_BOOKINGS];
    int n = load_bookings(a), c = 0;
    for (int i = 0; i < n; i++)
        if (a[i].mechanicId == mechanicId && (a[i].status == ST_ASSIGNED || a[i].status == ST_INPROGRESS)) c++;
    return c;
}

void delete_all_data(void) {
    const char *files[] = { F_USERS, F_VEHICLES, F_BOOKINGS, F_SERVICES, F_PARTS, F_USAGE, F_BILLS };
    char name[100];
    for (size_t i = 0; i < sizeof files / sizeof files[0]; i++) {
        remove(files[i]);
        snprintf(name, sizeof name, "%s.tmp", files[i]); remove(name);
        for (int k = 1; k <= 20; k++) {                  /* migration backups */
            if (k == 1) snprintf(name, sizeof name, "%s.legacy.bak", files[i]);
            else snprintf(name, sizeof name, "%s.legacy%d.bak", files[i], k);
            remove(name);
        }
    }
}

/* ================================================================== migration of older data files */
static void *slurp(const char *file, long *size) {
    FILE *fp = fopen(file, "rb");
    if (fp == NULL) return NULL;
    fseek(fp, 0, SEEK_END);
    *size = ftell(fp);
    rewind(fp);
    void *buf = malloc((size_t)*size + 1);
    if (buf && fread(buf, 1, (size_t)*size, fp) != (size_t)*size) { free(buf); buf = NULL; }
    fclose(fp);
    return buf;
}

static int make_backup(const char *file, const void *data, long size, char *name, size_t nsize) {
    for (int k = 1; k <= 20; k++) {
        if (k == 1) snprintf(name, nsize, "%s.legacy.bak", file);
        else snprintf(name, nsize, "%s.legacy%d.bak", file, k);
        FILE *t = fopen(name, "rb");
        if (t) { fclose(t); continue; }                   /* never overwrite an earlier backup */
        FILE *fp = fopen(name, "wb");
        if (!fp) return 0;
        int ok = fwrite(data, 1, (size_t)size, fp) == (size_t)size;
        return fclose(fp) == 0 && ok;
    }
    return 0;
}

static int terminated(const char *s, size_t n) { return memchr(s, '\0', n) != NULL; }
static int date_ok(const char *s) { return terminated(s, DATE_LEN) && (s[0] == '\0' || valid_date(s)); }

static int plausible_booking1(const LegacyBooking1 *b) {
    return b->id > 0 && b->status >= ST_PENDING && b->status <= ST_CLOSED && b->serviceId > 0 && b->serviceCharge >= 0 &&
           date_ok(b->bookingDate) && date_ok(b->completedDate);
}
static int plausible_booking2(const LegacyBooking2 *b) {
    return b->id > 0 && b->status >= ST_PENDING && b->status <= ST_CLOSED && b->serviceCount >= 1 &&
           b->serviceCount <= MAX_BOOKING_SERVICES && b->serviceCharge >= 0 && date_ok(b->bookingDate) && date_ok(b->completedDate);
}
static int plausible_bill_new(const Bill *b) {
    return b->id > 0 && b->bookingId > 0 && b->total >= 0 && (b->paid == 0 || b->paid == 1) && b->payMode >= 0 && b->payMode <= PAY_CASH &&
           date_ok(b->billDate) && terminated(b->payRef, sizeof b->payRef);
}
static int plausible_bill1(const LegacyBill1 *b) { return b->id > 0 && b->bookingId > 0 && b->total >= 0 && date_ok(b->billDate); }

/* tables whose layout did not change: just add the header */
static int migrate_wrap(const char *file, size_t rec, char *why, size_t wsize) {
    long size; char bak[100];
    unsigned char *d = slurp(file, &size);
    if (!d) { snprintf(why, wsize, "cannot read %s", file); return 0; }
    if (size % (long)rec != 0) { free(d); snprintf(why, wsize, "%s does not match any known layout", file); return 0; }
    for (long i = 0; i < size; i += (long)rec) if (*(int *)(d + i) <= 0) { free(d); snprintf(why, wsize, "%s contains an invalid record", file); return 0; }
    int ok = make_backup(file, d, size, bak, sizeof bak) && write_atomic(file, d, rec, (int)(size / (long)rec));
    free(d);
    if (!ok) snprintf(why, wsize, "could not convert %s", file);
    return ok;
}

static int migrate_services(char *why, size_t wsize) {
    long size; char bak[100];
    LegacyService *old = slurp(F_SERVICES, &size);
    if (!old) { snprintf(why, wsize, "cannot read %s", F_SERVICES); return 0; }
    if (size % (long)sizeof(LegacyService) != 0) { free(old); snprintf(why, wsize, "%s does not match any known layout", F_SERVICES); return 0; }
    int n = (int)(size / (long)sizeof(LegacyService));
    Service *neu = calloc((size_t)(n > 0 ? n : 1), sizeof(Service));
    for (int i = 0; neu && i < n; i++) {
        neu[i].id = old[i].id; neu[i].charge = old[i].charge; neu[i].active = old[i].active;
        memcpy(neu[i].name, old[i].name, NAME_LEN); memcpy(neu[i].description, old[i].description, TEXT_LEN);
        neu[i].durationDays = 1;            /* durations did not exist before: 1 working day until the Service Center sets them */
    }
    int ok = neu && make_backup(F_SERVICES, old, size, bak, sizeof bak) && write_atomic(F_SERVICES, neu, sizeof(Service), n);
    free(old); free(neu);
    if (!ok) snprintf(why, wsize, "could not convert %s", F_SERVICES);
    return ok;
}

static void copy_common(Booking *d, int id, int cust, int veh, int mech, int status, const char *bd, const char *cd,
                        double sc, const char *insp, const char *work, double lab, const char *fb) {
    d->id = id; d->customerId = cust; d->vehicleId = veh; d->mechanicId = mech; d->status = status;
    memcpy(d->bookingDate, bd, DATE_LEN); memcpy(d->completedDate, cd, DATE_LEN);
    d->serviceCharge = sc; d->labour = lab;
    memcpy(d->inspection, insp, TEXT_LEN); memcpy(d->workSummary, work, TEXT_LEN); memcpy(d->feedback, fb, TEXT_LEN);
}

static int migrate_bookings(char *why, size_t wsize) {
    long size; char bak[100];
    unsigned char *raw = slurp(F_BOOKINGS, &size);
    if (!raw) { snprintf(why, wsize, "cannot read %s", F_BOOKINGS); return 0; }
    int ok1 = size % (long)sizeof(LegacyBooking1) == 0, ok2 = size % (long)sizeof(LegacyBooking2) == 0;
    const LegacyBooking1 *o1 = (const LegacyBooking1 *)raw;
    const LegacyBooking2 *o2 = (const LegacyBooking2 *)raw;
    for (long i = 0; ok1 && i < size / (long)sizeof(LegacyBooking1); i++) if (!plausible_booking1(&o1[i])) ok1 = 0;
    for (long i = 0; ok2 && i < size / (long)sizeof(LegacyBooking2); i++) if (!plausible_booking2(&o2[i])) ok2 = 0;
    if (ok1 == ok2) {                                      /* neither, or both: do not guess */
        free(raw);
        snprintf(why, wsize, "%s does not clearly match one known older layout", F_BOOKINGS);
        return 0;
    }
    int n = (int)(size / (long)(ok1 ? sizeof(LegacyBooking1) : sizeof(LegacyBooking2)));
    Booking *neu = calloc((size_t)(n > 0 ? n : 1), sizeof(Booking));
    for (int i = 0; neu && i < n; i++) {
        if (ok1) {
            const LegacyBooking1 *o = &o1[i];
            copy_common(&neu[i], o->id, o->customerId, o->vehicleId, o->mechanicId, o->status, o->bookingDate, o->completedDate,
                        o->serviceCharge, o->inspection, o->workSummary, o->labour, o->feedback);
            neu[i].serviceCount = 1; neu[i].serviceIds[0] = o->serviceId; neu[i].serviceCharges[0] = o->serviceCharge;
        } else {
            const LegacyBooking2 *o = &o2[i];
            copy_common(&neu[i], o->id, o->customerId, o->vehicleId, o->mechanicId, o->status, o->bookingDate, o->completedDate,
                        o->serviceCharge, o->inspection, o->workSummary, o->labour, o->feedback);
            neu[i].serviceCount = o->serviceCount;
            memcpy(neu[i].serviceIds, o->serviceIds, sizeof neu[i].serviceIds);
            memcpy(neu[i].serviceCharges, o->serviceCharges, sizeof neu[i].serviceCharges);
        }
        /* estDays = 0 and empty estDate mean: "booked before delivery estimates existed" - nothing is invented */
    }
    int ok = neu && make_backup(F_BOOKINGS, raw, size, bak, sizeof bak) && write_atomic(F_BOOKINGS, neu, sizeof(Booking), n);
    free(raw); free(neu);
    if (!ok) snprintf(why, wsize, "could not convert %s", F_BOOKINGS);
    return ok;
}

static int migrate_bills(char *why, size_t wsize) {
    static Booking bk[MAX_BOOKINGS];
    long size; char bak[100];
    unsigned char *raw = slurp(F_BILLS, &size);
    if (!raw) { snprintf(why, wsize, "cannot read %s", F_BILLS); return 0; }
    int okNew = size % (long)sizeof(Bill) == 0, ok1 = size % (long)sizeof(LegacyBill1) == 0;
    const Bill *ob = (const Bill *)raw;
    const LegacyBill1 *o1 = (const LegacyBill1 *)raw;
    for (long i = 0; okNew && i < size / (long)sizeof(Bill); i++) if (!plausible_bill_new(&ob[i])) okNew = 0;
    for (long i = 0; ok1 && i < size / (long)sizeof(LegacyBill1); i++) if (!plausible_bill1(&o1[i])) ok1 = 0;
    if (okNew == ok1) { free(raw); snprintf(why, wsize, "%s does not clearly match one known older layout", F_BILLS); return 0; }
    int ok;
    if (okNew) {                                           /* same layout as today: only the header is missing */
        ok = make_backup(F_BILLS, raw, size, bak, sizeof bak) && write_atomic(F_BILLS, raw, sizeof(Bill), (int)(size / (long)sizeof(Bill)));
    } else {
        int n = (int)(size / (long)sizeof(LegacyBill1)), bn = load_bookings(bk);
        Bill *neu = calloc((size_t)(n > 0 ? n : 1), sizeof(Bill));
        for (int i = 0; neu && i < n; i++) {
            neu[i].id = o1[i].id; neu[i].bookingId = o1[i].bookingId; neu[i].serviceCharge = o1[i].serviceCharge;
            neu[i].labour = o1[i].labour; neu[i].partsAmount = o1[i].partsAmount; neu[i].total = o1[i].total;
            memcpy(neu[i].billDate, o1[i].billDate, DATE_LEN);
            for (int j = 0; j < bn; j++)                   /* a job closed under the old rules was settled at the counter */
                if (bk[j].id == o1[i].bookingId && bk[j].status == ST_CLOSED) {
                    neu[i].paid = 1; neu[i].payMode = PAY_CASH;
                    memcpy(neu[i].payDate, o1[i].billDate, DATE_LEN);
                    snprintf(neu[i].payRef, sizeof neu[i].payRef, "LEGACY");
                }
        }
        ok = neu && make_backup(F_BILLS, raw, size, bak, sizeof bak) && write_atomic(F_BILLS, neu, sizeof(Bill), n);
        free(neu);
    }
    free(raw);
    if (!ok) snprintf(why, wsize, "could not convert %s", F_BILLS);
    return ok;
}

/* ================================================================== record-level integrity check */
#define FAIL(...) do { snprintf(msg, size, __VA_ARGS__); return 0; } while (0)

static int dup_ids(const void *a, size_t rec, int n) {        /* 1 if an id repeats or is not positive */
    for (int i = 0; i < n; i++) {
        int id = *(const int *)((const char *)a + (size_t)i * rec);
        if (id <= 0) return 1;
        for (int j = 0; j < i; j++) if (*(const int *)((const char *)a + (size_t)j * rec) == id) return 1;
    }
    return 0;
}

int storage_check_integrity(char *msg, size_t size) {
    static User us[MAX_USERS]; static Vehicle vs[MAX_VEHICLES]; static Service sv[MAX_SERVICES]; static Part pt[MAX_PARTS];
    static PartUsage pu[MAX_USAGE]; static Booking bk[MAX_BOOKINGS]; static Bill bl[MAX_BILLS];
    int n;
    msg[0] = '\0';
    n = load_users(us);
    if (dup_ids(us, sizeof(User), n)) FAIL("users.dat: a record has a missing or repeated ID");
    for (int i = 0; i < n; i++)
        if (us[i].role < ROLE_CUSTOMER || us[i].role > ROLE_ADMIN || !terminated(us[i].loginId, LOGIN_LEN) || !terminated(us[i].name, NAME_LEN) ||
            !terminated(us[i].email, EMAIL_LEN) || !terminated(us[i].phone, PHONE_LEN) || !terminated(us[i].passEnc, PASS_ENC_LEN))
            FAIL("users.dat record %d is damaged (bad role or unterminated text)", i + 1);
    n = load_vehicles(vs);
    if (dup_ids(vs, sizeof(Vehicle), n)) FAIL("vehicles.dat: a record has a missing or repeated ID");
    for (int i = 0; i < n; i++)
        if (!terminated(vs[i].regNo, REG_LEN) || !terminated(vs[i].make, NAME_LEN) || !terminated(vs[i].model, NAME_LEN) || !terminated(vs[i].type, sizeof vs[i].type))
            FAIL("vehicles.dat record %d is damaged (unterminated text)", i + 1);
    n = load_services(sv);
    if (dup_ids(sv, sizeof(Service), n)) FAIL("services.dat: a record has a missing or repeated ID");
    for (int i = 0; i < n; i++)
        if (sv[i].durationDays < 1 || sv[i].durationDays > MAX_SERVICE_DAYS || sv[i].charge < 0 || (sv[i].active != 0 && sv[i].active != 1) ||
            !terminated(sv[i].name, NAME_LEN) || !terminated(sv[i].description, TEXT_LEN))
            FAIL("services.dat record %d is damaged (duration, charge or text)", i + 1);
    n = load_parts(pt);
    if (dup_ids(pt, sizeof(Part), n)) FAIL("parts.dat: a record has a missing or repeated ID");
    for (int i = 0; i < n; i++)
        if (pt[i].unitPrice < 0 || !terminated(pt[i].name, NAME_LEN)) FAIL("parts.dat record %d is damaged", i + 1);
    n = load_usage(pu);
    if (dup_ids(pu, sizeof(PartUsage), n)) FAIL("partusage.dat: a record has a missing or repeated ID");
    for (int i = 0; i < n; i++)
        if (pu[i].qty < 1 || pu[i].unitPrice < 0) FAIL("partusage.dat record %d is damaged (quantity or price)", i + 1);
    n = load_bookings(bk);
    if (dup_ids(bk, sizeof(Booking), n)) FAIL("bookings.dat: a record has a missing or repeated ID");
    for (int i = 0; i < n; i++) {
        const Booking *b = &bk[i];
        if (b->status < ST_PENDING || b->status >= STATUS_COUNT) FAIL("bookings.dat record %d: status %d is out of range", i + 1, b->status);
        if (b->serviceCount < 1 || b->serviceCount > MAX_BOOKING_SERVICES) FAIL("bookings.dat record %d: service count %d is out of range", i + 1, b->serviceCount);
        for (int k = 0; k < b->serviceCount; k++)
            if (b->serviceIds[k] <= 0 || b->serviceCharges[k] < 0) FAIL("bookings.dat record %d: bad service line %d", i + 1, k + 1);
        if (!date_ok(b->bookingDate) || !date_ok(b->completedDate) || !date_ok(b->estDate) || !date_ok(b->firstEstDate) ||
            !terminated(b->inspection, TEXT_LEN) || !terminated(b->workSummary, TEXT_LEN) || !terminated(b->feedback, TEXT_LEN) ||
            !terminated(b->estReason, TEXT_LEN) || !terminated(b->reason, TEXT_LEN) || b->estDays < 0 || b->estRevisions < 0 || b->labour < 0)
            FAIL("bookings.dat record %d is damaged (date, text or amount)", i + 1);
    }
    n = load_bills(bl);
    if (dup_ids(bl, sizeof(Bill), n)) FAIL("bills.dat: a record has a missing or repeated ID");
    for (int i = 0; i < n; i++) {
        if (!plausible_bill_new(&bl[i])) FAIL("bills.dat record %d is damaged", i + 1);
        for (int j = 0; j < i; j++) if (bl[j].bookingId == bl[i].bookingId) FAIL("bills.dat: booking %d has more than one bill", bl[i].bookingId);
    }
    return 1;
}

int storage_init(char *msg, size_t size) {
    struct { const char *file; size_t rec; } T[] = {
        { F_USERS, sizeof(User) }, { F_VEHICLES, sizeof(Vehicle) }, { F_SERVICES, sizeof(Service) }, { F_PARTS, sizeof(Part) },
        { F_USAGE, sizeof(PartUsage) }, { F_BOOKINGS, sizeof(Booking) }, { F_BILLS, sizeof(Bill) } };
    msg[0] = '\0';
    for (size_t i = 0; i < sizeof T / sizeof T[0]; i++) {
        int st = db_file_state(T[i].file, T[i].rec), ok = 1;
        char why[160] = "";
        if (st == DB_BAD) FAIL("%s has an unknown layout or is damaged. It was left untouched. Restore a backup or run 'make fresh'.", T[i].file);
        if (st != DB_LEGACY) continue;
        if (strcmp(T[i].file, F_SERVICES) == 0) ok = migrate_services(why, sizeof why);
        else if (strcmp(T[i].file, F_BOOKINGS) == 0) ok = migrate_bookings(why, sizeof why);
        else if (strcmp(T[i].file, F_BILLS) == 0) ok = migrate_bills(why, sizeof why);
        else ok = migrate_wrap(T[i].file, T[i].rec, why, sizeof why);
        if (!ok) FAIL("%s. It was left untouched.", why);
        printf("Upgraded %s to the new data format (a copy of the old file was kept as %s.legacy.bak).\n", T[i].file, T[i].file);
    }
    return storage_check_integrity(msg, size);
}

