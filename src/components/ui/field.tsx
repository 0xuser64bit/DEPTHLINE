import { cn } from "@/lib/cn";
import { ChevronDownIcon } from "./icons";

/**
 * Fields. Sheet-coloured, softly bordered, and the border turns sounding blue
 * on focus alongside the ring — two cues, so focus survives forced colours.
 */
export const fieldClass = cn(
  "h-10 w-full min-w-0 rounded-md border border-line-2 bg-sheet px-3 text-base text-ink",
  "transition-[border-color,background-color] duration-150",
  "hover:border-ink-4 focus:border-sea focus-visible:outline-offset-0",
  "disabled:cursor-not-allowed disabled:opacity-55",
  "aria-[invalid=true]:border-hazard",
);

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(fieldClass, className)} {...props} />;
}

export function Select({
  className,
  wrapperClassName,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & { wrapperClassName?: string }) {
  return (
    <span className={cn("relative block", wrapperClassName)}>
      <select className={cn(fieldClass, "appearance-none pr-9", className)} {...props} />
      <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-ink-3" />
    </span>
  );
}

export function FieldLabel({
  htmlFor,
  children,
  hint,
  className,
}: {
  htmlFor?: string;
  children: React.ReactNode;
  hint?: React.ReactNode;
  className?: string;
}) {
  const body = (
    <>
      <span>{children}</span>
      {hint ? <span className="font-normal text-ink-3">{hint}</span> : null}
    </>
  );
  const cls = cn("mb-1.5 flex items-baseline justify-between gap-3 text-sm font-medium text-ink-2", className);
  return htmlFor ? (
    <label htmlFor={htmlFor} className={cls}>
      {body}
    </label>
  ) : (
    <span className={cls}>{body}</span>
  );
}

export function FieldHint({ id, children, className }: { id?: string; children: React.ReactNode; className?: string }) {
  return (
    <p id={id} className={cn("mt-1.5 text-xs text-ink-3", className)}>
      {children}
    </p>
  );
}

export function FieldError({ id, children }: { id?: string; children: React.ReactNode }) {
  return (
    <p id={id} role="alert" className="mt-1.5 text-xs font-medium text-hazard">
      {children}
    </p>
  );
}
