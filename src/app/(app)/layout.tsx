import Link from "next/link";
import { Suspense } from "react";
import { hasRole, mustConfirmEmail, requirePageAccount } from "@/server/auth";
import { BellIcon, LogoMark, SearchIcon } from "@/components/icons";
import { unreadCount } from "@/server/governance";
import { NavLinks } from "@/components/NavLinks";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-line bg-surface px-4 py-3 md:gap-4 md:px-6">
        <Link href="/tree" className="flex items-center gap-2.5 text-accent">
          <LogoMark />
          <span className="hidden font-display text-xl font-semibold text-ink sm:inline">Family Tree</span>
        </Link>
        <form action="/people" role="search" className="flex h-10 max-w-[520px] flex-1 items-center gap-2 rounded-[10px] border border-line-strong bg-[#f8f9f7] px-3">
          <SearchIcon className="text-muted" />
          <label htmlFor="global-search" className="sr-only">
            Search people
          </label>
          <input
            id="global-search"
            name="q"
            type="search"
            placeholder="Search people…"
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted"
          />
        </form>
        <Suspense fallback={<div className="ml-auto" />}>
          <HeaderActions />
        </Suspense>
      </header>
      <div className="flex flex-1">
        <aside className="hidden w-[200px] shrink-0 border-r border-line bg-surface p-3 pt-5 md:block">
          <NavLinks variant="side" />
        </aside>
        <div className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0">
          <Suspense fallback={null}>
            <ConfirmEmailBanner />
          </Suspense>
          {children}
        </div>
      </div>
      <div className="fixed inset-x-0 bottom-0 z-20 md:hidden">
        <NavLinks variant="bottom" />
      </div>
    </div>
  );
}

/** Members can keep using their tree, but get no notices by email until they confirm. */
async function ConfirmEmailBanner() {
  const me = await requirePageAccount();
  if (!me.treeId || !mustConfirmEmail(me)) return null;
  return (
    <p role="status" className="border-b border-line bg-accent-soft px-4 py-2.5 text-sm text-accent-strong md:px-6">
      Confirm your email address so you don’t miss approvals and deadlines.{" "}
      <Link href="/settings" className="font-semibold underline">
        Confirm it
      </Link>
    </p>
  );
}

/** "Add person" for editors, and who is signed in. Reads the session, so it streams in. */
async function HeaderActions() {
  const me = await requirePageAccount();
  const initials = me.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
  return (
    <div className="ml-auto flex items-center gap-3">
      {hasRole(me, "editor") && (
        <Link href="/people/new" className="btn-outline hidden sm:inline-flex">
          Add person
        </Link>
      )}
      <InboxLink userId={me.id} />
      <Link
        href="/settings"
        title={`Signed in as ${me.name}`}
        aria-label={`Your account (${me.name})`}
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-sm font-semibold text-accent-strong hover:ring-2 hover:ring-accent/30"
      >
        {initials || "?"}
      </Link>
    </div>
  );
}

async function InboxLink({ userId }: { userId: string }) {
  const n = await unreadCount(userId);
  return (
    <Link
      href="/inbox"
      aria-label={n ? `Inbox, ${n} unread` : "Inbox"}
      className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-ink-2 hover:bg-ground"
    >
      <BellIcon size={20} />
      {n > 0 && (
        <span className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold text-white">
          {n > 9 ? "9+" : n}
        </span>
      )}
    </Link>
  );
}
