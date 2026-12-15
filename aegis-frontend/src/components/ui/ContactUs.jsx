// Contact details for each hotel. Phones match the hotel records, emails are the front desk addresses.
const CONTACTS = [
  { name: "Pearl Continental", city: "Karachi", phone: "021-3566-0000", tel: "+922135660000", email: "pearl@aegis.pk" },
  { name: "Avari Lahore", city: "Lahore", phone: "042-3536-3030", tel: "+924235363030", email: "avari@aegis.pk" },
];

export default function ContactUs() {
  return (
    <footer className="mt-12 border-t border-slate-200 bg-white">
      <div className="mx-auto max-w-6xl px-4 py-8">
        <h2 className="text-lg font-bold text-slate-900">Contact Us</h2>
        <p className="mt-1 text-sm text-slate-500">Reach the hotel you booked with directly.</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {CONTACTS.map((c) => (
            <div key={c.name} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="font-bold text-slate-800">
                {c.name} <span className="font-normal text-slate-500">· {c.city}</span>
              </p>
              <p className="mt-2 text-sm text-slate-700">
                Phone:{" "}
                <a href={`tel:${c.tel}`} className="font-medium text-emerald-700 hover:underline">
                  {c.phone}
                </a>
              </p>
              <p className="text-sm text-slate-700">
                Email:{" "}
                <a href={`mailto:${c.email}`} className="font-medium text-emerald-700 hover:underline">
                  {c.email}
                </a>
              </p>
            </div>
          ))}
        </div>
      </div>
    </footer>
  );
}
