# DubForge Studio Security Specification

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every series, character voice lock, episode, dialogue line, and scout report document carries an immutable `ownerId` matching `request.auth.uid`.
2. **Verified Identity**: All create, update, and delete operations require `request.auth != null && request.auth.token.email_verified == true`.
3. **Parent Integrity (Master Gate)**: Subcollection documents under `/series/{seriesId}/characters`, `/series/{seriesId}/episodes`, and `/series/{seriesId}/episodes/{episodeId}/lines` verify that the parent series belongs to `request.auth.uid`.
4. **PII Isolation**: User email addresses reside solely in `/users/{userId}`, readable and writable only by `request.auth.uid == userId`.
5. **Bounded Payloads & Temporal Integrity**: Every string field enforces `.size() <= MAX`, arrays enforce `.size() <= MAX` with element type checks, `createdAt == request.time` on create, `updatedAt == request.time` on create/update, and `ownerId`/`createdAt` remain immutable.
6. **Zero Blanket List Queries**: Every `allow list` validates `resource.data.ownerId == request.auth.uid`.

## 2. The Dirty Dozen Adversarial Payloads
1. **Identity Spoofing on Series Create**: `ownerId: "victim-uid"` when `request.auth.uid == "attacker"`.
2. **Unverified Email Write**: Valid schema write when `request.auth.token.email_verified == false`.
3. **Shadow Field Injection**: Extra key `isVerifiedAdmin: true` on `/series/{id}` create or update.
4. **PII Snooping**: Non-owner `get` on `/users/victim-uid`.
5. **Blanket Collection Scraping**: Unscoped `list` query on `/series` without `where('ownerId', '==', uid)`.
6. **ID Poisoning**: Document ID > 128 chars or containing spaces/slashes (`"../../admin"`).
7. **Orphaned Subcollection Write**: Creating `/series/other-users-series/characters/c1`.
8. **Immutable Field Overwrite**: Updating `ownerId` or `createdAt` on an existing `/series/{id}`.
9. **Client Timestamp Forgery**: Creating a document with `createdAt` set to a past year instead of `request.time`.
10. **Denial-of-Wallet Array Flood**: Sending 500 strings in `genres` or `seoKeywords`.
11. **Value Poisoning on Update**: Updating `seoTitle` to a boolean or 20KB string.
12. **Cross-User Scout Report Read**: Reading `/scoutReports/other-report` owned by another user.
