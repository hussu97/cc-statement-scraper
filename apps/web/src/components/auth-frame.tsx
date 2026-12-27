import type { ReactNode } from "react";
import { ThemeToggle } from "./chrome";
import { BrandLockup } from "./brand/brand";

/** The page around signing in and approving an app: brand, theme, one narrow column. */
export function AuthFrame({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-bg">
      <div className="flex items-center justify-between gap-3 px-gutter pt-[max(1rem,env(safe-area-inset-top))] pb-4 md:px-gutter-lg">
        <BrandLockup />
        <ThemeToggle />
      </div>
      <main className="flex flex-1 items-start justify-center px-gutter pt-[8vh] pb-16">
        <div className="w-full max-w-[400px] animate-rise">{children}</div>
      </main>
      {footer}
    </div>
  );
}
