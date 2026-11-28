/*
 * validation.h - keyboard input, field checks and password rules (SYS-02).
 * Typing # at any prompt cancels the current form.
 */
#ifndef VSM_VALIDATION_H
#define VSM_VALIDATION_H

/* field kinds for ask_field() */
enum { FLD_TEXT, FLD_NAME, FLD_EMAIL, FLD_PHONE, FLD_LOGINID, FLD_REGNO, FLD_DATE };

/* use after an ask_...() call inside a function returning void */
#define ASK(call) do { if (!(call)) { printf("Cancelled.\n"); return; } } while (0)

void   header(const char *title);
void   pause_enter(void);
int    get_choice(int max);                                  /* menu number 0..max      */
int    ask_field(const char *prompt, char *out, int kind, int maxlen); /* 0 = cancelled */
int    ask_raw(const char *prompt, char *out, int size);     /* any text, 0 = cancelled */
int    ask_int(const char *prompt, int min, int max, int *out);
int    ask_double(const char *prompt, double min, double max, double *out);
int    ask_yes_no(const char *prompt);                       /* 1 = yes                 */
int    ask_password(const char *prompt, char *out);          /* shows *, "0" cancels    */

int    valid_date(const char *s);
/* ---- date arithmetic (all dates are YYYY-MM-DD text) ---- */
long   date_to_days(const char *iso);                        /* days since 1970-01-01 (any valid date) */
void   days_to_date(long days, char *out);                   /* inverse of date_to_days, out >= DATE_LEN */
int    date_weekday(const char *iso);                        /* 0 = Sunday ... 6 = Saturday            */
void   date_add_working_days(const char *iso, int n, char *out); /* Sunday is the weekly off; month/year safe */
long   date_diff_days(const char *from, const char *to);     /* calendar days from -> to (negative if earlier) */
void   date_to_dmy(const char *iso, char *out);              /* "2026-12-01" -> "01-12-2026", out >= DATE_LEN */
void   today(char *out);                                     /* YYYY-MM-DD              */
double round2(double v);
int    equals_nocase(const char *a, const char *b);

/* strong password rules. Returns 1 if strong, else 0 and fills 'problems' (>= 600 bytes) */
int    password_check(const char *pw, const char *loginId, char *problems);
int    ask_new_password(const char *loginId, char *plainOut); /* asks twice, 0 = cancelled */

#endif
