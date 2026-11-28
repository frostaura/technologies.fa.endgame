import { avatarFill, initial } from "@/lib/avatar";
import { cn } from "@/lib/utils";

/** A person's mark: their initial in the body face on a fill from their stable id (4.5:1 under white). */
export function Avatar({ name, seed, size = "sm", shape = "round", className }: { name: string; seed?: string; size?: "xs" | "sm" | "md" | "lg"; shape?: "round" | "square"; className?: string }) {
  const sizes = { xs: "size-6 text-xs", sm: "size-8 text-sm", md: "size-10 text-lg", lg: "size-16 text-2xl" }[size];
  return (
    <span
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center font-sans font-bold text-primary-ink",
        shape === "round" ? "rounded-full" : "rounded-xs",
        avatarFill(seed ?? name),
        sizes,
        className,
      )}
    >
      {initial(name)}
    </span>
  );
}
