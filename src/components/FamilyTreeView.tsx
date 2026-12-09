import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Crosshair,
  FileText,
  GitBranch,
  Layers,
  Minus,
  Newspaper,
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
  newsCount?: number;
  onOpenNews?: () => void;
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
                    className="w-full text-right px-4 py-3 hover:bg-[#FAF8F4] transition-colors flex items-center justify-between gap-4 cursor-pointer min-h-[44px]"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-[#1C1917]">
                        {member.name}
                      </div>
                      <div className="text-xs text-[#78716C] truncate mt-0.5">
                        {lineage}
                      </div>
                    </div>
                    <span className="text-xs text-[#1B4D3E] whitespace-nowrap shrink-0 tabular-nums">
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
  newsCount,
  onOpenNews,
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
  const [trackSignal, setTrackSignal] = useState(0);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const sizerRef = useRef<HTMLDivElement | null>(null);
  const treeContentRef = useRef<HTMLDivElement | null>(null);
  const inspectorRef = useRef<HTMLElement | null>(null);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  const pendingTrackRef = useRef<{ memberId: string; behavior: ScrollBehavior } | null>(null);
  const pendingPinchAnchorRef = useRef<{
    localX: number;
    localY: number;
    midX: number;
    midY: number;
  } | null>(null);

  const pinchState = useRef<{
    active: boolean;
    startDist: number;
    startZoom: number;
    lastAppliedZoom: number;
  }>({
    active: false,
    startDist: 0,
    startZoom: 1,
    lastAppliedZoom: 1,
  });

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
    (memberId: string, behavior: ScrollBehavior = 'smooth') => {
      const container = viewportRef.current;
      if (!container) return;
      const safeId = memberId.replace(/"/g, '\\"');
      const btn = container.querySelector<HTMLElement>(`[data-member-id="${safeId}"]`);
      if (!btn) return;

      if (viewMode === 'outline') {
        btn.scrollIntoView({ behavior, block: 'center', inline: 'nearest' });
        return;
      }

      const subtree = container.querySelector<HTMLElement>(
        `[data-subtree-id="${safeId}"]`
      );
      const containerRect = container.getBoundingClientRect();
      const btnRect = btn.getBoundingClientRect();
      const subtreeRect = subtree ? subtree.getBoundingClientRect() : btnRect;

      // Always track the clicked name horizontally so zooming in or out never loses it
      const targetCenterX = btnRect.left + btnRect.width / 2;
      const viewportCenterX = containerRect.left + containerRect.width / 2;
      const dx = targetCenterX - viewportCenterX;

      const currentZoom = zoomRef.current;
      const hasVisibleBranches = subtreeRect.height > btnRect.height + 24 * currentZoom;
      const desiredTopRatio = hasVisibleBranches ? 0.24 : 0.42;
      const desiredBtnTop =
        containerRect.top +
        Math.max(
          32,
          Math.min(containerRect.height * 0.45, containerRect.height * desiredTopRatio)
        );
      const dy = btnRect.top - desiredBtnTop;

      container.scrollTo({
        left: container.scrollLeft + dx,
        top: container.scrollTop + dy,
        behavior,
      });
    },
    [viewMode]
  );

  const scheduleTrack = useCallback(
    (memberId: string, behavior: ScrollBehavior = 'smooth') => {
      pendingTrackRef.current = { memberId, behavior };
      setTrackSignal((n) => n + 1);
    },
    []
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
      scheduleTrack(memberId, 'smooth');
    },
    [tree.memberMap, tree.childrenMap, scheduleTrack]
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
      scheduleTrack(member.id, 'smooth');
    },
    [tree.childrenMap, scheduleTrack]
  );

  const resetToFirstGrandfather = () => {
    setExpandedIds(new Set(DEFAULT_EXPANDED));
    setSelectedId('eid');
    setZoom(1);
    scheduleTrack('eid', 'smooth');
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
    scheduleTrack(rootId, 'smooth');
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
    scheduleTrack(rootId, 'smooth');
  };

  const openBranchFocus = (branchId: string) => {
    const next = new Set(DEFAULT_EXPANDED);
    next.add(branchId);
    const kids = tree.childrenMap.get(branchId) || [];
    for (const k of kids) next.add(k.id);
    setExpandedIds(next);
    setSelectedId(branchId);
    scheduleTrack(branchId, 'smooth');
  };

  const applyButtonZoom = (delta: number) => {
    setZoom((z) => Math.min(1.8, Math.max(0.35, Number((z + delta).toFixed(2)))));
    scheduleTrack(selectedId || 'eid', 'auto');
  };

  // Mouse-only drag-to-pan so mobile touch scrolling stays native and smooth
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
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

  // Two-finger pinch-to-zoom on touchscreens for diagram mode
  useEffect(() => {
    if (viewMode !== 'diagram') return;
    const container = viewportRef.current;
    if (!container) return;

    const getTouchDistance = (t0: Touch, t1: Touch) =>
      Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        const dist = getTouchDistance(e.touches[0], e.touches[1]);
        if (dist > 0) {
          pinchState.current = {
            active: true,
            startDist: dist,
            startZoom: zoomRef.current,
            lastAppliedZoom: zoomRef.current,
          };
        }
      } else {
        pinchState.current.active = false;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 2 || !pinchState.current.active) return;
      e.preventDefault();

      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const currentDist = getTouchDistance(t0, t1);
      if (pinchState.current.startDist <= 0) return;

      const rawZoom =
        pinchState.current.startZoom * (currentDist / pinchState.current.startDist);
      const nextZoom = Math.min(1.8, Math.max(0.35, Number(rawZoom.toFixed(3))));
      const prevZoom = pinchState.current.lastAppliedZoom;
      if (Math.abs(nextZoom - prevZoom) < 0.004) return;

      const treeContent = treeContentRef.current;
      if (treeContent) {
        const containerRect = container.getBoundingClientRect();
        const treeRect = treeContent.getBoundingClientRect();
        const clientMidX = (t0.clientX + t1.clientX) / 2;
        const clientMidY = (t0.clientY + t1.clientY) / 2;
        pendingPinchAnchorRef.current = {
          localX: (clientMidX - treeRect.left) / prevZoom,
          localY: (clientMidY - treeRect.top) / prevZoom,
          midX: clientMidX - containerRect.left,
          midY: clientMidY - containerRect.top,
        };
      }

      pinchState.current.lastAppliedZoom = nextZoom;
      zoomRef.current = nextZoom;
      setZoom(nextZoom);
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        pinchState.current.active = false;
      }
    };

    container.addEventListener('touchstart', onTouchStart, { passive: true });
    container.addEventListener('touchmove', onTouchMove, { passive: false });
    container.addEventListener('touchend', onTouchEnd, { passive: true });
    container.addEventListener('touchcancel', onTouchEnd, { passive: true });

    return () => {
      container.removeEventListener('touchstart', onTouchStart);
      container.removeEventListener('touchmove', onTouchMove);
      container.removeEventListener('touchend', onTouchEnd);
      container.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [viewMode]);

  // Keep scaled tree sizer synced & execute member tracking reliably at ANY zoom level
  useLayoutEffect(() => {
    if (viewMode === 'diagram') {
      const sizer = sizerRef.current;
      const content = treeContentRef.current;
      const container = viewportRef.current;
      if (sizer && content) {
        const natW = content.offsetWidth;
        const natH = content.offsetHeight;
        sizer.style.width = `${Math.ceil(natW * zoom)}px`;
        sizer.style.height = `${Math.ceil(natH * zoom)}px`;

        if (pendingPinchAnchorRef.current && container) {
          const { localX, localY, midX, midY } = pendingPinchAnchorRef.current;
          pendingPinchAnchorRef.current = null;
          const containerRect = container.getBoundingClientRect();
          const treeRect = content.getBoundingClientRect();
          const curVisX = treeRect.left + localX * zoom;
          const curVisY = treeRect.top + localY * zoom;
          container.scrollLeft += curVisX - (containerRect.left + midX);
          container.scrollTop += curVisY - (containerRect.top + midY);
        }
      }
    }

    const pending = pendingTrackRef.current;
    if (pending) {
      pendingTrackRef.current = null;
      if (pending.behavior === 'auto') {
        scrollToMember(pending.memberId, 'auto');
      } else {
        requestAnimationFrame(() => {
          scrollToMember(pending.memberId, 'smooth');
        });
      }
    }
  }, [expandedIds, selectedId, zoom, viewMode, tree, trackSignal, scrollToMember]);

  // Center diagram on selected member cleanly on view mode switch
  useEffect(() => {
    if (viewMode === 'diagram') {
      scheduleTrack(selectedId || 'eid', 'auto');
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
          <p className="text-xs font-medium tracking-wide text-[#9A6B2F] tabular-nums">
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
          {onOpenNews && (
            <button
              type="button"
              onClick={onOpenNews}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-xs sm:text-sm font-semibold text-[#1B4D3E] bg-[#F3EFE7] border border-[#9A6B2F]/45 rounded-lg hover:bg-[#EAE3D5] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Newspaper className="w-4 h-4 text-[#9A6B2F]" />
              <span>الانتقال إلى أخبار العائلة</span>
              {typeof newsCount === 'number' && newsCount > 0 && (
                <span className="px-1.5 py-0.5 text-[11px] font-bold bg-[#1B4D3E] text-white rounded tabular-nums">
                  {newsCount}
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowPdfModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-xs sm:text-sm font-medium text-[#1C1917] bg-white border border-[#E5DEC9] rounded-lg hover:bg-[#F3EFE7] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileText className="w-4 h-4 text-[#9A6B2F]" />
            <span>عرض اللوحة الأصلية (PDF)</span>
          </button>
          <button
            type="button"
            onClick={() => onRequestAddPerson(selectedMember)}
            className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-xs sm:text-sm font-medium text-white bg-[#1B4D3E] rounded-lg hover:bg-[#143B2F] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-medium text-[#1C1917] bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg hover:bg-[#F3EFE7] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#1B4D3E]" />
              <span>البدء من الجد الأول</span>
            </button>
            <button
              type="button"
              onClick={expandOneMoreLevel}
              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-medium text-[#1C1917] bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg hover:bg-[#F3EFE7] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5 text-[#9A6B2F]" />
              <span>فتح الجيل التالي</span>
            </button>
            <button
              type="button"
              onClick={() => openBranchFocus('n_1482')}
              className="px-3 py-2 min-h-[40px] text-xs font-medium text-[#1C1917] bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg hover:bg-[#F3EFE7] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              فرع مقبل
            </button>
            <button
              type="button"
              onClick={() => openBranchFocus('n_1481')}
              className="px-3 py-2 min-h-[40px] text-xs font-medium text-[#1C1917] bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg hover:bg-[#F3EFE7] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              فرع رشيد
            </button>

            <div className="flex items-center p-1 bg-[#F3EFE7] rounded-lg shrink-0">
              <button
                type="button"
                onClick={() => setViewMode('diagram')}
                className={`px-3 py-1.5 min-h-[34px] text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
                className={`px-3 py-1.5 min-h-[34px] text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-[#E5DEC9] bg-[#FAF8F4]">
            <div className="text-xs text-[#57534E] flex items-center gap-2 min-w-0">
              <GitBranch className="w-3.5 h-3.5 text-[#1B4D3E] shrink-0" />
              {viewMode === 'diagram' ? (
                <>
                  <span className="md:hidden truncate">
                    اسحب بإصبع للتنقل · كبّر وصغّر بإصبعين
                  </span>
                  <span className="hidden md:inline truncate">
                    اضغط على أي اسم لإظهار أبنائه أو إخفائهم · اسحب لتحريك الشجرة
                  </span>
                </>
              ) : (
                <span className="truncate">
                  يظهر مسار الشخص المختار وأبناؤه المباشرون فقط · اضغط على أي اسم للتنقل
                </span>
              )}
            </div>
            {viewMode === 'diagram' && (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => scheduleTrack(selectedId || 'eid', 'smooth')}
                  aria-label="توسيط الشجرة على المختار"
                  title="توسيط على الاسم المختار"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#E5DEC9] bg-white hover:bg-[#F3EFE7] text-xs text-[#1B4D3E] font-medium cursor-pointer"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">توسيط</span>
                </button>
                <button
                  type="button"
                  onClick={() => applyButtonZoom(-0.1)}
                  aria-label="تصغير"
                  className="p-1.5 rounded-md border border-[#E5DEC9] bg-white hover:bg-[#F3EFE7] text-[#1C1917] cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="text-xs font-mono tabular-nums text-[#57534E] min-w-[40px] text-center">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => applyButtonZoom(0.1)}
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
              dir="ltr"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={handlePointerUp}
              className="tree-scroll overflow-auto touch-pan-x touch-pan-y min-h-[520px] max-h-[74vh] bg-[#FAF8F4]/70 md:cursor-grab md:active:cursor-grabbing"
            >
              <div className="min-w-full min-h-full w-max flex items-start justify-center">
                <div ref={sizerRef} className="relative shrink-0">
                  <div
                    ref={treeContentRef}
                    dir="rtl"
                    style={{
                      transform: `scale(${zoom})`,
                      transformOrigin: 'top left',
                    }}
                    className="absolute top-0 left-0 w-max flex flex-col items-center gap-6 px-6 sm:px-10 pt-8 pb-12"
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
            </div>
          ) : (
            <div
              ref={viewportRef}
              className="tree-scroll overflow-y-auto min-h-[500px] max-h-[74vh] bg-[#FAF8F4]/50 p-3.5 sm:p-6"
            >
              {selectedMember && (
                <FocusedOutlineTree
                  selectedMember={selectedMember}
                  lineageChain={selectedChain}
                  childrenMap={tree.childrenMap}
                  descendantCountMap={tree.descendantCountMap}
                  onSelectMember={(id) => focusMember(id, true)}
                />
              )}
            </div>
          )}

          {/* Quick Inspector Jump Bar on Mobile & Small Tablets */}
          {selectedMember && (
            <div className="xl:hidden flex items-center justify-between gap-3 px-4 py-3 border-t border-[#E5DEC9] bg-white">
              <div className="min-w-0">
                <div className="text-[11px] text-[#78716C]">المحدد حالياً</div>
                <div className="text-sm font-bold text-[#1C1917] truncate">
                  {selectedMember.name}
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  inspectorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs font-semibold text-[#1B4D3E] bg-[#1B4D3E]/10 rounded-lg hover:bg-[#1B4D3E]/15 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>عرض النسب والتفاصيل</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Selected Member Lineage Inspector Panel */}
        <aside
          ref={inspectorRef}
          className="xl:col-span-4 bg-white border border-[#E5DEC9] rounded-xl p-6 space-y-6 sticky top-28"
        >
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
                          className="text-right px-3 py-2.5 min-h-[44px] rounded-lg border border-[#E5DEC9] bg-[#FAF8F4] hover:border-[#1B4D3E] hover:bg-white transition-colors flex items-center justify-between gap-2 cursor-pointer"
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
                  className="w-full py-2.5 px-4 min-h-[44px] text-xs sm:text-sm font-medium text-[#1B4D3E] bg-[#1B4D3E]/8 hover:bg-[#1B4D3E]/15 rounded-lg transition-colors cursor-pointer"
                >
                  طلب إضافة ابن أو تعديل لـ «{selectedMember.name}»
                </button>
                {isAdmin && onAdminAddChild && onAdminEditMember && (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onAdminAddChild(selectedMember)}
                      className="py-2 px-3 min-h-[42px] text-xs font-medium text-white bg-[#1B4D3E] hover:bg-[#143B2F] rounded-lg transition-colors cursor-pointer"
                    >
                      إضافة ابن (إدارة)
                    </button>
                    <button
                      type="button"
                      onClick={() => onAdminEditMember(selectedMember)}
                      className="py-2 px-3 min-h-[42px] text-xs font-medium text-[#1C1917] bg-[#F3EFE7] hover:bg-[#E5DEC9] rounded-lg transition-colors cursor-pointer"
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

/* ---------- Diagram Node (Top-down Visual Branching Tree, Clean Typography & RTL Connectors) ---------- */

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
          className={`group relative px-4 py-2.5 min-w-[104px] rounded-xl border text-center transition-colors duration-100 cursor-pointer select-none ${
            isSelected
              ? 'bg-[#1B4D3E] text-white border-[#1B4D3E] shadow-sm'
              : isTrunk
                ? 'bg-[#F5EFE3] text-[#1C1917] border-[#9A6B2F]/75 hover:border-[#9A6B2F]'
                : hasKids
                  ? 'bg-white text-[#1C1917] border-[#D6CEBE] hover:border-[#1B4D3E]'
                  : 'bg-[#FAF8F4] text-[#44403C] border-[#E5DEC9] hover:border-[#1B4D3E]'
          }`}
        >
          <div
            className={`leading-relaxed whitespace-nowrap ${
              isTrunk
                ? 'font-display text-lg sm:text-xl font-bold'
                : 'text-[15px] font-bold'
            }`}
          >
            {member.name}
          </div>
          {hasKids && (
            <div
              className={`mt-0.5 text-[11px] font-medium flex items-center justify-center gap-1 tabular-nums ${
                isSelected ? 'text-white/90' : 'text-[#78716C]'
              }`}
            >
              <span>{kids.length} أبناء</span>
              <span>{isExpanded ? '▾' : '◂'}</span>
            </div>
          )}
        </button>

        {/* Connector stem & children row with gap-free RTL logical horizontal bars */}
        {isExpanded && (
          <div className="flex flex-col items-center">
            <div className="w-[1.5px] h-6 bg-[#BFB49D]" />
            <div className="relative flex items-start justify-center">
              {kids.map((kid, idx) => (
                <div
                  key={kid.id}
                  className="relative flex flex-col items-center pt-6 px-2.5 sm:px-3"
                >
                  {kids.length > 1 && (
                    <div
                      className={`absolute top-0 h-[1.5px] bg-[#BFB49D] ${
                        idx === 0
                          ? 'start-1/2 end-0'
                          : idx === kids.length - 1
                            ? 'start-0 end-1/2'
                            : 'inset-x-0'
                      }`}
                    />
                  )}
                  <div className="w-[1.5px] h-6 bg-[#BFB49D] -mt-6" />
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

/* ---------- Focused Outline Tree (Shows ONLY the clicked person's lineage & direct children with crisp RTL lines) ---------- */

interface FocusedOutlineTreeProps {
  selectedMember: TreeMember;
  lineageChain: TreeMember[];
  childrenMap: Map<string, TreeMember[]>;
  descendantCountMap: Map<string, number>;
  onSelectMember: (memberId: string) => void;
}

const FocusedOutlineTree: React.FC<FocusedOutlineTreeProps> = ({
  selectedMember,
  lineageChain,
  childrenMap,
  descendantCountMap,
  onSelectMember,
}) => {
  // lineageChain returns [selectedMember, father, grandfather, ..., harbi]
  // Reverse so root (الحربي) is at the top stepping down strictly to selectedMember
  const chainTopDown = useMemo(() => [...lineageChain].reverse(), [lineageChain]);
  const ancestors = chainTopDown.slice(0, -1);
  const directKids = childrenMap.get(selectedMember.id) || [];
  const selectedTotalDesc = descendantCountMap.get(selectedMember.id) ?? 0;

  const getIndentPx = (level: number) => Math.min(level, 4) * 20;

  return (
    <div className="space-y-2">
      {/* Ancestors Chain leading strictly to the clicked person */}
      {ancestors.map((ancestor, idx) => {
        const stepIndentPx = getIndentPx(idx);
        const prevIndentPx = getIndentPx(Math.max(idx - 1, 0));
        const isSteppingIn = idx > 0 && stepIndentPx > prevIndentPx;
        const ancestorKidsCount = childrenMap.get(ancestor.id)?.length ?? 0;

        return (
          <div
            key={ancestor.id}
            style={{ paddingInlineStart: `${stepIndentPx}px` }}
            className="relative"
          >
            {idx > 0 && isSteppingIn && (
              <>
                <span
                  aria-hidden="true"
                  style={{ insetInlineStart: `${prevIndentPx + 10}px` }}
                  className="pointer-events-none absolute -top-2 h-[31px] w-[10px] border-s-[1.5px] border-b-[1.5px] border-[#C4B79C] rounded-es-lg"
                />
                <span
                  aria-hidden="true"
                  style={{ insetInlineStart: `${stepIndentPx - 2}px` }}
                  className="pointer-events-none absolute top-[20px] w-1.5 h-1.5 rounded-full bg-[#9A6B2F]/75"
                />
              </>
            )}

            {idx > 0 && !isSteppingIn && (
              <span
                aria-hidden="true"
                style={{ insetInlineStart: `${stepIndentPx + 22}px` }}
                className="pointer-events-none absolute -top-2 h-2 w-[1.5px] bg-[#C4B79C]"
              />
            )}

            <button
              data-member-id={ancestor.id}
              type="button"
              onClick={() => onSelectMember(ancestor.id)}
              className="w-full min-h-[46px] text-right px-3 py-2 rounded-xl border border-[#E5DEC9] bg-white hover:border-[#1B4D3E] transition-colors flex items-center justify-between gap-3 cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-6 h-6 rounded-md bg-[#F3EFE7] text-[#1B4D3E] flex items-center justify-center shrink-0">
                  <ChevronUp className="w-4 h-4" />
                </span>
                <div className="min-w-0 flex flex-wrap items-baseline gap-x-2">
                  <span className="font-display text-base sm:text-lg font-bold text-[#1C1917] truncate">
                    {ancestor.name}
                  </span>
                  <span className="text-[11px] text-[#9A6B2F] tabular-nums shrink-0">
                    الجيل {ancestor.generation + 1}
                  </span>
                </div>
              </div>
              <span className="text-xs text-[#78716C] tabular-nums whitespace-nowrap shrink-0">
                عرض كل الأبناء ({ancestorKidsCount})
              </span>
            </button>
          </div>
        );
      })}

      {/* Clicked / Active Member Node + ONLY their direct children */}
      {(() => {
        const activeLevel = ancestors.length;
        const activeIndentPx = getIndentPx(activeLevel);
        const prevIndentPx = getIndentPx(Math.max(activeLevel - 1, 0));
        const activeStepsIn = activeLevel > 0 && activeIndentPx > prevIndentPx;
        const childrenIndentPx = activeIndentPx + 24;

        return (
          <div className="relative">
            {activeLevel > 0 && activeStepsIn && (
              <>
                <span
                  aria-hidden="true"
                  style={{ insetInlineStart: `${prevIndentPx + 10}px` }}
                  className="pointer-events-none absolute -top-2 h-[33px] w-[10px] border-s-[1.5px] border-b-[1.5px] border-[#9A6B2F]/80 rounded-es-lg"
                />
                <span
                  aria-hidden="true"
                  style={{ insetInlineStart: `${activeIndentPx - 2}px` }}
                  className="pointer-events-none absolute top-[22px] w-1.5 h-1.5 rounded-full bg-[#1B4D3E]"
                />
              </>
            )}

            {activeLevel > 0 && !activeStepsIn && (
              <span
                aria-hidden="true"
                style={{ insetInlineStart: `${activeIndentPx + 22}px` }}
                className="pointer-events-none absolute -top-2 h-2 w-[1.5px] bg-[#9A6B2F]/80"
              />
            )}

            <div style={{ paddingInlineStart: `${activeIndentPx}px` }}>
              <div
                data-member-id={selectedMember.id}
                className="w-full min-h-[52px] px-3.5 py-2.5 rounded-xl bg-[#1B4D3E] text-white border border-[#1B4D3E] shadow-xs flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-6 h-6 rounded-md bg-white/15 text-white flex items-center justify-center shrink-0">
                    <ChevronDown className="w-4 h-4" />
                  </span>
                  <div className="min-w-0 flex flex-wrap items-baseline gap-x-2">
                    <span className="font-display text-lg sm:text-xl font-bold truncate">
                      {selectedMember.name}
                    </span>
                    <span className="text-[11px] text-white/80 tabular-nums shrink-0">
                      الجيل {selectedMember.generation + 1}
                      {selectedMember.branchTitle ? ` · ${selectedMember.branchTitle}` : ''}
                    </span>
                  </div>
                </div>
                <span className="text-xs text-white/90 tabular-nums whitespace-nowrap shrink-0">
                  {directKids.length > 0
                    ? `${directKids.length} أبناء · ${selectedTotalDesc} ذرية`
                    : 'لا يوجد أبناء'}
                </span>
              </div>
            </div>

            {/* Direct Sons of the Clicked Member with Connected RTL Branch Lines */}
            {directKids.length > 0 ? (
              <div className="relative pt-2 space-y-2">
                {directKids.map((kid, idx) => {
                  const isLast = idx === directKids.length - 1;
                  const grandKidsCount = childrenMap.get(kid.id)?.length ?? 0;
                  const kidTotalDesc = descendantCountMap.get(kid.id) ?? 0;

                  return (
                    <div
                      key={kid.id}
                      style={{ paddingInlineStart: `${childrenIndentPx}px` }}
                      className="relative"
                    >
                      {/* Continuous vertical trunk rail for all children except the last */}
                      {!isLast && (
                        <span
                          aria-hidden="true"
                          style={{ insetInlineStart: `${activeIndentPx + 12}px` }}
                          className="pointer-events-none absolute -top-2 bottom-0 w-[1.5px] bg-[#C4B79C]"
                        />
                      )}
                      {/* Curved RTL elbow from trunk rail right into the son card */}
                      <span
                        aria-hidden="true"
                        style={{ insetInlineStart: `${activeIndentPx + 12}px` }}
                        className="pointer-events-none absolute -top-2 h-[31px] w-[12px] border-s-[1.5px] border-b-[1.5px] border-[#C4B79C] rounded-es-lg"
                      />
                      {/* Junction dot at the son card entrance */}
                      <span
                        aria-hidden="true"
                        style={{ insetInlineStart: `${childrenIndentPx - 2}px` }}
                        className="pointer-events-none absolute top-[20px] w-1.5 h-1.5 rounded-full bg-[#9A6B2F]/80"
                      />

                      <button
                        data-member-id={kid.id}
                        type="button"
                        onClick={() => onSelectMember(kid.id)}
                        className="w-full min-h-[46px] text-right px-3 py-2 rounded-xl border border-[#D6CEBE] bg-white hover:border-[#1B4D3E] hover:bg-[#FAF8F4] transition-colors flex items-center justify-between gap-3 cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {grandKidsCount > 0 ? (
                            <span className="w-6 h-6 rounded-md bg-[#F3EFE7] text-[#1B4D3E] flex items-center justify-center shrink-0">
                              <ChevronLeft className="w-4 h-4" />
                            </span>
                          ) : (
                            <span className="w-6 h-6 flex items-center justify-center shrink-0">
                              <span className="w-2 h-2 rounded-full bg-[#C4B79C]" />
                            </span>
                          )}
                          <div className="min-w-0 flex flex-wrap items-baseline gap-x-2">
                            <span className="font-semibold text-sm sm:text-[15px] text-[#1C1917] truncate">
                              {kid.name}
                            </span>
                            <span className="text-[11px] text-[#9A6B2F] tabular-nums shrink-0">
                              الجيل {kid.generation + 1}
                            </span>
                          </div>
                        </div>
                        <span className="text-xs text-[#57534E] tabular-nums whitespace-nowrap shrink-0">
                          {grandKidsCount > 0
                            ? `${grandKidsCount} أبناء${kidTotalDesc > grandKidsCount ? ` · ${kidTotalDesc} ذرية` : ''}`
                            : 'نهاية الفرع'}
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div
                style={{ paddingInlineStart: `${childrenIndentPx}px` }}
                className="relative pt-2"
              >
                <span
                  aria-hidden="true"
                  style={{ insetInlineStart: `${activeIndentPx + 12}px` }}
                  className="pointer-events-none absolute -top-2 h-[30px] w-[12px] border-s-[1.5px] border-b-[1.5px] border-[#C4B79C] rounded-es-lg"
                />
                <div className="px-3.5 py-3 rounded-xl border border-[#E5DEC9] bg-white flex flex-wrap items-center justify-between gap-3 text-xs text-[#57534E]">
                  <span>لا يوجد أبناء مسجلون تحت «{selectedMember.name}» حالياً.</span>
                  {ancestors.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onSelectMember(ancestors[ancestors.length - 1].id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[36px] font-semibold text-[#1B4D3E] bg-[#1B4D3E]/10 rounded-lg hover:bg-[#1B4D3E]/15 cursor-pointer"
                    >
                      <ChevronUp className="w-3.5 h-3.5" />
                      <span>العودة إلى {ancestors[ancestors.length - 1].name}</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );
};
