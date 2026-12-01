import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'حدث خطأ غير متوقع' };
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="min-h-[60vh] flex items-center justify-center p-6"
        >
          <div className="max-w-lg w-full bg-white border border-[#E5DEC9] rounded-xl p-8 text-center space-y-4">
            <h2 className="font-display text-2xl font-bold text-[#1C1917]">
              تعذر إتمام العملية
            </h2>
            <p className="text-sm text-[#57534E] leading-relaxed">
              حدث خلل أثناء تحميل البيانات أو التحقق من الصلاحيات. يمكنك تحديث الصفحة أو العودة للرئيسية.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 bg-[#1B4D3E] text-white text-sm font-medium rounded-lg hover:bg-[#153D31] transition-colors cursor-pointer"
            >
              إعادة تحميل الصفحة
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
