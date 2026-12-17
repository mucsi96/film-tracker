import { FilmsPage } from "@/films/FilmsPage"

export function App() {
  return (
    <div className="flex min-h-svh flex-col">
      <header className="border-b px-6 py-4">
        <span className="font-heading text-lg font-semibold text-strong-foreground">
          Film Tracker
        </span>
      </header>
      <main className="mx-auto w-full max-w-7xl p-6">
        <FilmsPage />
      </main>
    </div>
  )
}
