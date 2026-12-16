import { useState } from 'react';
import RoomImage from './RoomImage';

// Big photo with a row of thumbnails under it and prev/next arrows. Falls back to the
// placeholder when a room has no photos.
export default function RoomGallery({ images = [], roomType, alt = '' }) {
  const [index, setIndex] = useState(0);
  const count = images.length;
  const current = Math.min(index, Math.max(count - 1, 0));
  const go = (step) => setIndex((current + step + count) % count);

  return (
    <div>
      <div className="relative">
        <RoomImage
          key={images[current] ?? 'none'}
          imageUrl={images[current]}
          roomType={roomType}
          alt={count > 1 ? `${alt} (photo ${current + 1} of ${count})` : alt}
          className="h-64 w-full sm:h-96"
        />
        {count > 1 && (
          <>
            <button
              type="button"
              onClick={() => go(-1)}
              aria-label="Previous photo"
              className="absolute left-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center bg-black/55 text-lg text-white hover:bg-black/75"
            >
              ‹
            </button>
            <button
              type="button"
              onClick={() => go(1)}
              aria-label="Next photo"
              className="absolute right-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center bg-black/55 text-lg text-white hover:bg-black/75"
            >
              ›
            </button>
            <span className="absolute bottom-3 right-3 bg-black/60 px-2 py-0.5 text-xs font-semibold text-white">
              {current + 1} / {count}
            </span>
          </>
        )}
      </div>

      {count > 1 && (
        <div className="flex gap-2 overflow-x-auto bg-slate-50 p-2">
          {images.map((url, i) => (
            <button
              key={url}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={`Show photo ${i + 1}`}
              aria-current={i === current}
              className={`shrink-0 border-2 ${i === current ? 'border-blue-600' : 'border-transparent opacity-70 hover:opacity-100'}`}
            >
              <RoomImage imageUrl={url} roomType={roomType} alt="" className="h-14 w-20 [&_svg]:h-5 [&_svg]:w-5 [&_span]:hidden" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
