// A labeled input used in all forms.
export function Field({
  label,
  ...props
}: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex flex-col gap-1 text-sm font-medium text-gray-700">
      {label}
      <input
        {...props}
        className="rounded-lg border border-gray-300 px-3 py-2 font-normal text-gray-900 focus:border-black focus:outline-none"
      />
    </label>
  );
}
