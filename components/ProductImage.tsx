import Image from "next/image";

export const BLUR =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f6f1e2"/><stop offset="1" stop-color="#eadfc3"/></linearGradient></defs><rect width="8" height="8" fill="url(#g)"/></svg>',
  );

export function RingIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth=".9" aria-hidden="true">
      <circle cx="12" cy="14" r="6" />
      <path d="M9 5l3 3 3-3-1.5-2h-3z" />
    </svg>
  );
}

export function ProductImage({ src, alt, sizes, priority = false }: { src: string | null; alt: string; sizes: string; priority?: boolean }) {
  if (!src) return <RingIcon />;
  return <Image src={src} alt={alt} fill sizes={sizes} priority={priority} placeholder="blur" blurDataURL={BLUR} />;
}
