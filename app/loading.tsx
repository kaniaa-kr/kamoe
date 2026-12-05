export default function Loading() {
  return (
    <div className="space-y-4" aria-busy="true">
      <div className="h-8 w-40 animate-pulse rounded-control bg-line/70" />
      <div className="h-4 w-64 max-w-full animate-pulse rounded-control bg-line/60" />
      <div className="h-40 animate-pulse rounded-card bg-line/60" />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="h-28 animate-pulse rounded-card bg-line/50" />
        <div className="h-28 animate-pulse rounded-card bg-line/50" />
      </div>
      <div className="h-64 animate-pulse rounded-card bg-line/50" />
      <p className="sr-only">Memuat halaman…</p>
    </div>
  );
}
