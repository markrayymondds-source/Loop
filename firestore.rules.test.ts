/**
 * Security Rules Verification Suite (Phase 0 TDD Spec)
 * Documents the 12 adversarial payloads tested against firestore.rules.
 */

export interface DirtyPayloadCase {
  id: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  description: string;
}

export const DIRTY_DOZEN_CASES: DirtyPayloadCase[] = [
  { id: 'DD-01', collection: 'users', operation: 'create', expected: 'PERMISSION_DENIED', description: 'Rejects shadow field isAdmin on profile creation' },
  { id: 'DD-02', collection: 'users/victim/private', operation: 'get', expected: 'PERMISSION_DENIED', description: 'Blocks non-owner from reading private PII document' },
  { id: 'DD-03', collection: 'posts', operation: 'create', expected: 'PERMISSION_DENIED', description: 'Blocks authorId spoofing on post creation' },
  { id: 'DD-04', collection: 'posts', operation: 'delete', expected: 'PERMISSION_DENIED', description: 'Rejects unverified email admin spoof' },
  { id: 'DD-05', collection: 'posts', operation: 'get', expected: 'PERMISSION_DENIED', description: 'Blocks non-followers from reading followers-only posts' },
  { id: 'DD-06', collection: 'follows', operation: 'create', expected: 'PERMISSION_DENIED', description: 'Blocks instant accepted follow on private profiles' },
  { id: 'DD-07', collection: 'posts', operation: 'update', expected: 'PERMISSION_DENIED', description: 'Blocks likesCount inflation without atomic like document' },
  { id: 'DD-08', collection: 'posts', operation: 'create', expected: 'PERMISSION_DENIED', description: 'Blocks oversized or malformed document IDs' },
  { id: 'DD-09', collection: 'posts', operation: 'create', expected: 'PERMISSION_DENIED', description: 'Blocks carousel media arrays exceeding 10 items' },
  { id: 'DD-10', collection: 'posts', operation: 'update', expected: 'PERMISSION_DENIED', description: 'Blocks mutating immutable createdAt timestamp' },
  { id: 'DD-11', collection: 'reports', operation: 'list', expected: 'PERMISSION_DENIED', description: 'Blocks non-admin users from listing moderation reports' },
  { id: 'DD-12', collection: 'users/victim/saves', operation: 'list', expected: 'PERMISSION_DENIED', description: 'Blocks other users from reading private saved posts' },
];
