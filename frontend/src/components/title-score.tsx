/**
 * @fileoverview Quiet community score for title meta: ``3.3`` + accent stars.
 */

import { useId } from 'react';

import type { TitleRating } from '@/lib/catalog';

const STAR_PATH =
  'M12 2.5l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3 6.2 20.4l1.1-6.5L2.6 9.3l6.5-.9L12 2.5z';
const STAR_VALUES = [1, 2, 3, 4, 5] as const;

/** One-decimal score used for label and star fill (matches UI). */
function displayScore(value: number): number {
  return Math.round(value * 10) / 10;
}

function formatScore(value: number): string {
  return displayScore(value).toFixed(1);
}

/** Fill fraction for star ``star`` (1–5) given a continuous 0–5 rating. */
function fillFraction(rating: number, star: number): number {
  return Math.min(1, Math.max(0, rating - (star - 1)));
}

function ScoreStar({ fill, clipId }: { fill: number; clipId: string }) {
  const clamped = Math.min(1, Math.max(0, fill));
  return (
    <svg
      className="text-base"
      width="1em"
      height="1em"
      viewBox="0 0 24 24"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden
    >
      <path
        d={STAR_PATH}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
        opacity={clamped >= 1 ? 0 : 0.35}
      />
      {clamped >= 1 ? <path d={STAR_PATH} fill="currentColor" /> : null}
      {clamped > 0 && clamped < 1 ? (
        <>
          <defs>
            <clipPath id={clipId}>
              <rect x="0" y="0" width={24 * clamped} height="24" />
            </clipPath>
          </defs>
          <path
            d={STAR_PATH}
            fill="currentColor"
            clipPath={`url(#${clipId})`}
          />
        </>
      ) : null}
    </svg>
  );
}

/** Compact read-only community score for the title fact stack. */
export function TitleScore({ rating }: { rating: TitleRating }) {
  const baseId = useId();
  const score = displayScore(rating.value);
  const label = `${formatScore(score)} out of 5`;

  return (
    <div className="inline-flex items-center gap-1.5" aria-label={label}>
      <span className="tabular-nums text-foreground">{formatScore(score)}</span>
      <div
        className="flex items-center gap-0.5 text-[var(--color-accent)]"
        aria-hidden
      >
        {STAR_VALUES.map((star) => (
          <ScoreStar
            key={star}
            clipId={`${baseId}-${star}`}
            fill={fillFraction(score, star)}
          />
        ))}
      </div>
    </div>
  );
}
