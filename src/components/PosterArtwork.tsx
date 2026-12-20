import { useState } from 'react';
import { Film } from 'lucide-react';

interface PosterArtworkProps {
  src: string;
  alt: string;
  title: string;
  className?: string;
}

export function PosterArtwork({ src, alt, title, className = '' }: PosterArtworkProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center p-4 text-center bg-gradient-to-br from-[#1C2333] via-[#141925] to-[#231B1C] ${className}`}
        role="img"
        aria-label={alt}
      >
        <Film className="w-7 h-7 text-[#E85D3F]/80 mb-2" aria-hidden="true" />
        <span className="font-display text-sm font-semibold text-[#E2E8F0] leading-snug line-clamp-2">
          {title}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
}
