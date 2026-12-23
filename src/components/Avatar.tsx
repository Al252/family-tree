/* eslint-disable @next/next/no-img-element */
import { birdFor } from "@/lib/birds";
import { Bird } from "./Bird";

/** Someone's photo in a round frame, or their bird. */
export function Avatar({
  name,
  photoUrl,
  size = 40,
  living = true,
  className = "",
}: {
  name: string;
  photoUrl?: string | null;
  size?: number;
  living?: boolean;
  className?: string;
}) {
  const look = birdFor(name);
  const ring = size >= 60 ? 4 : 2;
  return (
    <span
      aria-hidden="true"
      className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-full ${className}`}
      style={{ width: size, height: size, background: look.field, boxShadow: photoUrl ? `0 0 0 ${ring}px ${look.field}` : undefined }}
    >
      {photoUrl ? (
        <img src={photoUrl} alt="" width={size} height={size} className="h-full w-full object-cover" />
      ) : (
        // Sits a little low, so the frame crops the feet and the face fills it.
        <span className="absolute" style={{ width: size * 0.86, height: size * 0.86, top: size * 0.19 }}>
          <Bird name={name} size="100%" plain={!living} />
        </span>
      )}
    </span>
  );
}
