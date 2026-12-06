// Shows a form error or success message. role="alert" makes screen readers announce it.
export function FormMessage({
  error,
  message,
}: {
  error?: string;
  message?: string;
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
