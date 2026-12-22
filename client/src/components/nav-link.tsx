import type { MouseEvent, ReactNode } from "react"
import { cn } from "cn"
import { navigate } from "@/lib/location"

/** A link to a page of the app, followed without a reload. */
export function NavLink({
  href,
  current,
  className,
  children,
}: {
  href: string
  current: boolean
  className?: string
  children: ReactNode
}) {
  function onClick(event: MouseEvent<HTMLAnchorElement>) {
    // Let the browser handle new tabs and windows.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return
    }
    event.preventDefault()
    navigate(href)
  }

  return (
    <a
      href={href}
      onClick={onClick}
      aria-current={current ? "page" : undefined}
      className={cn(
        "rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground",
        current && "bg-muted text-strong-foreground",
        className
      )}
    >
      {children}
    </a>
  )
}
