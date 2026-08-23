import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const alertVariants = cva(
  "aop:relative aop:grid aop:w-full aop:grid-cols-[0_1fr] aop:items-start aop:gap-y-0.5 aop:rounded-lg aop:border aop:px-4 aop:py-3 aop:text-sm aop:has-[>svg]:grid-cols-[calc(var(--aop-spacing)*4)_1fr] aop:has-[>svg]:gap-x-3 aop:[&>svg]:size-4 aop:[&>svg]:translate-y-0.5 aop:[&>svg]:text-current",
  {
    variants: {
      variant: {
        default: "aop:bg-card aop:text-card-foreground",
        destructive:
          "aop:bg-card aop:text-destructive aop:*:data-[slot=alert-description]:text-destructive/90 aop:[&>svg]:text-current",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Alert({
  className,
  variant,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof alertVariants>) {
  return (
    <div
      data-slot="alert"
      role="alert"
      className={cn(alertVariants({ variant }), className)}
      {...props}
    />
  )
}

function AlertTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-title"
      className={cn(
        "aop:col-start-2 aop:line-clamp-1 aop:min-h-4 aop:font-medium aop:tracking-tight",
        className
      )}
      {...props}
    />
  )
}

function AlertDescription({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-description"
      className={cn(
        "aop:col-start-2 aop:grid aop:justify-items-start aop:gap-1 aop:text-sm aop:text-muted-foreground aop:[&_p]:leading-relaxed",
        className
      )}
      {...props}
    />
  )
}

export { Alert, AlertTitle, AlertDescription }
