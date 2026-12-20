import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { PublicNavSection } from '../types';

interface HeaderProps {
  activeSection: PublicNavSection;
  onSelectSection: (section: PublicNavSection) => void;
  onGoHome: () => void;
  user: User | null;
  authLoading: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
}

const PUBLIC_NAV: Array<{ id: PublicNavSection; label: string }> = [
  { id: 'all', label: 'Home' },
  { id: 'anime', label: 'Anime' },
  { id: 'donghua', label: 'Donghua' },
  { id: 'hindi', label: 'Hindi Dub' },
  { id: 'english', label: 'English Dub' },
];

export function Header({
  activeSection,
  onSelectSection,
  onGoHome,
  user,
  authLoading,
  onSignIn,
  onSignOut,
}: HeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleSelect = (id: PublicNavSection) => {
    onSelectSection(id);
    setMobileOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0B0E14]/92 backdrop-blur-md">
      <div className="max-w-[1380px] mx-auto px-5 md:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => {
            onGoHome();
            setMobileOpen(false);
          }}
          className="font-display text-xl font-bold tracking-tight text-[#F1F5F9] whitespace-nowrap shrink-0 cursor-pointer hover:text-white transition-colors"
        >
          Ani<span className="text-[#E85D3F]">Vani</span>
        </button>

        {/* Zone 2: 5 clean anime site navigation links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium"
        >
          {PUBLIC_NAV.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                className={`relative py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isActive ? 'text-[#F1F5F9]' : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
                aria-current={isActive ? 'page' : undefined}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[21px] h-[2px] bg-[#E85D3F]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center gap-3 shrink-0">
          {user ? (
            <button
              type="button"
              onClick={onSignOut}
              className="px-4 py-2 text-xs font-medium text-[#F1F5F9] bg-[#181F2C] hover:bg-[#222B3C] border border-white/12 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title={`Signed in as ${user.email || user.displayName || 'Member'}`}
            >
              Sign Out
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              disabled={authLoading}
              className="px-4 py-2 text-xs font-medium text-white bg-[#E85D3F] hover:bg-[#D44D30] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {authLoading ? 'Loading…' : 'Sign In'}
            </button>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="md:hidden p-2 text-[#94A3B8] hover:text-[#F1F5F9] rounded-lg cursor-pointer"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden border-t border-white/10 bg-[#121722] px-5 py-3 flex flex-col gap-1"
        >
          {PUBLIC_NAV.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              className={`w-full text-left px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                activeSection === item.id
                  ? 'bg-[#1C2434] text-[#F1F5F9]'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-white/5'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      )}
    </header>
  );
}
