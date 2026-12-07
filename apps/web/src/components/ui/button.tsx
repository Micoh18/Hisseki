import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { Icon, type IconName } from "./icon";

/**
 * Design System buttons.
 * - ink: neutral primary action
 * - vermilion: ONLY sealing a work
 * - outline: secondary
 */
export type ButtonKind = "ink" | "vermilion" | "outline";
export type ButtonSize = "m" | "l";

const KIND: Record<ButtonKind, string> = {
  ink: "bg-ink text-on-ink hover:bg-ink/90",
  vermilion: "bg-vermilion text-white hover:bg-vermilion-hover",
  outline: "border border-strong bg-canvas text-ink hover:bg-subtle",
};

const SIZE: Record<ButtonSize, string> = {
  m: "gap-2 px-4 py-2 text-label-m",
  l: "gap-2.5 px-6 py-3 text-[16px] leading-[22px] font-medium",
};

export function buttonClass(kind: ButtonKind = "ink", size: ButtonSize = "m", extra = "") {
  return `inline-flex items-center justify-center rounded-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-50 ${KIND[kind]} ${SIZE[size]} ${extra}`;
}

interface CommonProps {
  kind?: ButtonKind;
  size?: ButtonSize;
  icon?: IconName;
  children: ReactNode;
  className?: string;
}

export function Button({
  kind,
  size,
  icon,
  children,
  className,
  ...rest
}: CommonProps & Omit<ComponentProps<"button">, "children" | "className">) {
  return (
    <button type="button" className={buttonClass(kind, size, className)} {...rest}>
      {icon && <Icon name={icon} size={size === "l" ? 20 : 18} />}
      {children}
    </button>
  );
}

export function ButtonLink({
  kind,
  size,
  icon,
  children,
  className,
  href,
  ...rest
}: CommonProps & Omit<ComponentProps<typeof Link>, "children" | "className">) {
  return (
    <Link href={href} className={buttonClass(kind, size, className)} {...rest}>
      {icon && <Icon name={icon} size={size === "l" ? 20 : 18} />}
      {children}
    </Link>
  );
}
