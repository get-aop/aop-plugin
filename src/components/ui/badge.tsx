import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "aop:inline-flex aop:w-fit aop:shrink-0 aop:items-center aop:justify-center aop:gap-1 aop:overflow-hidden aop:rounded-full aop:border aop:border-transparent aop:px-2 aop:py-0.5 aop:text-xs aop:font-medium aop:whitespace-nowrap aop:transition-[color,box-shadow] aop:focus-visible:border-ring aop:focus-visible:ring-[3px] aop:focus-visible:ring-ring/50 aop:aria-invalid:border-destructive aop:aria-invalid:ring-destructive/20 aop:dark:aria-invalid:ring-destructive/40 aop:[&>svg]:pointer-events-none aop:[&>svg]:size-3",
  {
    variants: {
      variant: {
        default: "aop:bg-primary aop:text-primary-foreground aop:[a&]:hover:bg-primary/90",
        secondary:
          "aop:bg-secondary aop:text-secondary-foreground aop:[a&]:hover:bg-secondary/90",
        destructive:
          "aop:bg-destructive aop:text-white aop:focus-visible:ring-destructive/20 aop:dark:bg-destructive/60 aop:dark:focus-visible:ring-destructive/40 aop:[a&]:hover:bg-destructive/90",
        outline:
          "aop:border-border aop:text-foreground aop:[a&]:hover:bg-accent aop:[a&]:hover:text-accent-foreground",
        ghost: "aop:[a&]:hover:bg-accent aop:[a&]:hover:text-accent-foreground",
        link: "aop:text-primary aop:underline-offset-4 aop:[a&]:hover:underline",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({
  className,
  variant = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span"

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
