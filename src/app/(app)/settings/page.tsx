import { Suspense } from "react";
import { connection } from "next/server";
import { logout } from "@/app/actions/auth";
import { renameTree } from "@/app/actions/settings";
import { authEnabled } from "@/lib/session";
import { checkStorage } from "@/server/storage";
import { countPeople, getTree } from "@/server/tree";

export const metadata = { title: "Settings" };

async function TreeSettings() {
  const tree = await getTree();
  const n = await countPeople(tree.id);
  return (
    <form action={renameTree} className="card flex flex-col gap-3 p-6">
      <h2 className="text-lg font-semibold">Tree</h2>
      <label htmlFor="tree-name" className="label">
        Name
      </label>
      <div className="flex gap-2">
        <input id="tree-name" name="name" defaultValue={tree.name} className="field" required />
        <button className="btn-primary">Save</button>
      </div>
      <p className="text-sm text-muted">{n} people</p>
    </form>
  );
}

export default function SettingsPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-4 md:p-8">
      <h1 className="font-display text-2xl font-semibold md:text-[28px]">Settings</h1>
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <TreeSettings />
      </Suspense>
      <Suspense fallback={<section className="card p-6 text-sm text-muted">Checking photo storage…</section>}>
        <StorageSettings />
      </Suspense>
      <Suspense fallback={null}>
        <SignInSettings />
      </Suspense>
    </main>
  );
}

async function SignInSettings() {
  // Read the password setting at request time, not when the page is built.
  await connection();
  return (
      <section className="card p-6">
        <h2 className="text-lg font-semibold">Sign-in</h2>
        {authEnabled() ? (
          <form action={logout} className="mt-3">
            <p className="mb-3 text-sm text-muted">The app is protected by a shared family password (APP_PASSWORD).</p>
            <button className="btn-secondary">Sign out</button>
          </form>
        ) : (
          <p className="mt-2 text-sm text-muted">
            No password is set, so anyone who can reach this app can see it. Set APP_PASSWORD before putting it online.
          </p>
        )}
      </section>
  );
}

async function StorageSettings() {
  await connection();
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
