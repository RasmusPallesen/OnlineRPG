const read = (name: string) => document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content ?? "";

/** Navnet på den seneste ændring i den udgave, man spiller. Vite skriver det i index.html (`vite.config.ts`). */
export function Version() {
  const hash = read("commit-hash");
  const subject = read("commit-subject");
  if (!hash) return null;
  return (
    <div className="version" title={subject}>
      Seneste ændring: {subject && `${subject} · `}
      {hash}
    </div>
  );
}
