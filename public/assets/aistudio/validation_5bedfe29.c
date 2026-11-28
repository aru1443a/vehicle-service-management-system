#define _POSIX_C_SOURCE 200809L
#include "models.h"
#include "validation.h"
#include <ctype.h>
#include <time.h>
#ifdef _WIN32
  #include <conio.h>
  #include <io.h>
  #define IS_TTY() _isatty(0)
#else
  #include <termios.h>
  #include <unistd.h>
  #define IS_TTY() isatty(0)
#endif

/* ------------------------------------------------------------ basic input */
static void trim(char *s) {
    int len = (int)strlen(s), start = 0;
    while (len > 0 && isspace((unsigned char)s[len - 1])) s[--len] = '\0';
    while (s[start] && isspace((unsigned char)s[start])) start++;
    if (start > 0) memmove(s, s + start, strlen(s + start) + 1);
}

static void read_line(const char *prompt, char *buf, int size) {
    printf("%s", prompt);
    fflush(stdout);
    if (fgets(buf, size, stdin) == NULL) {
        printf("\n\nInput closed. Exiting program.\n");
        exit(0);
    }
    if (strchr(buf, '\n') == NULL) {              /* line was longer than buffer: throw rest away */
        int c;
        while ((c = getchar()) != '\n' && c != EOF) { }
    }
    trim(buf);
}

void header(const char *title) {
    printf("\n==============================================================\n");
    printf("  %s\n", title);
    printf("==============================================================\n");
}

void pause_enter(void) {
    char tmp[512];
    read_line("\nPress Enter to continue...", tmp, sizeof tmp);
}

int get_choice(int max) {
    char line[512];
    for (;;) {
        read_line("\nEnter your choice: ", line, sizeof line);
        char *end;
        long v = strtol(line, &end, 10);
        if (line[0] != '\0' && *end == '\0' && v >= 0 && v <= max) return (int)v;
        printf("  Invalid choice. Enter a number from 0 to %d.\n", max);
    }
}

/* ------------------------------------------------------------ date / misc */
/* LOGIC-BEGIN */
int valid_date(const char *s) {
    if (strlen(s) != 10 || s[4] != '-' || s[7] != '-') return 0;
    for (int i = 0; i < 10; i++)
        if (i != 4 && i != 7 && !isdigit((unsigned char)s[i])) return 0;
    int y = atoi(s), m = atoi(s + 5), d = atoi(s + 8);
    int days[] = { 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31 };
    if (y < 2000 || y > 2100 || m < 1 || m > 12) return 0;
    if (m == 2 && ((y % 4 == 0 && y % 100 != 0) || y % 400 == 0)) days[1] = 29;
    return d >= 1 && d <= days[m - 1];
}

/* ---- date arithmetic: civil-date <-> day-number conversion (proleptic Gregorian calendar) ---- */
long date_to_days(const char *iso) {
    long y = atoi(iso), m = atoi(iso + 5), d = atoi(iso + 8);
    y -= m <= 2;
    long era = (y >= 0 ? y : y - 399) / 400;
    long yoe = y - era * 400;
    long doy = (153 * (m + (m > 2 ? -3 : 9)) + 2) / 5 + d - 1;
    long doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    return era * 146097 + doe - 719468;
}

void days_to_date(long z, char *out) {
    z += 719468;
    long era = (z >= 0 ? z : z - 146096) / 146097;
    long doe = z - era * 146097;
    long yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    long y = yoe + era * 400;
    long doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    long mp = (5 * doy + 2) / 153;
    long d = doy - (153 * mp + 2) / 5 + 1;
    long m = mp + (mp < 10 ? 3 : -9);
    y += m <= 2;
    char t[40];
    snprintf(t, sizeof t, "%04d-%02d-%02d", (int)(y % 10000), (int)(m % 100), (int)(d % 100));
    memcpy(out, t, DATE_LEN - 1);
    out[DATE_LEN - 1] = '\0';
}

