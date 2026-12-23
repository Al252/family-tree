import { Suspense } from "react";
import { Loading } from "@/components/PageHeader";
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
      <h1 className="title-1 text-center">Edit {displayName(person)}</h1>
      <div className="mt-8">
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
    <main className="mx-auto w-full max-w-2xl px-4 pt-8 pb-16 md:px-8 md:pt-12">
      <Suspense fallback={<Loading />}>
        <EditContent params={props.params} />
      </Suspense>
    </main>
  );
}
