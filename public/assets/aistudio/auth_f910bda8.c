#include "auth.h"
#include "storage.h"
#include "validation.h"
#include "pwhash.h"

static const char *QUESTION[] = {
    "",
    "What is your pet's name?",
    "What is your mother's maiden name?",
    "What was the name of your first school?",
    "What is your favourite teacher's name?",
    "In which city were you born?"
};

int verify_password(const User *u, const char *plain) {
    char real[PASS_MAX + 2];
    decrypt_password(u->passEnc, real);
    return strcmp(real, plain) == 0;
}

int confirm_own_password(const User *u) {
    char pw[64];
    if (!ask_password("Re-enter your password to continue (0 = cancel): ", pw)) return 0;
    if (!verify_password(u, pw)) { printf("Wrong password.\n"); return 0; }
    return 1;
}

int email_taken(const char *email, int exceptId) {
    static User a[MAX_USERS];
    int n = load_users(a);
    for (int i = 0; i < n; i++)
        if (a[i].id != exceptId && strcmp(a[i].email, email) == 0) return 1;
    return 0;
}

/* ---------------------------------------------------- security question */
int set_security_question(User *u) {
    int q;
    char ans[80];
    printf("\nChoose a security question (used to recover your account if you forget your password):\n");
    for (int i = 1; i <= 5; i++) printf("  %d. %s\n", i, QUESTION[i]);
    if (!ask_int("Question number: ", 1, 5, &q)) return 0;
    for (;;) {
        if (!ask_raw("Your answer (min 3 characters): ", ans, 80)) return 0;
        if (strlen(ans) >= 3) break;
        printf("  Answer is too short.\n");
    }
    u->secQ = q;
    u->secAns = hash_text(ans);
    u->recFails = 0;
    if (u->id > 0) return user_save(u);      /* existing account: save now */
    return 1;                                /* new account: caller saves  */
}

/* ---------------------------------------------------- creating accounts */
int collect_account(User *u, int askSecurity) {
    char pw[64];
    printf("(type # at any prompt to cancel)\n");
    for (;;) {
        if (!ask_field("User ID (4-15 letters/digits/_): ", u->loginId, FLD_LOGINID, 15)) return 0;
        if (user_by_login(u->loginId, NULL)) { printf("  That User ID is already taken. Try another.\n"); continue; }
        break;
    }
    if (!ask_field("Full name: ", u->name, FLD_NAME, NAME_LEN - 1)) return 0;
    for (;;) {
        if (!ask_field("Email: ", u->email, FLD_EMAIL, EMAIL_LEN - 1)) return 0;
        if (email_taken(u->email, 0)) { printf("  That email is already registered.\n"); continue; }
        break;
    }
    if (!ask_field("Phone (10 digits): ", u->phone, FLD_PHONE, 10)) return 0;
    if (!ask_new_password(u->loginId, pw)) return 0;
    encrypt_password(pw, u->passEnc);
    u->active = 1;
    if (askSecurity && !set_security_question(u)) return 0;
    return 1;
}

void register_customer(void) {                       /* CUS-01 */
    User u;
    memset(&u, 0, sizeof u);
    header("CUSTOMER REGISTRATION");
    u.role = ROLE_CUSTOMER;
    ASK(collect_account(&u, 1));
    if (user_add(&u)) {
        printf("\nRegistration successful! Your User ID is: %s\n", u.loginId);
        printf("Please remember it - or use 'Forgot User ID' on the main menu.\n");
    }
}

void first_time_setup(void) {
    static User a[MAX_USERS];
    if (load_users(a) > 0) return;
    delete_all_data();                               /* no accounts: make sure old leftovers are gone */
    header("FIRST-TIME SETUP - CREATE THE ADMIN ACCOUNT");
    printf("No accounts exist yet. Create the Admin account now.\n"
           "Only the Admin can create Service Center and Mechanic accounts.\n\n");
    User u;
    memset(&u, 0, sizeof u);
    u.role = ROLE_ADMIN;
    if (!collect_account(&u, 1)) { printf("Setup is required to use the system. Exiting.\n"); exit(0); }
    char code[16];
    generate_recovery_code(code);
    u.recCode = hash_text(code);
    if (!user_add(&u)) exit(1);
    printf("\n*****************************************************\n");
    printf("  ADMIN RECOVERY CODE:  %s\n", code);
    printf("  Write it down and keep it safe. It is shown only once.\n");
    printf("  It lets you reset the Admin password if you forget it.\n");
    printf("*****************************************************\n");
    printf("Admin account created. User ID: %s\n", u.loginId);
    pause_enter();
}

void show_new_recovery_code(User *admin) {
    char code[16];
    generate_recovery_code(code);
    admin->recCode = hash_text(code);
    if (user_save(admin)) {
        printf("\nNEW ADMIN RECOVERY CODE:  %s\n", code);
        printf("Write it down now. The old code no longer works and this one is shown only once.\n");
    }
}

