import rawTreeData from './familyTree.json';
import type { BaseTreeNode, TreeMember, TreePatch } from '../types';
import { normalizeArabic } from '../utils/arabic';

const BASE_NODES = rawTreeData as BaseTreeNode[];
const TRUNK_IDS = new Set(['harbi', 'rashed_alfridi', 'eid']);

export interface TreeSearchEntry {
  member: TreeMember;
  normName: string;
  lineage: string;
  normLineage: string;
}

export interface MergedTreeState {
  members: TreeMember[];
  memberMap: Map<string, TreeMember>;
  childrenMap: Map<string, TreeMember[]>;
  descendantCountMap: Map<string, number>;
  searchIndex: TreeSearchEntry[];
  roots: TreeMember[];
  maxGeneration: number;
}

export function buildMergedTree(patches: TreePatch[]): MergedTreeState {
  const memberMap = new Map<string, TreeMember>();

  for (const node of BASE_NODES) {
    memberMap.set(node.id, {
      ...node,
      isTrunk: TRUNK_IDS.has(node.id) || Boolean(node.isTrunk),
      isCustom: false,
      isModified: false,
    });
  }

  for (const patch of patches) {
    if (patch.action === 'delete') {
      memberMap.delete(patch.memberId);
      continue;
    }

    const existing = memberMap.get(patch.memberId);
    memberMap.set(patch.memberId, {
      id: patch.memberId,
      name: patch.name,
      parentId: patch.parentId,
      generation: existing ? existing.generation : 0,
      isBranch: existing?.isBranch,
      isTrunk: TRUNK_IDS.has(patch.memberId) || Boolean(existing?.isTrunk),
      x: existing?.x,
      y: existing?.y,
      branchTitle: patch.branchTitle ?? existing?.branchTitle,
      bio: patch.bio ?? existing?.bio,
      birthYear: patch.birthYear ?? existing?.birthYear,
      isDeceased: patch.isDeceased ?? existing?.isDeceased,
      sortOrder: patch.sortOrder ?? existing?.sortOrder,
      isCustom: !existing,
      isModified: Boolean(existing),
    });
  }

  // Build children map
  const childrenMap = new Map<string, TreeMember[]>();
  const roots: TreeMember[] = [];

  for (const member of memberMap.values()) {
    if (!member.parentId || !memberMap.has(member.parentId)) {
      roots.push(member);
    } else {
      const list = childrenMap.get(member.parentId);
      if (list) list.push(member);
      else childrenMap.set(member.parentId, [member]);
    }
  }

  // O(N) BFS for generation assignment & sibling ordering
  let maxGeneration = 0;
  const visited = new Set<string>();
  const bfsOrder: TreeMember[] = [];
  const queue: Array<{ node: TreeMember; gen: number }> = roots.map((r) => ({
    node: r,
    gen: 0,
  }));

  for (let i = 0; i < queue.length; i++) {
    const { node, gen } = queue[i];
    if (visited.has(node.id)) continue;
    visited.add(node.id);
    bfsOrder.push(node);
    node.generation = gen;
    if (gen > maxGeneration) maxGeneration = gen;
    const kids = childrenMap.get(node.id);
    if (kids) {
      kids.sort((a, b) => {
        if (a.sortOrder !== undefined && b.sortOrder !== undefined && a.sortOrder !== b.sortOrder) {
          return a.sortOrder - b.sortOrder;
        }
        return (a.x ?? 0) - (b.x ?? 0);
      });
      node.isBranch = kids.length > 0;
      for (const kid of kids) {
        queue.push({ node: kid, gen: gen + 1 });
      }
    } else {
      node.isBranch = false;
    }
  }

  // O(N) bottom-up pass for descendant counts
  const descendantCountMap = new Map<string, number>();
  for (let i = bfsOrder.length - 1; i >= 0; i--) {
    const node = bfsOrder[i];
    const kids = childrenMap.get(node.id);
    if (!kids || kids.length === 0) {
      descendantCountMap.set(node.id, 0);
    } else {
      let total = kids.length;
      for (const kid of kids) {
        total += descendantCountMap.get(kid.id) ?? 0;
      }
      descendantCountMap.set(node.id, total);
    }
  }

  // O(N) top-down pass for cached lineage strings & search index
  const lineageCache = new Map<string, string>();
  const searchIndex: TreeSearchEntry[] = new Array(bfsOrder.length);
  for (let i = 0; i < bfsOrder.length; i++) {
    const m = bfsOrder[i];
    const parentLineage = m.parentId ? lineageCache.get(m.parentId) : undefined;
    const fullLineage = parentLineage ? `${m.name} بن ${parentLineage}` : m.name;
    lineageCache.set(m.id, fullLineage);

    searchIndex[i] = {
      member: m,
      normName: normalizeArabic(m.name),
      lineage: fullLineage,
      normLineage: normalizeArabic(fullLineage),
    };
  }

  return {
    members: bfsOrder,
    memberMap,
    childrenMap,
    descendantCountMap,
    searchIndex,
    roots,
    maxGeneration,
  };
}
