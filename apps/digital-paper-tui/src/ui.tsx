import { Button, Input } from "nsh/base";
import type { ButtonProps, InputProps } from "nsh/base";

export function AppButton(props: ButtonProps) {
  return <Button {...props} class={`h-6 rounded-none px-1 text-xs focus-visible:bg-accent ${props.class ?? ""}`} />;
}

export function AppInput(props: InputProps) {
  return <Input {...props} class={`h-6 rounded-none border border-border bg-background px-1 text-xs ${props.class ?? ""}`} />;
}
