import { LegalLinks } from "@/components/legal/LegalLinks";
import { LogoMark } from "@/components/icons";
import { AuthScene } from "./AuthScene";

const Brand = () => (
  <div className="flex items-center gap-2.5">
    <LogoMark size={34} />
    <span className="text-lg font-semibold tracking-tight">Family Tree</span>
  </div>
);

/**
 * The sign-in, sign-up and reset pages: the form, beside a small made-up family growing down the page.
 * `plain` leaves out the family, for pages where someone may be asking us to remove a relative.
 */
export function AuthShell({ title, wide, plain, children }: { title?: string; wide?: boolean; plain?: boolean; children: React.ReactNode }) {
  const form = (
    <div className={`w-full ${wide ? "max-w-xl" : "max-w-[400px]"}`}>
      <div className={`mb-9 ${plain ? "" : "lg:hidden"}`}>
        <Brand />
      </div>
      {title && <h1 className="mb-4 text-[28px] leading-tight font-semibold tracking-tight">{title}</h1>}
      {children}
    </div>
  );
  if (plain)
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-8 bg-ground p-5 py-10">
        <div className={`card flex w-full justify-center p-6 sm:p-8 ${wide ? "max-w-2xl" : "max-w-lg"}`}>{form}</div>
        <LegalLinks />
      </main>
    );
  return (
    <main className="grid min-h-dvh lg:grid-cols-[1.15fr_1fr]">
      <div className="tree-ground relative overflow-hidden max-lg:hidden">
        <AuthScene />
        <div className="absolute top-8 left-9">
          <Brand />
        </div>
        <p className="absolute bottom-10 left-9 max-w-md text-[40px] leading-[1.06] font-semibold tracking-[-0.03em] text-balance xl:text-[52px]">
          Everyone who made you, in one place.
        </p>
      </div>
      <div className="flex flex-col items-center justify-between gap-8 bg-surface p-6 py-10">
        <span />
        {form}
        <LegalLinks />
      </div>
    </main>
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
