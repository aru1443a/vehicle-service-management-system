#include "admin.h"
#include "storage.h"
#include "validation.h"
#include "auth.h"
#include "pwhash.h"
#include "billing.h"
#include "reports.h"

static const char *status_text(const User *u) {
    if (u->locked) return "LOCKED";
    if (!u->active) return "Deactivated";
    return "Active";
}

/* role 0 = every role. Returns how many users were printed. */
static int list_users(int role, int showPassword) {
    static User a[MAX_USERS];
    int n = load_users(a), count = 0;
    for (int i = 0; i < n; i++) {
        if (role != 0 && a[i].role != role) continue;
        if (count == 0) {
            printf("\n%-4s %-16s ", "ID", "User ID");
            if (showPassword) printf("%-21s ", "Password");
            printf("%-15s %-20s %-11s\n", "Role", "Name", "Status");
            printf("--------------------------------------------------------------------------------\n");
        }
        printf("%-4d %-16s ", a[i].id, a[i].loginId);
        if (showPassword) {
            char plain[PASS_MAX + 2];
            decrypt_password(a[i].passEnc, plain);
            printf("%-21s ", plain);
        }
        printf("%-15s %-20.20s %-11s\n", ROLE_NAME[a[i].role], a[i].name, status_text(&a[i]));
        count++;
    }
    if (count == 0) printf("\nNo accounts found.\n");
    return count;
}

static void create_staff(void) {                      /* ADM-01 */
    User u;
    memset(&u, 0, sizeof u);
    header("CREATE STAFF ACCOUNT");
    printf("1. Service Center staff\n2. Mechanic\n0. Back\n");
    int c = get_choice(2);
    if (c == 0) return;
    u.role = (c == 1) ? ROLE_STAFF : ROLE_MECHANIC;
    ASK(collect_account(&u, 0));                      /* staff set their own security question at first login */
    if (user_add(&u)) {
        printf("\nAccount created.\n  User ID : %s\n  Role    : %s\n", u.loginId, ROLE_NAME[u.role]);
        printf("Give the User ID and password to the staff member. They will set a\n"
               "security question at first login.\n");
    }
}

static void toggle_staff(void) {                      /* ADM-01: deactivate (and re-activate) */
    static User a[MAX_USERS];
    int id, idx = -1;
    header("ACTIVATE / DEACTIVATE STAFF");
    int count = 0;
    int n = load_users(a);
    for (int i = 0; i < n; i++) if (a[i].role == ROLE_STAFF || a[i].role == ROLE_MECHANIC) count++;
    if (count == 0) { printf("\nNo staff accounts yet.\n"); return; }
    list_users(ROLE_STAFF, 0);
    list_users(ROLE_MECHANIC, 0);
    ASK(ask_int("\nUser number (ID column) to switch (# to cancel): ", 1, 999999, &id));
    for (int i = 0; i < n; i++)
        if (a[i].id == id && (a[i].role == ROLE_STAFF || a[i].role == ROLE_MECHANIC)) idx = i;
    if (idx < 0) { printf("Invalid ID (only Service Center and Mechanic accounts can be switched).\n"); return; }
    printf("%s is currently %s.\n", a[idx].loginId, a[idx].active ? "Active" : "Deactivated");
    if (!ask_yes_no(a[idx].active ? "Deactivate this account? (y/n): " : "Re-activate this account? (y/n): ")) return;
    a[idx].active = !a[idx].active;
    if (save_users(a, n)) printf("Done. Old job history is kept.\n");
}

static void view_credentials(User *me) {
    int filter;
    header("ALL USER IDs AND PASSWORDS  (CONFIDENTIAL)");
    if (!confirm_own_password(me)) return;
    printf("Show: 1. Everyone  2. Customers  3. Service Center  4. Mechanics  5. Admin\n");
    ASK(ask_int("Choice (# to cancel): ", 1, 5, &filter));
    list_users(filter == 1 ? 0 : filter - 1, 1);
    printf("\nKeep this screen private. Do not share these passwords.\n");
}

