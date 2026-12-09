import Link from "next/link";
import { cn } from "@/lib/cn";

/**
 * Buttons. One filled action per view (primary, in sounding blue); everything
 * else is a bordered secondary or a quiet ghost. Hover, press and focus are
 * each stronger than rest — the press drops the control half a pixel, the
 * focus ring appears instantly (it is never transitioned).
 */
const VARIANT = {
  primary: "bg-sea text-on-sea hover:bg-sea-hover shadow-[inset_0_-1px_0_rgb(0_0_0/0.12)]",
  secondary: "border border-line-2 bg-sheet text-ink hover:border-ink-4 hover:bg-sheet-2",
  ghost: "text-ink-2 hover:bg-ink/[0.06] hover:text-ink",
  danger: "border border-line-2 bg-sheet text-ink-2 hover:border-hazard/60 hover:text-hazard",
} as const;

const SIZE = {
  sm: "h-8 gap-1.5 rounded-sm px-2.5 text-sm",
  md: "h-10 gap-2 rounded-md px-3.5 text-sm",
  lg: "h-12 gap-2.5 rounded-md px-5 text-base",
} as const;

const ICON_SIZE = {
  sm: "size-8 rounded-sm",
  md: "size-10 rounded-md",
  lg: "size-12 rounded-md",
} as const;

export type ButtonVariant = keyof typeof VARIANT;
export type ButtonSize = keyof typeof SIZE;

export function buttonClass({
  variant = "secondary",
  size = "md",
  iconOnly = false,
  className,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  iconOnly?: boolean;
  className?: string;
} = {}) {
  return cn(
    "inline-flex shrink-0 items-center justify-center font-medium whitespace-nowrap select-none",
    "transition-[background-color,border-color,color,translate] duration-150 ease-out",
    "active:translate-y-px disabled:pointer-events-none disabled:opacity-45",
    VARIANT[variant],
    iconOnly ? ICON_SIZE[size] : SIZE[size],
    className,
  );
}

export function Button({
  variant = "secondary",
  size = "md",
  iconOnly,
  className,
  type = "button",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  iconOnly?: boolean;
}) {
  return <button type={type} className={buttonClass({ variant, size, iconOnly, className })} {...props} />;
}

export function ButtonLink({
  variant = "secondary",
  size = "md",
  className,
  ...props
}: React.ComponentProps<typeof Link> & { variant?: ButtonVariant; size?: ButtonSize }) {
  return <Link className={buttonClass({ variant, size, className })} {...props} />;
}
