import hotelsImage from '../../assets/banner-hotels.png';
import bookingImage from '../../assets/banner-booking.png';
import pearlImage from '../../assets/banner-pearl.png';
import avariImage from '../../assets/banner-avari.png';
import reservationsImage from '../../assets/banner-reservations.png';

const IMAGES = { hotels: hotelsImage, booking: bookingImage, reservations: reservationsImage, pearl: pearlImage, avari: avariImage };

// Where each photo is anchored in the banner (the banner is a wide, short strip, so this
// decides which slice shows). Hotels: mountains plus the top of the building.
// Reservations: the pool behind the chairs.
const POSITIONS = { hotels: 'center 30%', reservations: 'center 80%', pearl: 'center 35%', avari: 'center 60%' };

// Photo banner with a green tint and a big uppercase headline, used at the top of the guest and public pages.
// `image` picks the photo: hotels, booking, reservations, pearl or avari.
// `compact` makes it shorter (admin pages). Set `overlap` when a white card should sit half over the banner (the search card does).
export default function Hero({ title, subtitle, overlap = false, image = 'hotels', compact = false }) {
  return (
    <section
      className={`relative overflow-hidden bg-blue-900 bg-cover text-white ${
        overlap ? 'pb-28 pt-16' : compact ? 'py-14' : 'py-16'
      }`}
      style={{
        backgroundImage: `url(${IMAGES[image] ?? hotelsImage})`,
        backgroundPosition: POSITIONS[image] ?? 'center',
      }}
    >
      {/* green tint over the photo so the white headline stays easy to read */}
      <div className="absolute inset-0 bg-gradient-to-b from-blue-900/70 via-blue-800/55 to-blue-900/75" />
      <div className="relative mx-auto max-w-6xl px-4 text-center">
        <h1 className="font-heading text-3xl font-extrabold uppercase tracking-wide text-white sm:text-4xl">
          {title}
        </h1>
        {subtitle && <p className="mx-auto mt-3 max-w-2xl text-sm text-blue-50 sm:text-base">{subtitle}</p>}
      </div>
    </section>
  );
}
