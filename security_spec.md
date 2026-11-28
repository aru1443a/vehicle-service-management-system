# VehicleCare Firestore Security Specification (Phase 0)

## 1. Data Invariants

1. **Default-Deny Catch-All**: All paths not explicitly matched deny both read and write (`allow read, write: if false;`).
2. **Verified Identity**: All mutations require `request.auth != null && request.auth.token.email_verified == true`.
3. **Path Variable Hardening**: Every single-document operation (`get`, `create`, `update`, `delete`) validates document IDs via `isValidId(id)` (`<= 128` chars, `^[a-zA-Z0-9_\-]+$`).
4. **PII Split Isolation**: User PII (`email`, `phone`, `address`) is isolated inside `/users/{userId}/private/{docId}` and is readable only by the document owner (`request.auth.uid == userId`) or a verified Admin.
5. **Booking Lifecycle & Terminal Lock**: Bookings cannot be modified once they reach terminal states (`Closed`, `Cancelled`, `Rejected`) unless overridden by a verified Admin (`isAdmin()`).
6. **Single-Booking Multi-Service Bounds**: `serviceCount` must be between `1` and `5`, and all string fields enforce strict `.size()` upper bounds from `firebase-blueprint.json`.
7. **Temporal Integrity**: `createdAt` and `updatedAt` must equal `request.time`, and `createdAt` / `ownerUid` / `customerUid` are immutable across updates.

## 2. The "Dirty Dozen" Payloads

1. **Identity Spoofing on Vehicle Creation**: `ownerUid` set to another user's UID (`"victim_uid"`).
2. **Self-Assigned Admin Role**: User attempts to create `/users/{uid}` with `role: "Admin"` without being the bootstrapped admin.
3. **PII Leak Attempt**: Authenticated non-owner attempts `get` on `/users/other_uid/private/info`.
4. **Shadow Field Injection on Booking**: Booking payload includes unauthorized key `isFreeService: true`.
5. **Resource Poisoning (1MB ID / Oversized String)**: `workSummary` exceeds 100 chars or document ID contains invalid characters.
6. **Email Spoofing**: Caller with `email_verified == false` attempts to write as bootstrapped admin email.
7. **Terminal State Mutation**: Caller attempts to update a booking whose existing status is `"Closed"`.
8. **Multi-Service Overflow**: Booking created with `serviceCount: 9` (exceeds max 5 services per booking).
9. **Immortal Field Tampering**: Update on `/vehicles/{vehicleId}` attempts to mutate `ownerUid` or `createdAt`.
10. **Forged Client Timestamp**: Create payload supplies a past or future `createdAt` instead of `request.time`.
11. **Unbounded List Scraping**: Unfiltered `list` query on `/bookings` or `/bills` by a user who is not the `customerUid`.
12. **Value Poisoning on Update**: Whitelisted update field `labour` passed a negative number or string instead of a non-negative number.
