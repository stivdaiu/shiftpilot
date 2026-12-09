// Shows a form result. role="alert"/"status" makes screen readers announce it.
//   error   = red: nothing happened, fix something
//   notice  = amber: it was done, but the answer needs attention (e.g. not approved)
//   message = green: done
export function FormMessage({
  error,
  message,
  notice,
}: {
  error?: string;
  message?: string;
  notice?: string;
}) {
  if (error) {
    return (
      <p
        role="alert"
        className="rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger"
      >
        {error}
      </p>
    );
  }
  if (notice) {
    return (
      <p
        role="status"
        className="rounded-md border border-amber/50 bg-amber/10 px-3 py-2 text-sm text-ink"
      >
        {notice}
      </p>
    );
  }
  if (message) {
    return (
      <p
        role="status"
        className="rounded-md border border-leaf/30 bg-leaf/10 px-3 py-2 text-sm text-leaf"
      >
        {message}
      </p>
    );
  }
  return null;
}
