import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { asc, eq, and, isNull, gt } from "drizzle-orm";
import { logout, logoutEverywhere } from "@/app/actions/auth";
import { changeRole, removeMember, revokeInvite } from "@/app/actions/members";
import { PasswordForm, ProfileForm } from "@/components/account/AccountForms";
import { InviteForm, ResetLinkButton, RoleSelect } from "@/components/account/MemberControls";
import { ConfirmButton } from "@/components/people/ConfirmButton";
import { db, schema } from "@/db";
import { ROLE_HINTS, ROLE_LABELS, currentUser, hasRole, requirePageAccount } from "@/server/auth";
import { FamilyForm } from "@/components/family/FamilyForm";
import { familyHeads } from "@/server/governance";
import { familyAccounts } from "@/server/members";
import { checkStorage } from "@/server/storage";
import { countPeople, getTree } from "@/server/tree";

export const metadata = { title: "Settings" };

async function TreeSettings() {
  const me = await currentUser();
  if (!me?.treeId) return null;
  const tree = await getTree();
  const n = await countPeople(tree.id);
  const heads = await familyHeads(tree.id);
  const canEdit = me.role === "owner" || heads.some((h) => h.id === me.id);
  return (
    <section className="card flex flex-col gap-4 p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Family</h2>
        <span className="text-sm text-muted">{n} people</span>
      </div>
      <FamilyForm name={tree.name} surname={tree.surname ?? ""} origin={tree.origin ?? ""} canEdit={canEdit} />
      <p className="text-xs text-muted">
        Family heads: {heads.map((h) => h.name).join(", ") || "none yet"}. People outside the family only see the name, surname, place of
        origin and heads, never the tree.
      </p>
    </section>
  );
}

export default function SettingsPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-4 md:p-8">
      <h1 className="font-display text-2xl font-semibold md:text-[28px]">Settings</h1>
      <Suspense fallback={<section className="card p-6 text-sm text-muted">Loading your account…</section>}>
        <AccountSettings />
      </Suspense>
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <TreeSettings />
      </Suspense>
      <Suspense fallback={<section className="card p-6 text-sm text-muted">Checking photo storage…</section>}>
        <StorageSettings />
      </Suspense>
      <Suspense fallback={null}>
        <MembersSettings />
      </Suspense>
    </main>
  );
}

