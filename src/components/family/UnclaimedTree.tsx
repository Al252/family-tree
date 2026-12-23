import { connection } from "next/server";
import { ClaimFamilyForm } from "@/components/family/JoinForms";
import { familyPasswordSet } from "@/lib/session";
import { orphanedTrees } from "@/server/members";

/**
 * Shown while the tree from before accounts has no owner. It says nothing about who is in it, because anyone
 * who signs up can see this. Without APP_PASSWORD it explains how to turn claiming on, rather than hiding the
 * tree and leaving whoever runs the site to think it was deleted.
 */
export async function UnclaimedTree() {
  await connection();
  if (!(await orphanedTrees()).length) return null;
  return (
    <section className="card border-accent/40 p-6">
      <h2 className="text-lg font-semibold">Looking for this site’s original family tree?</h2>
      {familyPasswordSet() ? (
        <>
          <p className="mt-1 mb-4 text-sm text-muted">
            It’s still here, waiting for an owner. If you set up this site, enter the family password you used to sign in with before accounts
            (APP_PASSWORD in Vercel). You can do this even if you’ve already started another family.
          </p>
          <ClaimFamilyForm />
        </>
      ) : (
        <p className="mt-1 text-sm text-muted">
          It’s still here, waiting for an owner. If you set up this site, add APP_PASSWORD in Vercel (Settings › Environment Variables) with any
          password you choose, redeploy, then come back here and enter it.
        </p>
      )}
    </section>
  );
}
