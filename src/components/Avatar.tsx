/* eslint-disable @next/next/no-img-element */
import { initials, tintFor } from "@/lib/tint";

/** Someone's photo in a circle, or their initials on their family line's tint. */
export function Avatar({ name, photoUrl, size = 40, className = "" }: { name: string; photoUrl?: string | null; size?: number; className?: string }) {
  const [light, deep] = tintFor(name);
  return (
    <span
      aria-hidden="true"
      className={`avatar relative flex shrink-0 items-center justify-center overflow-hidden rounded-full font-medium text-white select-none ${className}`}
      style={{ width: size, height: size, fontSize: size * 0.36, background: `linear-gradient(160deg, ${light}, ${deep})` }}
    >
      {photoUrl ? <img src={photoUrl} alt="" width={size} height={size} draggable={false} className="h-full w-full object-cover" /> : initials(name)}
    </span>
  );
}
