import type { ReactNode } from "react"
import { NavLink } from "@/components/nav-link"
import { ExtensionKeysPage } from "@/extension-keys/ExtensionKeysPage"
import { LearnLanguageSection } from "./LearnLanguageSection"

/** One per address under /settings, in navigation order. The first opens for /settings. */
export const settingsSections: {
  path: string
  title: string
  render: () => ReactNode
}[] = [
  {
    path: "/settings/learn-language",
    title: "Learn Language",
    render: () => <LearnLanguageSection />,
  },
  {
    path: "/settings/extension-keys",
    title: "Extension keys",
    render: () => <ExtensionKeysPage />,
  },
]

export function SettingsPage({ pathname }: { pathname: string }) {
  const section = settingsSections.find(({ path }) => path === pathname)

  return (
    <div className="flex flex-col gap-8 md:flex-row">
      {/* A row above the section on a narrow screen, which scrolls on its own
          when the sections don't fit; a column beside it from md up. */}
      <nav
        aria-label="Settings navigation"
        className="overflow-x-auto md:w-48 md:shrink-0"
      >
        <ul className="flex gap-1 md:flex-col">
          {settingsSections.map(({ path, title }) => (
            <li key={path} className="shrink-0">
              <NavLink
                href={path}
                current={path === pathname}
                className="block whitespace-nowrap"
              >
                {title}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <div className="min-w-0 flex-1">{section?.render()}</div>
    </div>
  )
}
