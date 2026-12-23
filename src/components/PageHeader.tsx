/** The large title at the top of a page. */
export function PageHeader({ title, children }: { title: React.ReactNode; children?: React.ReactNode }) {
  return (
    <header className="pt-8 pb-6 md:pt-14 md:pb-8">
      <h1 className="title-1 break-words">{title}</h1>
      {children && <div className="mt-3 max-w-2xl text-[17px] leading-relaxed text-muted">{children}</div>}
    </header>
  );
}

/** The column most pages sit in. */
export function Page({ wide = false, children }: { wide?: boolean; children: React.ReactNode }) {
  return <main className={`mx-auto w-full px-4 pb-16 md:px-8 ${wide ? "max-w-6xl" : "max-w-3xl"}`}>{children}</main>;
}

/** Holds the place of content on its way. */
export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" aria-label={label} className="flex flex-col gap-4 [animation:shimmer_1.6s_ease-in-out_infinite]">
      <div className="h-28 rounded-[22px] bg-fill" />
      <div className="h-44 rounded-[22px] bg-fill" />
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-14 text-center">
      <h2 className="title-2">{title}</h2>
      {children && <div className="max-w-md text-muted">{children}</div>}
    </div>
  );
}
