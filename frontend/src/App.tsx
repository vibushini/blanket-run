import { CheckCircle, HeartHandshake } from 'lucide-react'

function App() {
  return (
    <main className="flex min-h-screen w-full items-center justify-center bg-slate-950 px-4 py-8 text-slate-100 sm:px-6">
      <section className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/90 p-6 text-center shadow-2xl shadow-black/40 sm:p-8">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-xl border border-orange-500/30 bg-orange-500/10 text-orange-400">
          <HeartHandshake className="h-7 w-7" aria-hidden="true" />
        </div>

        <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
          Blanket Run
        </h1>
        <p className="mt-2 text-sm text-slate-400 sm:text-base">
          Bringing warmth. Connecting communities.
        </p>

        <div className="mx-auto my-6 h-0.5 w-16 rounded-full bg-orange-500/70" />

        <div className="inline-flex items-center justify-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-sm font-medium text-emerald-400">
          <CheckCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Frontend setup successful</span>
        </div>

        <footer className="mt-8 border-t border-slate-800 pt-5 text-xs tracking-wide text-slate-500">
          Built by KV_sparkz
        </footer>
      </section>
    </main>
  )
}

export default App
