import type { MouseEvent, ReactNode } from "react"
import { cn } from "cn"
import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
import { ExtensionKeysPage } from "@/extension-keys/ExtensionKeysPage"
import { FilmsPage } from "@/films/FilmsPage"
import { navigate, usePathname } from "@/lib/location"

const pages: Record<string, { title: string; render: () => ReactNode }> = {
  "/": { title: "Films", render: () => <FilmsPage /> },
  "/extension-keys": {
    title: "Extension keys",
    render: () => <ExtensionKeysPage />,
  },
}

export function App() {
  const pathname = usePathname()
  const page = pages[pathname]

  return (
    <div className="flex min-h-svh flex-col">
      <header className="flex flex-wrap items-center gap-x-8 gap-y-2 border-b px-6 py-4">
        <span className="font-heading text-lg font-semibold text-strong-foreground">
          Film Tracker
        </span>
        <nav aria-label="Main">
          <ul className="flex gap-1">
            {Object.entries(pages).map(([path, { title }]) => (
              <li key={path}>
                <NavLink href={path} current={path === pathname}>
                  {title}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-7xl p-6">
        {page ? page.render() : <NotFound />}
      </main>
    </div>
  )
}

function NavLink({
  href,
  current,
  children,
}: {
  href: string
  current: boolean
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
        current && "bg-muted text-strong-foreground"
      )}
    >
      {children}
    </a>
  )
}

function NotFound() {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyTitle>Page not found</EmptyTitle>
      </EmptyHeader>
      <EmptyContent>
        <NavLink href="/" current={false}>
          Go to the films
        </NavLink>
      </EmptyContent>
    </Empty>
  )
}
