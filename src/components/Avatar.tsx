/* eslint-disable @next/next/no-img-element */
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "?";

export function Avatar({
  name,
  photoUrl,
  size = 36,
  tone = "green",
}: {
  name: string;
  photoUrl?: string | null;
  size?: number;
  tone?: "green" | "warm" | "solid";
}) {
  const tones = {
    green: "bg-accent-tint text-accent-strong",
    warm: "bg-warm text-warm-ink",
    solid: "bg-accent text-white",
  };
  if (photoUrl) {
    return (
      <img
        src={photoUrl}
        alt=""
        width={size}
        height={size}
        className="shrink-0 rounded-full object-cover"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-full font-semibold ${tones[tone]}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}
    >
      {initials(name)}
    </span>
  );
}
