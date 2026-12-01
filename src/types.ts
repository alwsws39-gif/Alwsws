export type NewsCategory = 'birth' | 'wedding' | 'event' | 'general';

export type SubmissionType = 'person' | 'news';
export type SubmissionStatus = 'pending' | 'approved' | 'rejected';

export interface BaseTreeNode {
  id: string;
  name: string;
  parentId: string;
  generation: number;
  isBranch?: boolean;
  isTrunk?: boolean;
  x?: number;
  y?: number;
}

export interface TreeMember extends BaseTreeNode {
  branchTitle?: string;
  bio?: string;
  birthYear?: string;
  isDeceased?: boolean;
  sortOrder?: number;
  isCustom?: boolean;
  isModified?: boolean;
}

export interface TreePatch {
  id: string;
  memberId: string;
  action: 'upsert' | 'delete';
  name: string;
  parentId: string;
  branchTitle?: string;
  bio?: string;
  birthYear?: string;
  isDeceased?: boolean;
  sortOrder?: number;
  updatedBy: string;
  updatedAt: unknown;
}

export interface FamilyNews {
  id: string;
  title: string;
  category: NewsCategory;
  content: string;
  eventDate?: string;
  eventTime?: string;
  location?: string;
  imageUrl?: string;
  isPinned: boolean;
  authorUid: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface Submission {
  id: string;
  requestType: SubmissionType;
  status: SubmissionStatus;
  submitterName: string;
  submitterContact?: string;
  personName?: string;
  parentId?: string;
  parentName?: string;
  newsTitle?: string;
  newsCategory?: NewsCategory;
  details: string;
  eventDate?: string;
  eventTime?: string;
  location?: string;
  imageUrl?: string;
  adminNote?: string;
  reviewedBy?: string;
  createdAt: unknown;
  reviewedAt?: unknown;
}
