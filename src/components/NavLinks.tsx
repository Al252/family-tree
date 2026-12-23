"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { CrownIcon, PeopleIcon, PhotoIcon, PlayIcon, SettingsIcon, TransferIcon, TreeIcon } from "./icons";

const LINKS = [
  { href: "/tree", label: "Tree", Icon: TreeIcon },
  { href: "/people", label: "People", Icon: PeopleIcon },
  { href: "/play", label: "Play", Icon: PlayIcon },
  { href: "/photos", label: "Photos", Icon: PhotoIcon },
  { href: "/family", label: "Family heads", short: "Heads", Icon: CrownIcon },
  // On phones this lives in Settings, to keep the bar to six.
  { href: "/import", label: "Import / export", Icon: TransferIcon, sideOnly: true },
  { href: "/settings", label: "Settings", Icon: SettingsIcon },
];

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
      <nav aria-label="Main" className="grid grid-cols-6 bg-forest px-1 pb-[env(safe-area-inset-bottom)] md:hidden">
        {LINKS.filter((l) => !l.sideOnly).map(({ href, label, short, Icon }) => (
          <Link
            key={href}
            href={href}
            aria-current={active(href) ? "page" : undefined}
            className={`flex h-16 flex-col items-center justify-center gap-0.5 text-xs font-bold ${active(href) ? "text-sun" : "text-white/85"}`}
          >
            <span className={`flex h-8 w-12 items-center justify-center rounded-full transition-all duration-300 ease-spring ${active(href) ? "bg-sun text-ink" : ""}`}>
              <Icon size={20} />
            </span>
            {short ?? label}
          </Link>
        ))}
      </nav>
    );
  }
  return (
    <nav aria-label="Main" className="flex flex-col gap-1.5">
      {LINKS.map(({ href, label, Icon }) => (
        <Link
          key={href}
          href={href}
          aria-current={active(href) ? "page" : undefined}
          className={`group flex h-12 items-center gap-3 rounded-2xl px-3.5 text-[15px] font-extrabold transition-colors ${
            active(href) ? "bg-sun text-ink" : "text-white/90 hover:bg-forest-2 hover:text-white"
          }`}
        >
          <Icon size={22} className="shrink-0 transition-transform duration-300 ease-spring group-hover:-rotate-8 group-hover:scale-115" />
          {label}
        </Link>
      ))}
    </nav>
  );
}
