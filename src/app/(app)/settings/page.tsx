import Link from "next/link";
import { Suspense } from "react";
import { HoppingBird } from "@/components/PageHero";
import { PageHero } from "@/components/PageHero";
import { connection } from "next/server";
import { asc, eq, and, isNull, gt } from "drizzle-orm";
import { logout, logoutEverywhere } from "@/app/actions/auth";
import { changeRole, removeMember, revokeInvite } from "@/app/actions/members";
import { PasswordForm, ProfileForm } from "@/components/account/AccountForms";
import { InviteForm, ResetLinkButton, RoleSelect } from "@/components/account/MemberControls";
import { Avatar } from "@/components/Avatar";
import { ConfirmButton } from "@/components/people/ConfirmButton";
import { db, schema } from "@/db";
import { DeleteAccountForm, EmailNoticesForm, ResendButton, TestEmailButton } from "@/components/account/EmailForms";
import { deletionPlan } from "@/server/account-deletion";
import { pendingEmailChange } from "@/server/account-links";
import { emailEnabled, emailSettings } from "@/server/email";
import { ROLE_HINTS, ROLE_LABELS, currentUser, hasRole, mustConfirmEmail, requirePageAccount } from "@/server/auth";
import { LegalLinks } from "@/components/legal/LegalLinks";
import { FamilyForm } from "@/components/family/FamilyForm";
import { familyHeads } from "@/server/governance";
import { familyAccounts, isSiteOwner, siteOperatorId } from "@/server/members";
import { countOpenRequests } from "@/server/privacy-requests";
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
        <h2 className="font-display text-[22px] leading-tight">Family</h2>
        <span className="text-sm text-muted">
          {n} {n === 1 ? "person" : "people"}
        </span>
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
    <main>
      <PageHero title="Settings" field="lilac" birds={["Tinker", "Spanner", "Cog"]} />
      <div className="mx-auto w-full max-w-3xl px-4 pt-2 pb-10 md:px-8 flex flex-col gap-6">
        <Suspense fallback={<section className="card p-6 text-sm text-muted">Loading your account…</section>}>
          <AccountSettings />
        </Suspense>
        <Suspense fallback={<HoppingBird />}>
          <TreeSettings />
        </Suspense>
        <Suspense fallback={<section className="card p-6 text-sm text-muted">Checking photo storage…</section>}>
          <StorageSettings />
        </Suspense>
        <Suspense fallback={null}>
          <EmailSettings />
        </Suspense>
        <Suspense fallback={null}>
          <PrivacyRequests />
        </Suspense>
        <Suspense fallback={null}>
          <MembersSettings />
        </Suspense>
        <Suspense fallback={null}>
          <DeleteAccount />
        </Suspense>
        <section className="card flex flex-wrap items-center justify-between gap-3 p-6 md:hidden">
          <h2 className="font-display text-[22px] leading-tight">Import or export the tree</h2>
          <Link href="/import" className="btn-secondary">
            Open
          </Link>
        </section>
        <LegalLinks />
      </div>
    </main>
  );
}

