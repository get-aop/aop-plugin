import * as React from "react"
import { Label as LabelPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"

function Label({
  className,
  ...props
}: React.ComponentProps<typeof LabelPrimitive.Root>) {
  return (
    <LabelPrimitive.Root
      data-slot="label"
      className={cn(
        "aop:flex aop:items-center aop:gap-2 aop:text-sm aop:leading-none aop:font-medium aop:select-none aop:group-data-[disabled=true]:pointer-events-none aop:group-data-[disabled=true]:opacity-50 aop:peer-disabled:cursor-not-allowed aop:peer-disabled:opacity-50",
        className
      )}
      {...props}
    />
  )
}

export { Label }
