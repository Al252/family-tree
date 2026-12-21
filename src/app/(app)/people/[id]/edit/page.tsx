import { Suspense } from "react";
import { ViewOnlyNotice } from "@/components/account/ViewOnly";
import { hasRole, requirePageUser } from "@/server/auth";
import { notFound } from "next/navigation";
import { updatePerson } from "@/app/actions/people";
import { PersonForm } from "@/components/people/PersonForm";
import { displayName, getPersonDetail } from "@/server/tree";

export const metadata = { title: "Edit person" };

async function EditContent({ params }: { params: PageProps<"/people/[id]/edit">["params"] }) {
  if (!hasRole(await requirePageUser(), "editor")) return <ViewOnlyNotice />;
  const { id } = await params;
  const detail = await getPersonDetail(id);
  if (!detail) notFound();
  const { person, events } = detail;
  const birth = events.find((e) => e.type === "birth");
  const death = events.find((e) => e.type === "death");
  return (
    <>
      <h1 className="font-display text-2xl font-semibold md:text-[28px]">Edit {displayName(person)}</h1>
      <div className="card mt-6 p-5 md:p-8">
        <PersonForm
          action={updatePerson.bind(null, person.id)}
          submitLabel="Save changes"
          cancelHref={`/people/${person.id}`}
          initial={{
            givenName: person.givenName,
            surname: person.surname,
            birthSurname: person.birthSurname ?? "",
            nickname: person.nickname ?? "",
            sex: person.sex,
            living: person.isLiving === null ? "auto" : person.isLiving ? "yes" : "no",
            birthDate: birth?.dateText ?? "",
            birthPlace: birth?.place ?? "",
            deathDate: death?.dateText ?? "",
            deathPlace: death?.place ?? "",
            notes: person.notes ?? "",
          }}
        />
      </div>
    </>
  );
}

export default function EditPersonPage(props: PageProps<"/people/[id]/edit">) {
  return (
    <main className="mx-auto w-full max-w-3xl p-4 md:p-8">
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <EditContent params={props.params} />
      </Suspense>
    </main>
  );
}
