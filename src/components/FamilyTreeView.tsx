import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  Eye,
  FileText,
  GitBranch,
  Layers,
  Minus,
  Plus,
  RotateCcw,
  Search,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { MergedTreeState, TreeSearchEntry } from '../data/treeStore';
import type { TreeMember } from '../types';
import { getLineageChain, normalizeArabic } from '../utils/arabic';

interface FamilyTreeViewProps {
  tree: MergedTreeState;
  isAdmin: boolean;
  onRequestAddPerson: (parentMember: TreeMember) => void;
  onAdminEditMember?: (member: TreeMember) => void;
  onAdminAddChild?: (parentMember: TreeMember) => void;
}

const DEFAULT_EXPANDED = ['harbi', 'rashed_alfridi', 'eid'];

/* ---------- Isolated Search Box (prevents tree re-renders while typing) ---------- */

interface TreeSearchBoxProps {
  searchIndex: TreeSearchEntry[];
  childrenMap: Map<string, TreeMember[]>;
  onSelectMember: (memberId: string) => void;
}

const TreeSearchBox: React.FC<TreeSearchBoxProps> = React.memo(
  ({ searchIndex, childrenMap, onSelectMember }) => {
    const [searchQuery, setSearchQuery] = useState('');

    const searchResults = useMemo(() => {
      const q = normalizeArabic(searchQuery);
      if (!q) return [];
      const tokens = q.split(' ').filter(Boolean);
      const matches: Array<{ entry: TreeSearchEntry; score: number }> = [];

      for (let i = 0; i < searchIndex.length; i++) {
        const entry = searchIndex[i];
        if (tokens.length === 1) {
          const t = tokens[0];
          if (entry.normName.includes(t)) {
            const score =
              entry.normName === t ? 0 : entry.normName.startsWith(t) ? 1 : 2;
            matches.push({ entry, score });
          }
        } else {
          let allPresent = true;
          for (let j = 0; j < tokens.length; j++) {
            if (!entry.normLineage.includes(tokens[j])) {
              allPresent = false;
              break;
            }
          }
          if (allPresent) {
            const score = entry.normName.includes(tokens[0]) ? 0 : 1;
            matches.push({ entry, score });
          }
        }
      }

      matches.sort(
        (a, b) =>
          a.score - b.score || a.entry.member.generation - b.entry.member.generation
      );
      return matches.slice(0, 35);
    }, [searchQuery, searchIndex]);

    const handlePick = (memberId: string) => {
      setSearchQuery('');
      onSelectMember(memberId);
    };

    return (
      <div className="relative flex-1 max-w-xl">
        <Search className="w-4 h-4 text-[#78716C] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="ابحث بالاسم أو بالنسب (مثال: نافع، سعد فالح، مريزيق)..."
          className="w-full pr-10 pl-10 py-2.5 text-sm bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg text-[#1C1917] placeholder:text-[#78716C] focus:outline-none focus:border-[#1B4D3E] transition-colors"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            aria-label="مسح البحث"
            className="absolute left-3 top-1/2 -translate-y-1/2 text-[#78716C] hover:text-[#1C1917] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        {searchQuery.trim().length > 0 && (
          <div className="absolute right-0 left-0 top-full mt-2 bg-white border border-[#E5DEC9] rounded-xl shadow-lg z-30 max-h-80 overflow-y-auto divide-y divide-[#F3EFE7]">
            {searchResults.length === 0 ? (
              <div className="p-4 text-sm text-[#78716C] text-center">
                لا توجد نتائج مطابقة للبحث «{searchQuery}»
              </div>
            ) : (
              searchResults.map(({ entry }) => {
                const { member, lineage } = entry;
                const kidsCount = childrenMap.get(member.id)?.length ?? 0;
                return (
                  <button
                    key={member.id}
                    type="button"
                    onClick={() => handlePick(member.id)}
                    className="w-full text-right px-4 py-3 hover:bg-[#FAF8F4] transition-colors flex items-center justify-between gap-4 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-[#1C1917]">
                        {member.name}
                      </div>
                      <div className="text-xs text-[#78716C] truncate mt-0.5">
                        {lineage}
                      </div>
                    </div>
                    <span className="text-xs text-[#1B4D3E] whitespace-nowrap shrink-0">
                      {kidsCount > 0 ? `${kidsCount} أبناء` : `الجيل ${member.generation + 1}`}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        )}
      </div>
    );
  }
);

TreeSearchBox.displayName = 'TreeSearchBox';

export const FamilyTreeView: React.FC<FamilyTreeViewProps> = ({
  tree,
  isAdmin,
  onRequestAddPerson,
  onAdminEditMember,
  onAdminAddChild,
}) => {
  const [expandedIds, setExpandedIds] = useState<Set<string>>(
    () => new Set(DEFAULT_EXPANDED)
  );
  const [selectedId, setSelectedId] = useState<string>('eid');
  const [viewMode, setViewMode] = useState<'diagram' | 'outline'>('diagram');
  const [zoom, setZoom] = useState(1);
  const [showPdfModal, setShowPdfModal] = useState(false);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const panState = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
    moved: boolean;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    scrollLeft: 0,
    scrollTop: 0,
    moved: false,
  });

  const selectedMember = tree.memberMap.get(selectedId) || tree.roots[0];

  const scrollToMember = useCallback(
    (memberId: string, behavior: ScrollBehavior = 'smooth', balanceBranches = true) => {
      const runScroll = () => {
        const container = viewportRef.current;
        if (!container) return;
        const safeId = memberId.replace(/"/g, '\\"');
        const btn = container.querySelector<HTMLElement>(`[data-member-id="${safeId}"]`);
        if (!btn) return;

        if (viewMode === 'outline') {
          btn.scrollIntoView({ behavior, block: 'center' });
          return;
        }

        const subtree = container.querySelector<HTMLElement>(
          `[data-subtree-id="${safeId}"]`
        );
        const containerRect = container.getBoundingClientRect();
        const btnRect = btn.getBoundingClientRect();
        const subtreeRect = subtree ? subtree.getBoundingClientRect() : btnRect;

        // Balance horizontally on the clicked person & their expanded branches if it fits nicely,
        // otherwise keep the clicked person centered directly over their branches.
        const useSubtreeCenter =
          balanceBranches && subtreeRect.width <= containerRect.width * 1.15;
        const targetCenterX = useSubtreeCenter
          ? subtreeRect.left + subtreeRect.width / 2
          : btnRect.left + btnRect.width / 2;
        const viewportCenterX = containerRect.left + containerRect.width / 2;
        const dx = targetCenterX - viewportCenterX;

        // Balance vertically: place clicked parent near upper-quarter when its subtree is taller
        // than half viewport so both the parent and revealed branches sit comfortably in frame.
        const hasVisibleBranches = subtreeRect.height > btnRect.height + 24;
        const desiredTopRatio = hasVisibleBranches ? 0.22 : 0.42;
        const desiredBtnTop =
          containerRect.top +
          Math.max(36, Math.min(140, containerRect.height * desiredTopRatio));
        const dy = btnRect.top - desiredBtnTop;

        container.scrollBy({
          left: dx,
          top: dy,
          behavior,
        });
      };

      requestAnimationFrame(() => {
        requestAnimationFrame(runScroll);
      });
    },
    [viewMode]
  );

  const focusMember = useCallback(
    (memberId: string, alsoExpandSelf = true) => {
      const chain = getLineageChain(memberId, tree.memberMap);
      setExpandedIds((prev) => {
        const next = new Set(prev);
        for (const ancestor of chain) {
          if (ancestor.id !== memberId || alsoExpandSelf) {
            if ((tree.childrenMap.get(ancestor.id)?.length ?? 0) > 0) {
              next.add(ancestor.id);
            }
          }
        }
        return next;
      });
      setSelectedId(memberId);
      setTimeout(() => scrollToMember(memberId, 'smooth', true), 70);
    },
    [tree.memberMap, tree.childrenMap, scrollToMember]
  );

  const toggleNode = useCallback(
    (member: TreeMember) => {
      setSelectedId(member.id);
      const kids = tree.childrenMap.get(member.id);
      if (kids && kids.length > 0) {
        setExpandedIds((prev) => {
          const next = new Set(prev);
          if (next.has(member.id)) {
            next.delete(member.id);
          } else {
            next.add(member.id);
          }
          return next;
        });
      }
      setTimeout(() => scrollToMember(member.id, 'smooth', true), 70);
    },
    [tree.childrenMap, scrollToMember]
  );

  const resetToFirstGrandfather = () => {
    setExpandedIds(new Set(DEFAULT_EXPANDED));
    setSelectedId('eid');
    setZoom(1);
    setTimeout(() => scrollToMember('eid', 'smooth'), 60);
  };

  const expandOneMoreLevel = () => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      for (const id of Array.from(prev)) {
        const kids = tree.childrenMap.get(id) || [];
        for (const kid of kids) {
          if ((tree.childrenMap.get(kid.id)?.length ?? 0) > 0) {
            next.add(kid.id);
          }
        }
      }
      if (next.size === 0 && tree.roots[0]) {
        next.add(tree.roots[0].id);
      }
      return next;
    });
  };

  const expandSubtree = (rootId: string, maxDepth = 3) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      const chain = getLineageChain(rootId, tree.memberMap);
      for (const a of chain) next.add(a.id);

      const queue: Array<{ id: string; d: number }> = [{ id: rootId, d: 0 }];
      for (let i = 0; i < queue.length; i++) {
        const { id, d } = queue[i];
        const kids = tree.childrenMap.get(id) || [];
        if (kids.length > 0 && d < maxDepth) {
          next.add(id);
          for (const kid of kids) {
            queue.push({ id: kid.id, d: d + 1 });
          }
        }
      }
      return next;
    });
    setTimeout(() => scrollToMember(rootId, 'smooth', true), 70);
  };

  const collapseSubtree = (rootId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      const stack = [rootId];
      while (stack.length > 0) {
        const curr = stack.pop()!;
        next.delete(curr);
        const kids = tree.childrenMap.get(curr) || [];
        for (const kid of kids) stack.push(kid.id);
      }
      return next;
    });
    setTimeout(() => scrollToMember(rootId, 'smooth', true), 70);
  };

  const openBranchFocus = (branchId: string) => {
    const next = new Set(DEFAULT_EXPANDED);
    next.add(branchId);
    const kids = tree.childrenMap.get(branchId) || [];
    for (const k of kids) next.add(k.id);
    setExpandedIds(next);
    setSelectedId(branchId);
    setTimeout(() => scrollToMember(branchId, 'smooth'), 60);
  };

  // Drag-to-pan handlers for diagram canvas
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const container = viewportRef.current;
    if (!container) return;
    panState.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: container.scrollLeft,
      scrollTop: container.scrollTop,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!panState.current.active) return;
    const container = viewportRef.current;
    if (!container) return;
    const dx = e.clientX - panState.current.startX;
    const dy = e.clientY - panState.current.startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      panState.current.moved = true;
    }
    container.scrollLeft = panState.current.scrollLeft - dx;
    container.scrollTop = panState.current.scrollTop - dy;
  };

  const handlePointerUp = () => {
    panState.current.active = false;
  };

  // Center diagram on root cleanly on view mode switch
  useEffect(() => {
    if (viewMode === 'diagram') {
      setTimeout(() => scrollToMember(selectedId || 'eid', 'auto'), 40);
    }
  }, [viewMode]);

  const selectedChain = useMemo(
    () => (selectedMember ? getLineageChain(selectedMember.id, tree.memberMap) : []),
    [selectedMember, tree.memberMap]
  );
  const selectedKids = selectedMember
    ? tree.childrenMap.get(selectedMember.id) || []
    : [];
  const selectedDescCount = selectedMember
    ? tree.descendantCountMap.get(selectedMember.id) ?? 0
    : 0;

  return (
    <section className="max-w-[1440px] mx-auto px-4 sm:px-8 py-8 space-y-6">
      {/* Editorial Intro & Key Lineage Summary */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-[#E5DEC9]">
        <div className="space-y-2 max-w-2xl">
          <p className="text-xs font-medium tracking-wide text-[#9A6B2F]">
            المشجر التفاعلي الرسمي · {tree.members.length.toLocaleString('ar-SA')} فرداً في{' '}
            {tree.maxGeneration + 1} جيلاً
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#1C1917] leading-snug">
            ملتقى قبيلة الوساوسة
          </h1>
          <p className="text-sm sm:text-base text-[#57534E] leading-relaxed">
            تبدأ الشجرة من الجد الأول الحربي، ثم راشد الفريدي، ثم عيد الوسوس. اضغط على أي اسم لإظهار أبنائه وفروعه مباشرة، أو ابحث عن أي اسم للوصول إلى سلسلة نسبه الكاملة.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowPdfModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-medium text-[#1C1917] bg-white border border-[#E5DEC9] rounded-lg hover:bg-[#F3EFE7] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileText className="w-4 h-4 text-[#9A6B2F]" />
            <span>عرض اللوحة الأصلية (PDF)</span>
          </button>
          <button
            type="button"
            onClick={() => onRequestAddPerson(selectedMember)}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-medium text-white bg-[#1B4D3E] rounded-lg hover:bg-[#143B2F] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>طلب إضافة فرد للشجرة</span>
          </button>
        </div>
      </div>

      {/* Workspace Controls: Search + Branch Quick Controls + View Switcher */}
      <div className="bg-white border border-[#E5DEC9] rounded-xl p-4 space-y-4">
        <div className="flex flex-col lg:flex-row gap-4 items-stretch lg:items-center justify-between">
          <TreeSearchBox
            searchIndex={tree.searchIndex}
            childrenMap={tree.childrenMap}
            onSelectMember={(id) => focusMember(id, true)}
          />

          {/* Branch & Layout Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={resetToFirstGrandfather}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1C1917] bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg hover:bg-[#F3EFE7] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#1B4D3E]" />
              <span>البدء من الجد الأول</span>
            </button>
            <button
              type="button"
              onClick={expandOneMoreLevel}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1C1917] bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg hover:bg-[#F3EFE7] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5 text-[#9A6B2F]" />
              <span>فتح الجيل التالي</span>
            </button>
            <button
              type="button"
              onClick={() => openBranchFocus('n_1482')}
              className="px-3 py-2 text-xs font-medium text-[#1C1917] bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg hover:bg-[#F3EFE7] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              فرع مقبل
            </button>
            <button
              type="button"
              onClick={() => openBranchFocus('n_1481')}
              className="px-3 py-2 text-xs font-medium text-[#1C1917] bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg hover:bg-[#F3EFE7] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              فرع رشيد
            </button>

            <div className="flex items-center p-1 bg-[#F3EFE7] rounded-lg shrink-0">
              <button
                type="button"
                onClick={() => setViewMode('diagram')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  viewMode === 'diagram'
                    ? 'bg-white text-[#1B4D3E] shadow-xs'
                    : 'text-[#57534E] hover:text-[#1C1917]'
                }`}
              >
                عرض شجري
              </button>
              <button
                type="button"
                onClick={() => setViewMode('outline')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  viewMode === 'outline'
                    ? 'bg-white text-[#1B4D3E] shadow-xs'
                    : 'text-[#57534E] hover:text-[#1C1917]'
                }`}
              >
                عرض متدرج
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Split: Tree Viewport + Member Lineage Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Interactive Tree Canvas */}
        <div className="xl:col-span-8 bg-white border border-[#E5DEC9] rounded-xl overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-[#E5DEC9] bg-[#FAF8F4]">
            <div className="text-xs text-[#57534E] flex items-center gap-2">
              <GitBranch className="w-3.5 h-3.5 text-[#1B4D3E]" />
              <span>اضغط على أي اسم لإظهار أبنائه أو إخفائهم · اسحب لتحريك الشجرة</span>
            </div>
            {viewMode === 'diagram' && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.55, Number((z - 0.1).toFixed(2))))}
                  aria-label="تصغير"
                  className="p-1.5 rounded-md border border-[#E5DEC9] bg-white hover:bg-[#F3EFE7] text-[#1C1917] cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="text-xs font-mono tabular-nums text-[#57534E] min-w-[44px] text-center">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(1.4, Number((z + 0.1).toFixed(2))))}
                  aria-label="تكبير"
                  className="p-1.5 rounded-md border border-[#E5DEC9] bg-white hover:bg-[#F3EFE7] text-[#1C1917] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {viewMode === 'diagram' ? (
            <div
              ref={viewportRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={handlePointerUp}
              className="tree-scroll overflow-auto min-h-[540px] max-h-[74vh] bg-[#FAF8F4]/70 cursor-grab active:cursor-grabbing"
            >
              <div className="w-max min-w-full px-6 sm:px-10 py-8">
                <div
                  style={{ zoom }}
                  className="w-fit mx-auto flex flex-col items-center gap-6 pb-8"
                >
                  {tree.roots.map((root) => (
                    <DiagramNode
                      key={root.id}
                      member={root}
                      childrenMap={tree.childrenMap}
                      expandedIds={expandedIds}
                      selectedId={selectedId}
                      onToggle={toggleNode}
                    />
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div
              ref={viewportRef}
              className="tree-scroll overflow-y-auto min-h-[540px] max-h-[74vh] p-4 sm:p-6 divide-y divide-[#F3EFE7]"
            >
              {tree.roots.map((root) => (
                <OutlineNode
                  key={root.id}
                  member={root}
                  childrenMap={tree.childrenMap}
                  expandedIds={expandedIds}
                  selectedId={selectedId}
                  onToggle={toggleNode}
                />
              ))}
            </div>
          )}
        </div>

        {/* Selected Member Lineage Inspector Panel */}
        <aside className="xl:col-span-4 bg-white border border-[#E5DEC9] rounded-xl p-6 space-y-6 sticky top-28">
          {selectedMember ? (
            <>
              <div className="space-y-2 pb-4 border-b border-[#E5DEC9]">
                <div className="text-xs text-[#9A6B2F] font-medium">
                  الجيل {selectedMember.generation + 1}
                  {selectedMember.branchTitle ? ` · ${selectedMember.branchTitle}` : ''}
                  {selectedMember.isCustom ? ' · مضاف حديثاً' : ''}
                </div>
                <h2 className="font-display text-3xl font-bold text-[#1C1917]">
                  {selectedMember.name}
                </h2>
                <div className="text-xs text-[#57534E] flex flex-wrap items-center gap-2 tabular-nums">
                  <span>{selectedKids.length} أبناء مباشرين</span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedDescCount} إجمالي الذرية</span>
                  {selectedMember.birthYear && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>مواليد {selectedMember.birthYear}</span>
                    </>
                  )}
                </div>
              </div>

              {/* Lineage Breadcrumb Chain back to الحربي */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-[#57534E]">
                  سلسلة النسب إلى الجد الأول
                </h3>
                <div className="flex flex-wrap items-center gap-1.5 text-sm leading-relaxed text-[#1C1917]">
                  {selectedChain.map((ancestor, idx) => (
                    <React.Fragment key={ancestor.id}>
                      <button
                        type="button"
                        onClick={() => focusMember(ancestor.id, true)}
                        className={`hover:text-[#1B4D3E] hover:underline transition-colors cursor-pointer ${
                          idx === 0 ? 'font-bold text-[#1B4D3E]' : 'text-[#44403C]'
                        }`}
                      >
                        {ancestor.name}
                      </button>
                      {idx < selectedChain.length - 1 && (
                        <span className="text-xs text-[#9A6B2F]">بن</span>
                      )}
                    </React.Fragment>
                  ))}
                </div>
              </div>

              {selectedMember.bio && (
                <div className="space-y-1.5 pt-2 border-t border-[#F3EFE7]">
                  <h3 className="text-xs font-semibold text-[#57534E]">نبذة وسيرة</h3>
                  <p className="text-sm text-[#44403C] leading-relaxed">
                    {selectedMember.bio}
                  </p>
                </div>
              )}

              {/* Direct Sons List (Click any son to drill down immediately) */}
              <div className="space-y-3 pt-2 border-t border-[#F3EFE7]">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-[#57534E] flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-[#1B4D3E]" />
                    <span>الأبناء المباشرون ({selectedKids.length})</span>
                  </h3>
                  {selectedKids.length > 0 && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => expandSubtree(selectedMember.id, 3)}
                        className="text-xs text-[#1B4D3E] hover:underline cursor-pointer"
                      >
                        إظهار الفروع
                      </button>
                      <span className="text-[#D6CEBE]">|</span>
                      <button
                        type="button"
                        onClick={() => collapseSubtree(selectedMember.id)}
                        className="text-xs text-[#78716C] hover:text-[#1C1917] hover:underline cursor-pointer"
                      >
                        إخفاء
                      </button>
                    </div>
                  )}
                </div>

                {selectedKids.length === 0 ? (
                  <p className="text-xs text-[#78716C] py-2">
                    لا يوجد أبناء مسجلون تحت هذا الاسم حالياً.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-0.5">
                    {selectedKids.map((kid) => {
                      const grandKidsCount = tree.childrenMap.get(kid.id)?.length ?? 0;
                      return (
                        <button
                          key={kid.id}
                          type="button"
                          onClick={() => focusMember(kid.id, true)}
                          className="text-right px-3 py-2 rounded-lg border border-[#E5DEC9] bg-[#FAF8F4] hover:border-[#1B4D3E] hover:bg-white transition-colors flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="text-sm font-medium text-[#1C1917] truncate">
                            {kid.name}
                          </span>
                          {grandKidsCount > 0 && (
                            <span className="text-[11px] text-[#1B4D3E] tabular-nums shrink-0">
                              +{grandKidsCount}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Actions */}
              <div className="pt-4 border-t border-[#E5DEC9] flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => onRequestAddPerson(selectedMember)}
                  className="w-full py-2.5 px-4 text-xs sm:text-sm font-medium text-[#1B4D3E] bg-[#1B4D3E]/8 hover:bg-[#1B4D3E]/15 rounded-lg transition-colors cursor-pointer"
                >
                  طلب إضافة ابن أو تعديل لـ «{selectedMember.name}»
                </button>
                {isAdmin && onAdminAddChild && onAdminEditMember && (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onAdminAddChild(selectedMember)}
                      className="py-2 px-3 text-xs font-medium text-white bg-[#1B4D3E] hover:bg-[#143B2F] rounded-lg transition-colors cursor-pointer"
                    >
                      إضافة ابن (إدارة)
                    </button>
                    <button
                      type="button"
                      onClick={() => onAdminEditMember(selectedMember)}
                      className="py-2 px-3 text-xs font-medium text-[#1C1917] bg-[#F3EFE7] hover:bg-[#E5DEC9] rounded-lg transition-colors cursor-pointer"
                    >
                      تعديل الاسم/النسب
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : null}
        </aside>
      </div>

      {/* Original PDF Modal */}
      {showPdfModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DEC9] rounded-xl w-full max-w-5xl h-[86vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E5DEC9]">
              <h3 className="font-display text-xl font-bold text-[#1C1917]">
                اللوحة الأصلية لشجرة قبيلة الوساوسة (PDF)
              </h3>
              <button
                type="button"
                onClick={() => setShowPdfModal(false)}
                className="p-1.5 rounded-lg hover:bg-[#F3EFE7] text-[#57534E] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <iframe
              src="/assets/aistudio/____________7fa92fab.pdf"
              title="المخطط الأصلي لشجرة ملتقى قبيلة الوساوسة"
              className="w-full flex-1 bg-[#FAF8F4]"
            />
          </div>
        </div>
      )}
    </section>
  );
};

/* ---------- Diagram Node (Top-down Visual Branching Tree, RTL-exact connectors) ---------- */

interface DiagramNodeProps {
  member: TreeMember;
  childrenMap: Map<string, TreeMember[]>;
  expandedIds: Set<string>;
  selectedId: string;
  onToggle: (member: TreeMember) => void;
}

const DiagramNode: React.FC<DiagramNodeProps> = React.memo(
  ({ member, childrenMap, expandedIds, selectedId, onToggle }) => {
    const kids = childrenMap.get(member.id) || [];
    const hasKids = kids.length > 0;
    const isExpanded = expandedIds.has(member.id) && hasKids;
    const isSelected = selectedId === member.id;
    const isTrunk = Boolean(member.isTrunk);

    return (
      <div data-subtree-id={member.id} className="flex flex-col items-center">
        <button
          data-member-id={member.id}
          type="button"
          onClick={() => onToggle(member)}
          className={`group relative px-4 py-2.5 min-w-[96px] rounded-xl border text-center transition-colors duration-100 cursor-pointer select-none ${
            isSelected
              ? 'bg-[#1B4D3E] text-white border-[#1B4D3E] shadow-sm'
              : isTrunk
                ? 'bg-[#F3EFE7] text-[#1C1917] border-[#9A6B2F]/70 hover:border-[#9A6B2F]'
                : hasKids
                  ? 'bg-white text-[#1C1917] border-[#D6CEBE] hover:border-[#1B4D3E]'
                  : 'bg-[#FAF8F4] text-[#44403C] border-[#E5DEC9] hover:border-[#1B4D3E]'
          }`}
        >
          <div
            className={`font-semibold leading-snug whitespace-nowrap ${
              isTrunk ? 'font-display text-lg' : 'text-sm'
            }`}
          >
            {member.name}
          </div>
          {hasKids && (
            <div
              className={`mt-0.5 text-[11px] flex items-center justify-center gap-1 tabular-nums ${
                isSelected ? 'text-white/85' : 'text-[#78716C]'
              }`}
            >
              <span>{kids.length}</span>
              <span>{isExpanded ? '▾' : '◂'}</span>
            </div>
          )}
        </button>

        {/* Connector stem & children row with gap-free RTL logical horizontal bars */}
        {isExpanded && (
          <div className="flex flex-col items-center">
            <div className="w-[1.5px] h-5 bg-[#C9BFA9]" />
            <div className="relative flex items-start justify-center">
              {kids.map((kid, idx) => (
                <div
                  key={kid.id}
                  className="relative flex flex-col items-center pt-5 px-2"
                >
                  {kids.length > 1 && (
                    <div
                      className={`absolute top-0 h-[1.5px] bg-[#C9BFA9] ${
                        idx === 0
                          ? 'start-1/2 end-0'
                          : idx === kids.length - 1
                            ? 'start-0 end-1/2'
                            : 'inset-x-0'
                      }`}
                    />
                  )}
                  <div className="w-[1.5px] h-5 bg-[#C9BFA9] -mt-5" />
                  <DiagramNode
                    member={kid}
                    childrenMap={childrenMap}
                    expandedIds={expandedIds}
                    selectedId={selectedId}
                    onToggle={onToggle}
                  />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }
);

DiagramNode.displayName = 'DiagramNode';

/* ---------- Outline Node (Compact Indented Hierarchy for Mobile & Deep Branches) ---------- */

const OutlineNode: React.FC<DiagramNodeProps & { depth?: number }> = React.memo(
  ({ member, childrenMap, expandedIds, selectedId, onToggle, depth = 0 }) => {
    const kids = childrenMap.get(member.id) || [];
    const hasKids = kids.length > 0;
    const isExpanded = expandedIds.has(member.id) && hasKids;
    const isSelected = selectedId === member.id;

    return (
      <div>
        <div
          style={{ paddingRight: `${Math.min(depth * 18, 126)}px` }}
          className="py-1.5"
        >
          <button
            data-member-id={member.id}
            type="button"
            onClick={() => onToggle(member)}
            className={`w-full text-right px-3 py-2 rounded-lg border transition-colors duration-100 flex items-center justify-between gap-3 cursor-pointer ${
              isSelected
                ? 'bg-[#1B4D3E] text-white border-[#1B4D3E]'
                : 'bg-white text-[#1C1917] border-[#E5DEC9] hover:border-[#1B4D3E]'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {hasKids ? (
                isExpanded ? (
                  <ChevronDown className="w-4 h-4 shrink-0" />
                ) : (
                  <ChevronLeft className="w-4 h-4 shrink-0" />
                )
              ) : (
                <Eye className="w-3.5 h-3.5 opacity-40 shrink-0" />
              )}
              <span className="font-medium text-sm truncate">{member.name}</span>
              {depth > 5 && (
                <span
                  className={`text-[10px] shrink-0 ${
                    isSelected ? 'text-white/75' : 'text-[#9A6B2F]'
                  }`}
                >
                  (ج{member.generation + 1})
                </span>
              )}
            </div>
            <span
              className={`text-xs tabular-nums shrink-0 ${
                isSelected ? 'text-white/80' : 'text-[#78716C]'
              }`}
            >
              {hasKids ? `${kids.length} أبناء` : `الجيل ${member.generation + 1}`}
            </span>
          </button>
        </div>

        {isExpanded && (
          <div>
            {kids.map((kid) => (
              <OutlineNode
                key={kid.id}
                member={kid}
                childrenMap={childrenMap}
                expandedIds={expandedIds}
                selectedId={selectedId}
                onToggle={onToggle}
                depth={depth + 1}
              />
            ))}
          </div>
        )}
      </div>
    );
  }
);

OutlineNode.displayName = 'OutlineNode';
