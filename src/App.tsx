import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { GitBranch, Inbox, KeyRound, Lock, Newspaper, Settings, TreePine, X } from 'lucide-react';
import type { AdminSection } from './components/AdminDashboard';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FamilyTreeView } from './components/FamilyTreeView';
import { NewsPage } from './components/NewsPage';
import { SubmitRequestPage } from './components/SubmitRequestPage';
import { buildMergedTree } from './data/treeStore';
import {
  db,
  handleFirestoreError,
  OperationType,
} from './firebase';
import type {
  FamilyNews,
  Submission,
  SubmissionType,
  TreeMember,
  TreePatch,
} from './types';
import { normalizeDigits } from './utils/arabic';

const LazyAdminDashboard = lazy(() =>
  import('./components/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);

type ActiveTab = 'tree' | 'news' | 'submit' | 'admin';

const ADMIN_SECRET_PIN = '3888';
const ADMIN_SESSION_KEY = 'alwaswas_admin_pin_unlocked';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('tree');

  const [isPinUnlocked, setIsPinUnlocked] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(ADMIN_SESSION_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [showPinModal, setShowPinModal] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  const [patches, setPatches] = useState<TreePatch[]>([]);
  const [newsList, setNewsList] = useState<FamilyNews[]>([]);
  const [newsLoading, setNewsLoading] = useState(true);
  const [submissions, setSubmissions] = useState<Submission[]>([]);

  // Cross-tab context state
  const [submitType, setSubmitType] = useState<SubmissionType>('person');
  const [submitParent, setSubmitParent] = useState<TreeMember | null>(null);

  const [adminSection, setAdminSection] = useState<AdminSection>('submissions');
  const [adminEditMember, setAdminEditMember] = useState<TreeMember | null>(null);
  const [adminAddChildParent, setAdminAddChildParent] = useState<TreeMember | null>(null);

  // Secret tap counter on brand mark (Method 1)
  const logoTapsRef = useRef<{ count: number; lastTs: number }>({ count: 0, lastTs: 0 });

  const unlockAdmin = () => {
    setIsPinUnlocked(true);
    try {
      sessionStorage.setItem(ADMIN_SESSION_KEY, '1');
    } catch {
      // Ignore storage restriction
    }
    setShowPinModal(false);
    setPinInput('');
    setPinError('');
    setActiveTab('admin');
  };

  const lockAdmin = () => {
    setIsPinUnlocked(false);
    try {
      sessionStorage.removeItem(ADMIN_SESSION_KEY);
    } catch {
      // Ignore storage restriction
    }
    if (activeTab === 'admin') {
      setActiveTab('tree');
    }
  };


  // Close PIN modal on Escape key
  useEffect(() => {
    if (!showPinModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowPinModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showPinModal]);

  // Scroll to top cleanly when switching main sections
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [activeTab]);

  // Public real-time listeners: treePatches + news
  useEffect(() => {
    const unsubPatches = onSnapshot(
      collection(db, 'treePatches'),
      (snap) => {
        const list: TreePatch[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<TreePatch, 'id'>),
        }));
        setPatches(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'treePatches')
    );

    const unsubNews = onSnapshot(
      collection(db, 'news'),
      (snap) => {
        const list: FamilyNews[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<FamilyNews, 'id'>),
        }));
        setNewsList(list);
        setNewsLoading(false);
      },
      (err) => {
        setNewsLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'news');
      }
    );

    return () => {
      unsubPatches();
      unsubNews();
    };
  }, []);

  // Admin-gated listener for submissions (unlocked via secret PIN 3888)
  useEffect(() => {
    if (!isPinUnlocked) {
      setSubmissions([]);
      return;
    }

    const unsubSubs = onSnapshot(
      collection(db, 'submissions'),
      (snap) => {
        const list: Submission[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Submission, 'id'>),
        }));
        setSubmissions(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'submissions')
    );

    return () => unsubSubs();
  }, [isPinUnlocked]);

  const mergedTree = useMemo(() => buildMergedTree(patches), [patches]);

  const pendingSubmissionsCount = useMemo(
    () => submissions.filter((s) => s.status === 'pending').length,
    [submissions]
  );

  const handleBrandClick = () => {
    const now = Date.now();
    if (now - logoTapsRef.current.lastTs < 1500) {
      logoTapsRef.current.count += 1;
    } else {
      logoTapsRef.current.count = 1;
    }
    logoTapsRef.current.lastTs = now;

    if (logoTapsRef.current.count >= 3) {
      logoTapsRef.current.count = 0;
      if (isPinUnlocked) {
        setActiveTab('admin');
      } else {
        setPinError('');
        setPinInput('');
        setShowPinModal(true);
      }
      return;
    }
    setActiveTab('tree');
  };

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeDigits(pinInput).trim();
    if (cleaned === ADMIN_SECRET_PIN) {
      unlockAdmin();
    } else {
      setPinError('الرمز السري غير صحيح.');
    }
  };

  const openSubmitForPerson = (parentMember: TreeMember) => {
    setSubmitType('person');
    setSubmitParent(parentMember);
    setActiveTab('submit');
  };

  const openSubmitForNews = () => {
    setSubmitType('news');
    setSubmitParent(null);
    setActiveTab('submit');
  };

  const openAdminForNews = () => {
    if (!isPinUnlocked) {
      setShowPinModal(true);
      return;
    }
    setAdminSection('news');
    setActiveTab('admin');
  };

  const openAdminEditMember = (member: TreeMember) => {
    if (!isPinUnlocked) {
      setShowPinModal(true);
      return;
    }
    setAdminSection('tree');
    setAdminAddChildParent(null);
    setAdminEditMember(member);
    setActiveTab('admin');
  };

  const openAdminAddChild = (parent: TreeMember) => {
    if (!isPinUnlocked) {
      setShowPinModal(true);
      return;
    }
    setAdminSection('tree');
    setAdminEditMember(null);
    setAdminAddChildParent(parent);
    setActiveTab('admin');
  };

  return (
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col bg-[#FAF8F4] text-[#1C1917] pb-20 sm:pb-0">
        {/* Top Fixed Header with Author Box + Navigation Bar */}
        <header className="sticky top-0 z-40 bg-[#FAF8F4] border-b border-[#E5DEC9]">
          <div className="bg-[#F3EFE7] border-b border-[#E5DEC9] py-1.5">
            <div className="max-w-[1440px] mx-auto px-4 sm:px-8 flex justify-end">
              <div className="inline-flex flex-col items-start px-3.5 py-1 bg-white border border-[#D6CEBE] rounded-md text-xs font-semibold text-[#1C1917] leading-snug">
                <span>اعداد : فيصل حبيب الوسوس</span>
                <span>اعداد : ابراهيم باتع الوسوس</span>
              </div>
            </div>
          </div>
          <div className="max-w-[1440px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-3 sm:gap-8">
            {/* Zone 1: Brand Wordmark */}
            <button
              type="button"
              onClick={handleBrandClick}
              className="flex items-center gap-2.5 text-right whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span className="w-8 h-8 rounded-lg bg-[#1B4D3E] text-white flex items-center justify-center shrink-0">
                <TreePine className="w-4 h-4" />
              </span>
              <span className="font-display text-lg sm:text-2xl font-bold text-[#1C1917]">
                ملتقى قبيلة الوساوسة
              </span>
            </button>

            {/* Mobile Quick Action: Clear direct switch between Family Tree & News */}
            <div className="flex sm:hidden items-center gap-2 shrink-0">
              {activeTab === 'tree' ? (
                <button
                  type="button"
                  onClick={() => setActiveTab('news')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-semibold text-white bg-[#1B4D3E] rounded-lg hover:bg-[#143B2F] transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
                >
                  <Newspaper className="w-4 h-4" />
                  <span>الأخبار</span>
                  {newsList.length > 0 && (
                    <span className="px-1.5 py-0.5 text-[10px] font-bold bg-white/20 rounded text-white tabular-nums">
                      {newsList.length}
                    </span>
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveTab('tree')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-semibold text-white bg-[#1B4D3E] rounded-lg hover:bg-[#143B2F] transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
                >
                  <GitBranch className="w-4 h-4" />
                  <span>شجرة العائلة</span>
                </button>
              )}
            </div>

            {/* Zone 2: Primary Public Navigation Links (Tablet & Desktop) */}
            <nav
              aria-label="التنقل الرئيسي"
              className="hidden sm:flex items-center gap-2 overflow-x-auto"
            >
              <button
                type="button"
                onClick={() => setActiveTab('tree')}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'tree'
                    ? 'bg-[#1B4D3E]/10 text-[#1B4D3E] font-semibold'
                    : 'text-[#57534E] hover:text-[#1C1917] hover:bg-[#F3EFE7]'
                }`}
              >
                <GitBranch className="w-4 h-4" />
                <span>شجرة العائلة</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('news')}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'news'
                    ? 'bg-[#1B4D3E]/10 text-[#1B4D3E] font-semibold'
                    : 'text-[#57534E] hover:text-[#1C1917] hover:bg-[#F3EFE7]'
                }`}
              >
                <Newspaper className="w-4 h-4" />
                <span>أخبار العائلة</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('submit')}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'submit'
                    ? 'bg-[#1B4D3E]/10 text-[#1B4D3E] font-semibold'
                    : 'text-[#57534E] hover:text-[#1C1917] hover:bg-[#F3EFE7]'
                }`}
              >
                <Inbox className="w-4 h-4" />
                <span>إرسال طلب</span>
              </button>
            </nav>

            {/* Zone 3: Admin link shown ONLY after secret PIN 3888 is unlocked */}
            {isPinUnlocked ? (
              <button
                type="button"
                onClick={() => setActiveTab('admin')}
                className={`hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'admin'
                    ? 'bg-[#1B4D3E] text-white'
                    : 'bg-white text-[#1C1917] border border-[#E5DEC9] hover:bg-[#F3EFE7]'
                }`}
              >
                <Settings className="w-4 h-4 text-[#9A6B2F]" />
                <span>لوحة التحكم</span>
                {pendingSubmissionsCount > 0 && (
                  <span className="text-xs font-bold tabular-nums text-[#9A6B2F]">
                    ({pendingSubmissionsCount})
                  </span>
                )}
              </button>
            ) : (
              <div className="hidden sm:block w-8 shrink-0" aria-hidden="true" />
            )}
          </div>
        </header>

        {/* Active View */}
        <main className="flex-1">
          {activeTab === 'tree' && (
            <FamilyTreeView
              tree={mergedTree}
              isAdmin={isPinUnlocked}
              newsCount={newsList.length}
              onOpenNews={() => setActiveTab('news')}
              onRequestAddPerson={openSubmitForPerson}
              onAdminEditMember={openAdminEditMember}
              onAdminAddChild={openAdminAddChild}
            />
          )}

          {activeTab === 'news' && (
            <NewsPage
              newsList={newsList}
              loading={newsLoading}
              isAdmin={isPinUnlocked}
              onOpenTree={() => setActiveTab('tree')}
              onOpenSubmitNews={openSubmitForNews}
              onOpenAdminNews={openAdminForNews}
            />
          )}

          {activeTab === 'submit' && (
            <SubmitRequestPage
              tree={mergedTree}
              initialType={submitType}
              initialParent={submitParent}
            />
          )}

          {activeTab === 'admin' && isPinUnlocked && (
            <Suspense
              fallback={
                <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-12 text-center text-sm text-[#78716C]">
                  جاري تحميل لوحة التحكم...
                </div>
              }
            >
              <LazyAdminDashboard
                tree={mergedTree}
                patches={patches}
                newsList={newsList}
                submissions={submissions}
                initialSection={adminSection}
                initialTreeEditMember={adminEditMember}
                initialTreeParentForNewChild={adminAddChildParent}
                onLockAdmin={lockAdmin}
              />
            </Suspense>
          )}
        </main>

        {/* Footer with discreet hidden admin PIN trigger */}
        <footer className="border-t border-[#E5DEC9] bg-[#F3EFE7]/60 py-6 mt-12">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#78716C]">
            <span>
              ملتقى قبيلة الوساوسة · جميع الأسماء والفروع محفوظة من الجد الأول
            </span>
            <div className="flex flex-col sm:flex-row items-center gap-5 sm:gap-12">
              <span>
                إجمالي الأعضاء المسجلين: {mergedTree.members.length.toLocaleString('ar-SA')} فرداً
              </span>
              <button
                type="button"
                aria-label="دخول الإدارة"
                onClick={() => {
                  if (isPinUnlocked) {
                    setActiveTab('admin');
                  } else {
                    setPinError('');
                    setPinInput('');
                    setShowPinModal(true);
                  }
                }}
                className="p-1.5 text-[#A8A29E] hover:text-[#1B4D3E] transition-colors cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </footer>

        {/* Mobile Sticky Bottom Navigation Bar */}
        <nav
          aria-label="تنقل الجوال"
          className="sm:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur border-t border-[#E5DEC9] shadow-[0_-4px_16px_rgba(28,25,23,0.06)]"
        >
          <div className={`grid ${isPinUnlocked ? 'grid-cols-4' : 'grid-cols-3'} max-w-lg mx-auto`}>
            <button
              type="button"
              onClick={() => setActiveTab('tree')}
              className={`flex flex-col items-center justify-center gap-1 py-2.5 min-h-[58px] text-[11px] font-semibold transition-colors cursor-pointer ${
                activeTab === 'tree'
                  ? 'text-[#1B4D3E] bg-[#1B4D3E]/8'
                  : 'text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              <GitBranch className="w-5 h-5" />
              <span>شجرة العائلة</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('news')}
              className={`relative flex flex-col items-center justify-center gap-1 py-2.5 min-h-[58px] text-[11px] font-semibold transition-colors cursor-pointer ${
                activeTab === 'news'
                  ? 'text-[#1B4D3E] bg-[#1B4D3E]/8'
                  : 'text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              <span className="relative inline-flex">
                <Newspaper className="w-5 h-5" />
                {newsList.length > 0 && (
                  <span className="absolute -top-1.5 -left-2.5 px-1 min-w-[16px] h-4 rounded bg-[#9A6B2F] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {newsList.length}
                  </span>
                )}
              </span>
              <span>أخبار العائلة</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('submit')}
              className={`flex flex-col items-center justify-center gap-1 py-2.5 min-h-[58px] text-[11px] font-semibold transition-colors cursor-pointer ${
                activeTab === 'submit'
                  ? 'text-[#1B4D3E] bg-[#1B4D3E]/8'
                  : 'text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              <Inbox className="w-5 h-5" />
              <span>إرسال طلب</span>
            </button>

            {isPinUnlocked && (
              <button
                type="button"
                onClick={() => setActiveTab('admin')}
                className={`relative flex flex-col items-center justify-center gap-1 py-2.5 min-h-[58px] text-[11px] font-semibold transition-colors cursor-pointer ${
                  activeTab === 'admin'
                    ? 'text-[#1B4D3E] bg-[#1B4D3E]/8'
                    : 'text-[#57534E] hover:text-[#1C1917]'
                }`}
              >
                <span className="relative inline-flex">
                  <Settings className="w-5 h-5 text-[#9A6B2F]" />
                  {pendingSubmissionsCount > 0 && (
                    <span className="absolute -top-1.5 -left-2.5 px-1 min-w-[16px] h-4 rounded bg-[#1B4D3E] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                      {pendingSubmissionsCount}
                    </span>
                  )}
                </span>
                <span>الإدارة</span>
              </button>
            )}
          </div>
        </nav>

        {/* Secret Admin PIN Modal (Code: 3888) */}
        {showPinModal && (
          <div
            className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
            onClick={() => setShowPinModal(false)}
          >
            <div
              className="bg-white border border-[#E5DEC9] rounded-xl w-full max-w-sm p-6 space-y-5"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-[#1B4D3E]">
                  <KeyRound className="w-5 h-5" />
                  <h2 className="font-display text-xl font-bold text-[#1C1917]">
                    الدخول السري للإدارة
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPinModal(false)}
                  aria-label="إغلاق"
                  className="p-1 rounded-lg text-[#78716C] hover:bg-[#F3EFE7] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handlePinSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#57534E]">
                    أدخل الرمز السري للوصول إلى لوحة التحكم
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    autoFocus
                    maxLength={8}
                    dir="ltr"
                    value={pinInput}
                    onChange={(e) => {
                      setPinInput(e.target.value);
                      if (pinError) setPinError('');
                    }}
                    placeholder="••••"
                    className="w-full px-4 py-3 text-center text-lg tracking-[0.4em] bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg focus:outline-none focus:border-[#1B4D3E]"
                  />
                </div>

                {pinError && (
                  <p className="text-xs text-red-700 text-center">{pinError}</p>
                )}

                <button
                  type="submit"
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#1B4D3E] rounded-lg hover:bg-[#143B2F] transition-colors cursor-pointer"
                >
                  دخول
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    </ErrorBoundary>
  );
}
