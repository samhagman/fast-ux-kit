"use client";

import * as React from "react";
import { Field as FieldPrimitive } from "@base-ui/react/field";
import { Fieldset as FieldsetPrimitive } from "@base-ui/react/fieldset";
import { Form as FormPrimitive } from "@base-ui/react/form";
import { NumberField as NumberPrimitive } from "@base-ui/react/number-field";
import { Radio as RadioPrimitive } from "@base-ui/react/radio";
import { RadioGroup as RadioGroupPrimitive } from "@base-ui/react/radio-group";
import { CheckboxGroup as CheckboxGroupPrimitive } from "@base-ui/react/checkbox-group";
import { Slider as SliderPrimitive } from "@base-ui/react/slider";
import { Meter as MeterPrimitive } from "@base-ui/react/meter";
import { Progress as ProgressPrimitive } from "@base-ui/react/progress";
import { OTPField } from "@base-ui/react/otp-field";
import { Toolbar as ToolbarPrimitive } from "@base-ui/react/toolbar";
import {
  CircleAlertIcon,
  EyeIcon,
  EyeOffIcon,
  ExternalLinkIcon,
  MinusIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  XIcon,
} from "lucide-react";
import { Button } from "./ui/button.js";
import { InputGroup, InputGroupAddon, InputGroupInput } from "./ui/input-group.js";
import { Input } from "./ui/input.js";
import { Textarea } from "./ui/textarea.js";
import { Checkbox as CheckboxControl } from "./ui/checkbox.js";
import { Switch as SwitchControl } from "./ui/switch.js";
import { mergeRefs } from "../lib/merge-refs.js";
import { cn } from "../lib/utils.js";

export { Button, Input, Textarea };

// ---------------------------------------------------------------------------------------------
// Shared anatomy. Every field-shaped family uses the same label, hint and error treatment so a
// form reads as one system. Heights follow the shared control scale (h-8, like Input and Button).
// ---------------------------------------------------------------------------------------------

const labelClass =
  "flex w-fit items-center gap-1 text-ui leading-5 font-medium text-foreground group-data-disabled/field:opacity-60";
const hintClass = "text-xs leading-4 text-pretty text-muted-foreground";
const errorClass = "flex items-start gap-1.5 text-xs leading-4 text-pretty text-destructive";
const fieldsetClass = "m-0 flex min-w-0 flex-col border-0 p-0";
const legendClass = "mb-1.5 flex w-fit items-center gap-1 p-0 text-ui leading-5 font-medium";
const inputExtras = "read-only:bg-muted/50 read-only:text-muted-foreground";
const shellClass =
  "h-8 items-center [&_[data-slot=input-group-addon]]:py-0 [&_[data-slot=input-group-control]]:h-auto [&_[data-slot=input-group-control]]:self-stretch has-[input:read-only]:bg-muted/50 has-[input:read-only]:text-muted-foreground [&_[data-slot=input-group-addon]]:text-[length:var(--fux-control-font-size,1rem)] [&_[data-slot=input-group-addon]:has(>button)]:me-0";

function componentClasses<State>(
  base: string,
  className: string | ((state: State) => string | undefined) | undefined,
) {
  return typeof className === "function"
    ? (state: State) => cn(base, className(state))
    : cn(base, className);
}

function RequiredMark() {
  return (
    <span aria-hidden="true" className="text-destructive">
      *
    </span>
  );
}

function ErrorMessage({
  children,
  match = true,
  ...props
}: React.ComponentProps<typeof FieldPrimitive.Error>) {
  return (
    <FieldPrimitive.Error match={match} {...props} className={errorClass}>
      <CircleAlertIcon aria-hidden="true" className="mt-px size-3.5 shrink-0" />
      <span>{children}</span>
    </FieldPrimitive.Error>
  );
}

/**
 * "Enter a machine name." from the label "Machine name": the article follows the sound of the
 * first word, and a first word in capitals (an acronym) keeps them. A label that is not plain
 * text gets "Fill in this field."
 */
function requiredMessageFor(label: React.ReactNode): string {
  if (typeof label !== "string" && typeof label !== "number") return "Fill in this field.";
  const text = String(label).trim();
  if (!text) return "Fill in this field.";
  const first = text.split(/\s/, 1)[0]!;
  const acronym = first.length > 1 && first === first.toLocaleUpperCase() && /\p{L}/u.test(first);
  const noun = acronym ? text : text.charAt(0).toLocaleLowerCase() + text.slice(1);
  const vowelSound = acronym
    ? /^[aefhilmnorsx]/i.test(first)
    : /^[aeiou]/i.test(first) && !/^u[^aeiou][aeiou]/i.test(first);
  return `Enter ${vowelSound ? "an" : "a"} ${noun}.`;
}

/**
 * The message a required control shows when a form is submitted with it empty: the control's
 * own `error` replaces it, then `requiredMessage`, then one made from the label.
 */
function RequiredError({
  required,
  error,
  label,
  message,
  id,
}: {
  required?: boolean;
  error?: React.ReactNode;
  label: React.ReactNode;
  message?: React.ReactNode;
  id?: string;
}) {
  if (!required || error) return null;
  return (
    <ErrorMessage match="valueMissing" id={id}>
      {message ?? requiredMessageFor(label)}
    </ErrorMessage>
  );
}

/** A small icon button that lives inside an input shell. */
function AddonButton({ className, ...props }: React.ComponentProps<typeof Button>) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      data-slot="field-addon-button"
      className={cn("relative text-muted-foreground hover:text-foreground", className)}
      {...props}
    />
  );
}

// ---------------------------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------------------------

export interface IconButtonProps extends React.ComponentProps<typeof Button> {
  label: string;
}

