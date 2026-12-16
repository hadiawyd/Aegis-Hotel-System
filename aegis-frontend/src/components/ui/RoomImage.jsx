import { useState } from 'react';
import { resolveImageUrl } from '../../lib/apiClient';

// Room photo with a tidy placeholder for rooms that have none yet (or when the image won't load).
export default function RoomImage({ imageUrl, roomType, alt = '', className = '', count = 0 }) {
  const picture = <Picture imageUrl={imageUrl} roomType={roomType} alt={alt} className={className} />;
  if (count < 2) return picture;
  return (
    <div className="relative">
      {picture}
      <span className="absolute bottom-2 right-2 bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white">
        {count} photos
      </span>
    </div>
  );
}

function Picture({ imageUrl, roomType, alt, className }) {
  const [failed, setFailed] = useState(false);
  const src = resolveImageUrl(imageUrl);

  if (!src || failed) {
    return (
      <div
        role="img"
        aria-label={alt || `${roomType || 'Room'} photo coming soon`}
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-blue-50 to-blue-100 text-blue-700 ${className}`}
      >
        <svg viewBox="0 0 24 24" className="h-8 w-8" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <path d="M3 18v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6M3 18h18M3 21v-3m18 3v-3M6 10V7a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3m0 0V7a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span className="mt-1 text-[11px] font-semibold uppercase tracking-wider">{roomType || 'Room'}</span>
      </div>
    );
  }

  return <img src={src} alt={alt} loading="lazy" onError={() => setFailed(true)} className={`object-cover ${className}`} />;
}
