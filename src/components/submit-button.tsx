"use client";

import { useFormStatus } from "react-dom";

// A form button that shows a loading text while the form is being sent.
export function SubmitButton({
  children,
  pendingText,
}: {
  children: React.ReactNode;
  pendingText: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="w-full rounded-lg bg-black px-4 py-2 font-medium text-white hover:bg-gray-800 disabled:opacity-50"
    >
      {pending ? pendingText : children}
    </button>
  );
}
