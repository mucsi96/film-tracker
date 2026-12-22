import { useLayoutEffect, type ReactNode } from "react"
import { NavLink } from "@/components/nav-link"
import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
import { FilmsPage } from "@/films/FilmsPage"
import { navigate, usePathname } from "@/lib/location"
import { ProfileMenu } from "@/profile/ProfileMenu"
import { SettingsPage, settingsSections } from "@/settings/SettingsPage"

/** The pages in the header navigation. */
const mainPages = [{ path: "/", title: "Films" }]

/** Addresses that lead to another, without a history entry of their own. */
const redirects: Record<string, string> = {
  "/settings": settingsSections[0].path,
  // The extension keys' page before they moved into Settings.
  "/extension-keys": "/settings/extension-keys",
}

export function App() {
  const pathname = usePathname()

  return (
    <div className="flex min-h-svh flex-col">
      <header className="flex flex-wrap items-center gap-x-8 gap-y-2 border-b px-6 py-4">
        <span className="font-heading text-lg font-semibold text-strong-foreground">
          Film Tracker
        </span>
        <nav aria-label="Main">
          <ul className="flex gap-1">
            {mainPages.map(({ path, title }) => (
              <li key={path}>
                <NavLink href={path} current={path === pathname}>
                  {title}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="ml-auto">
          <ProfileMenu />
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl p-6">{page(pathname)}</main>
    </div>
  )
}

function page(pathname: string): ReactNode {
  if (pathname === "/") {
    return <FilmsPage />
  }
  if (pathname in redirects) {
    return <Redirect to={redirects[pathname]} />
  }
  if (settingsSections.some(({ path }) => path === pathname)) {
    return <SettingsPage pathname={pathname} />
  }
  return <NotFound />
}

function Redirect({ to }: { to: string }) {
  useLayoutEffect(() => {
    navigate(to + window.location.search, { replace: true })
  }, [to])
  return null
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
