export default function Loading() {
  return (
    <div
      className="mx-auto w-full max-w-5xl px-5 py-8 lg:px-10 lg:py-12"
      aria-busy="true"
    >
      <div className="h-9 w-40 animate-pulse rounded bg-line/60" />
      <div className="mt-10 h-80 animate-pulse rounded-xl bg-line/40" />
    </div>
  );
}
