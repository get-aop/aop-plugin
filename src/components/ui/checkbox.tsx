import * as React from "react"
import { CheckIcon } from "lucide-react"
import { Checkbox as CheckboxPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"

function Checkbox({
  className,
  ...props
}: React.ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        "aop:peer aop:size-4 aop:shrink-0 aop:rounded-[4px] aop:border aop:border-input aop:shadow-xs aop:transition-shadow aop:outline-none aop:focus-visible:border-ring aop:focus-visible:ring-[3px] aop:focus-visible:ring-ring/50 aop:disabled:cursor-not-allowed aop:disabled:opacity-50 aop:aria-invalid:border-destructive aop:aria-invalid:ring-destructive/20 aop:data-[state=checked]:border-primary aop:data-[state=checked]:bg-primary aop:data-[state=checked]:text-primary-foreground aop:dark:bg-input/30 aop:dark:aria-invalid:ring-destructive/40 aop:dark:data-[state=checked]:bg-primary",
        className
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        className="aop:grid aop:place-content-center aop:text-current aop:transition-none"
      >
        <CheckIcon className="aop:size-3.5" />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  )
}

export { Checkbox }
