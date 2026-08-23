import * as React from "react"

import { cn } from "@/lib/utils"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "aop:h-9 aop:w-full aop:min-w-0 aop:rounded-md aop:border aop:border-input aop:bg-transparent aop:px-3 aop:py-1 aop:text-base aop:shadow-xs aop:transition-[color,box-shadow] aop:outline-none aop:selection:bg-primary aop:selection:text-primary-foreground aop:file:inline-flex aop:file:h-7 aop:file:border-0 aop:file:bg-transparent aop:file:text-sm aop:file:font-medium aop:file:text-foreground aop:placeholder:text-muted-foreground aop:disabled:pointer-events-none aop:disabled:cursor-not-allowed aop:disabled:opacity-50 aop:md:text-sm aop:dark:bg-input/30",
        "aop:focus-visible:border-ring aop:focus-visible:ring-[3px] aop:focus-visible:ring-ring/50",
        "aop:aria-invalid:border-destructive aop:aria-invalid:ring-destructive/20 aop:dark:aria-invalid:ring-destructive/40",
        className
      )}
      {...props}
    />
  )
}

export { Input }