export function IconButton({ label, children, ...props }: IconButtonProps) {
  return (
    <Button variant="ghost" size="icon" {...props} aria-label={label}>
      <span aria-hidden="true" className="inline-flex items-center justify-center">
        {children}
      </span>
    </Button>
  );
}

export interface LinkProps extends React.ComponentProps<"a"> {
  /** Flows with surrounding text instead of standing alone as a control-height link. */
  inline?: boolean;
  /** Opens in a new tab with an icon and a hidden announcement. */
  external?: boolean;
}

export function Link({ className, inline, external, children, ...props }: LinkProps) {
  return (
    <a
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      {...props}
      className={cn("fux-link", inline && "fux-link-inline", className)}
    >
      {children}
      {external && (
        <>
          <ExternalLinkIcon aria-hidden="true" className="size-3.5 shrink-0" />
          <span className="sr-only"> (opens in a new tab)</span>
        </>
      )}
    </a>
  );
}

function ToolbarRoot(props: React.ComponentProps<typeof ToolbarPrimitive.Root>) {
  return (
    <ToolbarPrimitive.Root
      {...props}
      className={componentClasses("fux-row fux-toolbar", props.className)}
    />
  );
}
function ToolbarButton(props: React.ComponentProps<typeof ToolbarPrimitive.Button>) {
  return (
    <ToolbarPrimitive.Button
      {...props}
      className={componentClasses("fux-control fux-toolbar-button", props.className)}
    />
  );
}
function ToolbarGroup(props: React.ComponentProps<typeof ToolbarPrimitive.Group>) {
  return (
    <ToolbarPrimitive.Group
      {...props}
      className={componentClasses("fux-row fux-toolbar-group", props.className)}
    />
  );
}
function ToolbarInput(props: React.ComponentProps<typeof ToolbarPrimitive.Input>) {
  return (
    <ToolbarPrimitive.Input
      render={<Input />}
      {...props}
      className={componentClasses("h-7 w-44 max-w-full py-0.5", props.className)}
    />
  );
}
function ToolbarLink(props: React.ComponentProps<typeof ToolbarPrimitive.Link>) {
  return (
    <ToolbarPrimitive.Link
      {...props}
      className={componentClasses("fux-link fux-toolbar-link", props.className)}
    />
  );
}
function ToolbarSeparator(props: React.ComponentProps<typeof ToolbarPrimitive.Separator>) {
  return (
    <ToolbarPrimitive.Separator
      {...props}
      className={componentClasses(
        "fux-separator mx-1 my-2 w-px shrink-0 self-stretch bg-border data-[orientation=horizontal]:mx-2 data-[orientation=horizontal]:my-1 data-[orientation=horizontal]:h-px data-[orientation=horizontal]:w-auto",
        props.className,
      )}
    />
  );
}
export const Toolbar = {
  Root: ToolbarRoot,
  Button: ToolbarButton,
  Group: ToolbarGroup,
  Input: ToolbarInput,
  Link: ToolbarLink,
  Separator: ToolbarSeparator,
};

// ---------------------------------------------------------------------------------------------
// Text entry
// ---------------------------------------------------------------------------------------------

export function Form<FormValues extends Record<string, unknown> = Record<string, unknown>>(
  props: FormPrimitive.Props<FormValues> & { ref?: React.Ref<HTMLFormElement> },
) {
  return (
    <FormPrimitive {...props} className={componentClasses("fux-field fux-form", props.className)} />
  );
}

export interface FieldProps extends Omit<React.ComponentProps<typeof Input>, "onChange"> {
  label: React.ReactNode;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  /**
   * Shown when the field is `required` and its `Form` is submitted with it empty. Defaults to
   * "Enter a …." made from the label.
   */
  requiredMessage?: React.ReactNode;
  onValueChange?: (value: string) => void;
  /** Content inside the start edge of the input: an icon, a currency sign, a scheme. */
  startAddon?: React.ReactNode;
  /** Content inside the end edge of the input: a unit, a shortcut, an action button. */
  endAddon?: React.ReactNode;
}

export function Field({
  label,
  hint,
  error,
  requiredMessage,
  onValueChange,
  className,
  startAddon,
  endAddon,
  ...props
}: FieldProps) {
  const grouped = startAddon != null || endAddon != null;
  const control = (
    <FieldPrimitive.Control
      render={grouped ? <InputGroupInput /> : <Input className={inputExtras} />}
      {...props}
      onChange={(event) => onValueChange?.(event.target.value)}
    />
  );
  return (
    <FieldPrimitive.Root
      className={componentClasses("fux-field group/field", className)}
      invalid={Boolean(error)}
      name={props.name}
      disabled={props.disabled}
    >
      <FieldPrimitive.Label className={labelClass}>
        {label}
        {props.required && <RequiredMark />}
      </FieldPrimitive.Label>
      {grouped ? (
        <InputGroup className={shellClass}>
          {startAddon != null && <InputGroupAddon>{startAddon}</InputGroupAddon>}
          {control}
          {endAddon != null && <InputGroupAddon align="inline-end">{endAddon}</InputGroupAddon>}
        </InputGroup>
      ) : (
        control
      )}
      {hint && (
        <FieldPrimitive.Description className={hintClass}>{hint}</FieldPrimitive.Description>
      )}
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <RequiredError
        required={props.required}
        error={error}
        label={label}
        message={requiredMessage}
      />
    </FieldPrimitive.Root>
  );
}

export interface TextAreaProps extends Omit<React.ComponentProps<typeof Textarea>, "onChange"> {
  label: React.ReactNode;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  /**
   * Shown when the text area is `required` and its `Form` is submitted with it empty. Defaults
   * to "Enter a …." made from the label.
   */
  requiredMessage?: React.ReactNode;
  onValueChange?: (value: string) => void;
}