static void reset_user_password(User *me) {
    static User a[MAX_USERS];
    int id, idx = -1;
    char pw[64];
    header("RESET A USER'S PASSWORD");
    if (!confirm_own_password(me)) return;
    if (list_users(0, 0) == 0) return;
    ASK(ask_int("\nUser number (ID column) to reset (# to cancel): ", 1, 999999, &id));
    int n = load_users(a);
    for (int i = 0; i < n; i++) if (a[i].id == id) idx = i;
    if (idx < 0) { printf("Invalid ID.\n"); return; }
    printf("Setting a new password for %s (%s).\n", a[idx].loginId, a[idx].name);
    ASK(ask_new_password(a[idx].loginId, pw));
    encrypt_password(pw, a[idx].passEnc);
    a[idx].failed = 0; a[idx].locked = 0; a[idx].recFails = 0;
    if (save_users(a, n)) {
        printf("Password reset. The account is unlocked.\n");
        if (a[idx].id == me->id) *me = a[idx];
    }
}

static void unlock_user(void) {
    static User a[MAX_USERS];
    int id, idx = -1, count = 0;
    header("UNLOCK AN ACCOUNT");
    int n = load_users(a);
    for (int i = 0; i < n; i++) {
        if (!a[i].locked && a[i].recFails < MAX_ATTEMPTS) continue;
        if (count == 0) printf("\n%-4s %-16s %-15s %s\n", "ID", "User ID", "Role", "Problem");
        printf("%-4d %-16s %-15s %s\n", a[i].id, a[i].loginId, ROLE_NAME[a[i].role],
               a[i].locked ? "locked (wrong passwords)" : "recovery blocked");
        count++;
    }
    if (count == 0) { printf("\nNo locked accounts.\n"); return; }
    ASK(ask_int("\nUser number (ID column) to unlock (# to cancel): ", 1, 999999, &id));
    for (int i = 0; i < n; i++) if (a[i].id == id) idx = i;
    if (idx < 0) { printf("Invalid ID.\n"); return; }
    a[idx].locked = 0; a[idx].failed = 0; a[idx].recFails = 0;
    if (save_users(a, n)) printf("Account unlocked.\n");
}

static void account_security(User *me) {
    header("MY ACCOUNT SECURITY");
    printf("1. Change my password\n2. Make a NEW admin recovery code\n3. Change my security question\n0. Back\n");
    int c = get_choice(3);
    if (c == 1) change_password(me);
    else if (c == 2) { if (confirm_own_password(me)) show_new_recovery_code(me); }
    else if (c == 3) { if (confirm_own_password(me) && set_security_question(me)) printf("Security question updated.\n"); }
}

static void reset_system(User *me) {
    char word[40];
    header("RESET SYSTEM - DELETE ALL DATA");
    printf("This permanently deletes ALL accounts, vehicles, bookings, services,\nparts and bills. The next run starts completely fresh.\n");
    if (!confirm_own_password(me)) return;
    ASK(ask_raw("Type RESET (in capitals) to confirm: ", word, 40));
    if (strcmp(word, "RESET") != 0) { printf("Not confirmed. Nothing deleted.\n"); return; }
    delete_all_data();
    printf("\nAll data deleted. The program will now close. Run it again to set up a new Admin.\n");
    exit(0);
}

void admin_menu(User *u) {
    if (!has_role(u, ROLE_ADMIN)) return;
    for (;;) {
        header("ADMIN MENU");
        printf("Logged in: %s\n\n", u->name);
        printf(" 1. Create staff account (Service Center / Mechanic)\n"
               " 2. Activate / deactivate staff account\n"
               " 3. View ALL User IDs and passwords\n"
               " 4. Reset a user's password\n"
               " 5. Unlock a locked account\n"
               " 6. Generate bill (Completed jobs)\n"
               " 7. Close job (Billed jobs)\n"
               " 8. View reports (date range)\n"
               " 9. My account security (password / recovery code)\n"
               "10. Reset system (delete all data)\n"
               " 0. Logout\n");
        switch (get_choice(10)) {
            case 1: create_staff(); break;
            case 2: toggle_staff(); break;
            case 3: view_credentials(u); break;
            case 4: reset_user_password(u); break;
            case 5: unlock_user(); break;
            case 6: generate_bill(u); break;
            case 7: close_job(u); break;
            case 8: view_reports(u); break;
            case 9: account_security(u); break;
            case 10: reset_system(u); break;
            case 0: printf("Logged out.\n"); return;
        }
        pause_enter();
    }
}
