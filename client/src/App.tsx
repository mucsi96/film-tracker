import { useLayoutEffect, type ReactNode } from "react"
import { AppLink, NavLink } from "@/components/nav-link"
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
import { WordsToLearnPage } from "@/words-to-learn/WordsToLearnPage"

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
      <header className="flex items-center justify-between gap-4 border-b px-4 py-4 sm:px-6">
        <AppLink
          href="/"
          className="rounded-lg font-heading text-lg font-semibold text-strong-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          Film Tracker
        </AppLink>
        <ProfileMenu />
      </header>
      <main className="mx-auto w-full max-w-7xl p-6">{page(pathname)}</main>
    </div>
  )
}

function page(pathname: string): ReactNode {
  if (pathname === "/") {
    return <FilmsPage />
  }
  if (pathname === "/words-to-learn") {
    return <WordsToLearnPage />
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
