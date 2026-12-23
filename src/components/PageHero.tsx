import { Bird } from "./Bird";

const FIELDS = {
  sky: "bg-sky",
  sun: "bg-sun",
  coral: "bg-coral",
  pink: "bg-pink",
  lilac: "bg-lilac",
  leaf: "bg-[#9fdc8f]",
} as const;

/** The coloured band at the top of a page: title on the left, birds on a branch on the right. */
export function PageHero({
  title,
  field,
  birds,
  wide = false,
  children,
}: {
  title: React.ReactNode;
  field: keyof typeof FIELDS;
  /** Names to draw birds for. Made up on most pages, so nothing about the family is needed to paint the band. */
  birds: string[];
  wide?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <header className={`relative overflow-hidden ${FIELDS[field]}`}>
      <div className={`relative z-10 mx-auto flex min-h-40 w-full flex-col justify-center gap-1.5 px-4 pt-7 pb-14 md:min-h-52 md:px-8 md:pb-16 ${wide ? "max-w-6xl" : "max-w-3xl"}`}>
        <h1 className="max-w-[70%] font-display text-[34px] leading-[1.05] text-balance md:text-5xl">{title}</h1>
        {children && <div className="max-w-[68%] text-[15px] font-semibold text-ink md:max-w-[56%] md:text-base">{children}</div>}
      </div>
      <Perch birds={birds} />
      <svg viewBox="0 0 1200 60" preserveAspectRatio="none" className="absolute inset-x-0 -bottom-px h-7 w-full md:h-10" aria-hidden="true">
        <path d="M0 60V34C210 2 420 2 640 26S1040 54 1200 20V60Z" fill="var(--color-surface)" />
      </svg>
    </header>
  );
}

function Perch({ birds }: { birds: string[] }) {
  return (
    <div aria-hidden="true" className="absolute right-0 bottom-9 h-[120px] w-[150px] md:right-[3%] md:bottom-12 md:h-[150px] md:w-[320px]">
      <svg viewBox="0 0 320 60" className="absolute right-[-24px] bottom-0 w-[165px] md:right-[-5%] md:w-[112%]" fill="none">
        <path d="M330 34C240 18 130 26 14 20" stroke="var(--color-wood)" strokeWidth="13" strokeLinecap="round" />
        <path d="M330 30C240 14 130 22 18 17" stroke="#fff" strokeOpacity=".22" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M34 22C24 34 10 38 0 34C6 22 20 16 34 22ZM118 24C120 40 110 50 98 53C96 40 104 28 118 24ZM232 24C244 34 246 48 240 58C228 52 224 36 232 24Z" fill="#2f9e5b" />
      </svg>
      <div className="blinks absolute right-3 bottom-[18px] flex items-end gap-1 md:right-6 md:bottom-[40px] md:gap-3">
        {birds.map((b, i) => (
          <span key={b} className={i ? "hidden md:block" : ""} style={{ "--blink": `${-i * 1.7}s` } as React.CSSProperties}>
            <Bird name={b} size={i ? 76 : 92} flip />
          </span>
        ))}
      </div>
    </div>
  );
}

/** What a page shows while its content is on the way: a bird hopping on the spot. */
export function HoppingBird({ label = "Loading…" }: { label?: string }) {
  return (
    <div role="status" className="flex flex-col items-center gap-2 py-12 text-muted">
      <span className="[animation:hop_800ms_ease-in-out_infinite]">
        <Bird name="Robin on the way" size={64} />
      </span>
      <span className="text-[15px] font-bold">{label}</span>
    </div>
  );
}

/** A friendly blank: a bird, what's missing, and what to do about it. */
export function EmptyNest({ bird, title, children }: { bird: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="card flex flex-col items-center gap-3 border-dashed px-6 py-10 text-center">
      <span className="blinks">
        <Bird name={bird} size={96} />
      </span>
      <h2 className="font-display text-2xl">{title}</h2>
      {children && <div className="max-w-md text-[15px] text-muted">{children}</div>}
    </div>
  );
}
