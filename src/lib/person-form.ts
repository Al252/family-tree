/** Kept out of the form's own file: a page on the server can only pass a client file's values along, not read them. */
export interface PersonFormValues {
  givenName: string;
  surname: string;
  birthSurname: string;
  nickname: string;
  sex: "male" | "female" | "unknown";
  living: "auto" | "yes" | "no";
  birthDate: string;
  birthPlace: string;
  deathDate: string;
  deathPlace: string;
  notes: string;
}

export const EMPTY_PERSON: PersonFormValues = {
  givenName: "",
  surname: "",
  birthSurname: "",
  nickname: "",
  sex: "unknown",
  living: "auto",
  birthDate: "",
  birthPlace: "",
  deathDate: "",
  deathPlace: "",
  notes: "",
};
