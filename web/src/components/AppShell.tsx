'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Banknote,
  BookOpen,
  Cloud,
  Heart,
  Home,
  Settings,
  Shield,
  Users,
} from 'lucide-react';
import { useBook } from '@/context/BookContext';
import {
  hasSeenOnboarding,
  markOnboardingSeen,
  REPLAY_ONBOARDING_EVENT,
} from '@/domain/onboardingSteps';
import { LoadingSplash } from './LoadingSplash';
import { OnboardingMotion } from './OnboardingMotion';

const SPLASH_KEY = 'fraternite_splash_seen';

export function SplashGate({ children }: { children: React.ReactNode }) {
  const { t } = useBook();
  const pathname = usePathname();
  const router = useRouter();
  const [showSplash, setShowSplash] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);

  useEffect(() => {
    try {
      const seenSplash = window.sessionStorage.getItem(SPLASH_KEY);
      if (!seenSplash) {
        setShowSplash(true);
      } else if (!hasSeenOnboarding()) {
        setShowOnboarding(true);
      }
    } catch {
      if (!hasSeenOnboarding()) {
        setShowOnboarding(true);
      }
    }
  }, []);

  useEffect(() => {
    const handleReplay = () => {
      setShowSplash(false);
      setShowOnboarding(true);
    };
    window.addEventListener(REPLAY_ONBOARDING_EVENT, handleReplay);
    return () =>
      window.removeEventListener(REPLAY_ONBOARDING_EVENT, handleReplay);
  }, []);

  const handleFinish = useCallback(() => {
    try {
      window.sessionStorage.setItem(SPLASH_KEY, '1');
    } catch {
      // Ignore storage errors
    }
    setShowSplash(false);
    if (!hasSeenOnboarding()) {
      setShowOnboarding(true);
    }
  }, []);

  const handleOnboardingComplete = useCallback(
    (destination: 'sync' | 'stay' = 'stay') => {
      markOnboardingSeen();
      setShowOnboarding(false);
      if (destination === 'sync' && pathname !== '/sync') {
        router.push('/sync');
      }
    },
    [pathname, router]
  );

  return (
    <>
      {showSplash ? (
        <LoadingSplash
          onFinish={handleFinish}
          skipLabel={t.web.skipSplash}
        />
      ) : null}
      {!showSplash && showOnboarding ? (
        <OnboardingMotion
          onComplete={handleOnboardingComplete}
          isOnSyncPage={pathname === '/sync'}
        />
      ) : null}
      {children}
    </>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { settings, t, ready } = useBook();

  const isActive = (href: string) => {
    if (href === '/') return pathname === '/';
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const mainNav = [
    { href: '/', label: t.tabs.home, icon: Home },
    { href: '/meetings', label: t.tabs.meetings, icon: BookOpen },
    { href: '/solidarity', label: t.tabs.solidarity, icon: Heart },
    { href: '/loans', label: t.tabs.loans, icon: Banknote },
    { href: '/members', label: t.tabs.members, icon: Users },
  ];

  const secondaryNav = [
    { href: '/bureau', label: t.bureau.title, icon: Shield },
    { href: '/sync', label: t.sync.title, icon: Cloud },
    { href: '/settings', label: t.settings.title, icon: Settings },
  ];

  return (
    <div className="min-h-dvh bg-[#F7F5F0] text-[#1A1916] flex flex-col md:flex-row">
      {/* Desktop Left Sidebar */}
      <aside className="no-print hidden md:flex md:flex-col md:w-[240px] md:shrink-0 md:sticky md:top-0 md:h-dvh bg-[#FFFFFF] border-r border-[rgba(26,25,22,0.09)] px-3 py-5">
        <div className="px-3 pb-4 border-b border-[rgba(26,25,22,0.09)]">
          <Link
            href="/"
            className="block text-[17px] leading-[22px] font-semibold text-[#1A1916] truncate"
          >
            {settings.groupName}
          </Link>
          {settings.seasonName ? (
            <span className="inline-block mt-1.5 rounded-[8px] bg-[#EFECE5] border border-[rgba(26,25,22,0.14)] px-2 py-0.5 text-[11px] leading-[15px] font-medium text-[#57534E] tabular-nums">
              {settings.seasonName}
            </span>
          ) : null}
        </div>

        <nav className="mt-4 flex-1 flex flex-col gap-1" aria-label="Main navigation">
          {mainNav.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 min-h-[44px] px-3 rounded-[10px] text-[14px] leading-[20px] font-medium transition-colors ${
                  active
                    ? 'bg-[#EDF5F0] text-[#14532D]'
                    : 'text-[#57534E] hover:bg-[#F7F5F0] hover:text-[#1A1916]'
                }`}
              >
                <Icon className="w-[18px] h-[18px] shrink-0" strokeWidth={1.9} />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}

          <div className="my-3 border-t border-[rgba(26,25,22,0.09)]" />

          {secondaryNav.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 min-h-[44px] px-3 rounded-[10px] text-[14px] leading-[20px] font-medium transition-colors ${
                  active
                    ? 'bg-[#EDF5F0] text-[#14532D]'
                    : 'text-[#57534E] hover:bg-[#F7F5F0] hover:text-[#1A1916]'
                }`}
              >
                <Icon className="w-[18px] h-[18px] shrink-0" strokeWidth={1.9} />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="px-3 pt-3 border-t border-[rgba(26,25,22,0.09)]">
          <p className="text-[11px] leading-[15px] font-normal text-[#857F76] m-0">
            {t.recap.tagline}
          </p>
        </div>
      </aside>

      {/* Mobile Sticky Header */}
      <header className="no-print md:hidden sticky top-0 z-30 bg-[#F7F5F0]/95 backdrop-blur border-b border-[rgba(26,25,22,0.09)] px-4 pt-[env(safe-area-inset-top)]">
        <div className="flex items-center justify-between gap-2 h-14">
          <Link
            href="/"
            className="flex items-center gap-2 min-w-0 flex-1"
          >
            <span className="text-[17px] leading-[22px] font-semibold text-[#1A1916] truncate">
              {settings.groupName}
            </span>
            {settings.seasonName ? (
              <span className="shrink-0 rounded-[8px] bg-[#EFECE5] border border-[rgba(26,25,22,0.14)] px-2 py-0.5 text-[11px] leading-[15px] font-medium text-[#57534E] tabular-nums">
                {settings.seasonName}
              </span>
            ) : null}
          </Link>

          <Link
            href="/settings"
            aria-label={t.settings.title}
            className="w-11 h-11 flex items-center justify-center rounded-[10px] text-[#1A1916] hover:bg-[#EFECE5] shrink-0"
          >
            <Settings className="w-5 h-5" strokeWidth={1.9} />
          </Link>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 min-w-0 w-full max-w-4xl mx-auto px-4 md:px-8 pt-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:py-6">
        {!ready ? (
          <div className="flex items-center justify-center py-20">
            <div
              className="w-7 h-7 rounded-full border-2 border-[#D5E8DC] border-t-[#14532D] animate-spin"
              aria-label="Loading"
            />
          </div>
        ) : (
          children
        )}
      </main>

      {/* Mobile Fixed Bottom 5-Tab Bar */}
      <nav
        aria-label="Primary tabs"
        className="no-print md:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#FFFFFF] border-t border-[rgba(26,25,22,0.09)]"
        style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))' }}
      >
        <div className="grid grid-cols-5 pt-1.5 px-1">
          {mainNav.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex flex-col items-center justify-center gap-1 min-h-[48px] px-1 rounded-[10px] transition-colors ${
                  active ? 'text-[#14532D]' : 'text-[#857F76]'
                }`}
              >
                <Icon className="w-[20px] h-[20px] shrink-0" strokeWidth={1.9} />
                <span className="text-[11px] leading-[14px] font-medium truncate max-w-full">
                  {item.label}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
