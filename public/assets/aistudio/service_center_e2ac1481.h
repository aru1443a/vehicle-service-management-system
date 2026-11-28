/* service_center.h - Service Center staff menu and catalogs (SC-01..SC-04) */
#ifndef VSM_SERVICE_CENTER_H
#define VSM_SERVICE_CENTER_H
#include "models.h"

void service_center_menu(User *u);
int  list_services(int onlyActive);   /* prints the catalog, returns number shown */
int  list_parts(int onlyActive);

#endif
