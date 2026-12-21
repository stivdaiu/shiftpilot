"use client";

import { useFormStatus } from "react-dom";
import { buttonClasses } from "@/components/button";

// A form button that shows a loading text while the form is being sent.
export function SubmitButton({
  children,
  pendingText,
  disabled = false,
}: {
  children: React.ReactNode;
  pendingText: string;
  disabled?: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending || disabled}
      className={buttonClasses({ size: "lg", className: "w-full" })}
    >
      {pending ? pendingText : children}
    </button>
  );
}
