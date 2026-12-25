"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { useThumb } from "@/lib/use-thumb";
import { BoardIcon, CrownIcon, PeopleIcon, PhotoIcon, SettingsIcon, TreeIcon } from "./icons";

/** Settings only fits on wide screens; everywhere else it is behind your picture, top right. */
const LINKS = [
  { href: "/tree", label: "Tree", Icon: TreeIcon },
  { href: "/people", label: "People", Icon: PeopleIcon },
  { href: "/board", label: "Board", Icon: BoardIcon },
  { href: "/photos", label: "Photos", Icon: PhotoIcon },
  { href: "/family", label: "Family heads", short: "Heads", Icon: CrownIcon },
  { href: "/settings", label: "Settings", Icon: SettingsIcon, wide: true },
];

/** Main navigation, along the top or as a floating bar on phones. Reading the URL is dynamic, so it streams in behind a plain fallback. */
export function NavLinks({ variant }: { variant: "top" | "bottom" }) {
  return (
    <Suspense fallback={<NavList variant={variant} path="" />}>
      <CurrentNav variant={variant} />
    </Suspense>
  );
}

function CurrentNav({ variant }: { variant: "top" | "bottom" }) {
  return <NavList variant={variant} path={usePathname()} />;
}

function NavList({ variant, path }: { variant: "top" | "bottom"; path: string }) {
  const current = LINKS.find(({ href }) => path === href || path.startsWith(href + "/"))?.href ?? "";
  const { box, thumb } = useThumb(current);
  const top = variant === "top";
  return (
    <nav aria-label="Main">
      <div ref={box} className={top ? "relative isolate flex items-center" : "glass relative isolate grid grid-cols-5 rounded-[26px] p-1"}>
        <span ref={thumb} aria-hidden="true" className={`thumb bg-ink/8 ${top ? "rounded-full" : "rounded-[22px]"}`} />
        {LINKS.filter((l) => top || !l.wide).map(({ href, label, short, Icon, wide }) => (
          <Link
            key={href}
            href={href}
            data-active={href === current || undefined}
            aria-current={href === current ? "page" : undefined}
            className={
              top
                ? `press flex h-10 items-center rounded-full px-3 text-[15px] font-medium whitespace-nowrap text-ink-2 hover:text-ink data-active:text-ink lg:px-4 ${wide ? "max-lg:hidden" : ""}`
                : "press flex h-14 flex-col items-center justify-center gap-0.5 rounded-[22px] text-[13px] font-medium text-ink-2 data-active:text-accent"
            }
          >
            {!top && <Icon size={22} />}
            {top ? label : (short ?? label)}
          </Link>
        ))}
      </div>
    </nav>
  );
}
