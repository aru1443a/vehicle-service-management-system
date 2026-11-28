#include "vehicle.h"
#include "storage.h"
#include "validation.h"

int show_my_vehicles(int ownerId) {
    static Vehicle a[MAX_VEHICLES];
    int n = load_vehicles(a), count = 0;
    for (int i = 0; i < n; i++) {
        if (a[i].ownerId != ownerId) continue;
        if (count == 0) {
            printf("\n%-5s %-13s %-14s %-16s %-8s\n", "ID", "Reg. No.", "Make", "Model", "Type");
            printf("------------------------------------------------------------\n");
        }
        printf("%-5d %-13s %-14.14s %-16.16s %-8s\n", a[i].id, a[i].regNo, a[i].make, a[i].model, a[i].type);
        count++;
    }
    if (count == 0) printf("\nYou have no vehicles yet.\n");
    return count;
}

static int ask_type(char *out) {
    const char *t[] = { "", "Car", "Bike", "Scooter", "Other" };
    int c;
    printf("Vehicle type: 1. Car  2. Bike  3. Scooter  4. Other\n");
    if (!ask_int("Type number: ", 1, 4, &c)) return 0;
    strcpy(out, t[c]);
    return 1;
}

void add_vehicle(User *u) {
    static Vehicle a[MAX_VEHICLES];
    Vehicle v;
    memset(&v, 0, sizeof v);
    int n = load_vehicles(a);
    header("ADD VEHICLE");
    if (n >= MAX_VEHICLES) { printf("Vehicle storage is full.\n"); return; }
    printf("(type # at any prompt to cancel)\n");
    ASK(ask_field("Registration number (e.g. KA25AB1234): ", v.regNo, FLD_REGNO, 12));
    for (int i = 0; i < n; i++)
        if (strcmp(a[i].regNo, v.regNo) == 0) { printf("This registration number is already in the system.\n"); return; }
    ASK(ask_field("Make (e.g. Honda): ", v.make, FLD_TEXT, 40));
    ASK(ask_field("Model (e.g. City): ", v.model, FLD_TEXT, 40));
    ASK(ask_type(v.type));
    v.id = db_next_id(a, sizeof(Vehicle), n);
    v.ownerId = u->id;
    a[n] = v;
    if (save_vehicles(a, n + 1)) printf("\nVehicle added. Vehicle ID = %d\n", v.id);
}

void update_vehicle(User *u) {
    static Vehicle a[MAX_VEHICLES];
    int id;
    header("UPDATE VEHICLE");
    if (show_my_vehicles(u->id) == 0) return;
    ASK(ask_int("\nVehicle ID to update: ", 1, 999999, &id));
    int n = load_vehicles(a), idx = -1;
    for (int i = 0; i < n; i++) if (a[i].id == id && a[i].ownerId == u->id) idx = i;
    if (idx < 0) { printf("That is not one of your vehicles.\n"); return; }

    Vehicle v = a[idx];
    printf("Enter the new details (type # to cancel).\n");
    ASK(ask_field("Registration number: ", v.regNo, FLD_REGNO, 12));
    for (int i = 0; i < n; i++)
        if (i != idx && strcmp(a[i].regNo, v.regNo) == 0) { printf("That registration number is already in the system.\n"); return; }
    ASK(ask_field("Make: ", v.make, FLD_TEXT, 40));
    ASK(ask_field("Model: ", v.model, FLD_TEXT, 40));
    ASK(ask_type(v.type));
    a[idx] = v;
    if (save_vehicles(a, n)) printf("Vehicle updated.\n");
}
