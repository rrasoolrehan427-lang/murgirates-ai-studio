import { STATUS_LABEL } from "@/lib/custom-math";

const STATUS_TONE: Record<string, string> = {
  needs_review: "bg-amber-100 text-amber-900",
  approved: "bg-emerald-100 text-emerald-800",
  posted: "bg-emerald-600 text-white",
  rejected: "bg-zinc-200 text-zinc-600",
  failed: "bg-red-100 text-red-800",
};

export function StatusChip({ status }: { status: string }) {
  return (
    <span
      className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${
        STATUS_TONE[status] ?? "bg-zinc-100 text-zinc-700"
      }`}
    >
      {STATUS_LABEL[status] ?? status}
    </span>
  );
}