async function StorageSettings() {
  await connection();
  const me = await currentUser();
  if (me?.role !== "owner") return null;
  const r = await checkStorage();
  return (
    <section className="card p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Photo storage</h2>
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${r.ok ? "bg-accent/10 text-accent" : "bg-red-50 text-red-700"}`}
        >
          {r.ok ? "Working" : "Not working"}
        </span>
      </div>
      <p className="mt-2 text-sm text-muted">{r.ok ? `Photos are saved to ${r.detail}.` : r.detail}</p>
      {!r.ok && (
        <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm">
          <li>In Supabase, open Project Settings › API Keys and copy the secret key (starts with sb_secret_).</li>
          <li>In Vercel, open the project › Settings › Environment Variables and add SUPABASE_SERVICE_ROLE_KEY with that key.</li>
          <li>Redeploy from the Deployments tab, then reload this page.</li>
        </ol>
      )}
    </section>
  );
}

async function AccountSettings() {
  const me = await requirePageAccount();
  return (
    <section className="card flex flex-col gap-6 p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Your account</h2>
        {me.role && (
          <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-medium text-accent-strong" title={ROLE_HINTS[me.role]}>
            {ROLE_LABELS[me.role]}
          </span>
        )}
      </div>
      <ProfileForm name={me.name} email={me.email} />
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5 text-sm">
        <span>
          <span className="font-semibold">You on the tree: </span>
          {!me.treeId ? <span className="text-muted">you’re not in a family yet</span> : me.personId ? "linked" : <span className="text-muted">not linked yet</span>}
        </span>
        <div className="flex gap-2">
          {me.treeId && (
            <Link href="/me" className="btn-secondary">
              {me.personId ? "View" : "Find yourself"}
            </Link>
          )}
          <Link href="/join" className="btn-secondary">
            Your families
          </Link>
        </div>
      </div>
      <div className="border-t border-line pt-5">
        <h3 className="mb-3 text-sm font-semibold">Password</h3>
        <PasswordForm />
      </div>
      <div className="flex flex-wrap gap-3 border-t border-line pt-5">
        <form action={logout}>
          <button className="btn-secondary">Sign out</button>
        </form>
        <form action={logoutEverywhere}>
          <button className="btn-outline">Sign out on all devices</button>
        </form>
      </div>
    </section>
  );
}

async function MembersSettings() {
  const me = await currentUser();
  if (!me?.treeId) return null;
  const { accountTokens } = schema;
  const members = await familyAccounts(me.treeId);

  if (!hasRole(me, "owner")) {
    return (
      <section className="card p-6">
        <h2 className="text-lg font-semibold">Family members</h2>
        <ul className="mt-3 flex flex-col divide-y divide-line">
          {members.map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <span className="font-medium">{m.name}</span>
              <span className="text-muted">{ROLE_LABELS[m.role]}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-muted">Ask an owner to invite someone or change access.</p>
      </section>
    );
  }

  const invites = await db
    .select()
    .from(accountTokens)
    .where(and(eq(accountTokens.kind, "invite"), eq(accountTokens.treeId, me.treeId), isNull(accountTokens.usedAt), gt(accountTokens.expiresAt, new Date())))
    .orderBy(asc(accountTokens.createdAt));
  const owners = members.filter((m) => m.role === "owner").length;
  const fmt = (d: Date | null) => (d ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "never");

  return (
    <section className="card flex flex-col gap-5 p-6">
      <div>
        <h2 className="text-lg font-semibold">Family members</h2>
        <p className="mt-1 text-sm text-muted">
          Owners manage access, editors can add and change people and photos, viewers can only look.
        </p>
      </div>
      <ul className="flex flex-col divide-y divide-line">
        {members.map((m) => {
          const lastOwner = m.role === "owner" && owners === 1;
          return (
            <li key={m.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">
                  {m.name}
                  {m.id === me.id && <span className="font-normal text-muted"> (you)</span>}
                </p>
                <p className="truncate text-xs text-muted">{m.email}</p>
                <p className="text-xs text-muted">Last signed in {fmt(m.lastSignInAt)}</p>
                {m.id !== me.id && (
                  <div className="mt-1">
                    <ResetLinkButton userId={m.id} />
                  </div>
                )}
              </div>
              <div className="flex items-center gap-3">
                <RoleSelect action={changeRole.bind(null, m.id)} role={m.role} disabled={lastOwner} />
                {m.id !== me.id && !lastOwner && (
                  <ConfirmButton
                    action={removeMember.bind(null, m.id)}
                    label="Remove"
                    className="text-sm text-danger hover:underline"
                    prompt={`Remove ${m.name}?`}
                    confirmLabel="Remove"
                  />
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <div className="border-t border-line pt-5">
        <h3 className="mb-3 text-sm font-semibold">Invite someone</h3>
        <InviteForm />
      </div>

      {invites.length > 0 && (
        <div>
          <h3 className="mb-2 text-sm font-semibold">Unused invite links</h3>
          <ul className="flex flex-col divide-y divide-line text-sm">
            {invites.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3 py-2">
                <span>
                  {i.note ?? "Invite"} · {ROLE_LABELS[i.role ?? "viewer"]} · <span className="text-muted">expires {fmt(i.expiresAt)}</span>
                </span>
                <ConfirmButton action={revokeInvite.bind(null, i.id)} label="Cancel" className="text-xs text-muted hover:text-danger hover:underline" prompt="Cancel link?" confirmLabel="Cancel it" />
              </li>
            ))}
          </ul>
        </div>
      )}

    </section>
  );
}
