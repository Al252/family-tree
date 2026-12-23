/** Slow, soft light behind a page. Decoration only; it stands still for visitors who ask for less motion. */
export function Ambient({ fixed = false }: { fixed?: boolean }) {
  return (
    <div aria-hidden="true" className={`ambient ${fixed ? "fixed" : "absolute"} pointer-events-none inset-0 -z-10 overflow-hidden`}>
      <i />
    </div>
  );
}
