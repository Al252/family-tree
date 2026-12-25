"use client";

/**
 * A second password box that must match the form's `password` field. The browser says so before sending;
 * the server checks again (see passwordProblem).
 */
export function ConfirmPassword({ id, label = "Confirm password" }: { id: string; label?: string }) {
  const check = (input: HTMLInputElement) => {
    const first = input.form?.elements.namedItem("password") as HTMLInputElement | null;
    input.setCustomValidity(first && input.value && input.value !== first.value ? "The two passwords don’t match." : "");
  };
  return (
    <div>
      <label htmlFor={id} className="label">
        {label}
      </label>
      <input
        id={id}
        name="confirm"
        type="password"
        autoComplete="new-password"
        required
        className="field"
        onInput={(e) => check(e.currentTarget)}
        onInvalid={(e) => check(e.currentTarget)}
      />
    </div>
  );
}
