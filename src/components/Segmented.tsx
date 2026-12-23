"use client";

import { useId } from "react";
import { useThumb } from "@/lib/use-thumb";

/** One choice out of a few, with a thumb that slides to it. Real radio buttons underneath, so forms and keyboards just work. */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  name,
  className = "",
  small = false,
}: {
  label: string;
  options: { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  name?: string;
  className?: string;
  small?: boolean;
}) {
  const own = useId();
  const { box, thumb } = useThumb(value);
  return (
    <div ref={box} role="radiogroup" aria-label={label} className={`relative isolate flex rounded-full bg-fill p-1 ${className}`}>
      <span ref={thumb} aria-hidden="true" className="thumb rounded-full bg-raised shadow-[0_1px_4px_rgb(0_0_0/0.16)]" />
      {options.map((o) => (
        <label
          key={o.id}
          data-active={o.id === value || undefined}
          className={`flex flex-1 cursor-pointer items-center justify-center rounded-full whitespace-nowrap text-ink-2 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-accent data-active:text-ink ${small ? "h-9 px-3.5 text-sm" : "h-10 px-4 text-[15px]"} font-medium`}
        >
          <input type="radio" name={name ?? own} value={o.id} checked={o.id === value} onChange={() => onChange(o.id)} className="sr-only" />
          {o.label}
        </label>
      ))}
    </div>
  );
}
