#include "pwhash.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <ctype.h>

static const char KEY[] = "SDMCET-VSM-2026";

void encrypt_password(const char *plain, char *hexOut) {
    int n = (int)strlen(plain), k = (int)strlen(KEY);
    for (int i = 0; i < n; i++) {
        unsigned char c = (unsigned char)plain[i] ^ (unsigned char)KEY[i % k] ^ (unsigned char)(i * 31 + 7);
        sprintf(hexOut + i * 2, "%02X", c);
    }
    hexOut[n * 2] = '\0';
}

void decrypt_password(const char *hexIn, char *plainOut) {
    int n = (int)strlen(hexIn) / 2, k = (int)strlen(KEY);
    for (int i = 0; i < n; i++) {
        unsigned int v = 0;
        sscanf(hexIn + i * 2, "%2X", &v);
        plainOut[i] = (char)((unsigned char)v ^ (unsigned char)KEY[i % k] ^ (unsigned char)(i * 31 + 7));
    }
    plainOut[n] = '\0';
}

unsigned long long hash_text(const char *text) {
    unsigned long long h = 1469598103934665603ULL;
    const char *p;
    for (p = "VSM#salt:"; *p; p++) { h ^= (unsigned char)*p; h *= 1099511628211ULL; }
    while (isspace((unsigned char)*text)) text++;
    int len = (int)strlen(text);
    while (len > 0 && isspace((unsigned char)text[len - 1])) len--;
    for (int i = 0; i < len; i++) {
        if (text[i] == '-') continue;            /* so K7M2P-9XQ4A == K7M2P9XQ4A */
        h ^= (unsigned char)tolower((unsigned char)text[i]);
        h *= 1099511628211ULL;
    }
    return h;
}

void generate_recovery_code(char *out) {
    const char *set = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";   /* no 0/O/1/I */
    int n = (int)strlen(set), pos = 0;
    for (int i = 0; i < 10; i++) {
        if (i == 5) out[pos++] = '-';
        out[pos++] = set[rand() % n];
    }
    out[pos] = '\0';
}
