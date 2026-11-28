/*
 * Vehicle Service and Maintenance Management System - command line version
 * SDMCET Dharwad, Minor Project-1 (SRS-based)
 *
 * Build:  gcc *.c -o vsm        (Windows: gcc *.c -o vsm.exe)
 * Data is stored in .dat files in the folder where the program is run.
 */
#include <stdio.h>
#include <stdlib.h>
#include <time.h>
#include "models.h"
#include "storage.h"
#include "validation.h"
#include "auth.h"
#include "customer.h"
#include "service_center.h"
#include "mechanic.h"
#include "admin.h"

static void open_dashboard(User *u) {
    if (u->secQ == 0) {                      /* staff accounts made by the Admin have no question yet */
        header("ONE-TIME SECURITY SETUP");
        printf("Set a security question so you can recover your account if you forget the password.\n");
        if (!set_security_question(u)) { printf("Security question is required. Logging out.\n"); return; }
        printf("Security question saved.\n");
    }
    switch (u->role) {
        case ROLE_CUSTOMER: customer_menu(u); break;
        case ROLE_STAFF:    service_center_menu(u); break;
        case ROLE_MECHANIC: mechanic_menu(u); break;
        case ROLE_ADMIN:    admin_menu(u); break;
    }
}

int main(void) {
    char problem[300];
    srand((unsigned)time(NULL) ^ (unsigned)clock());
    if (!storage_init(problem, sizeof problem)) {         /* old files are converted; unreadable ones are never overwritten */
        printf("\nDATA PROBLEM: %s\nThe program cannot start safely. Nothing was changed.\n", problem);
        return 1;
    }
    first_time_setup();

    for (;;) {
        header("VEHICLE SERVICE & MAINTENANCE MANAGEMENT SYSTEM");
        printf(" 1. Login\n 2. Register (new customer)\n 3. Forgot User ID\n 4. Forgot Password\n 0. Exit\n");
        switch (get_choice(4)) {
            case 1: { User u; if (do_login(&u)) open_dashboard(&u); break; }
            case 2: register_customer(); pause_enter(); break;
            case 3: forgot_user_id(); pause_enter(); break;
            case 4: forgot_password(); pause_enter(); break;
            case 0: printf("Goodbye!\n"); return 0;
        }
    }
}
