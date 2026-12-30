import { memo, useMemo } from 'react';
import { Bell, BellRing, Cloud, Moon, Sun, Upload, User } from 'lucide-react';
import type { BrandId, SampleItem } from '../types/sampling';
import { BRANDS, BRAND_ORDER } from '../utils/samplingDomain';

interface TopBarProps {
  activeBrand: BrandId;
  items: SampleItem[];
  currentUser: string;
  cloudConnected: boolean;
  uploadOpen: boolean;
  alertCount: number;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onSelectBrand: (brand: BrandId) => void;
  onOpenAlerts: () => void;
  onOpenSync: () => void;
  onOpenUserModal: () => void;
  onToggleUpload: () => void;
}

export const TopBar = memo(function TopBar({
  activeBrand,
  items,
  currentUser,
  cloudConnected,
  uploadOpen,
  alertCount,
  theme,
  onToggleTheme,
  onSelectBrand,
  onOpenAlerts,
  onOpenSync,
  onOpenUserModal,
  onToggleUpload,
}: TopBarProps) {
  const brandCounts = useMemo(() => {
    const counts: Record<BrandId, number> = {
      levis: 0,
      orbico: 0,
      liverpool: 0,
    };
    for (const item of items) {
      counts[item.brand] += 1;
    }
    return counts;
  }, [items]);
  const countByBrand = (brandId: BrandId) => brandCounts[brandId];

  return (
    <>
      <header className="sticky top-0 z-30 liquid-bar border-b pt-[env(safe-area-inset-top)]">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-6">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 shrink">
            <span className="inline-flex items-center justify-center rounded-lg bg-white/95 p-0.5 shadow-xs ring-1 ring-slate-900/5 shrink-0">
              <img
                src={`${import.meta.env.BASE_URL}assets/dekko-logo.jpg`}
                alt="Dekko Isho Group logo"
                width={32}
                height={32}
                decoding="async"
                referrerPolicy="no-referrer"
                className="h-6 sm:h-8 w-auto object-contain rounded-md"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
            </span>
            <span className="text-sm sm:text-base font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap truncate">
              <span className="sm:hidden">Dekko Isho</span>
              <span className="hidden sm:inline">Dekko Isho Group</span>
            </span>
          </div>

          <nav
            aria-label="Brand workspaces"
            className="hidden md:flex items-center gap-1 liquid-segment p-1 rounded-full"
          >
            {BRAND_ORDER.map((brandId) => {
              const brand = BRANDS[brandId];
              const isActive = activeBrand === brandId;
              const count = countByBrand(brandId);
              return (
                <button
                  key={brandId}
                  type="button"
                  onClick={() => onSelectBrand(brandId)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`liquid-btn px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-2 cursor-pointer ${
                    isActive
                      ? 'bg-white/95 dark:bg-white/15 text-slate-900 dark:text-white shadow-sm ring-1 ring-slate-900/5 dark:ring-white/20'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white/40 dark:hover:bg-white/5'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: brand.accent }}
                    aria-hidden="true"
                  />
                  <span>{brand.name}</span>
                  <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-300">
                    {count}
                  </span>
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenAlerts}
              data-testid="alerts-bell-btn"
              aria-label={
                alertCount > 0
                  ? `Open SLA alerts (${alertCount} active)`
                  : 'Open SLA alerts and push notifications'
              }
              className={`liquid-btn relative inline-flex items-center justify-center min-w-[38px] h-[38px] sm:h-9 px-2 sm:px-2.5 rounded-full border shrink-0 cursor-pointer ${
                alertCount > 0
                  ? 'border-rose-500/35 bg-rose-500/12 text-rose-700 dark:text-rose-300 hover:bg-rose-500/18'
                  : 'border-slate-900/10 dark:border-white/15 bg-white/70 dark:bg-white/10 text-slate-700 dark:text-slate-100 hover:bg-white dark:hover:bg-white/20'
              }`}
            >
              {alertCount > 0 ? (
                <BellRing className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <Bell className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              {alertCount > 0 && (
                <span
                  data-testid="alerts-badge-count"
                  className="ml-1 font-mono tabular-nums text-[11px] font-bold leading-none"
                >
                  {alertCount > 99 ? '99+' : alertCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-pressed={theme === 'dark'}
              className="liquid-btn inline-flex items-center justify-center w-[38px] h-[38px] sm:w-9 sm:h-9 rounded-full border border-slate-900/10 dark:border-white/15 bg-white/70 dark:bg-white/10 text-slate-700 dark:text-slate-100 hover:bg-white dark:hover:bg-white/20 shrink-0 cursor-pointer"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={onOpenSync}
              aria-label="Sync settings"
              className={`liquid-btn inline-flex items-center justify-center gap-1.5 min-w-[38px] h-[38px] sm:h-9 px-2 sm:px-3 rounded-full text-xs font-medium border whitespace-nowrap shrink-0 cursor-pointer ${
                cloudConnected
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-500/15'
                  : 'border-slate-900/10 dark:border-white/15 bg-white/70 dark:bg-white/10 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/15'
              }`}
            >
              <Cloud className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden lg:inline">
                {cloudConnected ? 'Firebase Live' : 'Connect Cloud'}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenUserModal}
              aria-label={`Switch active user (${currentUser || 'Sign in'})`}
              className="liquid-btn inline-flex items-center justify-center gap-1.5 min-w-[38px] h-[38px] sm:h-9 px-2 sm:px-3 rounded-full text-xs font-medium border border-slate-900/10 dark:border-white/15 bg-white/70 dark:bg-white/10 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/15 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <User className="w-3.5 h-3.5 text-slate-500 dark:text-slate-300 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline max-w-[92px] truncate">
                {currentUser || 'Sign In'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleUpload}
              aria-expanded={uploadOpen}
              aria-label="Upload Excel requisition"
              className="liquid-btn inline-flex items-center justify-center gap-1.5 min-w-[38px] h-[38px] sm:h-9 px-2.5 sm:px-4 rounded-full text-xs font-semibold bg-slate-900/90 dark:bg-white/95 text-white dark:text-slate-950 hover:bg-slate-900 dark:hover:bg-white shadow-sm whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Upload Excel</span>
            </button>
          </div>
        </div>
      </header>

      <nav
        aria-label="Mobile brand navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 liquid-bar border-t px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] grid grid-cols-3 gap-2"
      >
        {BRAND_ORDER.map((brandId) => {
          const brand = BRANDS[brandId];
          const isActive = activeBrand === brandId;
          const count = countByBrand(brandId);
          return (
            <button
              key={brandId}
              type="button"
              onClick={() => onSelectBrand(brandId)}
              aria-current={isActive ? 'page' : undefined}
              className={`liquid-btn min-h-[44px] px-2 py-1.5 rounded-2xl text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                isActive
                  ? 'bg-slate-900/90 dark:bg-white/95 text-white dark:text-slate-950 shadow-sm'
                  : 'bg-white/60 dark:bg-white/10 text-slate-800 dark:text-slate-200 border border-slate-900/8 dark:border-white/10'
              }`}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{
                  backgroundColor: isActive
                    ? theme === 'dark'
                      ? brand.accent
                      : '#FFFFFF'
                    : brand.accent,
                }}
                aria-hidden="true"
              />
              <span>{brand.name}</span>
              <span
                className={`font-mono tabular-nums text-[11px] ${
                  isActive
                    ? 'text-slate-200 dark:text-slate-600'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </nav>
    </>
  );
});
