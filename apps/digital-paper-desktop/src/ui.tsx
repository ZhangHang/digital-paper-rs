import { Button, Input } from "nsh/base";
import type { ButtonProps, InputProps } from "nsh/base";

export function AppButton(props: ButtonProps) {
  return (
    <Button
      {...props}
      class={`rounded-md px-3 py-2 text-sm text-foreground hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring active:opacity-80 ${props.class ?? ""}`}
    />
  );
}

export function AppInput(props: InputProps) {
  return (
    <Input
      {...props}
      class={`h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-ring ${props.class ?? ""}`}
    />
  );
}
