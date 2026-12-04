export default function PlaceholderPage({ title, description, children }) {
  return (
    <section>
      <h1 className="text-2xl font-bold">{title}</h1>
      {description && <p className="mt-1 text-gray-600">{description}</p>}
      <div className="mt-6 rounded-lg border-2 border-dashed border-gray-300 p-8 text-center text-gray-400">
        Placeholder: {title} content goes here
      </div>
      {children}
    </section>
  );
}
