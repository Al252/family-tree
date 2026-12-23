import { Suspense } from "react";
import { HoppingBird } from "@/components/PageHero";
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
      <h1 className="font-display text-[32px] leading-tight text-balance md:text-[40px]">Edit {displayName(person)}</h1>
      <div className="card mt-20 px-5 pb-6 md:px-8 md:pb-8">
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
      <Suspense fallback={<HoppingBird />}>
        <EditContent params={props.params} />
      </Suspense>
    </main>
  );
}
