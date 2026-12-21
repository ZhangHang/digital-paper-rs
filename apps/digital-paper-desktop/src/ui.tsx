import { Button, Input } from "nsh/base";
import type { ButtonProps, InputProps } from "nsh/base";

export function AppButton(props: ButtonProps) {
  return (
    <Button
      {...props}
      class={`h-8 rounded-md px-3 text-xs hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring active:opacity-80 ${props.class ?? ""}`}
    />
  );
}

export function AppInput(props: InputProps) {
  return (
    <Input
      {...props}
      class={`h-8 rounded-md border border-input bg-background px-2.5 text-xs text-foreground focus-visible:ring-2 focus-visible:ring-ring ${props.class ?? ""}`}
    />
  );
}
