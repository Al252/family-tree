import Link from "next/link";
import { Contact, LegalPage, Operator } from "@/components/legal/LegalPage";
import { LEGAL, MIN_AGE } from "@/lib/legal";

export const metadata = { title: "Terms" };

export default function TermsPage() {
  return (
    <LegalPage title="Terms of use">
      <Operator />
      <p>By creating an account you agree to these terms.</p>

      <h2>Your account</h2>
      <ul>
        <li>You must be {MIN_AGE} or older.</li>
        <li>Use your real name, because family heads rely on it to decide who joins.</li>
        <li>Keep your password to yourself. You’re responsible for what is done with your account.</li>
      </ul>

      <h2>Adding other people</h2>
      <p>You’re trusted with your relatives’ details, so:</p>
      <ul>
        <li>Tell living relatives you’re adding them, and leave out anything they wouldn’t want the family to see.</li>
        <li>Ask a parent or guardian before adding a child.</li>
        <li>Don’t record sensitive things about living people, such as health, religion or criminal history, unless they’ve agreed.</li>
        <li>Only upload photos and documents you’re allowed to share.</li>
        <li>If someone asks to be taken off the tree, or to have something corrected, do it promptly.</li>
      </ul>
      <p>
        Anyone can also ask us directly through the{" "}
        <Link href="/removal" className="link">
          removal page
        </Link>
        . We may pass that on to the family’s heads, or remove the details ourselves.
      </p>

      <h2>What isn’t allowed</h2>
      <ul>
        <li>Pretending to be someone else, or joining a family that isn’t yours.</li>
        <li>Harassing people, or using what you see on a tree to do so.</li>
        <li>Copying a family’s details to publish or sell them.</li>
        <li>Anything illegal, or trying to break into or overload the site.</li>
      </ul>

      <h2>Your content</h2>
      <p>
        What you add stays yours. You let us store it and show it to your family’s members, which is all we use it for. A tree is shared, so other
        members, its owners and family heads can edit it, and what you added stays with the family if you leave.
      </p>

      <h2>Owners and family heads</h2>
      <p>
        They decide who joins, what each member can do and which edits are approved, and heads can delete board messages they can see. Owners look into messages that are reported. We don’t normally step into family disagreements, but we may act to
        protect someone’s privacy or safety.
      </p>

      <h2>The pilot</h2>
      <p>
        The site is new and free to use for now. Things may change, break or go offline, so download a copy of your tree from Import / export now and
        then. If we ever charge or close the site, we’ll tell you first and give you time to take your data with you.
      </p>

      <h2>Ending your account</h2>
      <p>You can delete your account in Settings at any time. We may suspend or remove an account that breaks these terms or puts others at risk.</p>

      <h2>Responsibility</h2>
      <p>
        We run the site with reasonable care, but we don’t promise that it’s always available or that what families enter is accurate. As far as the law
        allows, we aren’t responsible for losses we couldn’t reasonably have foreseen. Nothing here takes away rights the law gives you.
      </p>
      {LEGAL.country && <p>These terms follow the law of {LEGAL.country}.</p>}

      <h2>Changes and contact</h2>
      <p>If we change these terms in a way that matters, we’ll tell you by email or in the app first.</p>
      <Contact />
    </LegalPage>
  );
}