int date_weekday(const char *iso) {
    long w = (date_to_days(iso) + 4) % 7;        /* 1970-01-01 was a Thursday */
    return (int)(w < 0 ? w + 7 : w);
}

void date_add_working_days(const char *iso, int n, char *out) {
    long d = date_to_days(iso);
    while (n > 0) {
        d++;
        char t[DATE_LEN];
        days_to_date(d, t);
        if (date_weekday(t) != 0) n--;            /* Sunday does not count */
    }
    days_to_date(d, out);
}

long date_diff_days(const char *from, const char *to) { return date_to_days(to) - date_to_days(from); }

void date_to_dmy(const char *iso, char *out) {
    snprintf(out, DATE_LEN, "%.2s-%.2s-%.4s", iso + 8, iso + 5, iso);
}
/* LOGIC-END */

void today(char *out) {
    time_t t = time(NULL);
    struct tm *tm = localtime(&t);
    strftime(out, DATE_LEN, "%Y-%m-%d", tm);
}

double round2(double v) { return (double)(long long)(v * 100.0 + 0.5) / 100.0; }   /* amounts are never negative */

int equals_nocase(const char *a, const char *b) {
    while (*a && *b) {
        if (tolower((unsigned char)*a) != tolower((unsigned char)*b)) return 0;
        a++; b++;
    }
    return *a == '\0' && *b == '\0';
}

/* ------------------------------------------------------------ field checks */
static int valid_email(const char *s) {
    int n = (int)strlen(s);
    if (n < 6) return 0;
    for (int i = 0; i < n; i++) if (isspace((unsigned char)s[i])) return 0;
    const char *at = strchr(s, '@');
    if (at == NULL || at == s || strchr(at + 1, '@') != NULL) return 0;
    const char *dot = strrchr(at, '.');
    return dot != NULL && dot > at + 1 && strlen(dot) >= 3;
}

static int validate_field(int kind, char *s, int maxlen, char *msg) {
    int n = (int)strlen(s);
    if (kind == FLD_REGNO) {                         /* remove spaces/hyphens and make upper case first */
        int j = 0;
        for (int i = 0; i < n; i++)
            if (s[i] != ' ' && s[i] != '-') s[j++] = (char)toupper((unsigned char)s[i]);
        s[j] = '\0';
        n = j;
    }
    if (n == 0) { strcpy(msg, "this field cannot be empty"); return 0; }
    if (n > maxlen) { sprintf(msg, "maximum %d characters allowed", maxlen); return 0; }

    switch (kind) {
    case FLD_NAME:
        if (n < 2) { strcpy(msg, "name is too short"); return 0; }
        for (int i = 0; i < n; i++)
            if (!isalpha((unsigned char)s[i]) && s[i] != ' ' && s[i] != '.') {
                strcpy(msg, "name may contain only letters, spaces and dots"); return 0;
            }
        break;
    case FLD_EMAIL:
        for (int i = 0; i < n; i++) s[i] = (char)tolower((unsigned char)s[i]);
        if (!valid_email(s)) { strcpy(msg, "enter a valid email like name@example.com"); return 0; }
        break;
    case FLD_PHONE:
        if (n != 10) { strcpy(msg, "phone must be exactly 10 digits"); return 0; }
        for (int i = 0; i < n; i++)
            if (!isdigit((unsigned char)s[i])) { strcpy(msg, "phone must contain digits only"); return 0; }
        if (s[0] < '6') { strcpy(msg, "phone must start with 6, 7, 8 or 9"); return 0; }
        break;
    case FLD_LOGINID:
        if (n < 4) { strcpy(msg, "User ID must be at least 4 characters"); return 0; }
        if (!isalpha((unsigned char)s[0])) { strcpy(msg, "User ID must start with a letter"); return 0; }
        for (int i = 0; i < n; i++)
            if (!isalnum((unsigned char)s[i]) && s[i] != '_') {
                strcpy(msg, "User ID may contain only letters, digits and underscore"); return 0;
            }
        break;
    case FLD_REGNO:
        if (n < 6) { strcpy(msg, "registration number must be 6 to 12 letters/digits"); return 0; }
        for (int i = 0; i < n; i++)
            if (!isalnum((unsigned char)s[i])) { strcpy(msg, "use only letters and digits"); return 0; }
        break;
    case FLD_DATE:
        if (!valid_date(s)) { strcpy(msg, "enter a real date as YYYY-MM-DD"); return 0; }
        break;
    default: break;
    }
    return 1;
}

