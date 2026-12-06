// A page of the module whose phase has not been built yet.
export function ComingSoon({ title, text }: { title: string; text: string }) {
  return (
    <div>
      <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
      <div className="mt-8 rounded-lg border border-dashed border-neutral-300 px-6 py-12 text-center">
        <p className="text-sm text-neutral-500">{text}</p>
      </div>
    </div>
  );
}
