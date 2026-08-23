import * as React from "react"
import { Tabs as TabsPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"

function Tabs({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      className={cn("aop:flex aop:min-w-0 aop:flex-col aop:gap-4", className)}
      {...props}
    />
  )
}

function TabsList({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      className={cn(
        "aop:inline-flex aop:h-auto aop:w-full aop:min-w-0 aop:items-stretch aop:justify-start aop:gap-1 aop:rounded-xl aop:border aop:bg-muted/60 aop:p-1 aop:text-muted-foreground",
        className
      )}
      {...props}
    />
  )
}

function TabsTrigger({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      className={cn(
        "aop:inline-flex aop:min-w-0 aop:flex-1 aop:items-center aop:justify-center aop:gap-1.5 aop:rounded-lg aop:border aop:border-transparent aop:px-3 aop:py-2 aop:text-sm aop:font-medium aop:whitespace-nowrap aop:transition-[color,box-shadow,background-color] aop:outline-none aop:focus-visible:border-ring aop:focus-visible:ring-[3px] aop:focus-visible:ring-ring/50 aop:disabled:pointer-events-none aop:disabled:opacity-50 aop:data-[state=active]:bg-background aop:data-[state=active]:text-foreground aop:data-[state=active]:shadow-sm aop:dark:data-[state=active]:border-input aop:dark:data-[state=active]:bg-input/30 aop:[&_svg]:pointer-events-none aop:[&_svg]:shrink-0 aop:[&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    />
  )
}

function TabsContent({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      data-slot="tabs-content"
      className={cn("aop:min-w-0 aop:flex-1 aop:outline-none", className)}
      {...props}
    />
  )
}

export { Tabs, TabsList, TabsTrigger, TabsContent }
