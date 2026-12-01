# Security Specification & Threat Model

## 1. Data Invariants
1. **Admin Authority (`isAdmin`)**: Only the verified family administrator (`request.auth.token.email == 'alwsws39@gmail.com' && request.auth.token.email_verified == true`) or a UID explicitly present in `/admins/{uid}` may write to `/treePatches`, write to `/news`, or read/update/delete `/submissions`.
2. **Tree Patch Integrity**: Every document in `/treePatches/{patchId}` must include `memberId`, `action` (`upsert` | `delete`), `name` (1..100 chars), `parentId` (<= 128 chars), `updatedBy == request.auth.uid`, and `updatedAt == request.time`.
3. **News Editorial Exclusivity**: Only the admin may create, edit, or delete `/news/{newsId}` documents. All news items enforce bounded string sizes (`title` <= 180, `content` <= 5000, `imageUrl` <= 400000), valid `category` enum (`birth`, `wedding`, `event`, `general`), `authorUid == request.auth.uid`, and server timestamps (`createdAt == request.time` on create, immutable on update).
4. **Submission Privacy & Moderation Gate**: Any family member may create a document in `/submissions/{submissionId}` ONLY with `status == 'pending'`, `createdAt == request.time`, valid `requestType` (`person` | `news`), and no `reviewedBy`/`reviewedAt`/`adminNote` fields. Reading, listing, updating (`approved` / `rejected`), and deleting `/submissions` is strictly restricted to `isAdmin()` to protect submitter PII (`submitterContact`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. Unauthenticated write to `/news/n1` -> `PERMISSION_DENIED`
2. Non-admin verified user write to `/treePatches/p1` -> `PERMISSION_DENIED`
3. Unverified-email spoof (`email == 'alwsws39@gmail.com'`, `email_verified == false`) writing `/news/n1` -> `PERMISSION_DENIED`
4. Public/non-admin `get` or `list` on `/submissions` (PII scrape) -> `PERMISSION_DENIED`
5. Shadow field injection (`isAdmin: true`) on `/submissions/s1` create -> `PERMISSION_DENIED`
6. Pre-approved status shortcut (`status: 'approved'`) on `/submissions/s1` create -> `PERMISSION_DENIED`
7. Client-forged `createdAt` timestamp on `/submissions/s1` create -> `PERMISSION_DENIED`
8. Oversized document ID (`1500` chars) on `/submissions/{badId}` -> `PERMISSION_DENIED`
9. Oversized string DoS (`details` > 3000 chars) on `/submissions/s1` -> `PERMISSION_DENIED`
10. Admin update on `/news/n1` mutating immutable `createdAt` or `authorUid` -> `PERMISSION_DENIED`
11. Non-admin write to `/admins/{uid}` privilege escalation -> `PERMISSION_DENIED`
12. Invalid category enum (`category: 'spam'`) on `/news/n1` -> `PERMISSION_DENIED`
