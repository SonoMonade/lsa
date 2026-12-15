# LSA 100celle — Security Specification (Phase 0 TDD)

## 1. Core Data Invariants
1. **Collective Membership Gate**: Only verified Google users (`email_verified == true`) with an active `members/{uid}` document (or bootstrapped admin) can read or write operational collections belonging to `workspaceId == "lsa-100celle"`.
2. **PII Split Isolation**: Sensitive activist data (`email`, `phone`, `cardNumber`, `cardExpiry`, `emergencyNote`) lives strictly in `memberPrivate/{uid}` and is readable/writable exclusively by `ownerId == request.auth.uid` or `isAdmin()`.
3. **Immutable Audit & Ownership**: `createdBy`, `workspaceId`, and `createdAt` can never be mutated after creation. Timestamps must equal `request.time`.
4. **Poll Vote Master Gate**: A vote at `/polls/{pollId}/votes/{uid}` requires the parent `/polls/{pollId}` to exist and have `status == "aperto"`, and `uid == request.auth.uid`.
5. **Terminal State Locking**: Reimbursements in `status == "rimborsata"`, polls in `status == "chiuso"`, and assemblies in `status == "approvato"` cannot be mutated by non-admin members.
6. **Strict Schema & Bounds**: Every document enforces exact key allowlists (`hasAll` + `hasOnly`), string `.size()` caps, array `.size()` caps, and regex-validated IDs (`^[a-zA-Z0-9_\-]+$`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unverified Email Spoofing**: Admin email string with `email_verified: false` reading `memberPrivate/{otherUid}`. -> `PERMISSION_DENIED`
2. **Cross-User PII Snooping**: Verified member B reading `memberPrivate/{memberA}`. -> `PERMISSION_DENIED`
3. **Shadow Field Injection on Member Creation**: Creating `members/{uid}` with extra field `isAdmin: true`. -> `PERMISSION_DENIED`
4. **Identity Spoofing on Task Creation**: Member A creating a task with `createdBy: "memberB"`. -> `PERMISSION_DENIED`
5. **Workspace Escape**: Querying or creating `inventoryItems` with `workspaceId: "other-org"`. -> `PERMISSION_DENIED`
6. **ID Poisoning**: Creating `/tasks/{200-char-invalid-id!@#}` -> `PERMISSION_DENIED`
7. **Timestamp Forgery**: Creating `cashEntries` with client-forged `createdAt` != `request.time`. -> `PERMISSION_DENIED`
8. **Immutable Field Tampering**: Updating `cashEntries` to mutate `createdBy` or `createdAt`. -> `PERMISSION_DENIED`
9. **Terminal State Bypass (Reimbursement)**: Non-admin reverting a `rimborsata` reimbursement back to `da_rimborsare`. -> `PERMISSION_DENIED`
10. **Closed Poll Vote Injection**: Writing `/polls/{closedPollId}/votes/{uid}` when parent poll is `chiuso`. -> `PERMISSION_DENIED`
11. **Value Poisoning / DoW Payload**: Updating `inventoryItems` with a 5,000-char `name` or negative `unitsPerPack`. -> `PERMISSION_DENIED`
12. **Audit Log Deletion / Tampering**: Member trying to `delete` an `auditLogs` record or mutate `deltaSummary`. -> `PERMISSION_DENIED`
