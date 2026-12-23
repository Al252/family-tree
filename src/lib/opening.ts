/**
 * Who was just tapped, so their profile can show their portrait and name at once, in place, while the rest loads.
 * Kept in memory for one page change: any later click clears it.
 */
export interface Opening {
  id: string;
  name: string;
  photoUrl: string | null;
}

let current: Opening | null = null;
if (typeof window !== "undefined") window.addEventListener("click", () => (current = null), true);

export const opening = {
  set: ({ id, name, photoUrl }: Opening) => {
    current = { id, name, photoUrl };
  },
  get: () => current,
};