int ask_field(const char *prompt, char *out, int kind, int maxlen) {
    char line[512], msg[100];
    for (;;) {
        read_line(prompt, line, sizeof line);
        if (strcmp(line, "#") == 0) return 0;
        if (validate_field(kind, line, maxlen, msg)) { strcpy(out, line); return 1; }
        printf("  Invalid: %s\n", msg);
    }
}

int ask_raw(const char *prompt, char *out, int size) {
    char line[512];
    read_line(prompt, line, sizeof line);
    if (strcmp(line, "#") == 0) return 0;
    if ((int)strlen(line) >= size) out[0] = '\0';    /* too long can never match anything */
    else strcpy(out, line);
    return 1;
}

int ask_int(const char *prompt, int min, int max, int *out) {
    char line[512];
    for (;;) {
        read_line(prompt, line, sizeof line);
        if (strcmp(line, "#") == 0) return 0;
        char *end;
        long v = strtol(line, &end, 10);
        if (line[0] != '\0' && *end == '\0' && v >= min && v <= max) { *out = (int)v; return 1; }
        printf("  Invalid: enter a whole number from %d to %d.\n", min, max);
    }
}

int ask_double(const char *prompt, double min, double max, double *out) {
    char line[512];
    for (;;) {
        read_line(prompt, line, sizeof line);
        if (strcmp(line, "#") == 0) return 0;
        char *end = line;
        int plain = line[0] != '\0' && strspn(line, "0123456789.") == strlen(line);   /* no nan, inf, 1e5, 0x10, signs */
        double v = plain ? strtod(line, &end) : -1.0;
        if (plain && *end == '\0' && v >= min && v <= max) { *out = round2(v); return 1; }
        printf("  Invalid: enter an amount from %.2f to %.2f.\n", min, max);
    }
}

int ask_yes_no(const char *prompt) {
    char line[512];
    for (;;) {
        read_line(prompt, line, sizeof line);
        if (equals_nocase(line, "y") || equals_nocase(line, "yes")) return 1;
        if (equals_nocase(line, "n") || equals_nocase(line, "no")) return 0;
        printf("  Please type y or n.\n");
    }
}

/* ------------------------------------------------------- hidden password */
int ask_password(const char *prompt, char *out) {      /* out must hold 64 chars */
    int len = 0;
    printf("%s", prompt);
    fflush(stdout);

    if (!IS_TTY()) {                                    /* input is piped/redirected: read normally */
        char line[512];
        if (fgets(line, sizeof line, stdin) == NULL) { printf("\nInput closed. Exiting program.\n"); exit(0); }
        line[strcspn(line, "\r\n")] = '\0';
        if (strlen(line) > 63) line[63] = '\0';
        strcpy(out, line);
        return strcmp(out, "0") != 0;
    }
#ifdef _WIN32
    int c;
    while ((c = _getch()) != '\r' && c != '\n') {
        if (c == 0 || c == 224) { _getch(); continue; }
        if (c == 8) { if (len > 0) { len--; printf("\b \b"); } }
        else if (c >= 32 && c < 127 && len < 63) { out[len++] = (char)c; printf("*"); }
    }
#else
    struct termios oldt, newt;
    tcgetattr(0, &oldt);
    newt = oldt;
    newt.c_lflag &= ~(tcflag_t)(ICANON | ECHO);
    tcsetattr(0, TCSANOW, &newt);
    int c;
    while ((c = getchar()) != EOF && c != '\n' && c != '\r') {
        if (c == 127 || c == 8) { if (len > 0) { len--; printf("\b \b"); } }
        else if (c >= 32 && c < 127 && len < 63) { out[len++] = (char)c; printf("*"); }
        fflush(stdout);
    }
    tcsetattr(0, TCSANOW, &oldt);
#endif
    out[len] = '\0';
    printf("\n");
    return strcmp(out, "0") != 0;
}

