#include "customer.h"
#include "vehicle.h"
#include "booking.h"
#include "billing.h"
#include "storage.h"
#include "validation.h"
#include "auth.h"

static void my_profile(User *u) {                     /* Manage Profile */
    header("MY PROFILE");
    printf("User ID : %s\nName    : %s\nEmail   : %s\nPhone   : %s\n", u->loginId, u->name, u->email, u->phone);
    if (!ask_yes_no("\nUpdate name, email and phone? (y/n): ")) return;
    User t = *u;
    printf("(type # to cancel)\n");
    ASK(ask_field("Full name: ", t.name, FLD_NAME, NAME_LEN - 1));
    for (;;) {
        ASK(ask_field("Email: ", t.email, FLD_EMAIL, EMAIL_LEN - 1));
        if (email_taken(t.email, u->id)) { printf("  That email is already registered.\n"); continue; }
        break;
    }
    ASK(ask_field("Phone (10 digits): ", t.phone, FLD_PHONE, 10));
    if (user_save(&t)) { *u = t; printf("Profile updated.\n"); }
}

void customer_menu(User *u) {
    if (!has_role(u, ROLE_CUSTOMER)) return;
    for (;;) {
        header("CUSTOMER MENU");
        printf("Logged in: %s\n\n", u->name);
        printf(" 1. Add vehicle\n 2. Update vehicle\n 3. View my vehicles\n 4. Request a service\n"
               " 5. View booking status\n 6. Cancel a booking\n 7. View service history\n 8. View final bill\n"
               " 9. Pay bill (simulated)\n10. Give feedback (closed jobs)\n11. My profile\n12. Change password\n 0. Logout\n");
        switch (get_choice(12)) {
            case 1: add_vehicle(u); break;
            case 2: update_vehicle(u); break;
            case 3: header("MY VEHICLES"); show_my_vehicles(u->id); break;
            case 4: request_service(u); break;
            case 5: view_my_bookings(u); break;
            case 6: cancel_booking(u); break;
            case 7: service_history(u); break;
            case 8: view_my_bill(u); break;
            case 9: pay_bill(u); break;
            case 10: give_feedback(u); break;
            case 11: my_profile(u); break;
            case 12: change_password(u); break;
            case 0: printf("Logged out.\n"); return;
        }
        pause_enter();
    }
}
