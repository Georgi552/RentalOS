// The one-line confirmations and errors that arrive in the query string after
// a redirect.
export function Notice({ text, tone = "ok" }: { text?: string; tone?: "ok" | "error" }) {
  if (!text) return null;
  return (
    <p
      className={`mt-4 rounded-md px-3 py-2 text-sm ${
        tone === "ok" ? "bg-brand-50 text-brand-800" : "bg-red-50 text-red-700"
      }`}
    >
      {text}
    </p>
  );
}
