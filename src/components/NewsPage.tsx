import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Clock,
  GitBranch,
  MapPin,
  Newspaper,
  Pin,
  Send,
  Settings,
  X,
} from 'lucide-react';
import type { FamilyNews } from '../types';
import {
  DEFAULT_NEWS_IMAGES,
  formatEventDateArabic,
  formatTimestampArabic,
  NEWS_CATEGORY_LABELS,
} from '../utils/arabic';

interface NewsPageProps {
  newsList: FamilyNews[];
  loading: boolean;
  isAdmin: boolean;
  onOpenTree?: () => void;
  onOpenSubmitNews: () => void;
  onOpenAdminNews: () => void;
}

export const NewsPage: React.FC<NewsPageProps> = ({
  newsList,
  loading,
  isAdmin,
  onOpenTree,
  onOpenSubmitNews,
  onOpenAdminNews,
}) => {
  const [activeArticle, setActiveArticle] = useState<FamilyNews | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const sortedNews = useMemo(() => {
    return [...newsList].sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      const timeA = getTimestampMillis(a.createdAt);
      const timeB = getTimestampMillis(b.createdAt);
      return timeB - timeA;
    });
  }, [newsList]);

  const markImageFailed = (id: string) => {
    setFailedImages((prev) => ({ ...prev, [id]: true }));
  };

  return (
    <section className="max-w-[1440px] mx-auto px-4 sm:px-8 py-8 space-y-8">
      {/* Editorial Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-[#E5DEC9]">
        <div className="space-y-2 max-w-2xl">
          <p className="text-xs font-medium tracking-wide text-[#9A6B2F]">
            صحيفة ملتقى قبيلة الوساوسة · جميع الأخبار
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#1C1917] leading-snug">
            أخبار ومناسبات ملتقى قبيلة الوساوسة
          </h1>
          <p className="text-sm sm:text-base text-[#57534E] leading-relaxed">
            صفحة موحدة لعرض جميع أخبار القبيلة وبشارات المواليد ودعوات الزواج ومواعيد الاجتماعات المعتمدة من الإدارة.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {onOpenTree && (
            <button
              type="button"
              onClick={onOpenTree}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-xs sm:text-sm font-semibold text-[#1B4D3E] bg-[#F3EFE7] border border-[#9A6B2F]/45 rounded-lg hover:bg-[#EAE3D5] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <GitBranch className="w-4 h-4 text-[#9A6B2F]" />
              <span>الانتقال إلى شجرة العائلة</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenSubmitNews}
            className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-xs sm:text-sm font-medium text-white bg-[#1B4D3E] rounded-lg hover:bg-[#143B2F] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            <span>إرسال خبر أو مناسبة للإدارة</span>
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={onOpenAdminNews}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-xs sm:text-sm font-medium text-[#1C1917] bg-white border border-[#E5DEC9] rounded-lg hover:bg-[#F3EFE7] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Settings className="w-4 h-4 text-[#9A6B2F]" />
              <span>إدارة ونشر الأخبار</span>
            </button>
          )}
        </div>
      </div>

      {/* Single Unified Section Header */}
      <div className="flex items-center justify-between">
        <h2 className="font-display text-2xl font-bold text-[#1C1917]">
          جميع الأخبار ({sortedNews.length.toLocaleString('ar-SA')})
        </h2>
      </div>

      {/* News Content Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="bg-white border border-[#E5DEC9] rounded-xl overflow-hidden animate-pulse"
            >
              <div className="h-52 bg-[#F3EFE7]" />
              <div className="p-6 space-y-3">
                <div className="h-3 w-24 bg-[#E5DEC9] rounded" />
                <div className="h-6 w-3/4 bg-[#E5DEC9] rounded" />
                <div className="h-4 w-full bg-[#F3EFE7] rounded" />
                <div className="h-4 w-2/3 bg-[#F3EFE7] rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : sortedNews.length === 0 ? (
        <div className="bg-white border border-[#E5DEC9] rounded-xl p-10 sm:p-14 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-[#F3EFE7] text-[#9A6B2F] flex items-center justify-center mx-auto">
            <Newspaper className="w-6 h-6" />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h3 className="font-display text-2xl font-bold text-[#1C1917]">
              لا توجد أخبار منشورة حالياً
            </h3>
            <p className="text-sm text-[#57534E] leading-relaxed">
              يتم نشر واعتماد الأخبار وبشارات المواليد ودعوات الزواج حصرياً من قبل إدارة الملتقى، ويمكن لأي فرد إرسال خبر لمراجعته ونشره.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {onOpenTree && (
              <button
                type="button"
                onClick={onOpenTree}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#1B4D3E] bg-[#F3EFE7] border border-[#9A6B2F]/45 rounded-lg hover:bg-[#EAE3D5] transition-colors cursor-pointer"
              >
                <GitBranch className="w-4 h-4 text-[#9A6B2F]" />
                <span>العودة إلى شجرة العائلة</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenSubmitNews}
              className="px-5 py-2.5 text-sm font-medium text-white bg-[#1B4D3E] rounded-lg hover:bg-[#143B2F] transition-colors cursor-pointer"
            >
              إرسال خبر للإدارة
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={onOpenAdminNews}
                className="px-5 py-2.5 text-sm font-medium text-[#1C1917] bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg hover:bg-[#F3EFE7] transition-colors cursor-pointer"
              >
                إضافة خبر جديد الآن
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {sortedNews.map((item) => {
            const imgSrc =
              !failedImages[item.id] && item.imageUrl
                ? item.imageUrl
                : DEFAULT_NEWS_IMAGES[item.category];
            const eventSchedule = formatEventDateArabic(item.eventDate, item.eventTime);
            const publishedDate = formatTimestampArabic(item.createdAt);

            return (
              <article
                key={item.id}
                onClick={() => setActiveArticle(item)}
                className="group bg-white border border-[#E5DEC9] rounded-xl overflow-hidden hover:border-[#9A6B2F] transition-colors flex flex-col cursor-pointer"
              >
                <div className="relative h-52 bg-[#F3EFE7] overflow-hidden">
                  {failedImages[`${item.id}_fallback`] ? (
                    <div className="w-full h-full flex items-center justify-center bg-[#F3EFE7] text-[#9A6B2F]">
                      <Newspaper className="w-10 h-10 opacity-50" />
                    </div>
                  ) : (
                    <img
                      src={imgSrc}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      onError={() => {
                        if (!failedImages[item.id] && item.imageUrl) {
                          markImageFailed(item.id);
                        } else {
                          markImageFailed(`${item.id}_fallback`);
                        }
                      }}
                      className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                    />
                  )}
                </div>

                <div className="p-6 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#9A6B2F]">
                        {NEWS_CATEGORY_LABELS[item.category]}
                      </span>
                      <div className="flex items-center gap-2 text-[#78716C]">
                        {item.isPinned && (
                          <span className="inline-flex items-center gap-1 text-[#1B4D3E] font-medium">
                            <Pin className="w-3.5 h-3.5" />
                            مثبت
                          </span>
                        )}
                        {publishedDate && <span>{publishedDate}</span>}
                      </div>
                    </div>

                    <h3 className="font-display text-2xl font-bold text-[#1C1917] leading-snug group-hover:text-[#1B4D3E] transition-colors">
                      {item.title}
                    </h3>

                    <p className="text-sm text-[#57534E] leading-relaxed line-clamp-3">
                      {item.content}
                    </p>
                  </div>

                  {(eventSchedule || item.location) && (
                    <div className="pt-3 border-t border-[#F3EFE7] space-y-1.5 text-xs text-[#44403C]">
                      {eventSchedule && (
                        <div className="flex items-center gap-2">
                          <Calendar className="w-3.5 h-3.5 text-[#1B4D3E] shrink-0" />
                          <span>{eventSchedule}</span>
                        </div>
                      )}
                      {item.location && (
                        <div className="flex items-center gap-2">
                          <MapPin className="w-3.5 h-3.5 text-[#9A6B2F] shrink-0" />
                          <span className="truncate">{item.location}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Full News Article Modal */}
      {activeArticle && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => setActiveArticle(null)}
        >
          <div
            className="bg-white border border-[#E5DEC9] rounded-xl w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#E5DEC9] bg-[#FAF8F4]">
              <span className="text-xs font-semibold text-[#9A6B2F]">
                {NEWS_CATEGORY_LABELS[activeArticle.category]}
              </span>
              <button
                type="button"
                onClick={() => setActiveArticle(null)}
                aria-label="إغلاق"
                className="p-1.5 rounded-lg hover:bg-[#F3EFE7] text-[#57534E] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto">
              <div className="h-64 sm:h-72 bg-[#F3EFE7]">
                <img
                  src={
                    !failedImages[activeArticle.id] && activeArticle.imageUrl
                      ? activeArticle.imageUrl
                      : DEFAULT_NEWS_IMAGES[activeArticle.category]
                  }
                  alt={activeArticle.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="p-6 sm:p-8 space-y-5">
                <div className="space-y-2">
                  <h2 className="font-display text-3xl font-bold text-[#1C1917] leading-snug">
                    {activeArticle.title}
                  </h2>
                  {formatTimestampArabic(activeArticle.createdAt) && (
                    <p className="text-xs text-[#78716C]">
                      تاريخ النشر: {formatTimestampArabic(activeArticle.createdAt)}
                    </p>
                  )}
                </div>

                {(activeArticle.eventDate || activeArticle.eventTime || activeArticle.location) && (
                  <div className="bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg p-4 space-y-2 text-sm text-[#1C1917]">
                    {activeArticle.eventDate && (
                      <div className="flex items-center gap-2">
                        <Calendar className="w-4 h-4 text-[#1B4D3E] shrink-0" />
                        <span>{formatEventDateArabic(activeArticle.eventDate)}</span>
                      </div>
                    )}
                    {activeArticle.eventTime && (
                      <div className="flex items-center gap-2">
                        <Clock className="w-4 h-4 text-[#1B4D3E] shrink-0" />
                        <span>الساعة {activeArticle.eventTime}</span>
                      </div>
                    )}
                    {activeArticle.location && (
                      <div className="flex items-center gap-2">
                        <MapPin className="w-4 h-4 text-[#9A6B2F] shrink-0" />
                        <span>{activeArticle.location}</span>
                      </div>
                    )}
                  </div>
                )}

                <div className="text-base text-[#44403C] leading-loose whitespace-pre-line">
                  {activeArticle.content}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

function getTimestampMillis(ts: unknown): number {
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
