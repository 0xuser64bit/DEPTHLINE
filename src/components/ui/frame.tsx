import { cn } from "@/lib/cn";

/**
 * Frame — the structural primitive. DEPTHLINE is built from ruled boxes and
 * hairline rules, never floating cards: an instrument has edges. A frame can
 * sit flat on the canvas (`panel`) or be nested as a `well`/`inset`.
 *
 * `ticked` adds two corner registration marks, reserved for the primary
 * (hero / signature) frame so they stay meaningful.
 */
export function Frame({
  as: Tag = "div",
  className,
  nested = false,
  ticked = false,
  children,
  ...props
}: {
  as?: React.ElementType;
  className?: string;
  nested?: boolean;
  ticked?: boolean;
  children?: React.ReactNode;
} & React.HTMLAttributes<HTMLElement>) {
  return (
    <Tag
      className={cn(
        "relative border border-rule",
        nested ? "bg-panel-2" : "bg-panel",
        ticked && "ticked",
        className,
      )}
      {...props}
    >
      {children}
    </Tag>
  );
}