export function TextArea({
  label,
  hint,
  error,
  requiredMessage,
  className,
  onValueChange,
  ...props
}: TextAreaProps) {
  const generatedId = React.useId();
  const id = props.id ?? generatedId;
  const [typed, setTyped] = React.useState(String(props.value ?? props.defaultValue ?? "").length);
  const length = props.value !== undefined ? String(props.value).length : typed;
  // The required message's id is listed even while it is not shown; a missing id reads as nothing.
  const describedBy =
    [
      props["aria-describedby"],
      hint ? `${id}-hint` : null,
      error ? `${id}-error` : props.required ? `${id}-required` : null,
    ]
      .filter(Boolean)
      .join(" ") || undefined;
  return (
    <FieldPrimitive.Root
      className={componentClasses("fux-field group/field", className)}
      invalid={Boolean(error)}
      name={props.name}
      disabled={props.disabled}
    >
      <FieldPrimitive.Label className={labelClass} htmlFor={id}>
        {label}
        {props.required && <RequiredMark />}
      </FieldPrimitive.Label>
      <FieldPrimitive.Control
        render={<Textarea {...props} className={inputExtras} />}
        id={id}
        onChange={(event) => {
          setTyped(event.target.value.length);
          onValueChange?.(event.target.value);
        }}
        // Left unset without an error, so a failed check on submit can mark it invalid.
        aria-invalid={error ? true : props["aria-invalid"]}
        aria-describedby={describedBy}
      />
      {(hint || props.maxLength) && (
        <div className="flex items-start justify-between gap-3">
          {hint ? (
            <FieldPrimitive.Description id={`${id}-hint`} className={hintClass}>
              {hint}
            </FieldPrimitive.Description>
          ) : (
            <span />
          )}
          {props.maxLength ? (
            <span
              aria-hidden="true"
              className={cn(
                hintClass,
                "shrink-0 tabular-nums",
                length >= props.maxLength && "text-destructive",
              )}
            >
              {length} / {props.maxLength}
            </span>
          ) : null}
        </div>
      )}
      {error && <ErrorMessage id={`${id}-error`}>{error}</ErrorMessage>}
      <RequiredError
        required={props.required}
        error={error}
        label={label}
        message={requiredMessage}
        id={`${id}-required`}
      />
    </FieldPrimitive.Root>
  );
}

export interface SearchFieldProps extends FieldProps {
  /** Accessible name for the clear button. */
  clearLabel?: string;
}

export function SearchField({
  clearLabel = "Clear search",
  startAddon,
  endAddon,
  value,
  defaultValue,
  onValueChange,
  onKeyDown,
  ref,
  ...props
}: SearchFieldProps) {
  const [own, setOwn] = React.useState(String(defaultValue ?? ""));
  const current = value !== undefined ? String(value) : own;
  const input = React.useRef<HTMLInputElement>(null);
  const update = (next: string) => {
    setOwn(next);
    onValueChange?.(next);
  };
  return (
    <Field
      {...props}
      ref={mergeRefs(input, ref)}
      type="search"
      value={current}
      onValueChange={update}
      className={cn(
        "[&_input::-webkit-search-cancel-button]:appearance-none [&_input::-webkit-search-decoration]:appearance-none",
        props.className,
      )}
      startAddon={startAddon ?? <SearchIcon aria-hidden="true" />}
      endAddon={
        current && !props.disabled && !props.readOnly ? (
          <AddonButton
            aria-label={clearLabel}
            onClick={() => {
              update("");
              input.current?.focus();
            }}
          >
            <XIcon aria-hidden="true" />
          </AddonButton>
        ) : (
          endAddon
        )
      }
      onKeyDown={(event) => {
        onKeyDown?.(event);
        if (event.key === "Escape" && current && !event.defaultPrevented) {
          event.preventDefault();
          event.stopPropagation();
          update("");
        }
      }}
    />
  );
}

export interface PasswordInputProps extends Omit<FieldProps, "type"> {
  /** Accessible name of the toggle while the password is hidden. */
  visibilityLabel?: string;
  /** Accessible name of the toggle while the password is visible. */
  hideLabel?: string;
}

export function PasswordInput({
  visibilityLabel = "Show password",
  hideLabel = "Hide password",
  endAddon,
  ...props
}: PasswordInputProps) {
  const [visible, setVisible] = React.useState(false);
  return (
    <Field
      autoComplete="current-password"
      {...props}
      type={visible ? "text" : "password"}
      endAddon={
        <>
          {endAddon}
          <AddonButton
            disabled={props.disabled}
            aria-label={visible ? hideLabel : visibilityLabel}
            onClick={() => setVisible(!visible)}
          >
            {visible ? <EyeOffIcon aria-hidden="true" /> : <EyeIcon aria-hidden="true" />}
          </AddonButton>
        </>
      }
    />
  );
}

export interface NumberFieldProps extends React.ComponentProps<typeof NumberPrimitive.Root> {
  label: React.ReactNode;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  /**
   * Shown when the field is `required` and its `Form` is submitted with it empty. Defaults to
   * "Enter a …." made from the label.
   */
  requiredMessage?: React.ReactNode;
  /** A short unit shown after the value, such as "pt" or "copies". */
  unit?: React.ReactNode;
}

const stepperClass =
  "grid min-w-8 shrink-0 place-items-center text-muted-foreground outline-none transition-colors select-none hover:bg-muted hover:text-foreground focus-visible:bg-muted focus-visible:text-foreground active:bg-muted/70 disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-4";

