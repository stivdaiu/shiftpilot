export default function Loading() {
  return (
    <div
      className="mx-auto w-full max-w-5xl px-5 py-8 lg:px-10 lg:py-12"
      aria-busy="true"
    >
      <div className="h-4 w-20 animate-pulse rounded bg-line/40" />
      <div className="mt-4 h-9 w-72 animate-pulse rounded bg-line/60" />
      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="flex flex-col gap-4">
          <div className="h-56 animate-pulse rounded-xl bg-line/40" />
          <div className="h-56 animate-pulse rounded-xl bg-line/40" />
        </div>
        <div className="h-64 animate-pulse rounded-xl bg-line/40" />
      </div>
    </div>
  );
}
