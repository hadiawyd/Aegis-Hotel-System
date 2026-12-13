import { useState } from 'react';

// Built-in icons for common amenities. The icon URLs in the data point at an asset host
// that may not be reachable, so these are the fallback before we give up and show a letter.

const PATHS = {
  wifi: (
    <>
      <path d="M2 8.5a15 15 0 0 1 20 0" />
      <path d="M5.5 12a10 10 0 0 1 13 0" />
      <path d="M9 15.5a5 5 0 0 1 6 0" />
      <circle cx="12" cy="19" r="1" fill="currentColor" />
    </>
  ),
  pool: (
    <>
      <path d="M2 18c1.5 0 1.5 1 3 1s1.5-1 3-1 1.5 1 3 1 1.5-1 3-1 1.5 1 3 1 1.5-1 3-1" />
      <path d="M2 14c1.5 0 1.5 1 3 1s1.5-1 3-1 1.5 1 3 1 1.5-1 3-1 1.5 1 3 1 1.5-1 3-1" />
      <path d="M8 12V5a2 2 0 0 1 4 0M14 12V5a2 2 0 0 1 4 0M8 8h6" />
    </>
  ),
  parking: (
    <>
      <rect x="4" y="3" width="16" height="18" rx="3" />
      <path d="M10 17V7h3a3 3 0 0 1 0 6h-3" />
    </>
  ),
  gym: (
    <path d="M3 9v6M6 7v10M18 7v10M21 9v6M6 12h12" />
  ),
  restaurant: (
    <path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 21V3c-2 1-3 4-3 7v3h3" />
  ),
  ac: (
    <path d="M12 2v20M4.5 6.5l15 11M19.5 6.5l-15 11" />
  ),
  tv: (
    <>
      <rect x="3" y="5" width="18" height="12" rx="2" />
      <path d="M8 21h8M12 17v4" />
    </>
  ),
  breakfast: (
    <path d="M4 10h12v5a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4v-5zM16 11h2a2 2 0 0 1 0 4h-2M7 3v3M11 3v3" />
  ),
  spa: (
    <path d="M12 21c-4 0-8-3-8-8 4 0 7 2 8 5 1-3 4-5 8-5 0 5-4 8-8 8zM12 3c2 2 3 4 3 6s-1 4-3 5c-2-1-3-3-3-5s1-4 3-6z" />
  ),
};

// file name or amenity name -> icon key
const KEYWORDS = [
  [/wi-?fi|internet|wireless/, 'wifi'],
  [/pool|swim/, 'pool'],
  [/park|garage|valet/, 'parking'],
  [/gym|fitness/, 'gym'],
  [/restaurant|dining|food/, 'restaurant'],
  [/\bac\b|air.?con|cooling/, 'ac'],
  [/\btv\b|television/, 'tv'],
  [/breakfast|coffee|tea/, 'breakfast'],
  [/spa|sauna|massage/, 'spa'],
];

export function iconKeyFor({ name = '', iconUrl = '' }) {
  const file = (iconUrl.split('/').pop() || '').replace(/\.\w+$/, '').toLowerCase();
  const text = `${file} ${name.toLowerCase()}`;
  const hit = KEYWORDS.find(([re]) => re.test(text));
  return hit ? hit[1] : null;
}

export function BuiltInIcon({ iconKey, className = 'h-4 w-4' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {PATHS[iconKey]}
    </svg>
  );
}

/**
 * One amenity icon wherever amenities are listed. Order: built-in icon, then the hosted
 * one, then a check mark (or the first letter when `letter` is set).
 */
export function AmenityIcon({ name = '', iconUrl = '', className = 'h-5 w-5', letter = false }) {
  const [broken, setBroken] = useState(false);
  const key = iconKeyFor({ name, iconUrl });
  if (key) return <BuiltInIcon iconKey={key} className={className} />;
  if (iconUrl && !broken) {
    return (
      <img src={iconUrl} alt="" onError={() => setBroken(true)} className={`${className} object-contain`} />
    );
  }
  return (
    <span aria-hidden="true" className="text-xs font-semibold">
      {letter ? (name || '?').charAt(0).toUpperCase() : '✓'}
    </span>
  );
}
