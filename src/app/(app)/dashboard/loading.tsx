export default function Loading() {
  return (
    <div
      className="mx-auto w-full max-w-5xl px-5 py-8 lg:px-10 lg:py-12"
      aria-busy="true"
    >
      <div className="h-5 w-40 animate-pulse rounded bg-line/60" />
      <div className="mt-3 h-9 w-72 animate-pulse rounded bg-line/60" />
      <div className="mt-10 h-48 animate-pulse rounded-xl bg-line/40" />
    </div>
  );
}
