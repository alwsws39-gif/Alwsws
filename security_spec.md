# Security Specification & Threat Model

## 1. Data Invariants
1. **Admin Access Model (Secret PIN 3888)**: The Admin Dashboard is unlocked directly via the hidden secret PIN (`3888`) without requiring Google Sign-In. Firestore rules enforce strict schema validation, path ID hardening, bounded field lengths, and server-side timestamps across all collections.
2. **Tree Patch Integrity**: Every document in `/treePatches/{patchId}` must satisfy `isValidId(patchId)`, match `incoming().memberId == patchId`, include `memberId`, `action` (`upsert` | `delete`), `name` (1..100 chars), `parentId` (<= 128 chars), `updatedBy` (1..128 chars), and `updatedAt == request.time`. On update, `memberId` is immutable and only editable fields may change.
3. **News Editorial Integrity**: Every document in `/news/{newsId}` enforces `isValidId(newsId)`, bounded string sizes (`title` 2..180, `content` 2..5000, `imageUrl` <= 400000), valid `category` enum (`birth`, `wedding`, `event`, `general`), `authorUid` (1..128 chars), and server timestamps (`createdAt == request.time` on create, immutable `createdAt`/`authorUid` on update).
4. **Submission Lifecycle & Immutability**: Creating a document in `/submissions/{submissionId}` requires `status == 'pending'`, `createdAt == request.time`, valid `requestType` (`person` | `news`), and forbids `reviewedBy`/`reviewedAt`/`adminNote`. Updates are restricted to moderation fields (`status`, `adminNote`, `reviewedBy`, `reviewedAt`) with immutable `requestType`, `submitterName`, `details`, and `createdAt`.
5. **Privilege Escalation Lock**: `/admins/{adminUid}` denies all client reads and writes.

## 2. The "Dirty Dozen" Adversarial Payloads
1. Oversized document ID (`1500` chars) on `/submissions/{badId}` -> `PERMISSION_DENIED`
2. Invalid path characters (`../bad`) on `/news/{badId}` -> `PERMISSION_DENIED`
3. Shadow field injection (`isAdmin: true`) on `/submissions/s1` create -> `PERMISSION_DENIED`
4. Pre-approved status shortcut (`status: 'approved'`) on `/submissions/s1` create -> `PERMISSION_DENIED`
5. Client-forged `createdAt` timestamp on `/submissions/s1` create -> `PERMISSION_DENIED`
6. Oversized string DoS (`details` > 3000 chars) on `/submissions/s1` -> `PERMISSION_DENIED`
7. Shadow field injection (`extraField: 1`) on `/treePatches/p1` create -> `PERMISSION_DENIED`
8. Mismatched `memberId` vs document path ID on `/treePatches/p1` -> `PERMISSION_DENIED`
9. Invalid category enum (`category: 'spam'`) on `/news/n1` -> `PERMISSION_DENIED`
10. Update on `/news/n1` mutating immutable `createdAt` or `authorUid` -> `PERMISSION_DENIED`
11. Update on `/submissions/s1` mutating immutable `submitterName` or `details` -> `PERMISSION_DENIED`
12. Client read or write to `/admins/{uid}` -> `PERMISSION_DENIED`