export function NumberField({
  label,
  hint,
  error,
  requiredMessage,
  unit,
  className,
  ...props
}: NumberFieldProps) {
  return (
    <FieldPrimitive.Root
      className="fux-field group/field"
      invalid={Boolean(error)}
      name={props.name}
      disabled={props.disabled}
    >
      <NumberPrimitive.Root {...props} className={componentClasses("fux-field", className)}>
        <FieldPrimitive.Label className={labelClass}>
          {label}
          {props.required && <RequiredMark />}
        </FieldPrimitive.Label>
        <NumberPrimitive.Group className="flex h-8 overflow-hidden rounded-lg border border-input transition-colors focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/20 has-[input:disabled]:bg-input/50 has-[input:disabled]:opacity-50 has-[input:read-only]:bg-muted/50 has-[input[aria-invalid=true]]:border-destructive has-[input[aria-invalid=true]]:ring-2 has-[input[aria-invalid=true]]:ring-destructive/15 dark:bg-input/30">
          <NumberPrimitive.Decrement
            className={cn(stepperClass, "border-e border-input")}
            aria-label="Decrease"
          >
            <MinusIcon aria-hidden="true" />
          </NumberPrimitive.Decrement>
          <NumberPrimitive.Input className="min-w-0 flex-1 bg-transparent px-2 text-center tabular-nums outline-none placeholder:text-muted-foreground" />
          {unit != null && (
            <span
              aria-hidden="true"
              className="flex items-center pe-2.5 text-xs text-muted-foreground select-none"
            >
              {unit}
            </span>
          )}
          <NumberPrimitive.Increment
            className={cn(stepperClass, "border-s border-input")}
            aria-label="Increase"
          >
            <PlusIcon aria-hidden="true" />
          </NumberPrimitive.Increment>
        </NumberPrimitive.Group>
      </NumberPrimitive.Root>
      {hint && (
        <FieldPrimitive.Description className={hintClass}>{hint}</FieldPrimitive.Description>
      )}
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <RequiredError
        required={props.required}
        error={error}
        label={label}
        message={requiredMessage}
      />
    </FieldPrimitive.Root>
  );
}

export interface EditableProps {
  label: string;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  disabled?: boolean;
  /** Muted text shown while the value is empty. Defaults to the label. */
  placeholder?: string;
}

export function Editable({
  label,
  value,
  defaultValue = "",
  onValueChange,
  disabled,
  placeholder,
}: EditableProps) {
  const [own, setOwn] = React.useState(defaultValue);
  const current = value ?? own;
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(current);
  const active = React.useRef(false);
  const trigger = React.useRef<HTMLButtonElement>(null);
  const frame = React.useRef<number | null>(null);
  React.useEffect(
    () => () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    },
    [],
  );
  React.useEffect(() => {
    if (disabled) {
      active.current = false;
      setEditing(false);
    }
  }, [disabled]);
  function finish(commit: boolean) {
    if (!active.current) return;
    active.current = false;
    if (commit && draft !== current) {
      if (value === undefined) setOwn(draft);
      onValueChange?.(draft);
    }
    setEditing(false);
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      trigger.current?.focus();
    });
  }
  if (editing)
    return (
      <Input
        autoFocus
        aria-label={label}
        placeholder={placeholder}
        value={draft}
        className="font-medium"
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => finish(true)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Enter" || event.key === "Escape") {
            event.preventDefault();
            finish(event.key === "Enter");
          }
        }}
      />
    );
  return (
    <Button
      ref={trigger}
      variant="ghost"
      disabled={disabled}
      aria-label={`Edit ${label}`}
      className="h-auto max-w-full justify-start px-2.5 py-1.5 text-start font-medium"
      onClick={() => {
        active.current = true;
        setDraft(current);
        setEditing(true);
      }}
    >
      <span className={cn("truncate", !current && "font-normal text-muted-foreground")}>
        {current || placeholder || label}
      </span>
      <PencilIcon
        aria-hidden="true"
        className="text-muted-foreground opacity-40 transition-opacity group-hover/button:opacity-100 group-focus-visible/button:opacity-100"
      />
    </Button>
  );
}

// ---------------------------------------------------------------------------------------------
// Selection controls
// ---------------------------------------------------------------------------------------------

/** One row of a choice list: control, label and an optional description tied to the control. */
function Choice({
  control,
  label,
  description,
  inset,
  justified,
}: {
  control: (describedBy: string | undefined) => React.ReactNode;
  label: React.ReactNode;
  description?: React.ReactNode;
  /** Width of the control plus its gap, so the description lines up with the label. */
  inset: number;
  justified?: boolean;
}) {
  const id = React.useId();
  return (
    <div className={cn("group/choice flex max-w-full flex-col", justified ? "w-full" : "w-fit")}>
      <label
        className={cn(
          "flex cursor-pointer items-start gap-2.5 text-ui leading-5 text-foreground has-data-disabled:cursor-not-allowed has-data-disabled:text-muted-foreground",
          description ? "pt-2" : "py-2",
          justified && "flex-row-reverse justify-between",
        )}
      >
        {control(description ? id : undefined)}
        <span className="min-w-0 text-pretty">{label}</span>
      </label>
      {description && (
        <span
          id={id}
          className={cn(hintClass, "pb-3")}
          style={justified ? undefined : { paddingInlineStart: inset }}
        >
          {description}
        </span>
      )}
    </div>
  );
}

export interface CheckboxProps extends Omit<
  React.ComponentProps<typeof CheckboxControl>,
  "children"
> {
  label: React.ReactNode;
  /** Supporting text under the label. */
  description?: React.ReactNode;
}

export function Checkbox({ label, description, className, ...props }: CheckboxProps) {
  return (
    <Choice
      label={label}
      description={description}
      inset={26}
      control={(describedBy) => (
        <CheckboxControl
          aria-describedby={describedBy}
          {...props}
          className={cn("mt-0.5", className)}
        />
      )}
    />
  );
}

