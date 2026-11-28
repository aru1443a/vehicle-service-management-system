/* vehicle.h - customer vehicle management (CUS-02, Manage Vehicles use case) */
#ifndef VSM_VEHICLE_H
#define VSM_VEHICLE_H
#include "models.h"

int  show_my_vehicles(int ownerId);   /* prints the table, returns how many */
void add_vehicle(User *u);
void update_vehicle(User *u);

#endif
