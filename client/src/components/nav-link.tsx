import type { ComponentProps, MouseEvent } from "react"
import { cn } from "cn"
import { navigate } from "@/lib/location"

/**
 * A link to a page of the app, followed without a reload. `state` is kept
 * with the history entry it adds.
 */
export function AppLink({
  href,
  state,
  onClick,
  ...props
}: ComponentProps<"a"> & { href: string; state?: unknown }) {
  function followInApp(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event)
    // Let the browser handle new tabs and windows.
    if (
      event.defaultPrevented ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return
    }
    event.preventDefault()
    navigate(href, { state })
  }

  return <a {...props} href={href} onClick={followInApp} />
}

/** An `AppLink` in a navigation, marked when its page is the current one. */
export function NavLink({
  current,
  className,
  ...props
}: ComponentProps<typeof AppLink> & { current: boolean }) {
  return (
    <AppLink
      {...props}
      aria-current={current ? "page" : undefined}
      className={cn(
        "rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground",
        current && "bg-muted text-strong-foreground",
        className
      )}
    />
  )
}