export interface ChoiceOption {
  id: string;
  label: React.ReactNode;
  disabled?: boolean;
  /** Supporting text under the label. */
  description?: React.ReactNode;
}

interface ChoiceGroupExtras {
  label: React.ReactNode;
  options: readonly ChoiceOption[];
  hint?: React.ReactNode;
  error?: React.ReactNode;
  orientation?: "vertical" | "horizontal";
}

function GroupMessages({
  id,
  hint,
  error,
}: {
  id: string;
  hint?: React.ReactNode;
  error?: React.ReactNode;
}) {
  return (
    <>
      {hint && (
        <p id={`${id}-hint`} className={cn(hintClass, "m-0")}>
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className={cn(errorClass, "m-0")}>
          <CircleAlertIcon aria-hidden="true" className="mt-px size-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}
    </>
  );
}

function groupDescription(id: string, hint: unknown, error: unknown) {
  return (
    [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(" ") ||
    undefined
  );
}

export interface CheckboxGroupProps
  extends Omit<React.ComponentProps<typeof CheckboxGroupPrimitive>, "children">, ChoiceGroupExtras {
  name?: string;
}

export function CheckboxGroup({
  label,
  options,
  name,
  hint,
  error,
  orientation = "vertical",
  ...props
}: CheckboxGroupProps) {
  const id = React.useId();
  return (
    <FieldsetPrimitive.Root
      className={cn("fux-field", fieldsetClass)}
      aria-describedby={groupDescription(id, hint, error)}
    >
      <FieldsetPrimitive.Legend className={legendClass}>{label}</FieldsetPrimitive.Legend>
      <CheckboxGroupPrimitive
        {...props}
        className={componentClasses(
          cn("flex", orientation === "horizontal" ? "flex-row flex-wrap gap-x-6" : "flex-col"),
          props.className,
        )}
      >
        {options.map((option) => (
          <Checkbox
            key={option.id}
            name={name}
            value={option.id}
            label={option.label}
            description={option.description}
            disabled={option.disabled}
            aria-invalid={error ? true : undefined}
          />
        ))}
      </CheckboxGroupPrimitive>
      <GroupMessages id={id} hint={hint} error={error} />
    </FieldsetPrimitive.Root>
  );
}

type RadioGroupBase = Omit<React.ComponentProps<typeof RadioGroupPrimitive>, "children"> &
  Omit<ChoiceGroupExtras, "options">;

/**
 * Either `options`, drawn as a radio and its label per row, or `children` holding `RadioCard`s: cards
 * that carry any content, such as a picture and a name. Cards may sit in the consumer's own layout,
 * with headings between them; they still form one choice, one Tab stop, moved with the arrow keys.
 */
export type RadioGroupProps = RadioGroupBase &
  (
    | { options: ChoiceGroupExtras["options"]; children?: never }
    | { options?: never; children: React.ReactNode }
  );

export function RadioGroup({
  label,
  options,
  children,
  hint,
  error,
  orientation = "vertical",
  ...props
}: RadioGroupProps) {
  const id = React.useId();
  return (
    <FieldsetPrimitive.Root
      className={cn("fux-field", fieldsetClass)}
      aria-describedby={groupDescription(id, hint, error)}
    >
      <FieldsetPrimitive.Legend className={legendClass}>{label}</FieldsetPrimitive.Legend>
      <RadioGroupPrimitive
        {...props}
        className={componentClasses(
          options
            ? cn("flex", orientation === "horizontal" ? "flex-row flex-wrap gap-x-6" : "flex-col")
            : "grid gap-3",
          props.className,
        )}
      >
        {options
          ? options.map((option) => (
              <Choice
                key={option.id}
                label={option.label}
                description={option.description}
                inset={26}
                control={(describedBy) => (
                  <RadioPrimitive.Root
                    value={option.id}
                    disabled={option.disabled}
                    aria-describedby={describedBy}
                    aria-invalid={error ? true : undefined}
                    className="relative mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border border-input transition-colors outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/20 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/15 data-checked:border-selection data-checked:bg-selection data-disabled:opacity-50 dark:bg-input/30 dark:data-checked:bg-selection"
                  >
                    <RadioPrimitive.Indicator className="fux-radio-indicator block size-1.5 rounded-full bg-selection-foreground motion-safe:transition motion-safe:duration-150 motion-safe:starting:scale-50 motion-safe:starting:opacity-0" />
                  </RadioPrimitive.Root>
                )}
              />
            ))
          : children}
      </RadioGroupPrimitive>
      <GroupMessages id={id} hint={hint} error={error} />
    </FieldsetPrimitive.Root>
  );
}

export type RadioCardProps = Omit<
  React.ComponentProps<typeof RadioPrimitive.Root>,
  "render" | "nativeButton"
>;

/**
 * One choice in a `RadioGroup`, drawn as a card that holds any content: a picture, a name, a line of
 * detail. The whole card is the radio, named by its content (or `aria-label`/`aria-labelledby`). The
 * chosen card takes the selection colour on its border.
 */
export function RadioCard({ className, children, ...props }: RadioCardProps) {
  return (
    <RadioPrimitive.Root
      render={<div />}
      data-slot="radio-card"
      {...props}
      className={componentClasses(
        "relative flex min-w-0 cursor-pointer flex-col items-start gap-2 rounded-lg border border-border bg-card p-3 text-start text-card-foreground outline-none transition-[border-color,box-shadow] duration-(--fux-motion-duration) ease-(--ease-standard) motion-reduce:transition-none hover:border-muted-foreground/60 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/20 aria-invalid:border-destructive data-checked:border-selection data-checked:shadow-[inset_0_0_0_1px_var(--color-selection)] data-disabled:cursor-not-allowed data-disabled:opacity-50 data-disabled:hover:border-border",
        className,
      )}
    >
      {children}
    </RadioPrimitive.Root>
  );
}

export interface SwitchProps extends Omit<React.ComponentProps<typeof SwitchControl>, "children"> {
  label: React.ReactNode;
  /** Supporting text under the label. */
  description?: React.ReactNode;
  /** Pushes the switch to the far edge, the way a settings row reads. */
  justified?: boolean;
}

export function Switch({ label, description, justified, className, ...props }: SwitchProps) {
  return (
    <Choice
      label={label}
      description={description}
      justified={justified}
      inset={42}
      control={(describedBy) => (
        <SwitchControl
          aria-describedby={describedBy}
          {...props}
          className={cn("mt-px", className)}
        />
      )}
    />
  );
}

export interface FieldsetProps extends React.ComponentProps<typeof FieldsetPrimitive.Root> {
  legend: React.ReactNode;
  /** Supporting text under the legend. */
  description?: React.ReactNode;
}

export function Fieldset({ legend, description, children, ...props }: FieldsetProps) {
  const id = React.useId();
  return (
    <FieldsetPrimitive.Root
      aria-describedby={description ? id : undefined}
      {...props}
      className={componentClasses(cn("fux-field", fieldsetClass), props.className)}
    >
      <FieldsetPrimitive.Legend className={cn(legendClass, description && "mb-0")}>
        {legend}
      </FieldsetPrimitive.Legend>
      {description && (
        <p id={id} className={cn(hintClass, "m-0 mb-1.5")}>
          {description}
        </p>
      )}
      {children}
    </FieldsetPrimitive.Root>
  );
}

// ---------------------------------------------------------------------------------------------
// Value controls and feedback
// ---------------------------------------------------------------------------------------------

const valueClass = "ms-auto text-xs leading-5 text-muted-foreground tabular-nums";
const trackClass = "relative h-1.5 w-full overflow-hidden rounded-full bg-muted";

export interface SliderProps extends React.ComponentProps<typeof SliderPrimitive.Root> {
  label: React.ReactNode;
  thumbLabels?: readonly string[];
}

export function Slider({ label, thumbLabels, className, ...props }: SliderProps) {
  const values = props.value ?? props.defaultValue ?? 0;
  const count = Array.isArray(values) ? values.length : 1;
  return (
    <SliderPrimitive.Root
      {...props}
      className={componentClasses("fux-field group/field", className)}
    >
      <div className="flex items-baseline gap-3">
        <SliderPrimitive.Label className={labelClass}>{label}</SliderPrimitive.Label>
        <SliderPrimitive.Value className={valueClass} />
      </div>
      <SliderPrimitive.Control className="flex min-h-6 w-full touch-none items-center select-none data-disabled:opacity-50">
        <SliderPrimitive.Track className={trackClass.replace("overflow-hidden ", "")}>
          <SliderPrimitive.Indicator className="fux-slider-indicator rounded-full bg-primary" />
          {Array.from({ length: count }, (_, index) => (
            <SliderPrimitive.Thumb
              key={index}
              index={index}
              aria-label={thumbLabels?.[index]}
              className="relative size-4 rounded-full border border-primary bg-background shadow-sm ring-ring/20 transition-[box-shadow,scale] outline-none after:absolute after:content-[''] hover:ring-3 has-focus-visible:ring-3 data-dragging:scale-110 data-dragging:ring-3 data-disabled:cursor-not-allowed motion-reduce:transition-none"
            />
          ))}
        </SliderPrimitive.Track>
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  );
}

export interface ProgressBarProps extends React.ComponentProps<typeof ProgressPrimitive.Root> {
  label: React.ReactNode;
  /** Supporting text under the bar, such as "2 of 3 files". */
  hint?: React.ReactNode;
}

export function ProgressBar({ label, hint, ...props }: ProgressBarProps) {
  return (
    <ProgressPrimitive.Root
      {...props}
      className={componentClasses("fux-field group/field", props.className)}
    >
      <div className="flex items-baseline gap-3">
        <ProgressPrimitive.Label className={labelClass}>{label}</ProgressPrimitive.Label>
        <ProgressPrimitive.Value className={valueClass} />
      </div>
      <ProgressPrimitive.Track className={trackClass}>
        <ProgressPrimitive.Indicator className="h-full rounded-full bg-primary transition-[width] duration-300 ease-out data-complete:bg-success fux-progress-indicator motion-reduce:transition-none" />
      </ProgressPrimitive.Track>
      {hint && <p className={cn(hintClass, "m-0")}>{hint}</p>}
    </ProgressPrimitive.Root>
  );
}

export interface MeterProps extends React.ComponentProps<typeof MeterPrimitive.Root> {
  label: React.ReactNode;
  /** Values below this are in the low range. Follows the HTML meter element. */
  low?: number;
  /** Values above this are in the high range. */
  high?: number;
  /** The best value. Whichever range holds it is the good one. */
  optimum?: number;
  /** Supporting text under the bar. */
  hint?: React.ReactNode;
}

/** `optimum` when the value sits in the best range, `suboptimal` next to it, `danger` opposite. */
function meterTone(
  value: number,
  min: number,
  max: number,
  low: number | undefined,
  high: number | undefined,
  optimum: number | undefined,
) {
  if (low === undefined && high === undefined) return undefined;
  const lo = low ?? min;
  const hi = high ?? max;
  const range = (x: number) => (x < lo ? 0 : x > hi ? 2 : 1);
  const distance = Math.abs(range(value) - range(optimum ?? (min + max) / 2));
  return distance === 0 ? "optimum" : distance === 1 ? "suboptimal" : "danger";
}

export function Meter({ label, hint, low, high, optimum, ...props }: MeterProps) {
  const min = props.min ?? 0;
  const max = props.max ?? 100;
  const tone = meterTone(props.value, min, max, low, high, optimum);
  const place = (x: number) => `${Math.min(100, Math.max(0, ((x - min) / (max - min)) * 100))}%`;
  return (
    <MeterPrimitive.Root
      {...props}
      data-tone={tone}
      className={componentClasses("fux-field group/field", props.className)}
    >
      <div className="flex items-baseline gap-3">
        <MeterPrimitive.Label className={labelClass}>{label}</MeterPrimitive.Label>
        <MeterPrimitive.Value className={valueClass} />
      </div>
      <MeterPrimitive.Track className={trackClass}>
        <MeterPrimitive.Indicator
          className={cn(
            "fux-meter-indicator h-full rounded-full bg-primary transition-[width,background-color] duration-300 ease-out motion-reduce:transition-none",
            tone === "optimum" && "bg-success",
            tone === "suboptimal" && "bg-warning",
            tone === "danger" && "bg-destructive",
          )}
        />
        {[low, high].map(
          (threshold, index) =>
            threshold !== undefined && (
              <span
                key={index}
                aria-hidden="true"
                className="absolute inset-y-0 w-px bg-background/80"
                style={{ insetInlineStart: place(threshold) }}
              />
            ),
        )}
      </MeterPrimitive.Track>
      {hint && <p className={cn(hintClass, "m-0")}>{hint}</p>}
    </MeterPrimitive.Root>
  );
}

export interface PinInputProps extends Omit<React.ComponentProps<typeof OTPField.Root>, "length"> {
  label: React.ReactNode;
  length?: number;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  /** Adds a small gap after every this many cells, e.g. 3 for a 3-3 code. */
  groupSize?: number;
}

export function PinInput({
  label,
  length = 6,
  hint,
  error,
  groupSize,
  className,
  ...props
}: PinInputProps) {
  const id = React.useId();
  const describedBy =
    [props["aria-describedby"], hint ? `${id}-hint` : null, error ? `${id}-error` : null]
      .filter(Boolean)
      .join(" ") || undefined;
  return (
    <FieldPrimitive.Root
      className="fux-field group/field"
      invalid={Boolean(error)}
      disabled={props.disabled}
    >
      <span className={labelClass} id={id}>
        {label}
        {props.required && <RequiredMark />}
      </span>
      <OTPField.Root
        {...props}
        aria-labelledby={id}
        aria-describedby={describedBy}
        length={length}
        className={componentClasses("flex items-center gap-2", className)}
      >
        {Array.from({ length }, (_, index) => (
          <React.Fragment key={index}>
            <OTPField.Input
              aria-invalid={error ? true : undefined}
              className="h-12 w-11 min-w-0 shrink rounded-lg border border-input bg-transparent text-center text-lg font-medium tabular-nums transition-colors outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/20 data-filled:border-foreground/30 disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 read-only:bg-muted/50 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/15 dark:bg-input/30 dark:data-filled:border-foreground/40"
            />
            {groupSize && (index + 1) % groupSize === 0 && index + 1 < length && (
              <span aria-hidden="true" className="h-px w-2 shrink-0 bg-muted-foreground/40" />
            )}
          </React.Fragment>
        ))}
      </OTPField.Root>
      {hint && (
        <p id={`${id}-hint`} className={cn(hintClass, "m-0")}>
          {hint}
        </p>
      )}
      {error && <GroupMessages id={id} error={error} />}
    </FieldPrimitive.Root>
  );
}

// ---------------------------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------------------------

/**
 * The one spacing scale Stack, Row, Grid and Split share, in px: `none` 0, `2xs` 2, `xs` 4,
 * `sm` 8, `sm-md` 12, `md` 16, `lg` 24, `xl` 32 and `2xl` 48. `sm-md` is the step between `sm`
 * and `md`.
 */
export type LayoutGap = "none" | "2xs" | "xs" | "sm" | "sm-md" | "md" | "lg" | "xl" | "2xl";

/** The elements a layout can render as. A `ul` or `ol` drops its bullets and keeps its role. */
export type LayoutElement =
  | "div"
  | "section"
  | "article"
  | "nav"
  | "aside"
  | "header"
  | "footer"
  | "main"
  | "form"
  | "fieldset"
  | "figure"
  | "ul"
  | "ol"
  | "li";

/** Props every layout part takes: the element to render as, its ref and ordinary DOM props. */
export interface LayoutElementProps extends React.HTMLAttributes<HTMLElement> {
  /** The element to render. Defaults to `div`. */
  as?: LayoutElement;
  ref?: React.Ref<HTMLElement>;
}

/** A CSS length: a string as given, or a number of pixels. */
export type LayoutLength = string | number;
const cssLength = (value: LayoutLength | undefined) =>
  typeof value === "number" ? `${value}px` : value;

/** Renders `as`, giving a list its role back (WebKit drops it from a list without bullets). */
function renderAs({ as = "div", role, ...props }: LayoutElementProps) {
  return React.createElement(as, {
    ...props,
    role: role ?? (as === "ul" || as === "ol" ? "list" : undefined),
  });
}

function LayoutBox({ gap, className, ...props }: LayoutElementProps & { gap: LayoutGap }) {
  return renderAs({
    ...props,
    className: cn("fux-layout", className),
    "data-gap": gap,
  } as LayoutElementProps);
}

export interface LayoutProps extends LayoutElementProps {
  /** The space between items. Defaults to `md` (16px) in a Stack and `sm` (8px) in a Row. */
  gap?: LayoutGap;
  align?: "start" | "center" | "end" | "stretch";
  justify?: "start" | "center" | "end" | "between";
  wrap?: boolean;
}

export function Stack({
  gap = "md",
  align = "stretch",
  justify = "start",
  wrap,
  className,
  ...props
}: LayoutProps) {
  return (
    <LayoutBox
      {...props}
      gap={gap}
      className={cn("fux-stack", className)}
      data-align={align}
      data-justify={justify}
      data-wrap={wrap || undefined}
    />
  );
}

/** A horizontal Stack. Its items are centred and 8px apart (`gap="sm"`) unless asked. */
export function Row({ className, align = "center", gap = "sm", ...props }: LayoutProps) {
  return <Stack {...props} gap={gap} align={align} className={cn("fux-row", className)} />;
}

export interface GridProps extends LayoutElementProps {
  /** The narrowest a column may be. As many columns as fit the Grid's own width. Default `16rem`. */
  min?: LayoutLength;
  /** The space between rows and columns. Defaults to `md` (16px). */
  gap?: LayoutGap;
  /** Where items sit in their row's height. Defaults to `stretch`. */
  align?: "start" | "center" | "end" | "stretch";
}

/**
 * Equal columns, as many of at least `min` as the Grid's own width holds; one column when it is
 * narrower than `min`. When there are fewer items than columns would fit, they widen to share the
 * row; a short last row keeps the column width.
 */
export function Grid({
  min,
  gap = "md",
  align = "stretch",
  className,
  style,
  ...props
}: GridProps) {
  return (
    <LayoutBox
      {...props}
      gap={gap}
      className={cn("fux-grid", className)}
      data-align={align}
      style={{ ...style, "--fux-grid-min": cssLength(min) } as React.CSSProperties}
    />
  );
}

export interface SplitProps extends LayoutElementProps {
  /** The side column's width. Default `16rem`. */
  side?: LayoutLength;
  /** Below this width of the Split itself, the side and main stack in source order. Default `40rem`. */
  stackBelow?: LayoutLength;
  /** The space between the columns, and between them once stacked. Defaults to `md` (16px). */
  gap?: LayoutGap;
  /** Where the columns sit in the row's height. Defaults to `stretch`. */
  align?: "start" | "center" | "end" | "stretch";
}

function SplitRoot({
  side,
  stackBelow,
  gap = "md",
  align = "stretch",
  className,
  style,
  ...props
}: SplitProps) {
  return (
    <LayoutBox
      {...props}
      gap={gap}
      className={cn("fux-split", className)}
      data-align={align}
      style={
        {
          ...style,
          "--fux-split-side": cssLength(side),
          "--fux-split-stack-below": cssLength(stackBelow),
        } as React.CSSProperties
      }
    />
  );
}
function SplitSide({ className, ...props }: LayoutElementProps) {
  return renderAs({ ...props, className: cn("fux-split-side", className) });
}
function SplitMain({ className, ...props }: LayoutElementProps) {
  return renderAs({ ...props, className: cn("fux-split-main", className) });
}

/**
 * A side column beside a main column that takes the rest, stacking when the Split itself is
 * narrower than `stackBelow`. Source order places the side: put `Split.Side` first for the inline
 * start (left in LTR, right in RTL), after `Split.Main` for the inline end. Stacked, the parts
 * keep that order, so reading order and visual order always agree.
 */
export const Split = /* @__PURE__ */ Object.assign(SplitRoot, { Side: SplitSide, Main: SplitMain });

export interface PanelProps extends React.HTMLAttributes<HTMLDivElement> {
  /**
   * Inner padding: `sm` 12px, `md` 20px (the default) or `lg` 28px. `none` puts content flush
   * with the frame: the header and footer span it edge to edge, and a Table placed directly
   * inside drops its own frame.
   */
  padding?: "none" | "sm" | "md" | "lg";
  /** `all` (the default) frames the panel; `top` draws only a rule along its top edge. */
  edge?: "all" | "top";
  /** `quiet` is a muted, shadowless surface that sits back from default panels. */
  tone?: "default" | "quiet";
}

function PanelRoot({ padding, edge, tone, className, ...props }: PanelProps) {
  return (
    <div
      {...props}
      className={cn("fux-panel fux-surface", className)}
      data-padding={padding}
      data-edge={edge === "all" ? undefined : edge}
      data-tone={tone === "default" ? undefined : tone}
    />
  );
}
export interface PanelHeaderProps extends React.HTMLAttributes<HTMLDivElement> {
  /** `band` fills the header, setting it off from the body as a band. */
  tone?: "plain" | "band";
  /** Lets the title and actions wrap onto lines of their own when they do not fit. */
  wrap?: boolean;
}
function PanelHeader({ tone, wrap, className, ...props }: PanelHeaderProps) {
  return (
    <div
      {...props}
      className={cn("fux-panel-header", className)}
      data-tone={tone === "plain" ? undefined : tone}
      data-wrap={wrap || undefined}
    />
  );
}
function PanelTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return <h3 {...props} className={cn("fux-panel-title", className)} />;
}
function PanelDescription({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p {...props} className={cn("fux-panel-description", className)} />;
}
function PanelFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div {...props} className={cn("fux-panel-footer", className)} />;
}

/**
 * A raised surface that groups related content. `Panel.Header`, `Panel.Title`,
 * `Panel.Description` and `Panel.Footer` are optional parts for settings-style panels.
 */
export const Panel = /* @__PURE__ */ Object.assign(PanelRoot, {
  Header: PanelHeader,
  Title: PanelTitle,
  Description: PanelDescription,
  Footer: PanelFooter,
});
