import Link from 'next/link';

import { splitCommentMentions, type CommentMention } from '@/lib/comments';

const MENTION_CLASS =
  'text-foreground underline decoration-[var(--color-border)] underline-offset-4 transition hover:decoration-accent';

export function CommentBody({
  body,
  mentions,
}: {
  body: string;
  mentions: ReadonlyArray<CommentMention>;
}) {
  const parts = splitCommentMentions(body, mentions);
  return (
    <p className="whitespace-pre-wrap text-sm text-foreground">
      {parts.map((part, index) => {
        if (part.kind === 'text') {
          return <span key={index}>{part.text}</span>;
        }
        return (
          <Link
            key={index}
            href={`/u/${encodeURIComponent(part.username)}`}
            className={MENTION_CLASS}
          >
            {part.text}
          </Link>
        );
      })}
    </p>
  );
}
