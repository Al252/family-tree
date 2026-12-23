import Link from "next/link";
import { Suspense } from "react";
import { hasRole, mustConfirmEmail, requirePageAccount } from "@/server/auth";
import { Avatar } from "@/components/Avatar";
import { BellIcon, LogoMark, SearchIcon } from "@/components/icons";
import { unreadCount } from "@/server/governance";
import { NavLinks } from "@/components/NavLinks";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-20 flex items-center gap-2.5 bg-forest px-3 py-2.5 md:gap-5 md:px-5">
        <Link href="/tree" aria-label="Family Tree" className="flex items-center gap-2.5 transition-transform duration-300 ease-spring hover:scale-105 md:w-[196px]">
          <LogoMark />
          <span className="hidden font-display text-[22px] text-white sm:inline">Family Tree</span>
        </Link>
        <form action="/people" role="search" className="flex h-11 max-w-[520px] min-w-0 flex-1 items-center gap-2.5 rounded-full bg-white px-4 focus-within:ring-4 focus-within:ring-sun">
          <SearchIcon className="text-muted" />
          <label htmlFor="global-search" className="sr-only">
            Search people
          </label>
          <input
            id="global-search"
            name="q"
            type="search"
            placeholder="Search people…"
            className="w-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
          />
        </form>
        <Suspense fallback={<div className="ml-auto" />}>
          <HeaderActions />
        </Suspense>
      </header>
      <div className="flex flex-1">
        <aside className="hidden w-[220px] shrink-0 bg-forest md:block">
          <div className="sticky top-16 p-3 pt-4">
            <NavLinks variant="side" />
          </div>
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
    <p role="status" className="bg-sun px-4 py-2.5 text-[15px] font-semibold text-ink md:px-6">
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
  return (
    <div className="ml-auto flex items-center gap-2.5 md:gap-4">
      {hasRole(me, "editor") && (
        <Link href="/people/new" className="btn-sun mb-0 hidden [--edge:0px] sm:inline-flex">
          Add person
        </Link>
      )}
      <InboxLink userId={me.id} />
      <Link
        href="/settings"
        title={`Signed in as ${me.name}`}
        aria-label={`Your account (${me.name})`}
        className="blinks shrink-0 rounded-full ring-3 ring-white/25 transition-transform duration-300 ease-spring hover:scale-110 hover:ring-sun"
      >
        <Avatar name={me.name} size={42} />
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
      className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white hover:bg-forest-2"
    >
      <BellIcon size={23} />
      {n > 0 && (
        <span className="absolute -top-0.5 -right-0.5 flex h-5.5 min-w-5.5 items-center justify-center rounded-full bg-coral px-1 text-xs font-extrabold text-ink ring-3 ring-forest">
          {n > 9 ? "9+" : n}
        </span>
      )}
    </Link>
  );
}
