import React, { useEffect, useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  CheckCircle2,
  ImagePlus,
  Newspaper,
  Search,
  Send,
  UserPlus,
  X,
} from 'lucide-react';
import type { MergedTreeState } from '../data/treeStore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { NewsCategory, SubmissionType, TreeMember } from '../types';
import {
  compressImageToDataUrl,
  formatLineageString,
  NEWS_CATEGORY_LABELS,
  normalizeArabic,
} from '../utils/arabic';

interface SubmitRequestPageProps {
  tree: MergedTreeState;
  initialType?: SubmissionType;
  initialParent?: TreeMember | null;
}

export const SubmitRequestPage: React.FC<SubmitRequestPageProps> = ({
  tree,
  initialType = 'person',
  initialParent = null,
}) => {
  const [requestType, setRequestType] = useState<SubmissionType>(initialType);
  const [submitterName, setSubmitterName] = useState('');
  const [submitterContact, setSubmitterContact] = useState('');

  // Person submission fields
  const [personName, setPersonName] = useState('');
  const [selectedParent, setSelectedParent] = useState<TreeMember | null>(initialParent);
  const [parentSearch, setParentSearch] = useState('');

  // News submission fields
  const [newsTitle, setNewsTitle] = useState('');
  const [newsCategory, setNewsCategory] = useState<NewsCategory>('birth');
  const [eventDate, setEventDate] = useState('');
  const [eventTime, setEventTime] = useState('');
  const [location, setLocation] = useState('');
  const [imageUrl, setImageUrl] = useState('');

  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successId, setSuccessId] = useState('');

  useEffect(() => {
    setRequestType(initialType);
  }, [initialType]);

  useEffect(() => {
    if (initialParent) {
      setSelectedParent(initialParent);
      setParentSearch('');
    }
  }, [initialParent]);

  const parentMatches = useMemo(() => {
    const q = normalizeArabic(parentSearch);
    if (!q) return [];
    const tokens = q.split(' ').filter(Boolean);
    const matches: Array<{ member: TreeMember; lineage: string }> = [];

    for (let i = 0; i < tree.searchIndex.length; i++) {
      const entry = tree.searchIndex[i];
      if (tokens.every((t) => entry.normLineage.includes(t))) {
        matches.push({ member: entry.member, lineage: entry.lineage });
      }
      if (matches.length >= 25) break;
    }
    return matches;
  }, [parentSearch, tree.searchIndex]);

  const handleImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setUploadingImage(true);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setImageUrl(dataUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر معالجة الصورة');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const cleanSubmitter = submitterName.trim();
    const cleanDetails = details.trim();

    if (cleanSubmitter.length < 2) {
      setErrorMsg('يرجى كتابة اسم مقدم الطلب (حرفان على الأقل).');
      return;
    }

    if (requestType === 'person') {
      if (personName.trim().length < 2) {
        setErrorMsg('يرجى كتابة اسم الفرد المراد إضافته للشجرة.');
        return;
      }
    } else {
      if (newsTitle.trim().length < 2) {
        setErrorMsg('يرجى كتابة عنوان الخبر أو المناسبة.');
        return;
      }
    }

    if (cleanDetails.length < 2) {
      setErrorMsg('يرجى كتابة تفاصيل الطلب أو الملاحظات.');
      return;
    }

    setSubmitting(true);
    try {
      const subId = `sub_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const payload: Record<string, unknown> = {
        requestType,
        status: 'pending',
        submitterName: cleanSubmitter.slice(0, 120),
        details: cleanDetails.slice(0, 3000),
        createdAt: serverTimestamp(),
      };

      if (submitterContact.trim()) {
        payload.submitterContact = submitterContact.trim().slice(0, 120);
      }

      if (requestType === 'person') {
        payload.personName = personName.trim().slice(0, 100);
        if (selectedParent) {
          payload.parentId = selectedParent.id;
          payload.parentName = formatLineageString(selectedParent.id, tree.memberMap, 5).slice(0, 120);
        }
      } else {
        payload.newsTitle = newsTitle.trim().slice(0, 180);
        payload.newsCategory = newsCategory;
        if (eventDate.trim()) payload.eventDate = eventDate.trim().slice(0, 40);
        if (eventTime.trim()) payload.eventTime = eventTime.trim().slice(0, 40);
        if (location.trim()) payload.location = location.trim().slice(0, 200);
        if (imageUrl.trim()) payload.imageUrl = imageUrl.trim();
      }

      await setDoc(doc(db, 'submissions', subId), payload).catch((err) =>
        handleFirestoreError(err, OperationType.CREATE, `submissions/${subId}`)
      );

      setSuccessId(subId);
      setPersonName('');
      setNewsTitle('');
      setEventDate('');
      setEventTime('');
      setLocation('');
      setImageUrl('');
      setDetails('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إرسال الطلب، يرجى المحاولة لاحقاً.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="max-w-4xl mx-auto px-4 sm:px-8 py-8 space-y-6">
      <div className="space-y-2 pb-6 border-b border-[#E5DEC9]">
        <p className="text-xs font-medium tracking-wide text-[#9A6B2F]">
          ملتقى قبيلة الوساوسة · بوابة الطلبات
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#1C1917]">
          إرسال طلب إضافة فرد أو نشر خبر
        </h1>
        <p className="text-sm sm:text-base text-[#57534E] leading-relaxed">
          تصل جميع الطلبات مباشرة إلى لوحة تحكم الإدارة للمراجعة والاعتماد قبل إضافتها إلى الشجرة أو صفحة الأخبار.
        </p>
      </div>

      {successId ? (
        <div className="bg-white border border-[#1B4D3E]/40 rounded-xl p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-[#1B4D3E]/10 text-[#1B4D3E] flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <h2 className="font-display text-2xl font-bold text-[#1C1917]">
            تم إرسال طلبك إلى الإدارة بنجاح
          </h2>
          <p className="text-sm text-[#57534E] max-w-md mx-auto leading-relaxed">
            سيظهر طلبك في شاشة تحكم المشرف ليتم مراجعته واعتماده أو الرد عليه.
          </p>
          <button
            type="button"
            onClick={() => setSuccessId('')}
            className="px-6 py-2.5 text-sm font-medium text-white bg-[#1B4D3E] rounded-lg hover:bg-[#143B2F] transition-colors cursor-pointer"
          >
            إرسال طلب آخر
          </button>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-[#E5DEC9] rounded-xl p-6 sm:p-8 space-y-6"
        >
          {/* Request Type Switcher */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setRequestType('person')}
              className={`p-4 rounded-xl border text-right transition-colors flex items-center gap-3 cursor-pointer ${
                requestType === 'person'
                  ? 'border-[#1B4D3E] bg-[#1B4D3E]/6 text-[#1B4D3E]'
                  : 'border-[#E5DEC9] bg-[#FAF8F4] text-[#44403C] hover:border-[#9A6B2F]'
              }`}
            >
              <UserPlus className="w-5 h-5 shrink-0" />
              <div>
                <div className="font-bold text-sm">طلب إضافة فرد للشجرة</div>
                <div className="text-xs text-[#78716C]">إضافة مولود جديد أو تصحيح اسم في الفرع</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setRequestType('news')}
              className={`p-4 rounded-xl border text-right transition-colors flex items-center gap-3 cursor-pointer ${
                requestType === 'news'
                  ? 'border-[#1B4D3E] bg-[#1B4D3E]/6 text-[#1B4D3E]'
                  : 'border-[#E5DEC9] bg-[#FAF8F4] text-[#44403C] hover:border-[#9A6B2F]'
              }`}
            >
              <Newspaper className="w-5 h-5 shrink-0" />
              <div>
                <div className="font-bold text-sm">طلب نشر خبر أو مناسبة</div>
                <div className="text-xs text-[#78716C]">بشارة مولود، دعوة زواج، اجتماع أو نبأ</div>
              </div>
            </button>
          </div>

          {/* Submitter Identity */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#1C1917]">
                اسم مقدم الطلب <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                required
                value={submitterName}
                onChange={(e) => setSubmitterName(e.target.value)}
                placeholder="مثال: خالد بن محمد الوسوس"
                className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg focus:outline-none focus:border-[#1B4D3E]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#1C1917]">
                رقم الجوال للتواصل (اختياري)
              </label>
              <input
                type="text"
                value={submitterContact}
                onChange={(e) => setSubmitterContact(e.target.value)}
                placeholder="05xxxxxxxx"
                className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg focus:outline-none focus:border-[#1B4D3E]"
              />
            </div>
          </div>

          {requestType === 'person' ? (
            <div className="space-y-4 pt-2 border-t border-[#F3EFE7]">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#1C1917]">
                  اسم الفرد المراد إضافته <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={personName}
                  onChange={(e) => setPersonName(e.target.value)}
                  placeholder="الاسم الأول أو الاسم الكامل"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg focus:outline-none focus:border-[#1B4D3E]"
                />
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[#1C1917]">
                  تحديد اسم الأب في الشجرة (ابحث واختر لتحديد الموقع بدقة)
                </label>

                {selectedParent && (
                  <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-[#1B4D3E]/8 border border-[#1B4D3E]/30 rounded-lg">
                    <div className="text-xs sm:text-sm text-[#1C1917] font-medium">
                      الأب المختار:{' '}
                      <span className="text-[#1B4D3E] font-bold">
                        {formatLineageString(selectedParent.id, tree.memberMap, 6)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedParent(null)}
                      className="text-[#57534E] hover:text-[#1C1917] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                <div className="relative">
                  <Search className="w-4 h-4 text-[#78716C] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={parentSearch}
                    onChange={(e) => setParentSearch(e.target.value)}
                    placeholder="ابحث عن اسم الأب (مثال: محمد سالم، فالح، عايض)..."
                    className="w-full pr-10 pl-3.5 py-2.5 text-sm bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg focus:outline-none focus:border-[#1B4D3E]"
                  />

                  {parentSearch.trim().length > 0 && (
                    <div className="mt-1.5 bg-white border border-[#E5DEC9] rounded-lg max-h-56 overflow-y-auto divide-y divide-[#F3EFE7]">
                      {parentMatches.length === 0 ? (
                        <div className="p-3 text-xs text-[#78716C]">
                          لم يتم العثور على اسم مطابق. يمكنك كتابة تسلسل النسب في خانة التفاصيل أدناه.
                        </div>
                      ) : (
                        parentMatches.map(({ member, lineage }) => (
                          <button
                            key={member.id}
                            type="button"
                            onClick={() => {
                              setSelectedParent(member);
                              setParentSearch('');
                            }}
                            className="w-full text-right px-3.5 py-2.5 hover:bg-[#FAF8F4] transition-colors cursor-pointer"
                          >
                            <div className="text-sm font-semibold text-[#1C1917]">{member.name}</div>
                            <div className="text-xs text-[#78716C] truncate">{lineage}</div>
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4 pt-2 border-t border-[#F3EFE7]">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2 space-y-1.5">
                  <label className="block text-xs font-semibold text-[#1C1917]">
                    عنوان الخبر أو المناسبة <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={newsTitle}
                    onChange={(e) => setNewsTitle(e.target.value)}
                    placeholder="مثال: دعوة زواج / بشارة قدوم مولود"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg focus:outline-none focus:border-[#1B4D3E]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-[#1C1917]">تصنيف الخبر</label>
                  <select
                    value={newsCategory}
                    onChange={(e) => setNewsCategory(e.target.value as NewsCategory)}
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg focus:outline-none focus:border-[#1B4D3E]"
                  >
                    {(Object.keys(NEWS_CATEGORY_LABELS) as NewsCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {NEWS_CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-[#1C1917]">تاريخ المناسبة</label>
                  <input
                    type="date"
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg focus:outline-none focus:border-[#1B4D3E]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-[#1C1917]">الوقت</label>
                  <input
                    type="text"
                    value={eventTime}
                    onChange={(e) => setEventTime(e.target.value)}
                    placeholder="مثال: 8:30 مساءً"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg focus:outline-none focus:border-[#1B4D3E]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-[#1C1917]">المكان / القاعة</label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="مثال: قاعة الاحتفالات"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg focus:outline-none focus:border-[#1B4D3E]"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[#1C1917]">
                  إرفاق صورة أو بطاقة دعوة (اختياري)
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#1C1917] bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg hover:bg-[#F3EFE7] cursor-pointer">
                    <ImagePlus className="w-4 h-4 text-[#1B4D3E]" />
                    <span>{uploadingImage ? 'جاري تجهيز الصورة...' : 'رفع صورة من الجهاز'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleImageFile}
                      className="hidden"
                    />
                  </label>
                  {imageUrl && (
                    <button
                      type="button"
                      onClick={() => setImageUrl('')}
                      className="text-xs text-red-700 hover:underline cursor-pointer"
                    >
                      إزالة الصورة
                    </button>
                  )}
                </div>
                {imageUrl && (
                  <img
                    src={imageUrl}
                    alt="معاينة المرفق"
                    className="h-36 w-auto rounded-lg border border-[#E5DEC9] object-cover"
                  />
                )}
              </div>
            </div>
          )}

          {/* Details */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[#1C1917]">
              التفاصيل والملاحظات <span className="text-red-600">*</span>
            </label>
            <textarea
              required
              rows={4}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder={
                requestType === 'person'
                  ? 'اذكر سنة الميلاد أو أي تفاصيل عن النسب أو سبب التعديل...'
                  : 'اكتب نص الخبر أو تفاصيل الدعوة كاملة...'
              }
              className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg focus:outline-none focus:border-[#1B4D3E]"
            />
          </div>

          {errorMsg && (
            <div className="p-3 text-xs sm:text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">
              {errorMsg}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting || uploadingImage}
              className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#1B4D3E] rounded-lg hover:bg-[#143B2F] disabled:opacity-60 transition-colors cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>{submitting ? 'جاري الإرسال...' : 'إرسال الطلب للإدارة'}</span>
            </button>
          </div>
        </form>
      )}
    </section>
  );
};
