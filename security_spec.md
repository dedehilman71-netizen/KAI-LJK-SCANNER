# Security Specification — LJK Scanner & Analytics

## 1. Data Invariants
1. **Strict Ownership**: Every `LjkTemplate` and `ScanResult` belongs to a verified authenticated user (`ownerId == request.auth.uid` and `request.auth.token.email_verified == true`).
2. **Referential Integrity**: A `ScanResult` cannot be created unless `templateId` exists in `/ljkTemplates/{templateId}` and that template is owned by `request.auth.uid`.
3. **Immutability**: `ownerId`, `createdAt`, and `templateId` (on `ScanResult`) are immutable after creation.
4. **Temporal Integrity**: `createdAt` on create and `updatedAt` on create/update must equal `request.time`.
5. **Bounded Data & Strict Keys**: Every string has explicit `.size()` bounds; arrays (`layoutBlocks <= 60`, `answerKey <= 200`, `answers <= 200`) are bounded and type-checked; unknown/ghost fields are blocked via `hasOnly`.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Write**: Create `ljkTemplates/t1` with `request.auth == null`.
2. **Unverified Email Write**: Create `ljkTemplates/t1` with `email_verified: false`.
3. **Identity Spoofing**: Create `ljkTemplates/t1` with `ownerId: "other_user_uid"`.
4. **Ghost Field Injection**: Create `ljkTemplates/t1` with extra `isAdmin: true` field.
5. **ID Poisoning**: Create `ljkTemplates/bad$id..` with invalid characters or length > 128.
6. **Oversized String DoW**: Create `ljkTemplates/t1` with `name` of 5,000 characters.
7. **Unbounded Array**: Create `ljkTemplates/t1` with `answerKey` containing 250 items (> 200).
8. **Orphaned ScanResult**: Create `scanResults/s1` referencing nonexistent `templateId: "missing"`.
9. **Cross-Tenant ScanResult**: Create `scanResults/s1` referencing another user's `templateId`.
10. **Client Timestamp Forgery**: Create `ljkTemplates/t1` with backdated `createdAt`.
11. **Immutable Field Tampering**: Update `scanResults/s1` attempting to alter `ownerId` or `templateId`.
12. **Blanket List Scraping**: List `/scanResults` without filtering `ownerId == request.auth.uid`.
