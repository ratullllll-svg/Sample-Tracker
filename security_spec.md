# Firestore Security Specification — Dekko Isho Group Daily Sampling Tracker

## 1. Data Invariants

1. **Master Gate**: Every `samples/{sampleId}` and `members/{memberId}` document belongs to an existing parent `workspaces/{workspaceId}`. Access is synchronously revoked if membership is deleted.
2. **Identity Integrity**: `ownerId` on workspaces and samples, `userId` on user profiles, and `addedBy` on member records must equal `request.auth.uid` on creation and remain immutable on update.
3. **Verified Email Requirement**: All writes require `request.auth.token.email_verified == true`. Bootstrapped admin (`rahatulhasan644@gmail.com`) is verified with both email match AND `email_verified == true`.
4. **No Self-Assigned Roles**: Non-owners cannot create or escalate `members/{memberId}` roles (`role` must remain immutable for editors).
5. **Strict Schema & Bounds**: Every string enforces `.size()` limits verbatim matching `firebase-blueprint.json`; every document ID matches `^[a-zA-Z0-9_\-]+$` (<= 128 chars); `stages` map is bounded to <= 20 entries; `qty` is an integer between `1` and `100000`.
6. **Temporal Integrity**: `createdAt == request.time` on creation (immutable thereafter) and `updatedAt == request.time` on both creation and update.
7. **PII Isolation**: Private user docs under `users/{userId}` are readable/writable only by `isOwner(userId)` (no blanket reads).

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)

1. **Shadow Field Injection on Sample Create**: Adding `"isAdmin": true` to a valid `SampleRecord` payload -> rejected by `hasOnly(...)`.
2. **Identity Spoofing on Sample Create**: Setting `ownerId: "victim-uid"` when authenticated as `"attacker-uid"` -> rejected by `incoming().ownerId == request.auth.uid`.
3. **Unverified Email Write**: Authenticated user with `email_verified: false` attempting to create a workspace or sample -> rejected by `isVerifiedUser()`.
4. **Admin Email Spoof**: User claiming `email: "rahatulhasan644@gmail.com"` with `email_verified: false` attempting cross-workspace read/write -> rejected by `isAdmin()`.
5. **Cross-User Private Profile Read (PII Test)**: Authenticated User B issuing `get` on `/users/user-a` -> rejected by `isOwner(userId)`.
6. **Blanket List Scraping**: Non-member attempting `list` on `/workspaces` without `ownerId == request.auth.uid` -> rejected by `resource.data.ownerId == request.auth.uid`.
7. **Orphaned Sample Creation**: Creating `/workspaces/nonexistent-ws/samples/s1` when parent workspace does not exist -> rejected by `exists(...)` Master Gate.
8. **ID Poisoning**: Creating `/workspaces/{1.5KB-junk-id}` or `/workspaces/ws1/samples/bad$id` -> rejected by `isValidId(...)`.
9. **Value Poisoning on Update**: Editor updating `awbNumber` to a 500-char string or `qty` to `"five"` -> rejected by `isValidSample(incoming())` wrapping `allow update`.
10. **Immutable Field Tampering**: Updating `createdAt`, `ownerId`, or `workspaceId` on an existing sample -> rejected by immutability checks and `affectedKeys().hasOnly(...)`.
11. **Client Timestamp Forgery**: Creating/updating a sample with client-forged `updatedAt` != `request.time` -> rejected by `incoming().updatedAt == request.time`.
12. **Role Self-Escalation**: Workspace editor updating their own `/workspaces/ws1/members/editorUid` document to `role: "owner"` -> rejected by `affectedKeys().hasOnly(['displayName', 'updatedAt'])`.
