# Security Specification — LaunchCraft Studio Firestore Rules

## 1. Data Invariants
1. **Default Deny**: All unmatched paths in Firestore are denied read and write access.
2. **PII Isolation (`users/{userId}`)**: Developer email and contact details are strictly readable and writable only by the verified owner (`request.auth.uid == userId`). Blanket `list` on `/users` is forbidden.
3. **Project Ownership (`projects/{projectId}`)**: Every listing project must bind `ownerId == request.auth.uid`, enforce valid slug/ID formats, strict string bounds, immutable `ownerId` and `createdAt`, and server-enforced `request.time` timestamps.
4. **Template Ownership (`templates/{templateId}`)**: Custom extracted visual templates must belong to the verified creator (`ownerId == request.auth.uid`), bound `palette` array to `<= 6` hex strings, and forbid shadow fields.
5. **Query Enforcer**: `allow list` on `/projects` and `/templates` explicitly evaluates `resource.data.ownerId == request.auth.uid`.

## 2. The Dirty Dozen Adversarial Payloads
1. Unauthenticated read of `/users/uid_1` -> `PERMISSION_DENIED`
2. Cross-user `get` of `/users/victim_uid` by `attacker_uid` -> `PERMISSION_DENIED`
3. Unverified email user creating `/projects/proj_1` -> `PERMISSION_DENIED`
4. Identity spoofing: `attacker_uid` creating `/projects/proj_2` with `ownerId: "victim_uid"` -> `PERMISSION_DENIED`
5. Shadow field injection: creating `/projects/proj_3` with extra `"isAdmin": true` -> `PERMISSION_DENIED`
6. Path ID poisoning: creating `/projects/../../../evil` or >128 char doc ID -> `PERMISSION_DENIED`
7. Client timestamp forgery: creating `/projects/proj_4` with client `createdAt` != `request.time` -> `PERMISSION_DENIED`
8. Immutable field mutation: updating `ownerId` or `createdAt` on `/projects/proj_1` -> `PERMISSION_DENIED`
9. Value poisoning: updating `name` on `/projects/proj_1` to a 500-char string or boolean -> `PERMISSION_DENIED`
10. Unbounded array attack: creating `/templates/tpl_1` with 100 items in `palette` -> `PERMISSION_DENIED`
11. Cross-user list scraping: listing `/projects` without `where('ownerId', '==', uid)` -> `PERMISSION_DENIED`
12. Ghost field update on `/users/uid_1`: adding `"role": "superadmin"` -> `PERMISSION_DENIED`
