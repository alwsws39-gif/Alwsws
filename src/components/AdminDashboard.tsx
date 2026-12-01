import React, { useEffect, useMemo, useState } from 'react';
import { signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  deleteDoc,
  deleteField,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  Check,
  Edit3,
  GitBranch,
  ImagePlus,
  Inbox,
  Lock,
  LogIn,
  LogOut,
  Newspaper,
  Pin,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type { MergedTreeState } from '../data/treeStore';
import {
  ADMIN_EMAIL,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import type {
  FamilyNews,
  NewsCategory,
  Submission,
  TreeMember,
  TreePatch,
} from '../types';
import {
  compressImageToDataUrl,
  DEFAULT_NEWS_IMAGES,
  formatEventDateArabic,
  formatLineageString,
  formatTimestampArabic,
  NEWS_CATEGORY_LABELS,
  normalizeArabic,
} from '../utils/arabic';

export type AdminSection = 'submissions' | 'news' | 'tree';

interface AdminDashboardProps {
  user: User | null;
  isAdmin: boolean;
  tree: MergedTreeState;
  patches: TreePatch[];
  newsList: FamilyNews[];
  submissions: Submission[];
  initialSection?: AdminSection;
  initialTreeEditMember?: TreeMember | null;
  initialTreeParentForNewChild?: TreeMember | null;
  onLockAdmin?: () => void;
}

const PRESET_IMAGES: Array<{ label: string; url: string }> = [
  { label: 'مجلس الضيافة التراثي', url: DEFAULT_NEWS_IMAGES.event },
  { label: 'قاعة أفراح وزواج', url: DEFAULT_NEWS_IMAGES.wedding },
  { label: 'بشارة مولود جديد', url: DEFAULT_NEWS_IMAGES.birth },
];

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  user,
  isAdmin,
  tree,
  patches,
  newsList,
  submissions,
  initialSection = 'submissions',
  initialTreeEditMember = null,
  initialTreeParentForNewChild = null,
  onLockAdmin,
}) => {
  const [section, setSection] = useState<AdminSection>(initialSection);
  const [authBusy, setAuthBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Submissions filter + note
  const [subFilter, setSubFilter] = useState<'pending' | 'all'>('pending');
  const [adminNotes, setAdminNotes] = useState<Record<string, string>>({});
  const [moderatingId, setModeratingId] = useState<string | null>(null);

  // News form state
  const [editingNewsId, setEditingNewsId] = useState<string | null>(null);
  const [newsTitle, setNewsTitle] = useState('');
  const [newsCategory, setNewsCategory] = useState<NewsCategory>('event');
  const [newsDate, setNewsDate] = useState('');
  const [newsTime, setNewsTime] = useState('');
  const [newsLocation, setNewsLocation] = useState('');
  const [newsImageUrl, setNewsImageUrl] = useState('');
  const [newsContent, setNewsContent] = useState('');
  const [newsPinned, setNewsPinned] = useState(false);
  const [savingNews, setSavingNews] = useState(false);
  const [uploadingNewsImg, setUploadingNewsImg] = useState(false);

  // Tree management state
  const [treeSearch, setTreeSearch] = useState('');
  const [memberMode, setMemberMode] = useState<'create' | 'edit'>('create');
  const [editingMemberId, setEditingMemberId] = useState<string>('');
  const [memberName, setMemberName] = useState('');
  const [memberParent, setMemberParent] = useState<TreeMember | null>(null);
  const [parentQuery, setParentQuery] = useState('');
  const [memberBranchTitle, setMemberBranchTitle] = useState('');
  const [memberBirthYear, setMemberBirthYear] = useState('');
  const [memberBio, setMemberBio] = useState('');
  const [savingMember, setSavingMember] = useState(false);

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  useEffect(() => {
    if (initialTreeEditMember) {
      setSection('tree');
      startEditMember(initialTreeEditMember);
    }
  }, [initialTreeEditMember]);

  useEffect(() => {
    if (initialTreeParentForNewChild) {
      setSection('tree');
      setMemberMode('create');
      setEditingMemberId('');
      setMemberName('');
      setMemberParent(initialTreeParentForNewChild);
      setMemberBranchTitle('');
      setMemberBirthYear('');
      setMemberBio('');
    }
  }, [initialTreeParentForNewChild]);

  const notify = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
  };

  const handleLogin = async () => {
    setAuthBusy(true);
    setFeedback(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'تعذر تسجيل الدخول.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
  };

  const pendingCount = useMemo(
    () => submissions.filter((s) => s.status === 'pending').length,
    [submissions]
  );

  const visibleSubmissions = useMemo(() => {
    const list =
      subFilter === 'pending'
        ? submissions.filter((s) => s.status === 'pending')
        : submissions;
    return [...list].sort((a, b) => getMs(b.createdAt) - getMs(a.createdAt));
  }, [submissions, subFilter]);

  const sortedNews = useMemo(
    () =>
      [...newsList].sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        return getMs(b.createdAt) - getMs(a.createdAt);
      }),
    [newsList]
  );

  const filteredTreeMembers = useMemo(() => {
    const q = normalizeArabic(treeSearch);
    if (!q) {
      return tree.members.slice(0, 25);
    }
    const tokens = q.split(' ').filter(Boolean);
    const out: TreeMember[] = [];
    for (let i = 0; i < tree.searchIndex.length; i++) {
      const entry = tree.searchIndex[i];
      if (tokens.every((t) => entry.normLineage.includes(t))) {
        out.push(entry.member);
      }
      if (out.length >= 40) break;
    }
    return out;
  }, [treeSearch, tree.members, tree.searchIndex]);

  const parentSearchMatches = useMemo(() => {
    const q = normalizeArabic(parentQuery);
    if (!q) return [];
    const tokens = q.split(' ').filter(Boolean);
    const out: TreeMember[] = [];
    for (let i = 0; i < tree.searchIndex.length; i++) {
      const entry = tree.searchIndex[i];
      if (memberMode === 'edit' && entry.member.id === editingMemberId) continue;
      if (tokens.every((t) => entry.normLineage.includes(t))) {
        out.push(entry.member);
      }
      if (out.length >= 20) break;
    }
    return out;
  }, [parentQuery, tree.searchIndex, memberMode, editingMemberId]);

  const patchMap = useMemo(() => {
    const map = new Map<string, TreePatch>();
    for (const p of patches) map.set(p.memberId, p);
    return map;
  }, [patches]);

  /* ---------------- Auth Guard UI ---------------- */
  if (!user) {
    return (
      <section className="max-w-xl mx-auto px-4 sm:px-8 py-16">
        <div className="bg-white border border-[#E5DEC9] rounded-xl p-8 text-center space-y-5">
          <div className="w-12 h-12 rounded-xl bg-[#1B4D3E]/10 text-[#1B4D3E] flex items-center justify-center mx-auto">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h1 className="font-display text-3xl font-bold text-[#1C1917]">
              لوحة تحكم الإدارة
            </h1>
            <p className="text-sm text-[#57534E] leading-relaxed">
              تسجيل الدخول مخصص لمدير الموقع فقط لإدارة الشجرة، نشر الأخبار والمواعيد، وقبول أو رفض الطلبات الواردة من أفراد العائلة.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={handleLogin}
              disabled={authBusy}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#1B4D3E] rounded-lg hover:bg-[#143B2F] disabled:opacity-60 transition-colors cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>{authBusy ? 'جاري التحقق...' : 'تسجيل الدخول بحساب Google'}</span>
            </button>
            {onLockAdmin && (
              <button
                type="button"
                onClick={onLockAdmin}
                className="inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium text-[#57534E] bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg hover:bg-[#F3EFE7] cursor-pointer"
              >
                <Lock className="w-4 h-4" />
                <span>قفل وإخفاء</span>
              </button>
            )}
          </div>
          {feedback && (
            <p className="text-xs text-red-700">{feedback.text}</p>
          )}
        </div>
      </section>
    );
  }

  if (!isAdmin) {
    return (
      <section className="max-w-xl mx-auto px-4 sm:px-8 py-16">
        <div className="bg-white border border-[#E5DEC9] rounded-xl p-8 text-center space-y-5">
          <div className="w-12 h-12 rounded-xl bg-red-50 text-red-700 flex items-center justify-center mx-auto">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h1 className="font-display text-2xl font-bold text-[#1C1917]">
              هذا الحساب غير مصرح له بالإدارة
            </h1>
            <p className="text-sm text-[#57534E]">
              تم تسجيل الدخول بالبريد ({user.email})، بينما التحكم الكامل مقصور على حساب الإدارة ({ADMIN_EMAIL}).
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-[#1C1917] bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg hover:bg-[#F3EFE7] cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>تسجيل الخروج</span>
            </button>
            {onLockAdmin && (
              <button
                type="button"
                onClick={onLockAdmin}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-[#57534E] bg-white border border-[#E5DEC9] rounded-lg hover:bg-[#F3EFE7] cursor-pointer"
              >
                <Lock className="w-4 h-4" />
                <span>قفل وإخفاء</span>
              </button>
            )}
          </div>
        </div>
      </section>
    );
  }

  /* ---------------- Moderation Handlers ---------------- */
  const handleApproveSubmission = async (sub: Submission) => {
    setModeratingId(sub.id);
    setFeedback(null);
    try {
      if (sub.requestType === 'person') {
        const cleanName = (sub.personName || '').trim();
        if (!cleanName) {
          notify('err', 'الطلب لا يحتوي على اسم شخص صالح.');
          setModeratingId(null);
          return;
        }
        const targetParentId = sub.parentId && tree.memberMap.has(sub.parentId)
          ? sub.parentId
          : 'eid';
        const newMemberId = `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const patchPayload: Record<string, unknown> = {
          memberId: newMemberId,
          action: 'upsert',
          name: cleanName.slice(0, 100),
          parentId: targetParentId,
          updatedBy: user.uid,
          updatedAt: serverTimestamp(),
        };
        if (sub.details.trim()) {
          patchPayload.bio = sub.details.trim().slice(0, 1000);
        }

        await setDoc(doc(db, 'treePatches', newMemberId), patchPayload).catch((err) =>
          handleFirestoreError(err, OperationType.CREATE, `treePatches/${newMemberId}`)
        );
      } else {
        const title = (sub.newsTitle || '').trim();
        if (title.length < 2) {
          notify('err', 'الطلب لا يحتوي على عنوان خبر صالح.');
          setModeratingId(null);
          return;
        }
        const newsId = `news_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const newsPayload: Record<string, unknown> = {
          title: title.slice(0, 180),
          category: sub.newsCategory || 'general',
          content: sub.details.trim().slice(0, 5000),
          isPinned: false,
          authorUid: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (sub.eventDate) newsPayload.eventDate = sub.eventDate.slice(0, 40);
        if (sub.eventTime) newsPayload.eventTime = sub.eventTime.slice(0, 40);
        if (sub.location) newsPayload.location = sub.location.slice(0, 200);
        if (sub.imageUrl) newsPayload.imageUrl = sub.imageUrl;

        await setDoc(doc(db, 'news', newsId), newsPayload).catch((err) =>
          handleFirestoreError(err, OperationType.CREATE, `news/${newsId}`)
        );
      }

      const modPayload: Record<string, unknown> = {
        status: 'approved',
        reviewedBy: user.uid,
        reviewedAt: serverTimestamp(),
      };
      const note = (adminNotes[sub.id] || '').trim();
      if (note) modPayload.adminNote = note.slice(0, 500);

      await updateDoc(doc(db, 'submissions', sub.id), modPayload).catch((err) =>
        handleFirestoreError(err, OperationType.UPDATE, `submissions/${sub.id}`)
      );

      notify(
        'ok',
        sub.requestType === 'person'
          ? `تم قبول الطلب وإضافة «${sub.personName}» مباشرة إلى الشجرة.`
          : `تم قبول الطلب ونشر الخبر «${sub.newsTitle}» في صفحة الأخبار.`
      );
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'حدث خطأ أثناء اعتماد الطلب.');
    } finally {
      setModeratingId(null);
    }
  };

  const handleRejectSubmission = async (sub: Submission) => {
    setModeratingId(sub.id);
    setFeedback(null);
    try {
      const modPayload: Record<string, unknown> = {
        status: 'rejected',
        reviewedBy: user.uid,
        reviewedAt: serverTimestamp(),
      };
      const note = (adminNotes[sub.id] || '').trim();
      if (note) modPayload.adminNote = note.slice(0, 500);

      await updateDoc(doc(db, 'submissions', sub.id), modPayload).catch((err) =>
        handleFirestoreError(err, OperationType.UPDATE, `submissions/${sub.id}`)
      );
      notify('ok', 'تم رفض الطلب وتحديث حالته.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'تعذر رفض الطلب.');
    } finally {
      setModeratingId(null);
    }
  };

  const handleDeleteSubmission = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'submissions', id)).catch((err) =>
        handleFirestoreError(err, OperationType.DELETE, `submissions/${id}`)
      );
      notify('ok', 'تم حذف سجل الطلب.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'تعذر حذف الطلب.');
    }
  };

  /* ---------------- News Handlers ---------------- */
  const resetNewsForm = () => {
    setEditingNewsId(null);
    setNewsTitle('');
    setNewsCategory('event');
    setNewsDate('');
    setNewsTime('');
    setNewsLocation('');
    setNewsImageUrl('');
    setNewsContent('');
    setNewsPinned(false);
  };

  const startEditNews = (item: FamilyNews) => {
    setEditingNewsId(item.id);
    setNewsTitle(item.title);
    setNewsCategory(item.category);
    setNewsDate(item.eventDate || '');
    setNewsTime(item.eventTime || '');
    setNewsLocation(item.location || '');
    setNewsImageUrl(item.imageUrl || '');
    setNewsContent(item.content);
    setNewsPinned(item.isPinned);
  };

  const handleNewsFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingNewsImg(true);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setNewsImageUrl(dataUrl);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'تعذر معالجة الصورة.');
    } finally {
      setUploadingNewsImg(false);
    }
  };

  const handleSaveNews = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newsTitle.trim().length < 2 || newsContent.trim().length < 2) {
      notify('err', 'يرجى إدخال عنوان ومحتوى الخبر.');
      return;
    }

    setSavingNews(true);
    setFeedback(null);
    try {
      if (editingNewsId) {
        const updatePayload: Record<string, unknown> = {
          title: newsTitle.trim().slice(0, 180),
          category: newsCategory,
          content: newsContent.trim().slice(0, 5000),
          isPinned: newsPinned,
          eventDate: newsDate.trim() ? newsDate.trim().slice(0, 40) : deleteField(),
          eventTime: newsTime.trim() ? newsTime.trim().slice(0, 40) : deleteField(),
          location: newsLocation.trim() ? newsLocation.trim().slice(0, 200) : deleteField(),
          imageUrl: newsImageUrl.trim() ? newsImageUrl.trim() : deleteField(),
          updatedAt: serverTimestamp(),
        };
        await updateDoc(doc(db, 'news', editingNewsId), updatePayload).catch((err) =>
          handleFirestoreError(err, OperationType.UPDATE, `news/${editingNewsId}`)
        );
        notify('ok', 'تم تحديث الخبر بنجاح.');
      } else {
        const newsId = `news_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const createPayload: Record<string, unknown> = {
          title: newsTitle.trim().slice(0, 180),
          category: newsCategory,
          content: newsContent.trim().slice(0, 5000),
          isPinned: newsPinned,
          authorUid: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (newsDate.trim()) createPayload.eventDate = newsDate.trim().slice(0, 40);
        if (newsTime.trim()) createPayload.eventTime = newsTime.trim().slice(0, 40);
        if (newsLocation.trim()) createPayload.location = newsLocation.trim().slice(0, 200);
        if (newsImageUrl.trim()) createPayload.imageUrl = newsImageUrl.trim();

        await setDoc(doc(db, 'news', newsId), createPayload).catch((err) =>
          handleFirestoreError(err, OperationType.CREATE, `news/${newsId}`)
        );
        notify('ok', 'تم نشر الخبر في صفحة أخبار العائلة.');
      }
      resetNewsForm();
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'تعذر حفظ الخبر.');
    } finally {
      setSavingNews(false);
    }
  };

  const handleDeleteNews = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'news', id)).catch((err) =>
        handleFirestoreError(err, OperationType.DELETE, `news/${id}`)
      );
      if (editingNewsId === id) resetNewsForm();
      notify('ok', 'تم حذف الخبر.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'تعذر حذف الخبر.');
    }
  };

  /* ---------------- Tree Member Handlers ---------------- */
  function startEditMember(member: TreeMember) {
    setMemberMode('edit');
    setEditingMemberId(member.id);
    setMemberName(member.name);
    setMemberParent(member.parentId ? tree.memberMap.get(member.parentId) || null : null);
    setParentQuery('');
    setMemberBranchTitle(member.branchTitle || '');
    setMemberBirthYear(member.birthYear || '');
    setMemberBio(member.bio || '');
  }

  const resetMemberForm = () => {
    setMemberMode('create');
    setEditingMemberId('');
    setMemberName('');
    setMemberParent(null);
    setParentQuery('');
    setMemberBranchTitle('');
    setMemberBirthYear('');
    setMemberBio('');
  };

  const handleSaveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = memberName.trim();
    if (!cleanName) {
      notify('err', 'يرجى كتابة اسم الفرد.');
      return;
    }
    if (memberMode === 'create' && !memberParent) {
      notify('err', 'يرجى اختيار الأب في الشجرة أولاً.');
      return;
    }

    setSavingMember(true);
    setFeedback(null);
    try {
      const targetId =
        memberMode === 'edit' && editingMemberId
          ? editingMemberId
          : `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

      const existingNode = tree.memberMap.get(targetId);
      const targetParentId = memberParent
        ? memberParent.id
        : memberMode === 'edit' && existingNode
          ? existingNode.parentId
          : 'eid';

      const payload: Record<string, unknown> = {
        memberId: targetId,
        action: 'upsert',
        name: cleanName.slice(0, 100),
        parentId: targetParentId,
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      };

      if (memberBranchTitle.trim()) payload.branchTitle = memberBranchTitle.trim().slice(0, 120);
      if (memberBirthYear.trim()) payload.birthYear = memberBirthYear.trim().slice(0, 30);
      if (memberBio.trim()) payload.bio = memberBio.trim().slice(0, 1000);

      await setDoc(doc(db, 'treePatches', targetId), payload).catch((err) =>
        handleFirestoreError(err, OperationType.WRITE, `treePatches/${targetId}`)
      );

      notify(
        'ok',
        memberMode === 'edit'
          ? `تم حفظ تعديلات «${cleanName}» في الشجرة.`
          : `تمت إضافة «${cleanName}» إلى الشجرة بنجاح.`
      );
      resetMemberForm();
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'تعذر حفظ بيانات الفرد.');
    } finally {
      setSavingMember(false);
    }
  };

  const handleHideOrDeleteMember = async (member: TreeMember) => {
    if (member.id === 'harbi' || member.id === 'rashed_alfridi' || member.id === 'eid') {
      notify('err', 'لا يمكن حذف الجذور الرئيسية للشجرة.');
      return;
    }
    try {
      const payload: Record<string, unknown> = {
        memberId: member.id,
        action: 'delete',
        name: member.name.slice(0, 100),
        parentId: member.parentId || '',
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'treePatches', member.id), payload).catch((err) =>
        handleFirestoreError(err, OperationType.WRITE, `treePatches/${member.id}`)
      );
      notify('ok', `تم إخفاء/حذف «${member.name}» من الشجرة.`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'تعذر حذف الفرد.');
    }
  };

  const handleRevertPatch = async (memberId: string) => {
    try {
      await deleteDoc(doc(db, 'treePatches', memberId)).catch((err) =>
        handleFirestoreError(err, OperationType.DELETE, `treePatches/${memberId}`)
      );
      notify('ok', 'تم استرجاع البيانات الأصلية من اللوحة.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'تعذر التراجع عن التعديل.');
    }
  };

  return (
    <section className="max-w-[1440px] mx-auto px-4 sm:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#E5DEC9]">
        <div>
          <p className="text-xs font-medium text-[#9A6B2F]">
            إدارة العائلة · {user.email}
          </p>
          <h1 className="font-display text-3xl font-bold text-[#1C1917]">
            لوحة تحكم الشجرة والأخبار والطلبات
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {onLockAdmin && (
            <button
              type="button"
              onClick={onLockAdmin}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#1C1917] bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg hover:bg-[#F3EFE7] cursor-pointer"
            >
              <Lock className="w-4 h-4 text-[#9A6B2F]" />
              <span>قفل وإخفاء اللوحة</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#1C1917] bg-white border border-[#E5DEC9] rounded-lg hover:bg-[#F3EFE7] cursor-pointer"
          >
            <LogOut className="w-4 h-4 text-[#78716C]" />
            <span>تسجيل الخروج</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-lg border text-sm flex items-center justify-between gap-3 ${
            feedback.type === 'ok'
              ? 'bg-[#1B4D3E]/8 border-[#1B4D3E]/30 text-[#1B4D3E]'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-current opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Section Switcher */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#E5DEC9] pb-4">
        <button
          type="button"
          onClick={() => setSection('submissions')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
            section === 'submissions'
              ? 'bg-[#1B4D3E] text-white'
              : 'bg-white text-[#44403C] border border-[#E5DEC9] hover:bg-[#F3EFE7]'
          }`}
        >
          <Inbox className="w-4 h-4" />
          <span>الطلبات الواردة ({pendingCount})</span>
        </button>

        <button
          type="button"
          onClick={() => setSection('news')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
            section === 'news'
              ? 'bg-[#1B4D3E] text-white'
              : 'bg-white text-[#44403C] border border-[#E5DEC9] hover:bg-[#F3EFE7]'
          }`}
        >
          <Newspaper className="w-4 h-4" />
          <span>إدارة الأخبار والمواعيد ({newsList.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSection('tree')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
            section === 'tree'
              ? 'bg-[#1B4D3E] text-white'
              : 'bg-white text-[#44403C] border border-[#E5DEC9] hover:bg-[#F3EFE7]'
          }`}
        >
          <GitBranch className="w-4 h-4" />
          <span>تعديل وإدارة الشجرة ({tree.members.length.toLocaleString('ar-SA')})</span>
        </button>
      </div>

      {/* ================= TAB 1: SUBMISSIONS ================= */}
      {section === 'submissions' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <h2 className="font-display text-2xl font-bold text-[#1C1917]">
              طلبات أفراد العائلة
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSubFilter('pending')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
                  subFilter === 'pending'
                    ? 'bg-[#1B4D3E] text-white'
                    : 'bg-white border border-[#E5DEC9] text-[#57534E]'
                }`}
              >
                قيد المراجعة ({pendingCount})
              </button>
              <button
                type="button"
                onClick={() => setSubFilter('all')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
                  subFilter === 'all'
                    ? 'bg-[#1B4D3E] text-white'
                    : 'bg-white border border-[#E5DEC9] text-[#57534E]'
                }`}
              >
                جميع الطلبات ({submissions.length})
              </button>
            </div>
          </div>

          {visibleSubmissions.length === 0 ? (
            <div className="bg-white border border-[#E5DEC9] rounded-xl p-10 text-center text-sm text-[#78716C]">
              لا توجد طلبات في هذه القائمة حالياً.
            </div>
          ) : (
            <div className="space-y-4">
              {visibleSubmissions.map((sub) => {
                const isBusy = moderatingId === sub.id;
                return (
                  <div
                    key={sub.id}
                    className="bg-white border border-[#E5DEC9] rounded-xl p-5 sm:p-6 space-y-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 text-xs font-semibold">
                          <span className="text-[#9A6B2F]">
                            {sub.requestType === 'person' ? 'طلب إضافة فرد للشجرة' : 'طلب نشر خبر'}
                          </span>
                          <span className="text-[#D6CEBE]">·</span>
                          <span
                            className={
                              sub.status === 'approved'
                                ? 'text-[#1B4D3E]'
                                : sub.status === 'rejected'
                                  ? 'text-red-700'
                                  : 'text-[#57534E]'
                            }
                          >
                            {sub.status === 'pending'
                              ? 'بانتظار القرار'
                              : sub.status === 'approved'
                                ? 'مقبول ومنشور'
                                : 'مرفوض'}
                          </span>
                        </div>
                        <h3 className="font-display text-xl font-bold text-[#1C1917]">
                          {sub.requestType === 'person' ? sub.personName : sub.newsTitle}
                        </h3>
                        <p className="text-xs text-[#78716C]">
                          مقدم الطلب: {sub.submitterName}
                          {sub.submitterContact ? ` · ${sub.submitterContact}` : ''}
                          {formatTimestampArabic(sub.createdAt)
                            ? ` · ${formatTimestampArabic(sub.createdAt)}`
                            : ''}
                        </p>
                      </div>

                      {sub.status !== 'pending' && (
                        <button
                          type="button"
                          onClick={() => handleDeleteSubmission(sub.id)}
                          className="text-xs text-red-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>حذف السجل</span>
                        </button>
                      )}
                    </div>

                    {sub.requestType === 'person' && sub.parentName && (
                      <div className="text-xs sm:text-sm text-[#44403C] bg-[#FAF8F4] px-3.5 py-2 rounded-lg">
                        الأب المحدد: <span className="font-semibold">{sub.parentName}</span>
                      </div>
                    )}

                    {sub.requestType === 'news' && (sub.eventDate || sub.location || sub.newsCategory) && (
                      <div className="text-xs text-[#44403C] bg-[#FAF8F4] px-3.5 py-2 rounded-lg flex flex-wrap gap-4">
                        {sub.newsCategory && (
                          <span>التصنيف: {NEWS_CATEGORY_LABELS[sub.newsCategory]}</span>
                        )}
                        {(sub.eventDate || sub.eventTime) && (
                          <span>الموعد: {formatEventDateArabic(sub.eventDate, sub.eventTime)}</span>
                        )}
                        {sub.location && <span>المكان: {sub.location}</span>}
                      </div>
                    )}

                    <p className="text-sm text-[#44403C] leading-relaxed whitespace-pre-line">
                      {sub.details}
                    </p>

                    {sub.imageUrl && (
                      <img
                        src={sub.imageUrl}
                        alt="مرفق الطلب"
                        referrerPolicy="no-referrer"
                        className="h-40 w-auto rounded-lg object-cover border border-[#E5DEC9]"
                      />
                    )}

                    {sub.status === 'pending' && (
                      <div className="pt-3 border-t border-[#F3EFE7] flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
                        <input
                          type="text"
                          value={adminNotes[sub.id] || ''}
                          onChange={(e) =>
                            setAdminNotes((prev) => ({ ...prev, [sub.id]: e.target.value }))
                          }
                          placeholder="ملاحظة إدارية اختيارية..."
                          className="flex-1 px-3 py-2 text-xs bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg focus:outline-none focus:border-[#1B4D3E]"
                        />
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleApproveSubmission(sub)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1B4D3E] rounded-lg hover:bg-[#143B2F] disabled:opacity-50 cursor-pointer"
                          >
                            <Check className="w-4 h-4" />
                            <span>
                              {sub.requestType === 'person'
                                ? 'قبول وإضافة للشجرة'
                                : 'قبول ونشر الخبر'}
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleRejectSubmission(sub)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 disabled:opacity-50 cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                            <span>رفض</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================= TAB 2: NEWS & EVENTS MANAGER ================= */}
      {section === 'news' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Create / Edit News Form */}
          <form
            onSubmit={handleSaveNews}
            className="lg:col-span-5 bg-white border border-[#E5DEC9] rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#F3EFE7]">
              <h2 className="font-display text-2xl font-bold text-[#1C1917]">
                {editingNewsId ? 'تعديل خبر منشور' : 'إضافة خبر أو مناسبة جديدة'}
              </h2>
              {editingNewsId && (
                <button
                  type="button"
                  onClick={resetNewsForm}
                  className="text-xs text-[#78716C] hover:text-[#1C1917] cursor-pointer"
                >
                  إلغاء التعديل
                </button>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#1C1917]">عنوان الخبر *</label>
              <input
                type="text"
                required
                value={newsTitle}
                onChange={(e) => setNewsTitle(e.target.value)}
                placeholder="مثال: دعوة حفل زواج / بشارة مولود"
                className="w-full px-3.5 py-2 text-sm bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg focus:outline-none focus:border-[#1B4D3E]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#1C1917]">التصنيف</label>
                <select
                  value={newsCategory}
                  onChange={(e) => setNewsCategory(e.target.value as NewsCategory)}
                  className="w-full px-3 py-2 text-sm bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg focus:outline-none focus:border-[#1B4D3E]"
                >
                  {(Object.keys(NEWS_CATEGORY_LABELS) as NewsCategory[]).map((cat) => (
                    <option key={cat} value={cat}>
                      {NEWS_CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#1C1917]">الموعد (التاريخ)</label>
                <input
                  type="date"
                  value={newsDate}
                  onChange={(e) => setNewsDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg focus:outline-none focus:border-[#1B4D3E]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#1C1917]">الوقت</label>
                <input
                  type="text"
                  value={newsTime}
                  onChange={(e) => setNewsTime(e.target.value)}
                  placeholder="مثال: 8:00 مساءً"
                  className="w-full px-3 py-2 text-sm bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg focus:outline-none focus:border-[#1B4D3E]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#1C1917]">الموقع / القاعة</label>
                <input
                  type="text"
                  value={newsLocation}
                  onChange={(e) => setNewsLocation(e.target.value)}
                  placeholder="مثال: استراحة العائلة"
                  className="w-full px-3 py-2 text-sm bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg focus:outline-none focus:border-[#1B4D3E]"
                />
              </div>
            </div>

            {/* Image Upload & Preset Selection */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-[#1C1917]">صورة الخبر</label>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#1C1917] bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg hover:bg-[#F3EFE7] cursor-pointer">
                  <ImagePlus className="w-4 h-4 text-[#1B4D3E]" />
                  <span>{uploadingNewsImg ? 'جاري التحميل...' : 'رفع صورة من جهازك'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleNewsFileUpload}
                    className="hidden"
                  />
                </label>
                {newsImageUrl && (
                  <button
                    type="button"
                    onClick={() => setNewsImageUrl('')}
                    className="text-xs text-red-700 hover:underline cursor-pointer"
                  >
                    حذف الصورة
                  </button>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 pt-1">
                {PRESET_IMAGES.map((preset) => (
                  <button
                    key={preset.url}
                    type="button"
                    onClick={() => setNewsImageUrl(preset.url)}
                    className={`rounded-lg overflow-hidden border text-right transition-colors cursor-pointer ${
                      newsImageUrl === preset.url
                        ? 'border-[#1B4D3E] ring-1 ring-[#1B4D3E]'
                        : 'border-[#E5DEC9]'
                    }`}
                  >
                    <img
                      src={preset.url}
                      alt={preset.label}
                      className="h-14 w-full object-cover"
                    />
                    <div className="px-1.5 py-1 text-[10px] text-[#44403C] truncate">
                      {preset.label}
                    </div>
                  </button>
                ))}
              </div>

              {newsImageUrl && (
                <img
                  src={newsImageUrl}
                  alt="معاينة"
                  referrerPolicy="no-referrer"
                  className="h-32 w-full rounded-lg object-cover border border-[#E5DEC9]"
                />
              )}
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#1C1917]">تفاصيل الخبر *</label>
              <textarea
                required
                rows={4}
                value={newsContent}
                onChange={(e) => setNewsContent(e.target.value)}
                placeholder="اكتب نص الخبر أو تفاصيل الدعوة كاملة..."
                className="w-full px-3.5 py-2 text-sm bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg focus:outline-none focus:border-[#1B4D3E]"
              />
            </div>

            <label className="flex items-center gap-2 text-xs font-medium text-[#1C1917] cursor-pointer">
              <input
                type="checkbox"
                checked={newsPinned}
                onChange={(e) => setNewsPinned(e.target.checked)}
                className="accent-[#1B4D3E] w-4 h-4"
              />
              <span>تثبيت الخبر في أعلى صفحة الأخبار</span>
            </label>

            <button
              type="submit"
              disabled={savingNews || uploadingNewsImg}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#1B4D3E] rounded-lg hover:bg-[#143B2F] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {savingNews ? 'جاري الحفظ...' : editingNewsId ? 'حفظ التعديلات' : 'نشر الخبر الآن'}
            </button>
          </form>

          {/* Existing Published News List */}
          <div className="lg:col-span-7 space-y-3">
            <h2 className="font-display text-2xl font-bold text-[#1C1917]">
              الأخبار المنشورة ({sortedNews.length})
            </h2>

            {sortedNews.length === 0 ? (
              <div className="bg-white border border-[#E5DEC9] rounded-xl p-8 text-center text-sm text-[#78716C]">
                لم يتم نشر أي أخبار بعد. أضف أول خبر من النموذج المجاور.
              </div>
            ) : (
              sortedNews.map((item) => (
                <div
                  key={item.id}
                  className="bg-white border border-[#E5DEC9] rounded-xl p-4 flex flex-col sm:flex-row gap-4 justify-between"
                >
                  <div className="flex gap-4 min-w-0">
                    <img
                      src={item.imageUrl || DEFAULT_NEWS_IMAGES[item.category]}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      className="w-20 h-20 rounded-lg object-cover bg-[#F3EFE7] shrink-0"
                    />
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-semibold text-[#9A6B2F]">
                          {NEWS_CATEGORY_LABELS[item.category]}
                        </span>
                        {item.isPinned && (
                          <span className="inline-flex items-center gap-1 text-[#1B4D3E] font-medium">
                            <Pin className="w-3 h-3" />
                            مثبت
                          </span>
                        )}
                      </div>
                      <h3 className="font-display text-lg font-bold text-[#1C1917] truncate">
                        {item.title}
                      </h3>
                      {(item.eventDate || item.location) && (
                        <p className="text-xs text-[#57534E] truncate">
                          {formatEventDateArabic(item.eventDate, item.eventTime)}
                          {item.location ? ` · ${item.location}` : ''}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                    <button
                      type="button"
                      onClick={() => startEditNews(item)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#1C1917] bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg hover:bg-[#F3EFE7] cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>تعديل</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteNews(item.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>حذف</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ================= TAB 3: TREE EDITOR ================= */}
      {section === 'tree' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Add / Edit Member Form */}
          <form
            onSubmit={handleSaveMember}
            className="lg:col-span-5 bg-white border border-[#E5DEC9] rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#F3EFE7]">
              <h2 className="font-display text-2xl font-bold text-[#1C1917]">
                {memberMode === 'edit' ? 'تعديل بيانات فرد' : 'إضافة فرد جديد للشجرة'}
              </h2>
              {memberMode === 'edit' && (
                <button
                  type="button"
                  onClick={resetMemberForm}
                  className="text-xs text-[#78716C] hover:text-[#1C1917] cursor-pointer"
                >
                  إضافة فرد جديد بدلاً من ذلك
                </button>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#1C1917]">الاسم *</label>
              <input
                type="text"
                required
                value={memberName}
                onChange={(e) => setMemberName(e.target.value)}
                placeholder="اسم الفرد في الشجرة"
                className="w-full px-3.5 py-2 text-sm bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg focus:outline-none focus:border-[#1B4D3E]"
              />
            </div>

            {/* Parent Picker */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#1C1917]">
                الأب المباشر {memberMode === 'create' ? '*' : ''}
              </label>

              {memberParent && (
                <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#1B4D3E]/8 border border-[#1B4D3E]/30 rounded-lg text-xs">
                  <span className="font-medium text-[#1B4D3E] truncate">
                    {formatLineageString(memberParent.id, tree.memberMap, 6)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setMemberParent(null)}
                    className="text-[#57534E] hover:text-[#1C1917] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <div className="relative">
                <Search className="w-4 h-4 text-[#78716C] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={parentQuery}
                  onChange={(e) => setParentQuery(e.target.value)}
                  placeholder="ابحث لتحديد أو تغيير الأب..."
                  className="w-full pr-9 pl-3 py-2 text-sm bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg focus:outline-none focus:border-[#1B4D3E]"
                />
                {parentQuery.trim().length > 0 && (
                  <div className="mt-1 bg-white border border-[#E5DEC9] rounded-lg max-h-48 overflow-y-auto divide-y divide-[#F3EFE7]">
                    {parentSearchMatches.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setMemberParent(m);
                          setParentQuery('');
                        }}
                        className="w-full text-right px-3 py-2 hover:bg-[#FAF8F4] cursor-pointer"
                      >
                        <div className="text-sm font-medium text-[#1C1917]">{m.name}</div>
                        <div className="text-xs text-[#78716C] truncate">
                          {formatLineageString(m.id, tree.memberMap, 8)}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#1C1917]">لقب / اسم الفرع</label>
                <input
                  type="text"
                  value={memberBranchTitle}
                  onChange={(e) => setMemberBranchTitle(e.target.value)}
                  placeholder="اختياري"
                  className="w-full px-3 py-2 text-sm bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg focus:outline-none focus:border-[#1B4D3E]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#1C1917]">سنة الميلاد</label>
                <input
                  type="text"
                  value={memberBirthYear}
                  onChange={(e) => setMemberBirthYear(e.target.value)}
                  placeholder="مثال: 1445 هـ"
                  className="w-full px-3 py-2 text-sm bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg focus:outline-none focus:border-[#1B4D3E]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#1C1917]">نبذة / ملاحظات</label>
              <textarea
                rows={3}
                value={memberBio}
                onChange={(e) => setMemberBio(e.target.value)}
                placeholder="معلومات إضافية تظهر عند اختيار الاسم في الشجرة"
                className="w-full px-3.5 py-2 text-sm bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg focus:outline-none focus:border-[#1B4D3E]"
              />
            </div>

            <button
              type="submit"
              disabled={savingMember}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-[#1B4D3E] rounded-lg hover:bg-[#143B2F] disabled:opacity-60 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>
                {savingMember
                  ? 'جاري الحفظ...'
                  : memberMode === 'edit'
                    ? 'حفظ التعديلات في الشجرة'
                    : 'إضافة الفرد للشجرة'}
              </span>
            </button>
          </form>

          {/* Search & Manage Existing Tree Members */}
          <div className="lg:col-span-7 bg-white border border-[#E5DEC9] rounded-xl p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="font-display text-2xl font-bold text-[#1C1917]">
                سجل أعضاء الشجرة
              </h2>
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-[#78716C] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={treeSearch}
                  onChange={(e) => setTreeSearch(e.target.value)}
                  placeholder="ابحث بالاسم لتعديله..."
                  className="w-full pr-9 pl-3 py-2 text-sm bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg focus:outline-none focus:border-[#1B4D3E]"
                />
              </div>
            </div>

            <div className="divide-y divide-[#F3EFE7] max-h-[560px] overflow-y-auto">
              {filteredTreeMembers.map((member) => {
                const hasPatch = patchMap.has(member.id);
                const kidsCount = tree.childrenMap.get(member.id)?.length ?? 0;
                return (
                  <div
                    key={member.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-[#1C1917]">{member.name}</span>
                        <span className="text-xs text-[#78716C] tabular-nums">
                          (الجيل {member.generation + 1} · {kidsCount} أبناء)
                        </span>
                        {hasPatch && (
                          <span className="text-[11px] font-medium text-[#9A6B2F]">معدل</span>
                        )}
                      </div>
                      <div className="text-xs text-[#78716C] truncate mt-0.5">
                        {formatLineageString(member.id, tree.memberMap, 8)}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          resetMemberForm();
                          setMemberParent(member);
                        }}
                        className="px-2.5 py-1.5 text-xs font-medium text-[#1B4D3E] bg-[#1B4D3E]/8 rounded-lg hover:bg-[#1B4D3E]/15 cursor-pointer"
                      >
                        + ابن
                      </button>
                      <button
                        type="button"
                        onClick={() => startEditMember(member)}
                        className="px-2.5 py-1.5 text-xs font-medium text-[#1C1917] bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg hover:bg-[#F3EFE7] cursor-pointer"
                      >
                        تعديل
                      </button>
                      {hasPatch && (
                        <button
                          type="button"
                          onClick={() => handleRevertPatch(member.id)}
                          title="استرجاع الأصل"
                          className="p-1.5 text-[#9A6B2F] hover:bg-[#F3EFE7] rounded-lg cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {member.id !== 'harbi' &&
                        member.id !== 'rashed_alfridi' &&
                        member.id !== 'eid' && (
                          <button
                            type="button"
                            onClick={() => handleHideOrDeleteMember(member)}
                            title="حذف من الشجرة"
                            className="p-1.5 text-red-700 hover:bg-red-50 rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

function getMs(ts: unknown): number {
  if (!ts) return 0;
  if (ts instanceof Date) return ts.getTime();
  if (
    typeof ts === 'object' &&
    ts !== null &&
    'toMillis' in ts &&
    typeof (ts as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (ts as { toMillis: () => number }).toMillis();
  }
  return 0;
}
