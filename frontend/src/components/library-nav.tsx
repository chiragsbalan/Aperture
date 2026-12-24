'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

import { useScrollFadeX } from '@/lib/scroll-fade';

const LINKS = [
  { href: '/library/watchlist', label: 'Watchlist' },
  { href: '/library/favorites', label: 'Favorites' },
  { href: '/library/lists', label: 'Lists' },
  { href: '/library/diary', label: 'Diary' },
] as const;

export function LibraryNav() {
  const pathname = usePathname();
  const listId = useId();
  const tablistRef = useRef<HTMLElement | null>(null);
  const tablistHostRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Array<HTMLAnchorElement | null>>([]);
  const [indicator, setIndicator] = useState({ left: 0, width: 0 });
  const [indicatorReady, setIndicatorReady] = useState(false);
  useScrollFadeX(tablistRef, LINKS.length, tablistHostRef);

  const activeIndex = LINKS.findIndex((link) => {
    return (
      pathname === link.href ||
      (link.href === '/library/lists' && pathname.startsWith('/lists/'))
    );
  });

  useLayoutEffect(() => {
    const list = tablistRef.current;
    if (!list || activeIndex < 0) {
      return;
    }

    const syncIndicator = () => {
      const activeTab = tabRefs.current[activeIndex];
      if (!activeTab) {
        setIndicator({ left: 0, width: 0 });
        return;
      }
      setIndicator({
        left: activeTab.offsetLeft,
        width: activeTab.offsetWidth,
      });
      setIndicatorReady(true);
    };

    syncIndicator();

    const observer = new ResizeObserver(syncIndicator);
    observer.observe(list);
    for (const tab of tabRefs.current) {
      if (tab) {
        observer.observe(tab);
      }
    }
    window.addEventListener('resize', syncIndicator);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', syncIndicator);
    };
  }, [activeIndex, pathname]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const activeTab = tabRefs.current[activeIndex];
      if (!activeTab) {
        return;
      }
      setIndicator({
        left: activeTab.offsetLeft,
        width: activeTab.offsetWidth,
      });
      setIndicatorReady(true);
    });
    return () => {
      window.cancelAnimationFrame(frame);
    };
  }, [activeIndex]);

  return (
    <div ref={tablistHostRef} className="scroll-fade-x-host mt-6">
      <nav
        ref={tablistRef}
        aria-labelledby={listId}
        className="scroll-fade-x relative flex w-full flex-nowrap items-end gap-1 border-b border-[var(--color-border)] pb-px"
      >
        <span id={listId} className="sr-only">
          Library
        </span>
        {LINKS.map((link, index) => {
          const active = index === activeIndex;
          return (
            <Link
              key={link.href}
              href={link.href}
              ref={(element) => {
                tabRefs.current[index] = element;
              }}
              aria-current={active ? 'page' : undefined}
              className={`shrink-0 whitespace-nowrap px-3 pb-2 pt-2 text-sm transition-colors duration-[var(--duration-med)] ${
                active ? 'text-accent' : 'text-muted hover:text-foreground'
              }`}
            >
              {link.label}
            </Link>
          );
        })}
        <span
          aria-hidden
          className="title-tab-indicator pointer-events-none absolute bottom-0 h-0.5 bg-accent"
          style={{
            width: indicator.width,
            transform: `translateX(${indicator.left}px)`,
            opacity: indicatorReady ? 1 : 0,
          }}
        />
      </nav>
    </div>
  );
}
