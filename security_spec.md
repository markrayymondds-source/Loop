# Loop Security Specification

## 1. Data Invariants
1. **Identity Integrity**: Every document with an `authorId`, `followerId`, `userId`, `reporterId`, or `uid` field must match `request.auth.uid` on creation and keep that ownership field immutable on update.
2. **PII Isolation**: User email addresses and private account metadata are stored exclusively in `/users/{userId}/private/{docId}` and readable/writable only by `userId == request.auth.uid` or a verified admin.
3. **Private Profile & Content Privacy**: Posts with `visibility == 'followers'` can only be read by the author, an accepted follower (`follows/{uid}_{authorId}` with `status == 'accepted'`), or an admin.
4. **Follow Request Integrity**: Creating a follow targeting a private profile must initialize `status == 'pending'`; only the target `followingId` may transition `status` from `'pending'` to `'accepted'`.
5. **Atomic Counters**: Engagement counters (`likesCount`, `commentsCount`, `savesCount`, `followersCount`, `followingCount`) can only change by `+1` or `-1` synchronously with the corresponding relational document creation/deletion via `existsAfter`/`getAfter`, or by the owner/admin.
6. **Strict Server Timestamps**: `createdAt` and `updatedAt` are enforced against `request.time`, and `createdAt` is immutable after creation.
7. **Admin Privilege Hardening**: Admin role checks require either an explicit document in `/admins/{uid}` or `request.auth.token.email == 'sssekigye@gmail.com' && request.auth.token.email_verified == true`. Users cannot assign themselves admin roles or modify another user's private fields.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Shadow Field Injection on Profile**: `{ uid: 'u1', username: 'alice', displayName: 'Alice', isPrivate: false, followersCount: 0, followingCount: 0, postsCount: 0, isAdmin: true, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }` -> MUST fail (`hasOnly` rejects `isAdmin`).
2. **PII Read by Non-Owner**: `GET /users/victimUid/private/account` as `attackerUid` -> MUST fail.
3. **Post Identity Spoofing**: `CREATE /posts/p1` with `authorId: 'victimUid'` while signed in as `attackerUid` -> MUST fail.
4. **Unverified Admin Email Spoof**: Signed in with `email: 'sssekigye@gmail.com'`, `email_verified: false` attempting admin delete on `/posts/p1` -> MUST fail.
5. **Private Post Read by Non-Follower**: `GET /posts/privatePost1` (`visibility: 'followers'`) as unauthenticated or non-follower -> MUST fail.
6. **Follow Request Self-Approval**: `attackerUid` creates `/follows/attackerUid_privateUser` with `status: 'accepted'` when `privateUser.isPrivate == true` -> MUST fail.
7. **Counter Inflation Attack**: Signed-in user updates `/posts/p1` setting `likesCount: 999999` without creating a `/likes/{postId}_{uid}` document -> MUST fail.
8. **ID Poisoning Attack**: `CREATE /posts/<2000-char string>` -> MUST fail (`isValidId`).
9. **Array Exhaustion Attack**: `CREATE /posts/p1` with `media` array containing 25 items -> MUST fail (`media.size() <= 10`).
10. **Immutable Timestamp Tampering**: `UPDATE /posts/p1` modifying `createdAt` -> MUST fail.
11. **Report Queue Snooping**: Non-admin user calls `LIST /reports` -> MUST fail.
12. **Blanket User List Scraping**: Unauthenticated or non-admin reads `/users/{uid}/saves/{postId}` or `/users/{uid}/watchLater/{videoId}` -> MUST fail.
13. **Private Playlist Snooping**: Non-owner reads a playlist with `isPublic == false` -> MUST fail.
14. **Chat Eavesdropping**: Non-participant reads `/chats/{chatId}` or `/chats/{chatId}/messages/{messageId}` -> MUST fail.
15. **Safety & Notification Snooping**: Non-owner reads `/users/{uid}/blocked`, `/users/{uid}/muted`, `/users/{uid}/settings`, or `/notifications` belonging to another recipient -> MUST fail.

