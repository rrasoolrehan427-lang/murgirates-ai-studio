import type { ReactNode } from "react";

const BADGE: Record<string, string> = {
  pending: "bg-zinc-100 text-zinc-700",
  scripting: "bg-sky-100 text-sky-800",
  voicing: "bg-sky-100 text-sky-800",
  rendering: "bg-sky-100 text-sky-800",
  ready: "bg-emerald-100 text-emerald-800",
  publishing: "bg-amber-100 text-amber-800",
  published: "bg-emerald-600 text-white",
  failed: "bg-red-100 text-red-800",
  skipped: "bg-zinc-200 text-zinc-600",
  info: "bg-zinc-100 text-zinc-700",
  warn: "bg-amber-100 text-amber-800",
  error: "bg-red-100 text-red-800",
};

export function Badge({ value }: { value: string }) {
  return (
    <span
      className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${
        BADGE[value] ?? "bg-zinc-100 text-zinc-700"
      }`}
    >
      {value}
    </span>
  );
}

export function PageTitle({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="mb-6">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {hint ? <p className="mt-1 text-sm text-zinc-600">{hint}</p> : null}
    </div>
  );
}

export function Card({
  title,
  children,
  className = "",
}: {
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-xl border border-zinc-200 bg-white p-5 shadow-sm ${className}`}>
      {title ? <h2 className="mb-3 text-sm font-medium text-zinc-500">{title}</h2> : null}
      {children}
    </section>
  );
}

export function Stat({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: ReactNode;
  tone?: "default" | "good" | "bad";
}) {
  const color =
    tone === "good" ? "text-emerald-700" : tone === "bad" ? "text-red-700" : "text-zinc-900";
  return (
    <Card>
      <div className="text-sm text-zinc-500">{label}</div>
      <div className={`mt-1 text-3xl font-semibold ${color}`}>{value}</div>
    </Card>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-zinc-300 bg-white p-8 text-center text-sm text-zinc-500">
      {children}
    </div>
  );
}

export function formatDateTime(value: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString("en-GB", {
    timeZone: "Asia/Karachi",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}
