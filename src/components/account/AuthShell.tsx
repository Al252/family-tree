import { LegalLinks } from "@/components/legal/LegalLinks";
import { LogoMark } from "@/components/icons";
import { Bird } from "@/components/Bird";
import { Sky } from "@/components/tree/Sky";
import { ShyBird } from "./ShyBird";

/**
 * The centred card used by the sign-in, sign-up and reset pages, on a branch full of birds.
 * `plain` keeps it quiet, for pages where someone may be asking us to remove a relative.
 */
export function AuthShell({ title, wide, plain, children }: { title?: string; wide?: boolean; plain?: boolean; children: React.ReactNode }) {
  const card = (
    <>
      <div className="mb-5 flex items-center gap-2.5">
        <LogoMark size={34} />
        <span className="font-display text-xl">Family Tree</span>
      </div>
      {title && <h1 className="mb-4 font-display text-[28px] leading-tight">{title}</h1>}
      {children}
    </>
  );
  if (plain)
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-5 bg-ground p-5">
        <div className={`card w-full p-6 sm:p-8 ${wide ? "max-w-xl" : "max-w-md"}`}>{card}</div>
        <LegalLinks />
      </main>
    );
  return (
    <main className="relative isolate flex min-h-dvh flex-col items-center justify-center gap-5 overflow-hidden p-5 pt-32">
      <div className="absolute inset-0 -z-10">
        <Sky time="day" />
        <Branch side="left" birds={["Wise old owl", "Little Wren", "Great-Aunt Plume"]} />
        <Branch side="right" birds={["Captain Beak", "Cousin Teal"]} />
      </div>
      <div className={`relative w-full ${wide ? "max-w-xl" : "max-w-md"}`}>
        <ShyBird />
        <div className="relative rounded-[36px] bg-white p-6 shadow-[0_8px_0_rgba(20,70,45,0.28)] sm:p-8">{card}</div>
      </div>
      <div className="rounded-full bg-white/90 px-5 py-2">
        <LegalLinks />
      </div>
    </main>
  );
}

function Branch({ side, birds }: { side: "left" | "right"; birds: string[] }) {
  return (
    <div aria-hidden="true" className={`blinks absolute hidden w-[31vw] max-w-[460px] lg:block ${side === "left" ? "top-[30%] left-0" : "top-[46%] right-0 -scale-x-100"}`}>
      <div className="absolute right-[12%] bottom-[calc(100%-22px)] flex items-end gap-1">
        {birds.map((b, i) => (
          <span key={b} style={{ "--blink": `${-i * 1.6}s` } as React.CSSProperties}>
            <Bird name={b} size={104} />
          </span>
        ))}
      </div>
      <svg viewBox="0 0 460 120" className="w-full overflow-visible" fill="none">
        <path d="M-20 60C120 10 300 14 452 22" stroke="#5f3b26" strokeWidth="25" strokeLinecap="round" />
        <path d="M-20 60C120 10 300 14 452 22" stroke="#94623f" strokeWidth="21" strokeLinecap="round" />
        <path d="M-20 54C120 5 300 9 446 17" stroke="#c08a5c" strokeWidth="5" strokeLinecap="round" />
        <path d="M150 30C190 60 230 74 300 80" stroke="#94623f" strokeWidth="11" strokeLinecap="round" />
        {[
          [452, 20, -30, 1.5],
          [448, 26, 40, 1.3],
          [300, 80, 10, 1.6],
          [292, 78, 70, 1.2],
          [240, 72, 100, 1.3],
          [70, 34, 110, 1.6],
          [350, 24, 95, 1.2],
        ].map(([x, y, a, k], i) => (
          <path key={i} d="M0 0C4 -10 17 -13 26 -6C20 5 8 8 0 0Z" fill={i % 2 ? "#46b86a" : "#238a50"} transform={`translate(${x} ${y}) rotate(${a}) scale(${k * 1.4})`} />
        ))}
      </svg>
    </div>
  );
}

export function FormMessage({ state }: { state: { error?: string; ok?: string } }) {
  if (state.error)
    return (
      <p role="alert" className="text-sm text-danger">
        {state.error}
      </p>
    );
  if (state.ok)
    return (
      <p role="status" className="text-sm text-accent">
        {state.ok}
      </p>
    );
  return null;
}
