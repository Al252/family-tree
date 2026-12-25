import Link from "next/link";
import { Contact, LegalPage, Operator } from "@/components/legal/LegalPage";
import { ANSWER_DAYS, CLOSED_DAYS, MIN_AGE, UNCONFIRMED_DAYS } from "@/lib/legal";

export const metadata = { title: "Privacy policy" };

/** Describes what the code does. If the app starts storing or sharing something new, change this too. */
export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy">
      <Operator />
      <p>
        Families use this site to build private family trees. That means we hold details about people with accounts, and about relatives who may
        never have heard of us. This page covers both.
      </p>

      <h2>If you’re on a tree but have no account</h2>
      <p>
        A relative added you. They may have entered your name, surname at birth, nickname, sex, dates and places of birth or other events, your
        parents, partners and children, a description of who you are, notes, and photos or documents. We got all of it from them, or from a family tree file they imported.
      </p>
      <p>
        You can{" "}
        <Link href="/removal" className="link">
          ask to be removed, corrected, or sent a copy
        </Link>
        . You don’t need an account and it’s free.
      </p>

      <h2>If you have an account</h2>
      <ul>
        <li>Your name, email address and password. The password is stored scrambled, so we can’t read it.</li>
        <li>When you last signed in, your email settings, the background you picked, the families you belong to, your role in each, and which person on the tree is you.</li>
        <li>What you write when you ask to join a family, edits you send for approval, votes on a change of family head, and your notices.</li>
        <li>Messages, replies and hearts you leave on a family’s message board, who each is for, and when you wrote them. If you report a message, your reason too.</li>
        <li>Whatever you add to a tree.</li>
      </ul>
      <p>
        Photos you upload are kept much as they are. A photo file can hold hidden details, such as where and when it was taken, and family members
        who download it get those too.
      </p>

      <h2>Who can see it</h2>
      <ul>
        <li>
          <strong>Members of the family</strong> see everything on that family’s tree, including living people and children, and can download a copy
          of it. They also see each other’s names. Owners also see members’ email addresses and when they last signed in.
        </li>
        <li>
          <strong>Messages on the board</strong> are seen by the group they were written for: the whole family, a branch, or the family’s heads. That means
          whoever is in that group at the time, so someone who joins later sees earlier messages. You always see replies to your own. Owners don’t see a
          branch’s messages unless they’re in it. If someone reports a message, the owners can read that conversation, and see who reported it, until they’ve
          dealt with it. If it’s the only owner’s own message, the other family heads do this. Members can download the messages they can see.
        </li>
        <li>
          <strong>Other people with an account</strong> who search for your surname see only the family’s name, its place of origin, how many members
          it has, and the names of its heads and branch leaders. They never see the tree.
        </li>
        <li>
          <strong>Family heads</strong> see the name, email address and message of anyone asking to join.
        </li>
        <li>
          <strong>Whoever runs the site</strong> is able to see what is stored, and uses that only to answer requests like yours, fix faults and keep
          the site safe.
        </li>
        <li>
          <strong>Companies that run the site for us</strong>: Vercel hosts it, Supabase stores the database and photos, and Google’s Gmail sends our
          emails. They may handle data in other countries, and may keep technical logs, which can include your internet address, and backups for a
          limited time.
        </li>
      </ul>
      <p>We don’t sell data, show adverts or use visitor tracking. We would share data with the authorities only if the law required it.</p>

      <h2>Why we hold it</h2>
      <p>
        We use account details to provide the service you signed up for, and to keep accounts secure. We hold details about relatives because
        families have a genuine interest in recording their own history, kept private to that family. If you object to that, we weigh it in your favour
        unless there’s a strong reason not to. We make no automated decisions about people.
      </p>

      <h2>Children</h2>
      <p>
        You must be {MIN_AGE} or older to have an account. Trees can include children, so we ask members to check with a parent or guardian first. A
        parent or guardian, or the child, can ask for the child’s details to be removed. We treat those requests as a priority.
      </p>

      <h2>How long we keep it</h2>
      <ul>
        <li>
          <strong>A person on a tree</strong> stays until the family or we delete them. Then their details go, along with photos that show nobody else,
          and copies in past edits. Photos they share with others stay, but no longer name them, unless a caption or someone else’s notes do. Tell us if
          so.
        </li>
        <li>
          <strong>Your account</strong> stays until you delete it in Settings, which takes effect straight away. If nobody else is in your family, its
          tree, photos and messages go too. Otherwise what you added stays with the family, and notices already sent to others may still mention your name.
        </li>
        <li>
          <strong>Messages on the board</strong> stay until you, a head who can see them, an owner dealing with a report, or we delete them. Deleting a message deletes its replies. If you delete your account,
          your messages stay without your name, so delete them first if you want them gone. Taking someone off a tree doesn’t change messages that mention
          them. Tell us if one should go.
        </li>
        <li>
          <strong>Privacy requests</strong> are deleted after {UNCONFIRMED_DAYS} days if the email address is never confirmed. Otherwise we keep them for{" "}
          {CLOSED_DAYS} days after answering, to show what was asked and done.
        </li>
        <li>
          <strong>Emailed and invite links</strong> are deleted about 30 days after they expire. To stop abuse we count attempts using a scrambled form
          of internet and email addresses, cleared daily once each limit has run out.
        </li>
      </ul>
      <p>We can’t delete copies that family members have already downloaded or shared.</p>

      <h2>Cookies</h2>
      <p>We use one cookie. It keeps you signed in, for up to 30 days, and you can’t sign in without it.</p>

      <h2>Your rights</h2>
      <p>
        Depending on where you live, you can ask to see your data, correct it, delete it, get a copy to take elsewhere, limit how it’s used or object to
        it. We aim to answer within {ANSWER_DAYS} days. You can also complain to your country’s data protection authority.
      </p>

      <h2>Keeping it safe</h2>
      <p>
        Trees and photos are only served to signed-in members of that family, and connections are encrypted. No site is perfectly secure. If something
        goes wrong that puts you at risk, we’ll tell you and the authorities where the law requires it.
      </p>

      <h2>Changes and contact</h2>
      <p>If we change this page in a way that matters, we’ll tell account holders by email or in the app first.</p>
      <Contact />
    </LegalPage>
  );
}
