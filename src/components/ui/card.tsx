import * as React from "react"

import { cn } from "@/lib/utils"

type CardProps<T extends React.ElementType> = {
  as?: T
  className?: string
} & Omit<React.ComponentPropsWithRef<T>, "as" | "className">

function Card<T extends React.ElementType = "div">({ as, className, ...props }: CardProps<T>) {
  const Component = as ?? "div"
  return (
    <Component
      data-slot="card"
      className={cn(
        "aop:flex aop:flex-col aop:gap-6 aop:rounded-xl aop:border aop:bg-card aop:py-6 aop:text-card-foreground aop:shadow-sm",
        className
      )}
      {...props}
    />
  )
}

function CardHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-header"
      className={cn(
        "aop:@container/card-header aop:grid aop:auto-rows-min aop:grid-rows-[auto_auto] aop:items-start aop:gap-2 aop:px-6 aop:has-data-[slot=card-action]:grid-cols-[1fr_auto] aop:[.border-b]:pb-6",
        className
      )}
      {...props}
    />
  )
}

function CardTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-title"
      className={cn("aop:leading-none aop:font-semibold", className)}
      {...props}
    />
  )
}

function CardDescription({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-description"
      className={cn("aop:text-sm aop:text-muted-foreground", className)}
      {...props}
    />
  )
}

function CardAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-action"
      className={cn(
        "aop:col-start-2 aop:row-span-2 aop:row-start-1 aop:self-start aop:justify-self-end",
        className
      )}
      {...props}
    />
  )
}

function CardContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-content"
      className={cn("aop:px-6", className)}
      {...props}
    />
  )
}

function CardFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-footer"
      className={cn("aop:flex aop:items-center aop:px-6 aop:[.border-t]:pt-6", className)}
      {...props}
    />
  )
}

export {
  Card,
  CardHeader,
  CardFooter,
  CardTitle,
  CardAction,
  CardDescription,
  CardContent,
}
