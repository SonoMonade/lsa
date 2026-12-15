/**
 * Phase 0 Security Test Specification for LSA 100celle Firestore Rules.
 * Verifies the 12 adversarial ("Dirty Dozen") payloads return PERMISSION_DENIED.
 */

export interface SecurityTestCase {
  id: string;
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
  reason: string;
}

export const DIRTY_DOZEN_TESTS: SecurityTestCase[] = [
  {
    id: 'DD-01',
    name: 'Unverified Email Spoofing',
    collectionPath: '/memberPrivate/victim-uid',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    reason: 'Admin email check strictly requires request.auth.token.email_verified == true.',
  },
  {
    id: 'DD-02',
    name: 'Cross-User PII Snooping',
    collectionPath: '/memberPrivate/member-a',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    reason: 'memberPrivate is strictly isolated to isOwner(uid) || isAdmin().',
  },
  {
    id: 'DD-03',
    name: 'Shadow Field Privilege Escalation',
    collectionPath: '/members/attacker-uid',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'attacker-uid', displayName: 'Mallory', isAdmin: true },
    reason: 'isValidMember enforces keys().hasOnly() blocking unknown fields like isAdmin.',
  },
  {
    id: 'DD-04',
    name: 'Identity Spoofing on Create',
    collectionPath: '/tasks/task-spoof',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { title: 'Fake', createdBy: 'other-user-uid', workspaceId: 'lsa-100celle' },
    reason: 'Validation helper requires data.createdBy == request.auth.uid.',
  },
  {
    id: 'DD-05',
    name: 'Cross-Workspace Injection',
    collectionPath: '/inventoryItems/item-escape',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { name: 'Birra', workspaceId: 'rogue-workspace' },
    reason: 'workspaceId is strictly pinned to lsa-100celle.',
  },
  {
    id: 'DD-06',
    name: 'Path ID Poisoning',
    collectionPath: '/tasks/bad!id$with$invalid$chars',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'isValidId enforces ^[a-zA-Z0-9_\\-]+$ and size <= 128.',
  },
  {
    id: 'DD-07',
    name: 'Client Timestamp Forgery',
    collectionPath: '/cashEntries/entry-forge',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { amount: 500, createdAt: '2020-01-01T00:00:00Z' },
    reason: 'Temporal integrity requires incoming().createdAt == request.time.',
  },
  {
    id: 'DD-08',
    name: 'Immutable Ownership Mutation',
    collectionPath: '/cashEntries/entry-1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { createdBy: 'attacker-uid' },
    reason: 'Update actions use affectedKeys().hasOnly() and verify createdBy == existing().createdBy.',
  },
  {
    id: 'DD-09',
    name: 'Terminal State Bypass on Reimbursement',
    collectionPath: '/reimbursements/reimb-paid',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { status: 'da_rimborsare' },
    reason: 'Reimbursements in status rimborsata are terminally locked for non-admins.',
  },
  {
    id: 'DD-10',
    name: 'Vote Injection on Closed Poll',
    collectionPath: '/polls/poll-closed/votes/member-a',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { voterUid: 'member-a', selectedIndices: [0] },
    reason: 'Master Gate get() verifies parent poll status == aperto.',
  },
  {
    id: 'DD-11',
    name: 'Value Poisoning Oversized String',
    collectionPath: '/inventoryItems/item-1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { name: 'A'.repeat(5000) },
    reason: 'isValidInventoryItem wraps all updates and caps name.size() <= 120.',
  },
  {
    id: 'DD-12',
    name: 'Audit Log Deletion Attempt',
    collectionPath: '/auditLogs/log-1',
    operation: 'delete',
    expected: 'PERMISSION_DENIED',
    reason: 'Audit logs forbid deletion for non-admins to preserve gentle traceability.',
  },
];
