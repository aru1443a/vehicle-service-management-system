/*
 * auth.h - first-time setup, registration, login, account recovery.
 * Covers SYS-01, CUS-01 and the password-recovery requirement.
 */
#ifndef VSM_AUTH_H
#define VSM_AUTH_H
#include "models.h"

void first_time_setup(void);                 /* creates the Admin when there are no accounts   */
int  collect_account(User *u, int askSecurity); /* asks all details for a new account; 0=cancel */
void register_customer(void);                /* CUS-01                                          */
int  do_login(User *out);                    /* SYS-01: 1 = success                             */
void forgot_user_id(void);                   /* recover User ID using email + phone            */
void forgot_password(void);                  /* reset password with security answer            */
void change_password(User *u);               /* logged-in user changes own password            */
int  set_security_question(User *u);        /* choose question + answer, saves; 0 = cancelled */
int  has_role(const User *u, int role);     /* role-based access: 1 = allowed, else prints 'Access denied' */
int  verify_password(const User *u, const char *plain);
int  confirm_own_password(const User *u);    /* re-asks the password before sensitive actions   */
int  email_taken(const char *email, int exceptId);
void show_new_recovery_code(User *admin);    /* makes a new admin recovery code and shows it   */

#endif
