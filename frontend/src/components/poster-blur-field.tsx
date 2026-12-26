import Image from 'next/image';

/**
 * Viewport-fixed blurred poster used as the default app page field.
 * Decorative only.
 */
export function PosterBlurField({ posterUrl }: { posterUrl?: string | null }) {
  if (posterUrl == null || posterUrl === '') {
    return null;
  }
  return (
    <div className="poster-blur-field" aria-hidden>
      <Image
        src={posterUrl}
        alt=""
        width={500}
        height={750}
        className="poster-blur-field-art"
      />
    </div>
  );
}
