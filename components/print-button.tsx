"use client";

export function PrintButton({ label = "PDF / печат" }: { label?: string }) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="-my-2 inline-flex min-h-9 items-center py-2 text-sm font-medium text-neutral-900 hover:underline"
    >
      {label}
    </button>
  );
}