/* ------------------------------------------------------- strong password */
static int contains_nocase(const char *hay, const char *needle) {
    int h = (int)strlen(hay), n = (int)strlen(needle);
    for (int i = 0; i + n <= h; i++) {
        int j = 0;
        while (j < n && tolower((unsigned char)hay[i + j]) == tolower((unsigned char)needle[j])) j++;
        if (j == n) return 1;
    }
    return 0;
}

int password_check(const char *pw, const char *loginId, char *problems) {
    int len = (int)strlen(pw), up = 0, lo = 0, dg = 0, sp = 0, space = 0, repeat = 0, seq = 0;
    problems[0] = '\0';
    for (int i = 0; i < len; i++) {
        unsigned char c = (unsigned char)pw[i];
        if (isupper(c)) up = 1;
        else if (islower(c)) lo = 1;
        else if (isdigit(c)) dg = 1;
        else if (isspace(c)) space = 1;
        else sp = 1;
        if (i + 2 < len) {
            if (pw[i] == pw[i + 1] && pw[i] == pw[i + 2]) repeat = 1;
            if (pw[i + 1] == pw[i] + 1 && pw[i + 2] == pw[i] + 2) seq = 1;
        }
    }
    const char *common[] = { "password", "admin123", "qwerty", "welcome", "letmein", "abcd1234", "pass1234", "iloveyou", "vehicle", "service" };
    int isCommon = 0;
    for (int i = 0; i < 10; i++) if (contains_nocase(pw, common[i])) isCommon = 1;

    if (len < PASS_MIN || len > PASS_MAX) strcat(problems, "  - must be 8 to 20 characters long\n");
    if (!up)    strcat(problems, "  - needs an UPPERCASE letter (A-Z)\n");
    if (!lo)    strcat(problems, "  - needs a lowercase letter (a-z)\n");
    if (!dg)    strcat(problems, "  - needs a digit (0-9)\n");
    if (!sp)    strcat(problems, "  - needs a special character (! @ # $ % & * ...)\n");
    if (space)  strcat(problems, "  - must not contain spaces\n");
    if (repeat) strcat(problems, "  - must not repeat a character 3 times (aaa, 111)\n");
    if (seq)    strcat(problems, "  - must not contain sequences like abc or 123\n");
    if (isCommon) strcat(problems, "  - too common (contains words like password, qwerty, admin123)\n");
    if (loginId != NULL && strlen(loginId) >= 3 && contains_nocase(pw, loginId))
        strcat(problems, "  - must not contain your User ID\n");
    return problems[0] == '\0';
}

int ask_new_password(const char *loginId, char *plainOut) {
    char p1[64], p2[64], problems[600];
    printf("\nPassword rules: 8-20 characters with UPPERCASE, lowercase, digit and special\n"
           "character; no spaces, no 'abc'/'123' sequences, no common words, not your User ID.\n");
    for (;;) {
        if (!ask_password("Enter new password (0 = cancel): ", p1)) return 0;
        if (!password_check(p1, loginId, problems)) {
            printf("\nPassword strength: WEAK. Please fix these problems:\n%s\n", problems);
            continue;
        }
        printf("Password strength: STRONG\n");
        if (!ask_password("Confirm password (0 = cancel): ", p2)) return 0;
        if (strcmp(p1, p2) != 0) { printf("Passwords do not match. Start again.\n\n"); continue; }
        strcpy(plainOut, p1);
        return 1;
    }
}
