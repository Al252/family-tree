import Link from "next/link";
import { Suspense } from "react";
import { hasRole, mustConfirmEmail, requirePageAccount } from "@/server/auth";
import { OwnAmbient } from "@/components/Ambient";
import { Avatar } from "@/components/Avatar";
import { BellIcon, PlusIcon } from "@/components/icons";
import { savedLook } from "@/server/look";
import { Logo, LogoMark } from "@/components/Logo";
import { unreadCount } from "@/server/governance";
import { NavLinks } from "@/components/NavLinks";
import { Spotlight } from "@/components/Spotlight";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <Suspense fallback={null}>
        <Backdrop />
      </Suspense>
      <header
        style={{ viewTransitionName: "site-bar" }}
        className="sticky top-0 z-20 flex h-16 items-center gap-2 bg-ground/62 px-3 backdrop-blur-md backdrop-saturate-150 md:gap-4 md:px-5"
      >
        <Link href="/tree" aria-label="Heritage" className="press flex items-center gap-2.5 rounded-lg">
          <span className="lg:hidden">
            <LogoMark size={34} />
          </span>
          <span className="max-lg:hidden">
            <Logo />
          </span>
        </Link>
        <div className="mx-auto hidden md:block lg:absolute lg:left-1/2 lg:-translate-x-1/2">
          <NavLinks variant="top" />
        </div>
        <Suspense fallback={<div className="ml-auto" />}>
          <HeaderActions />
        </Suspense>
      </header>
      <div className="flex min-w-0 flex-1 flex-col pb-24 md:pb-0">
        <Suspense fallback={null}>
          <ConfirmEmailBanner />
        </Suspense>
        {children}
      </div>
      <div className="tab-bar fixed inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-20 md:hidden">
        <NavLinks variant="bottom" />
      </div>
    </div>
  );
}

async function Backdrop() {
  const me = await requirePageAccount();
  return <OwnAmbient userId={me.id} saved={await savedLook(me.id)} />;
}

/** Members can keep using their tree, but get no notices by email until they confirm. */
async function ConfirmEmailBanner() {
  const me = await requirePageAccount();
  if (!me.treeId || !mustConfirmEmail(me)) return null;
  return (
    <p role="status" className="relative z-10 bg-notice px-4 py-2.5 text-center text-sm text-notice-ink md:px-6">
      Confirm your email address so you don’t miss approvals and deadlines.{" "}
      <Link href="/settings" className="font-medium underline">
        Confirm it
      </Link>
    </p>
  );
}

/** Search, "Add person" for editors, and who is signed in. Reads the session, so it streams in. */
async function HeaderActions() {
  const me = await requirePageAccount();
  const canAdd = hasRole(me, "editor");
  return (
    <div className="ml-auto flex items-center gap-1 md:gap-1.5">
      {me.treeId && <Spotlight canAdd={canAdd} />}
      {canAdd && (
        <Link
          href="/people/new"
          aria-label="Add person"
          title="Add person"
          className="press flex h-11 w-11 items-center justify-center rounded-full hover:bg-ink/6"
        >
          <PlusIcon size={22} />
        </Link>
      )}
      <InboxLink userId={me.id} />
      <Link href="/settings" title={`Signed in as ${me.name}`} aria-label={`Your account (${me.name})`} className="press ml-1 shrink-0 rounded-full">
        <Avatar name={me.name} size={36} />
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
      className="press relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-ink/6"
    >
      <BellIcon size={21} />
      {n > 0 && (
        <span className="absolute top-1 right-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#d7332a] px-1 text-[13px] leading-none font-semibold text-white">
          {n > 9 ? "9+" : n}
        </span>
      )}
    </Link>
  );
}
