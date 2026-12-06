"use client";

import { useFormStatus } from "react-dom";
import { buttonClasses } from "@/components/button";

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
      className={buttonClasses({ size: "lg", className: "w-full" })}
    >
      {pending ? pendingText : children}
    </button>
  );
}
