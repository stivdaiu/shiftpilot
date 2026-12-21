export default function Loading() {
  return (
    <div
      className="mx-auto w-full max-w-7xl px-5 py-8 lg:px-10 lg:py-12"
      aria-busy="true"
    >
      <div className="h-9 w-40 animate-pulse rounded bg-line/60" />
      <div className="mt-3 h-5 w-96 max-w-full animate-pulse rounded bg-line/40" />
      <div className="mt-8 h-10 w-80 max-w-full animate-pulse rounded bg-line/40" />
      <div className="mt-4 h-96 animate-pulse rounded-xl bg-line/40" />
    </div>
  );
}
