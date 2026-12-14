"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Overview" },
  { href: "/rates", label: "Daily Rates" },
  { href: "/rules", label: "Video Rules" },
  { href: "/custom", label: "Custom Videos" },
  { href: "/keywords", label: "Keywords & Platforms" },
  { href: "/promotions", label: "Promotions" },
  { href: "/guests", label: "Guest People" },
  { href: "/insights", label: "Insights" },
  { href: "/proposals", label: "Approvals" },
  { href: "/queue", label: "Video Queue" },
  { href: "/published", label: "Published Videos" },
  { href: "/logs", label: "Error Logs" },
  { href: "/settings", label: "System Settings" },
];

export function Nav() {
  const pathname = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto md:flex-col md:overflow-visible">
      {LINKS.map((link) => {
        const active =
          link.href === "/" ? pathname === "/" : pathname.startsWith(link.href);
        return (
          <Link
            key={link.href}
            href={link.href}
            className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition ${
              active
                ? "bg-emerald-700 text-white"
                : "text-zinc-700 hover:bg-emerald-50 hover:text-emerald-900"
            }`}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
