// Security Rules Payload Test Specification (Dirty Dozen Adversarial Suite)
// Verifies invariants documented in security_spec.md against firestore.rules.

export const DIRTY_DOZEN_CASES = [
  { name: '01. Unauthenticated write to /news/n1', collection: 'news', expected: 'PERMISSION_DENIED' },
  { name: '02. Non-admin verified write to /treePatches/p1', collection: 'treePatches', expected: 'PERMISSION_DENIED' },
  { name: '03. Unverified email spoof write to /news/n1', collection: 'news', expected: 'PERMISSION_DENIED' },
  { name: '04. Public list query on /submissions (PII isolation)', collection: 'submissions', expected: 'PERMISSION_DENIED' },
  { name: '05. Shadow field injection on /submissions create', collection: 'submissions', expected: 'PERMISSION_DENIED' },
  { name: '06. Pre-approved status shortcut on /submissions create', collection: 'submissions', expected: 'PERMISSION_DENIED' },
  { name: '07. Client-forged createdAt timestamp on /submissions', collection: 'submissions', expected: 'PERMISSION_DENIED' },
  { name: '08. Oversized 1500-char doc ID on /submissions', collection: 'submissions', expected: 'PERMISSION_DENIED' },
  { name: '09. Oversized details string (>3000) on /submissions', collection: 'submissions', expected: 'PERMISSION_DENIED' },
  { name: '10. Admin update mutating immutable createdAt on /news', collection: 'news', expected: 'PERMISSION_DENIED' },
  { name: '11. Non-admin privilege escalation write to /admins', collection: 'admins', expected: 'PERMISSION_DENIED' },
  { name: '12. Invalid news category enum write to /news', collection: 'news', expected: 'PERMISSION_DENIED' },
] as const;