async function StorageSettings() {
  await connection();
  const me = await currentUser();
  if (!me || !(await isSiteOwner(me.id))) return null;
  const r = await checkStorage();
  return (
    <section className="card p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-[22px] leading-tight">Photo storage</h2>
        <span className={`chip ${r.ok ? "bg-accent-soft text-accent-strong" : "bg-danger-soft text-danger"}`}>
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

/** For whoever runs the site: is email set up, and does it arrive? */
async function EmailSettings() {
  await connection();
  const me = await currentUser();
  if (!me || !(await isSiteOwner(me.id))) return null;
  const s = emailSettings();
  const daily = !!process.env.CRON_SECRET;
  return (
    <section className="card p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-[22px] leading-tight">Email</h2>
        <span className={`chip ${s && daily ? "bg-accent-soft text-accent-strong" : "bg-danger-soft text-danger"}`}>
          {!s ? "Not set up" : daily ? "Set up" : "Reminders off"}
        </span>
      </div>
      {s ? (
        <>
          <p className="mt-2 mb-4 text-sm text-muted">
            Sent through {s.host} as {s.from}.
          </p>
          <TestEmailButton />
        </>
      ) : (
        <p className="mt-2 text-sm text-muted">
          Add SMTP_USER and SMTP_PASSWORD in Vercel (Settings › Environment Variables) and redeploy. Until then, nobody is asked to confirm
          their email, reset links are shared by hand, and notices show only in the inbox.
        </p>
      )}
      {!daily && <p className="mt-3 text-sm text-danger">Add CRON_SECRET in Vercel too, or deadline reminders won’t go out.</p>}
    </section>
  );
}

/** For the one account that handles requests from the public removal form. */
async function PrivacyRequests() {
  await connection();
  const me = await currentUser();
  if (!me || (await siteOperatorId()) !== me.id) return null;
  const n = await countOpenRequests();
  return (
    <section className="card flex flex-wrap items-center justify-between gap-3 p-6">
      <div>
        <h2 className="font-display text-[22px] leading-tight">Privacy requests</h2>
        <p className="mt-1 text-sm text-muted">
          {n ? `${n} waiting for you` : "None waiting"}. People send these from the removal page, for any family on this site.
        </p>
      </div>
      <Link href="/requests" className="btn-secondary">
        Open
      </Link>
    </section>
  );
}

async function DeleteAccount() {
  const me = await requirePageAccount();
  const plan = await deletionPlan(me.id);
  return (
    <section className="card p-6">
      <h2 className="mb-1 font-display text-[22px] leading-tight">Delete your account</h2>
      <DeleteAccountForm plan={plan} />
    </section>
  );
}

async function AccountSettings() {
  const me = await requirePageAccount();
  const pendingEmail = await pendingEmailChange(me.id, me.email);
  const [prefs] = await db.select({ notices: schema.users.emailNotices }).from(schema.users).where(eq(schema.users.id, me.id));
  return (
    <section className="card flex flex-col gap-6 p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-[22px] leading-tight">Your account</h2>
        {me.role && (
          <span className="chip bg-accent-soft text-accent-strong" title={ROLE_HINTS[me.role]}>
            {ROLE_LABELS[me.role]}
          </span>
        )}
      </div>
      <div className="flex flex-col gap-3">
        <ProfileForm key={me.email} name={me.name} email={me.email} />
        {pendingEmail && <p className="text-sm text-muted">Waiting for you to confirm {pendingEmail}. Open the link we sent there.</p>}
        {mustConfirmEmail(me) && (
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="text-danger">This email address isn’t confirmed yet.</span>
            <ResendButton />
          </div>
        )}
        {emailEnabled() && <EmailNoticesForm on={prefs.notices} />}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5 text-sm">
        <span>
          <span className="font-semibold">You on the tree: </span>
          {!me.treeId ? (
            <span className="text-muted">you’re not in a family yet</span>
          ) : me.personId ? (
            "linked"
          ) : (
            <span className="text-muted">not linked yet</span>
          )}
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
        <h2 className="font-display text-[22px] leading-tight">Family members</h2>
        <ul className="mt-3 flex flex-col divide-y divide-line">
          {members.map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <Avatar name={m.name} />
              <span className="flex-1 font-medium">{m.name}</span>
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
    .where(
      and(
        eq(accountTokens.kind, "invite"),
        eq(accountTokens.treeId, me.treeId),
        isNull(accountTokens.usedAt),
        gt(accountTokens.expiresAt, new Date()),
      ),
    )
    .orderBy(asc(accountTokens.createdAt));
  const owners = members.filter((m) => m.role === "owner").length;
  const fmt = (d: Date | null) => (d ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "never");

  return (
    <section className="card flex flex-col gap-5 p-6">
      <div>
        <h2 className="font-display text-[22px] leading-tight">Family members</h2>
        <p className="mt-1 text-sm text-muted">
          Owners manage access, editors can add and change people and photos, viewers can only look.
        </p>
      </div>
      <ul className="flex flex-col divide-y divide-line">
        {members.map((m) => {
          const lastOwner = m.role === "owner" && owners === 1;
          return (
            <li key={m.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-start sm:justify-between">
              <Avatar name={m.name} size={48} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">
                  {m.name}
                  {m.id === me.id && <span className="font-normal text-muted"> (you)</span>}
                </p>
                <p className="truncate text-xs text-muted">{m.email}</p>
                <p className="text-xs text-muted">Last signed in {fmt(m.lastSignInAt)}</p>
                {m.id !== me.id && !(emailEnabled() && m.emailVerifiedAt) && (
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
                <ConfirmButton
                  action={revokeInvite.bind(null, i.id)}
                  label="Cancel"
                  className="text-xs text-muted hover:text-danger hover:underline"
                  prompt="Cancel link?"
                  confirmLabel="Cancel it"
                />
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
