import { Toaster as Sonner } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

/** Notifications drawn as bento tiles: rounded card, soft bento shadow, colored icon per type. */
const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      className="toaster group"
      position="bottom-right"
      gap={10}
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:rounded-2xl group-[.toaster]:border group-[.toaster]:border-border group-[.toaster]:bg-card group-[.toaster]:text-card-foreground group-[.toaster]:shadow-[var(--shadow-bento)] group-[.toaster]:px-4 group-[.toaster]:py-3 group-[.toaster]:gap-3",
          title: "group-[.toast]:font-semibold group-[.toast]:text-sm",
          description: "group-[.toast]:text-muted-foreground group-[.toast]:text-xs",
          icon: "group-[.toast]:grid group-[.toast]:size-8 group-[.toast]:place-items-center group-[.toast]:rounded-lg group-[.toast]:bg-muted group-[.toast]:m-0",
          actionButton: "group-[.toast]:rounded-lg group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
          cancelButton: "group-[.toast]:rounded-lg group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
          closeButton: "group-[.toast]:bg-card group-[.toast]:border-border",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
