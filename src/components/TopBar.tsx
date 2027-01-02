import { Download } from 'lucide-react';

export type AppTab = 'workspace' | 'runtime' | 'architecture' | 'migrate' | 'cli';

interface TopBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onDownloadZip: () => void;
}

const NAV_ITEMS: Array<{ id: AppTab; label: string }> = [
  { id: 'workspace', label: '워크스페이스' },
  { id: 'runtime', label: '실시간 런타임' },
  { id: 'architecture', label: '권한 · 보안 감사' },
  { id: 'migrate', label: 'Tauri 이관' },
  { id: 'cli', label: 'CLI · 테스트' },
];

export function TopBar({ activeTab, onSelectTab, onDownloadZip }: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-12 md:h-14 flex items-center justify-between gap-4 md:gap-8">
        <button
          type="button"
          onClick={() => onSelectTab('workspace')}
          className="text-lg font-bold tracking-tight text-slate-900 hover:text-red-700 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Vein
        </button>

        <nav
          aria-label="주 메뉴"
          className="hidden md:flex items-center gap-6 h-full"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onSelectTab(item.id)}
                className={`h-full inline-flex items-center text-sm font-medium border-b-2 whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'border-red-700 text-slate-900'
                    : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            onClick={onDownloadZip}
            className="inline-flex items-center gap-2 px-3.5 md:px-4 py-1.5 md:py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700"
          >
            <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>프로젝트 다운로드</span>
          </button>
        </div>
      </div>

      {/* Compact mobile navigation row — keeps total sticky height 88px (10.4% of 844px) with zero horizontal overflow */}
      <nav
        aria-label="모바일 주 메뉴"
        className="flex md:hidden items-center justify-between gap-1 overflow-x-auto px-2.5 h-10 border-t border-slate-100 bg-white"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onSelectTab(item.id)}
              className={`h-full px-1 inline-flex items-center text-[11px] font-medium border-b-2 whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'border-red-700 text-slate-900'
                  : 'border-transparent text-slate-600'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
