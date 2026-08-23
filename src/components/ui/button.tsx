import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "aop:inline-flex aop:shrink-0 aop:items-center aop:justify-center aop:gap-2 aop:rounded-md aop:text-sm aop:font-medium aop:whitespace-nowrap aop:transition-all aop:outline-none aop:focus-visible:border-ring aop:focus-visible:ring-[3px] aop:focus-visible:ring-ring/50 aop:disabled:pointer-events-none aop:disabled:opacity-50 aop:aria-invalid:border-destructive aop:aria-invalid:ring-destructive/20 aop:dark:aria-invalid:ring-destructive/40 aop:[&_svg]:pointer-events-none aop:[&_svg]:shrink-0 aop:[&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "aop:bg-primary aop:text-primary-foreground aop:hover:bg-primary/90",
        destructive:
          "aop:bg-destructive aop:text-white aop:hover:bg-destructive/90 aop:focus-visible:ring-destructive/20 aop:dark:bg-destructive/60 aop:dark:focus-visible:ring-destructive/40",
        outline:
          "aop:border aop:bg-background aop:shadow-xs aop:hover:bg-accent aop:hover:text-accent-foreground aop:dark:border-input aop:dark:bg-input/30 aop:dark:hover:bg-input/50",
        secondary:
          "aop:bg-secondary aop:text-secondary-foreground aop:hover:bg-secondary/80",
        ghost:
          "aop:hover:bg-accent aop:hover:text-accent-foreground aop:dark:hover:bg-accent/50",
        link: "aop:text-primary aop:underline-offset-4 aop:hover:underline",
      },
      size: {
        default: "aop:h-9 aop:px-4 aop:py-2 aop:has-[>svg]:px-3",
        xs: "aop:h-6 aop:gap-1 aop:rounded-md aop:px-2 aop:text-xs aop:has-[>svg]:px-1.5 aop:[&_svg:not([class*='size-'])]:size-3",
        sm: "aop:h-8 aop:gap-1.5 aop:rounded-md aop:px-3 aop:has-[>svg]:px-2.5",
        lg: "aop:h-10 aop:rounded-md aop:px-6 aop:has-[>svg]:px-4",
        icon: "aop:size-9",
        "icon-xs": "aop:size-6 aop:rounded-md aop:[&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "aop:size-8",
        "icon-lg": "aop:size-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
