export default function Loading() {
  return (
    <div
      className="mx-auto w-full max-w-5xl px-5 py-8 lg:px-10 lg:py-12"
      aria-busy="true"
    >
      <div className="h-9 w-40 animate-pulse rounded bg-line/60" />
      <div className="mt-3 h-5 w-96 max-w-full animate-pulse rounded bg-line/40" />
      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="flex flex-col gap-6">
          <div className="h-48 animate-pulse rounded-xl bg-line/40" />
          <div className="h-80 animate-pulse rounded-xl bg-line/40" />
        </div>
        <div className="h-72 animate-pulse rounded-xl bg-line/40" />
      </div>
    </div>
  );
}