/* ---------------------------------------------------- login */
int do_login(User *out) {
    char id[LOGIN_LEN], pw[64];
    User u;
    header("LOGIN");
    printf("(type # at the User ID prompt, or 0 at the password prompt, to cancel)\n");
    if (!ask_raw("User ID: ", id, LOGIN_LEN)) { printf("Cancelled.\n"); return 0; }
    if (!ask_password("Password: ", pw)) { printf("Cancelled.\n"); return 0; }

    if (!user_by_login(id, &u)) { printf("\nInvalid User ID or password.\n"); return 0; }
    if (u.locked) {
        printf("\nThis account is LOCKED after %d wrong passwords.\n", MAX_ATTEMPTS);
        printf("Use 'Forgot Password' on the main menu, or ask the Admin to unlock it.\n");
        return 0;
    }
    if (!u.active) { printf("\nThis account is deactivated. Contact the Admin.\n"); return 0; }

    if (!verify_password(&u, pw)) {
        u.failed++;
        if (u.failed >= MAX_ATTEMPTS) {
            u.locked = 1;
            user_save(&u);
            printf("\nWrong password. Account LOCKED. Use 'Forgot Password' or ask the Admin.\n");
        } else {
            user_save(&u);
            printf("\nInvalid User ID or password. %d attempt(s) left.\n", MAX_ATTEMPTS - u.failed);
        }
        return 0;
    }
    u.failed = 0;
    user_save(&u);
    *out = u;
    printf("\nLogin successful. Welcome, %s (%s)!\n", u.name, ROLE_NAME[u.role]);
    return 1;
}

/* ---------------------------------------------------- recovery */
void forgot_user_id(void) {
    static User a[MAX_USERS];
    char email[EMAIL_LEN], phone[PHONE_LEN];
    header("FORGOT USER ID");
    printf("Enter the email and phone number you registered with.\n(type # to cancel)\n");
    ASK(ask_field("Registered email: ", email, FLD_EMAIL, EMAIL_LEN - 1));
    ASK(ask_field("Registered phone: ", phone, FLD_PHONE, 10));
    int n = load_users(a);
    for (int i = 0; i < n; i++) {
        if (strcmp(a[i].email, email) == 0 && strcmp(a[i].phone, phone) == 0) {
            printf("\nAccount found.\n  Name    : %s\n  Role    : %s\n  User ID : %s\n",
                   a[i].name, ROLE_NAME[a[i].role], a[i].loginId);
            printf("If you also forgot the password, choose 'Forgot Password' next.\n");
            return;
        }
    }
    printf("\nNo account matches these details.\n");
}

void forgot_password(void) {
    char id[LOGIN_LEN], ans[80], pw[64];
    User u;
    int method = 1, ok = 0;
    header("FORGOT PASSWORD");
    printf("(type # to cancel)\n");
    ASK(ask_raw("Your User ID (use 'Forgot User ID' if you forgot it): ", id, LOGIN_LEN));
    if (!user_by_login(id, &u)) { printf("Could not verify this account.\n"); return; }

    if (u.role == ROLE_ADMIN && u.recCode != 0) {
        printf("How do you want to verify?\n  1. Security question\n  2. Admin recovery code\n  0. Back\n");
        method = get_choice(2);
        if (method == 0) return;
    }
    if (method == 1 && u.secQ == 0) {
        printf("No security question is set for this account. Ask the Admin to reset your password.\n");
        return;
    }

    int tries = (method == 1) ? MAX_ATTEMPTS - u.recFails : MAX_ATTEMPTS;
    for (int t = 0; t < tries && !ok; t++) {
        int good;
        if (method == 1) {
            printf("\nSecurity question: %s\n", QUESTION[u.secQ]);
            ASK(ask_raw("Your answer: ", ans, 80));
            good = (hash_text(ans) == u.secAns);
        } else {
            ASK(ask_raw("Recovery code (e.g. K7M2P-9XQ4A): ", ans, 80));
            good = (hash_text(ans) == u.recCode);
        }
        if (good) { ok = 1; break; }
        if (method == 1) { u.recFails++; user_save(&u); }
        printf("Wrong. %d attempt(s) left.\n", tries - t - 1);
    }
    if (!ok) {
        printf("\nRecovery failed. For safety this account's recovery is blocked.\n"
               "Ask the Admin to reset your password.");
        if (u.role == ROLE_ADMIN) printf(" (Admin: try the recovery code option.)");
        printf("\n");
        return;
    }
    printf("\nVerified! Now choose a new password.\n");
    if (!ask_new_password(u.loginId, pw)) { printf("Cancelled. Password not changed.\n"); return; }
    encrypt_password(pw, u.passEnc);
    u.failed = 0; u.locked = 0; u.recFails = 0;
    if (user_save(&u)) printf("\nPassword reset successful. You can login now.\n");
}

void change_password(User *u) {
    char old[64], pw[64];
    header("CHANGE PASSWORD");
    ASK(ask_password("Current password (0 = cancel): ", old));
    if (!verify_password(u, old)) { printf("Current password is wrong.\n"); return; }
    ASK(ask_new_password(u->loginId, pw));
    if (strcmp(old, pw) == 0) { printf("New password must be different from the current one.\n"); return; }
    encrypt_password(pw, u->passEnc);
    if (user_save(u)) printf("Password changed successfully.\n");
}

int has_role(const User *u, int role) {
    if (u != NULL && u->role == role && u->active) return 1;
    printf("\nAccess denied: this action is only for the %s role.\n", ROLE_NAME[role]);
    return 0;
}
