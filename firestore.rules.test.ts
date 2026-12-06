// Security Rules Payload Test Specification (Dirty Dozen Adversarial Suite)
// Verifies invariants documented in security_spec.md against firestore.rules.

export const DIRTY_DOZEN_CASES = [
  { name: '01. Oversized 1500-char doc ID on /submissions', collection: 'submissions', expected: 'PERMISSION_DENIED' },
  { name: '02. Invalid characters in doc ID on /news', collection: 'news', expected: 'PERMISSION_DENIED' },
  { name: '03. Shadow field injection on /submissions create', collection: 'submissions', expected: 'PERMISSION_DENIED' },
  { name: '04. Pre-approved status shortcut on /submissions create', collection: 'submissions', expected: 'PERMISSION_DENIED' },
  { name: '05. Client-forged createdAt timestamp on /submissions', collection: 'submissions', expected: 'PERMISSION_DENIED' },
  { name: '06. Oversized details string (>3000) on /submissions', collection: 'submissions', expected: 'PERMISSION_DENIED' },
  { name: '07. Shadow field injection on /treePatches create', collection: 'treePatches', expected: 'PERMISSION_DENIED' },
  { name: '08. Mismatched memberId vs patchId on /treePatches', collection: 'treePatches', expected: 'PERMISSION_DENIED' },
  { name: '09. Invalid news category enum write to /news', collection: 'news', expected: 'PERMISSION_DENIED' },
  { name: '10. Update mutating immutable createdAt/authorUid on /news', collection: 'news', expected: 'PERMISSION_DENIED' },
  { name: '11. Update mutating immutable submitterName/details on /submissions', collection: 'submissions', expected: 'PERMISSION_DENIED' },
  { name: '12. Client read/write on locked /admins collection', collection: 'admins', expected: 'PERMISSION_DENIED' },
] as const;
