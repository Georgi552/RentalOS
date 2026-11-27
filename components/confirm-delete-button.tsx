"use client";

export function ConfirmDeleteButton({
  action,
  confirmMessage,
  label = "Изтрий",
  className = "",
}: {
  action: () => Promise<void>;
  confirmMessage: string;
  label?: string;
  className?: string;
}) {
  return (
    <form
      className={className}
      action={action}
      onSubmit={(event) => {
        if (!confirm(confirmMessage)) event.preventDefault();
      }}
    >
      {/* The padding is taken back by the negative margin: the word stays where
          it was, but a finger has a 36px target instead of a 20px one. */}
      <button
        type="submit"
        className="-mx-2 -my-2 inline-flex min-h-9 items-center px-2 py-2 text-sm text-red-600 hover:underline"
      >
        {label}
      </button>
    </form>
  );
}
