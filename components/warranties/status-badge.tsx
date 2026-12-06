import { WARRANTY_STATUS_LABELS, type WarrantyStatus } from "@/lib/warranties/dates";

const TONES: Record<WarrantyStatus, string> = {
  active: "bg-brand-50 text-brand-700",
  expiring: "bg-amber-50 text-amber-800",
  expired: "bg-neutral-100 text-neutral-500",
  unconfirmed: "bg-sky-50 text-sky-800",
  none: "bg-neutral-100 text-neutral-500",
};

export function WarrantyStatusBadge({ status }: { status: WarrantyStatus }) {
  return (
    <span className={`inline-flex shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${TONES[status]}`}>
      {WARRANTY_STATUS_LABELS[status]}
    </span>
  );
}
