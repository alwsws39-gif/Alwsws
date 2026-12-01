import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, onSnapshot } from 'firebase/firestore';
import { GitBranch, Inbox, KeyRound, Lock, Newspaper, Settings, TreePine, X } from 'lucide-react';
import type { AdminSection } from './components/AdminDashboard';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FamilyTreeView } from './components/FamilyTreeView';
import { NewsPage } from './components/NewsPage';
import { SubmitRequestPage } from './components/SubmitRequestPage';
import { buildMergedTree } from './data/treeStore';
import {
  ADMIN_EMAIL,
  auth,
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

const ADMIN_SECRET_PIN = '3885';
const ADMIN_SESSION_KEY = 'alwaswas_admin_pin_unlocked';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('tree');
  const [user, setUser] = useState<User | null>(null);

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

  const isAdmin = Boolean(
    user &&
      user.emailVerified &&
      user.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase()
  );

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

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
    });
    return () => unsub();
  }, []);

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

  // Admin-gated listener for submissions
  useEffect(() => {
    if (!isAdmin) {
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
  }, [isAdmin]);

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
      <div className="min-h-screen flex flex-col bg-[#FAF8F4] text-[#1C1917]">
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
          <div className="max-w-[1440px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-4 sm:gap-8">
            {/* Zone 1: Brand Wordmark */}
            <button
              type="button"
              onClick={handleBrandClick}
              className="flex items-center gap-2.5 text-right whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span className="w-8 h-8 rounded-lg bg-[#1B4D3E] text-white flex items-center justify-center shrink-0">
                <TreePine className="w-4 h-4" />
              </span>
              <span className="font-display text-xl sm:text-2xl font-bold text-[#1C1917]">
                شجرة الوسوس
              </span>
            </button>

            {/* Zone 2: Primary Public Navigation Links */}
            <nav
              aria-label="التنقل الرئيسي"
              className="flex items-center gap-1 sm:gap-2 overflow-x-auto"
            >
              <button
                type="button"
                onClick={() => setActiveTab('tree')}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'tree'
                    ? 'bg-[#1B4D3E]/10 text-[#1B4D3E] font-semibold'
                    : 'text-[#57534E] hover:text-[#1C1917] hover:bg-[#F3EFE7]'
                }`}
              >
                <GitBranch className="w-4 h-4 hidden sm:inline" />
                <span>شجرة العائلة</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('news')}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'news'
                    ? 'bg-[#1B4D3E]/10 text-[#1B4D3E] font-semibold'
                    : 'text-[#57534E] hover:text-[#1C1917] hover:bg-[#F3EFE7]'
                }`}
              >
                <Newspaper className="w-4 h-4 hidden sm:inline" />
                <span>أخبار العائلة</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('submit')}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'submit'
                    ? 'bg-[#1B4D3E]/10 text-[#1B4D3E] font-semibold'
                    : 'text-[#57534E] hover:text-[#1C1917] hover:bg-[#F3EFE7]'
                }`}
              >
                <Inbox className="w-4 h-4 hidden sm:inline" />
                <span>إرسال طلب</span>
              </button>
            </nav>

            {/* Zone 3: Admin link shown ONLY after secret PIN 3885 is unlocked */}
            {isPinUnlocked ? (
              <button
                type="button"
                onClick={() => setActiveTab('admin')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'admin'
                    ? 'bg-[#1B4D3E] text-white'
                    : 'bg-white text-[#1C1917] border border-[#E5DEC9] hover:bg-[#F3EFE7]'
                }`}
              >
                <Settings className="w-4 h-4 text-[#9A6B2F]" />
                <span>لوحة التحكم</span>
                {isAdmin && pendingSubmissionsCount > 0 && (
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
              isAdmin={isAdmin && isPinUnlocked}
              onRequestAddPerson={openSubmitForPerson}
              onAdminEditMember={openAdminEditMember}
              onAdminAddChild={openAdminAddChild}
            />
          )}

          {activeTab === 'news' && (
            <NewsPage
              newsList={newsList}
              loading={newsLoading}
              isAdmin={isAdmin && isPinUnlocked}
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
                user={user}
                isAdmin={isAdmin}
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
              المشجر الرسمي لعائلة الوسوس الفريدي الحربي · جميع الأسماء والفروع محفوظة من الجد الأول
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

        {/* Secret Admin PIN Modal (Code: 3885) */}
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
