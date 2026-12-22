import { LogoMark } from "@/components/icons";

/** The centred card used by the sign-in, sign-up and reset pages. */
export function AuthShell({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <main className="dot-grid flex min-h-dvh items-center justify-center p-6">
      <div className="card w-full max-w-sm p-8">
        <div className="mb-6 flex items-center gap-2.5 text-accent">
          <LogoMark />
          <span className="font-display text-xl font-semibold text-ink">Family Tree</span>
        </div>
        {title && <h1 className="mb-4 font-display text-2xl font-semibold">{title}</h1>}
        {children}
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
