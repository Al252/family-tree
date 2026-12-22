"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CrownIcon, PeopleIcon, PhotoIcon, SettingsIcon, TransferIcon, TreeIcon } from "./icons";

const LINKS = [
  { href: "/tree", label: "Tree", Icon: TreeIcon },
  { href: "/people", label: "People", Icon: PeopleIcon },
  { href: "/photos", label: "Photos", Icon: PhotoIcon },
  { href: "/family", label: "Family heads", Icon: CrownIcon },
  { href: "/import", label: "Import / export", Icon: TransferIcon },
  { href: "/settings", label: "Settings", Icon: SettingsIcon },
];

import { Suspense } from "react";

/** Nav with the current page highlighted. Reading the URL is dynamic, so it streams in behind a plain fallback. */
export function NavLinks({ variant }: { variant: "side" | "bottom" }) {
  return (
    <Suspense fallback={<NavList variant={variant} path="" />}>
      <CurrentNav variant={variant} />
    </Suspense>
  );
}

function CurrentNav({ variant }: { variant: "side" | "bottom" }) {
  return <NavList variant={variant} path={usePathname()} />;
}

function NavList({ variant, path }: { variant: "side" | "bottom"; path: string }) {
  const active = (href: string) => path === href || path.startsWith(href + "/");
  if (variant === "bottom") {
    return (
      <nav aria-label="Main" className="grid grid-cols-6 border-t border-line bg-surface md:hidden">
        {LINKS.map(({ href, label, Icon }) => (
          <Link
            key={href}
            href={href}
            aria-current={active(href) ? "page" : undefined}
            className={`flex min-h-14 flex-col items-center justify-center gap-1 text-[11px] ${active(href) ? "font-semibold text-accent" : "text-muted"}`}
          >
            <Icon />
            {label.split(" ")[0]}
          </Link>
        ))}
      </nav>
    );
  }
  return (
    <nav aria-label="Main" className="flex flex-col gap-1">
      {LINKS.map(({ href, label, Icon }) => (
        <Link
          key={href}
          href={href}
          aria-current={active(href) ? "page" : undefined}
          className={`flex h-11 items-center gap-2.5 rounded-[10px] px-3 text-sm ${
            active(href) ? "bg-accent-soft font-semibold text-accent-strong" : "text-ink-2 hover:bg-ground"
          }`}
        >
          <Icon />
          {label}
        </Link>
      ))}
    </nav>
  );
}
