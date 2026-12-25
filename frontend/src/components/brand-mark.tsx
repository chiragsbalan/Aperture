import Image from 'next/image';

/** Hollow iris mark for chrome beside the Aperture wordmark. */
export function BrandMark({
  className = '',
  title,
}: {
  className?: string;
  title?: string;
}) {
  return (
    <Image
      src="/brand/aperture-logo-hollow-nav.png"
      alt={title ?? ''}
      aria-hidden={title == null ? true : undefined}
      className={className}
      width={128}
      height={128}
      priority
    />
  );
}
