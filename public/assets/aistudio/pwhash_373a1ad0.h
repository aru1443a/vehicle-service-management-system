/*
 * pwhash.h - password protection helpers.
 *  - Passwords are stored ENCRYPTED (never as readable text) so that the
 *    Admin can still view them (project requirement). 
 *  - Security answers and the admin recovery code are stored as one-way hashes.
 * Simple classroom-level methods (XOR cipher, FNV-1a hash).
 */
#ifndef VSM_PWHASH_H
#define VSM_PWHASH_H

void encrypt_password(const char *plain, char *hexOut);   /* hexOut >= PASS_ENC_LEN */
void decrypt_password(const char *hexIn, char *plainOut); /* plainOut >= PASS_MAX+1 */
unsigned long long hash_text(const char *text);           /* ignores case and edge spaces */
void generate_recovery_code(char *out);                   /* out >= 12, e.g. K7M2P-9XQ4A */

#endif
