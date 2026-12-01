import type { NewsCategory, TreeMember } from '../types';

export function normalizeArabic(text: string): string {
  return text
    .trim()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function normalizeDigits(text: string): string {
  return text
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

export function getLineageChain(
  memberId: string,
  memberMap: Map<string, TreeMember>
): TreeMember[] {
  const chain: TreeMember[] = [];
  const visited = new Set<string>();
  let current = memberMap.get(memberId);
  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    chain.push(current);
    current = current.parentId ? memberMap.get(current.parentId) : undefined;
  }
  return chain;
}

export function formatLineageString(
  memberId: string,
  memberMap: Map<string, TreeMember>,
  maxDepth = 5
): string {
  const chain = getLineageChain(memberId, memberMap);
  if (chain.length === 0) return '';
  const slice = chain.slice(0, maxDepth);
  const text = slice.map((m) => m.name).join(' بن ');
  return chain.length > maxDepth ? `${text} ... (${chain[chain.length - 1].name})` : text;
}

export function countDescendants(
  memberId: string,
  childrenMap: Map<string, TreeMember[]>
): number {
  let count = 0;
  const stack = [...(childrenMap.get(memberId) || [])];
  const seen = new Set<string>();
  while (stack.length > 0) {
    const node = stack.pop()!;
    if (seen.has(node.id)) continue;
    seen.add(node.id);
    count += 1;
    const kids = childrenMap.get(node.id);
    if (kids) stack.push(...kids);
  }
  return count;
}

export const NEWS_CATEGORY_LABELS: Record<NewsCategory, string> = {
  birth: 'بشارة مولود',
  wedding: 'دعوة زواج',
  event: 'مناسبة واجتماع',
  general: 'أخبار العائلة',
};

export const DEFAULT_NEWS_IMAGES: Record<NewsCategory, string> = {
  birth: '/src/assets/images/newborn_heritage_gift_1796144672226.jpg',
  wedding: '/src/assets/images/wedding_majlis_hall_1796144658852.jpg',
  event: '/src/assets/images/heritage_palm_courtyard_1796144657790.jpg',
  general: '/src/assets/images/heritage_palm_courtyard_1796144657790.jpg',
};

export function formatTimestampArabic(ts: unknown): string {
  if (!ts) return '';
  let date: Date | null = null;
  if (ts instanceof Date) {
    date = ts;
  } else if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    date = (ts as { toDate: () => Date }).toDate();
  } else if (typeof ts === 'string' || typeof ts === 'number') {
    const parsed = new Date(ts);
    if (!Number.isNaN(parsed.getTime())) date = parsed;
  }
  if (!date) return '';
  return new Intl.DateTimeFormat('ar-SA', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(date);
}

export function formatEventDateArabic(dateStr?: string, timeStr?: string): string {
  if (!dateStr && !timeStr) return '';
  let formattedDate = dateStr || '';
  if (dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const d = new Date(`${dateStr}T00:00:00`);
    if (!Number.isNaN(d.getTime())) {
      formattedDate = new Intl.DateTimeFormat('ar-SA', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }).format(d);
    }
  }
  if (formattedDate && timeStr) {
    return `${formattedDate} · الساعة ${timeStr}`;
  }
  return formattedDate || `الساعة ${timeStr}`;
}

export async function compressImageToDataUrl(
  file: File,
  maxWidth = 1100,
  quality = 0.78
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('ملف الصورة غير صالح'));
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('تعذر معالجة الصورة'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        // If still larger than 340KB, compress more aggressively so it fits Firestore document bounds safely
        if (dataUrl.length > 340000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.56);
        }
        if (dataUrl.length > 380000) {
          reject(new Error('حجم الصورة كبير جداً بعد الضغط، يرجى اختيار صورة أصغر'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
