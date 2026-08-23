import * as React from "react"
import { CheckIcon, ChevronDownIcon, ChevronUpIcon } from "lucide-react"
import { Select as SelectPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"

function Select({
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Root>) {
  return <SelectPrimitive.Root data-slot="select" {...props} />
}

function SelectGroup({
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Group>) {
  return <SelectPrimitive.Group data-slot="select-group" {...props} />
}

function SelectValue({
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Value>) {
  return <SelectPrimitive.Value data-slot="select-value" {...props} />
}

function SelectTrigger({
  className,
  size = "default",
  children,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Trigger> & {
  size?: "sm" | "default"
}) {
  return (
    <SelectPrimitive.Trigger
      data-slot="select-trigger"
      data-size={size}
      className={cn(
        "aop:flex aop:w-fit aop:items-center aop:justify-between aop:gap-2 aop:rounded-md aop:border aop:border-input aop:bg-transparent aop:px-3 aop:py-2 aop:text-sm aop:whitespace-nowrap aop:shadow-xs aop:transition-[color,box-shadow] aop:outline-none aop:focus-visible:border-ring aop:focus-visible:ring-[3px] aop:focus-visible:ring-ring/50 aop:disabled:cursor-not-allowed aop:disabled:opacity-50 aop:aria-invalid:border-destructive aop:aria-invalid:ring-destructive/20 aop:data-[placeholder]:text-muted-foreground aop:data-[size=default]:h-9 aop:data-[size=sm]:h-8 aop:*:data-[slot=select-value]:line-clamp-1 aop:*:data-[slot=select-value]:flex aop:*:data-[slot=select-value]:items-center aop:*:data-[slot=select-value]:gap-2 aop:dark:bg-input/30 aop:dark:hover:bg-input/50 aop:dark:aria-invalid:ring-destructive/40 aop:[&_svg]:pointer-events-none aop:[&_svg]:shrink-0 aop:[&_svg:not([class*='size-'])]:size-4 aop:[&_svg:not([class*='text-'])]:text-muted-foreground",
        className
      )}
      {...props}
    >
      {children}
      <SelectPrimitive.Icon asChild>
        <ChevronDownIcon className="aop:size-4 aop:opacity-50" />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  )
}

function SelectContent({
  className,
  children,
  position = "item-aligned",
  align = "center",
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Content>) {
  const portalRoot = typeof document === "undefined"
    ? undefined
    : document.querySelector<HTMLElement>('[data-aop-portal-root]')
  return (
    <SelectPrimitive.Portal container={portalRoot}>
      <SelectPrimitive.Content
        data-slot="select-content"
        className={cn(
          "aop:relative aop:z-50 aop:max-h-(--radix-select-content-available-height) aop:min-w-[8rem] aop:origin-(--radix-select-content-transform-origin) aop:overflow-x-hidden aop:overflow-y-auto aop:rounded-md aop:border aop:bg-popover aop:text-popover-foreground aop:shadow-md",
          position === "popper" &&
            "aop:data-[side=bottom]:translate-y-1 aop:data-[side=left]:-translate-x-1 aop:data-[side=right]:translate-x-1 aop:data-[side=top]:-translate-y-1",
          className
        )}
        position={position}
        align={align}
        {...props}
      >
        <SelectScrollUpButton />
        <SelectPrimitive.Viewport
          className={cn(
            "aop:p-1",
            position === "popper" &&
              "aop:h-[var(--radix-select-trigger-height)] aop:w-full aop:min-w-[var(--radix-select-trigger-width)] aop:scroll-my-1"
          )}
        >
          {children}
        </SelectPrimitive.Viewport>
        <SelectScrollDownButton />
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  )
}

function SelectLabel({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Label>) {
  return (
    <SelectPrimitive.Label
      data-slot="select-label"
      className={cn("aop:px-2 aop:py-1.5 aop:text-xs aop:text-muted-foreground", className)}
      {...props}
    />
  )
}

function SelectItem({
  className,
  children,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Item>) {
  return (
    <SelectPrimitive.Item
      data-slot="select-item"
      className={cn(
        "aop:relative aop:flex aop:w-full aop:cursor-default aop:items-center aop:gap-2 aop:rounded-sm aop:py-1.5 aop:pr-8 aop:pl-2 aop:text-sm aop:outline-hidden aop:select-none aop:focus:bg-accent aop:focus:text-accent-foreground aop:data-[disabled]:pointer-events-none aop:data-[disabled]:opacity-50 aop:[&_svg]:pointer-events-none aop:[&_svg]:shrink-0 aop:[&_svg:not([class*='size-'])]:size-4 aop:[&_svg:not([class*='text-'])]:text-muted-foreground aop:*:[span]:last:flex aop:*:[span]:last:items-center aop:*:[span]:last:gap-2",
        className
      )}
      {...props}
    >
      <span
        data-slot="select-item-indicator"
        className="aop:absolute aop:right-2 aop:flex aop:size-3.5 aop:items-center aop:justify-center"
      >
        <SelectPrimitive.ItemIndicator>
          <CheckIcon className="aop:size-4" />
        </SelectPrimitive.ItemIndicator>
      </span>
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
    </SelectPrimitive.Item>
  )
}

function SelectSeparator({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Separator>) {
  return (
    <SelectPrimitive.Separator
      data-slot="select-separator"
      className={cn("aop:pointer-events-none aop:-mx-1 aop:my-1 aop:h-px aop:bg-border", className)}
      {...props}
    />
  )
}

function SelectScrollUpButton({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.ScrollUpButton>) {
  return (
    <SelectPrimitive.ScrollUpButton
      data-slot="select-scroll-up-button"
      className={cn(
        "aop:flex aop:cursor-default aop:items-center aop:justify-center aop:py-1",
        className
      )}
      {...props}
    >
      <ChevronUpIcon className="aop:size-4" />
    </SelectPrimitive.ScrollUpButton>
  )
}

function SelectScrollDownButton({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.ScrollDownButton>) {
  return (
    <SelectPrimitive.ScrollDownButton
      data-slot="select-scroll-down-button"
      className={cn(
        "aop:flex aop:cursor-default aop:items-center aop:justify-center aop:py-1",
        className
      )}
      {...props}
    >
      <ChevronDownIcon className="aop:size-4" />
    </SelectPrimitive.ScrollDownButton>
  )
}

export {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectScrollDownButton,
  SelectScrollUpButton,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
}
