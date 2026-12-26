'use client';

import { useLayoutEffect, useRef, type KeyboardEvent } from 'react';

import {
  upcomingMonthHasItems,
  upcomingMonthIsPast,
  upcomingYearHasItems,
  type UpcomingDatedMonth,
} from '@/lib/upcoming';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const MONTH_VALUES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

function UpcomingDialColumn({
  values,
  selected,
  ariaLabel,
  formatValue,
  isDimmed,
  onSelect,
}: {
  values: number[];
  selected: number;
  ariaLabel: string;
  formatValue: (value: number) => string;
  isDimmed: (value: number) => boolean;
  onSelect: (value: number) => void;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const itemHeightRef = useRef(36);
  const ignoreScrollRef = useRef(false);
  const selectedIndex = Math.max(0, values.indexOf(selected));

  function measureItemHeight(): number {
    const node = scrollerRef.current;
    const item = node?.querySelector<HTMLElement>('.upcoming-dial-item');
    if (item != null && item.offsetHeight > 0) {
      itemHeightRef.current = item.offsetHeight;
    }
    return itemHeightRef.current;
  }

  useLayoutEffect(() => {
    const node = scrollerRef.current;
    if (node == null) {
      return;
    }
    const item = node.querySelector<HTMLElement>('.upcoming-dial-item');
    if (item != null && item.offsetHeight > 0) {
      itemHeightRef.current = item.offsetHeight;
    }
    ignoreScrollRef.current = true;
    node.scrollTop = selectedIndex * itemHeightRef.current;
    window.requestAnimationFrame(() => {
      ignoreScrollRef.current = false;
    });
  }, [selectedIndex, values]);

  function syncFromScroll() {
    if (ignoreScrollRef.current) {
      return;
    }
    const node = scrollerRef.current;
    if (node == null) {
      return;
    }
    const index = Math.min(
      values.length - 1,
      Math.max(0, Math.round(node.scrollTop / measureItemHeight())),
    );
    const next = values[index];
    if (next != null && next !== selected) {
      onSelect(next);
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') {
      return;
    }
    event.preventDefault();
    const delta = event.key === 'ArrowDown' ? 1 : -1;
    const nextIndex = Math.min(
      values.length - 1,
      Math.max(0, selectedIndex + delta),
    );
    const next = values[nextIndex];
    if (next != null) {
      onSelect(next);
    }
  }

  return (
    <div
      ref={scrollerRef}
      className="upcoming-dial-wheel"
      role="listbox"
      aria-label={ariaLabel}
      tabIndex={0}
      onScroll={() => {
        syncFromScroll();
      }}
      onKeyDown={onKeyDown}
    >
      <div className="upcoming-dial-spacer" aria-hidden="true" />
      {values.map((value) => {
        const active = value === selected;
        const dimmed = isDimmed(value);
        return (
          <button
            key={value}
            type="button"
            role="option"
            aria-selected={active}
            className={`upcoming-dial-item${active ? ' is-active' : ''}${
              dimmed ? ' is-dimmed' : ''
            }`}
            onClick={() => {
              onSelect(value);
            }}
          >
            {formatValue(value)}
          </button>
        );
      })}
      <div className="upcoming-dial-spacer" aria-hidden="true" />
    </div>
  );
}

/** Year and month wheels for the Upcoming calendar sheet. */
export function UpcomingMonthDial({
  years,
  year,
  month,
  datedMonths,
  todayYear,
  todayMonth,
  onYearChange,
  onMonthChange,
}: {
  years: number[];
  year: number;
  month: number;
  datedMonths: UpcomingDatedMonth[];
  todayYear: number;
  todayMonth: number;
  onYearChange: (year: number) => void;
  onMonthChange: (month: number) => void;
}) {
  const pastCombo = upcomingMonthIsPast(year, month, todayYear, todayMonth);

  return (
    <div className="upcoming-dial">
      <div className="upcoming-dial-band" aria-hidden="true" />
      <UpcomingDialColumn
        values={years}
        selected={year}
        ariaLabel="Year"
        formatValue={(value) => String(value)}
        isDimmed={(value) =>
          value < todayYear ||
          (pastCombo && value === year) ||
          !upcomingYearHasItems(datedMonths, value)
        }
        onSelect={onYearChange}
      />
      <UpcomingDialColumn
        values={MONTH_VALUES}
        selected={month}
        ariaLabel="Month"
        formatValue={(value) => MONTHS[value - 1] ?? String(value)}
        isDimmed={(value) =>
          upcomingMonthIsPast(year, value, todayYear, todayMonth) ||
          !upcomingMonthHasItems(datedMonths, year, value)
        }
        onSelect={onMonthChange}
      />
    </div>
  );
}
