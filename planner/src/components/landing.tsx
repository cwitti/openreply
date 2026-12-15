import { CalendarBlank, Images, PaperPlaneTilt } from "@phosphor-icons/react"

const problems: Record<string, string> = {
  denied: "Verbindung abgebrochen. Deine Kampagnen laufen unver?ndert weiter.",
  expired: "Die Anmeldung ist abgelaufen. Bitte starte sie erneut.",
  failed: "Superclerk konnte nicht verbunden werden. Versuche es erneut.",
  revoke: "Lokal getrennt. Bitte widerrufe den Zugriff zus?tzlich unter Superclerk ? Settings ? Developer API.",
}

export function Landing({ error, problem }: { error?: string; problem?: string }) {
  return (
    <main lang="de" className="min-h-dvh bg-shelf px-5 py-10 text-foreground">
      <div className="mx-auto max-w-2xl">
        <nav className="mb-12 flex items-center justify-between text-sm">
          <a className="font-semibold" href="/dashboard">? OpenReply</a>
          <a href="/campaigns" className="hover:underline">DM-Kampagnen</a>
        </nav>
        <section className="rounded-3xl border border-border bg-background p-6 shadow-sm sm:p-10">
          <CalendarBlank size={36} className="mb-5 text-orange-600" />
          <h1 className="text-3xl font-semibold tracking-tight">Content-Kalender</h1>
          <p className="mt-3 leading-relaxed text-muted-foreground">Plane deine Beitr?ge f?r Instagram, TikTok und weitere Kan?le. Deine Kommentar-DMs bleiben in OpenReply.</p>
          <div className="my-7 space-y-4 border-y border-border py-6 text-sm">
            <p className="flex items-center gap-3"><Images size={22} />Medien ausw?hlen und Beitr?ge als Entwurf speichern</p>
            <p className="flex items-center gap-3"><PaperPlaneTilt size={22} />Konten ausw?hlen und Ver?ffentlichungen terminieren</p>
          </div>
          {(error || problem) && <p role="alert" className="mb-4 text-sm text-red-600">{error || (problem && Object.hasOwn(problems, problem) ? problems[problem] : "Bitte verbinde Superclerk erneut.")}</p>}
          {!error && <form method="post" action="/api/planner/signin">
            <button type="submit" className="cursor-pointer rounded-xl bg-foreground px-5 py-3 text-sm font-medium text-background hover:opacity-85">Superclerk verbinden ?</button>
          </form>}
          <p className="mt-4 text-xs leading-relaxed text-muted-foreground">Du autorisierst Superclerk f?r die Beitragsplanung und die Verwaltung deiner Social-Media-Verbindungen. Geplante Beitr?ge und Medien werden dort gespeichert. Die Verbindung gilt f?r diesen Browser.</p>
        </section>
      </div>
    </main>
  )
}
