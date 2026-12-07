import { WorkspaceStage } from '../types/insurance';

interface TopBarProps {
  activeStage: WorkspaceStage;
  onSelectStage: (stage: WorkspaceStage) => void;
}

const NAV_ITEMS: { id: WorkspaceStage; label: string }[] = [
  { id: 'exploration', label: 'Exploration' },
  { id: 'features', label: 'Features' },
  { id: 'model', label: 'Model Lab' },
  { id: 'diagnostics', label: 'Diagnostics' },
  { id: 'admin', label: 'Admin Controls' },
  { id: 'pricer', label: 'Client Pricer' },
];

export function TopBar({
  activeStage,
  onSelectStage,
}: TopBarProps) {
  return (
    <header className="md:sticky md:top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
        <button
          type="button"
          onClick={() => onSelectStage('exploration')}
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-teal-700 rounded"
        >
          Data to Dollars
        </button>

        <nav
          aria-label="Project stages"
          className="hidden md:flex items-center gap-4 lg:gap-6"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeStage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectStage(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative py-5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-teal-700 ${
                  isActive
                    ? 'text-teal-800'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-0.5 bg-teal-700"
                  />
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Compact mobile stage selector */}
      <div className="md:hidden border-t border-slate-100 px-3 py-2 flex items-center gap-1.5 overflow-x-auto">
        {NAV_ITEMS.map((item) => {
          const isActive = activeStage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectStage(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </header>
  );
}
