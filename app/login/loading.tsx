export default function Loading() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-canvas px-4" aria-busy="true">
      <div className="w-full max-w-sm space-y-3">
        <div className="mx-auto size-12 animate-pulse rounded-card bg-line/70" />
        <div className="mx-auto h-5 w-28 animate-pulse rounded-control bg-line/60" />
        <div className="h-44 animate-pulse rounded-card bg-line/50" />
        <p className="sr-only">Memuat halaman masuk…</p>
      </div>
    </main>
  );
}
