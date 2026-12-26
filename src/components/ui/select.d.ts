import * as React from "react";

export interface AppSelectOption {
  value: string;
  label: string;
  disabled?: boolean;
  color?: string;
  className?: string;
  dividerTop?: boolean;
}

export interface AppSelectProps {
  value?: string | null;
  defaultValue?: string | null;
  onChange?: (event: { target: { value: string; name?: string; id?: string } }) => void;
  onValueChange?: (value: string) => void;
  options?: Array<AppSelectOption | string | number | [string, string]>;
  groups?: Array<{ label: string; options: Array<AppSelectOption | string> }>;
  children?: React.ReactNode;
  className?: string;
  contentClassName?: string;
  placeholder?: string;
  disabled?: boolean;
  style?: React.CSSProperties;
  align?: "start" | "center" | "end";
  sideOffset?: number;
  id?: string;
  name?: string;
  "data-testid"?: string;
  title?: string;
  "aria-label"?: string;
}

export declare const Select: React.FC<any>;
export declare const SelectGroup: React.FC<any>;
export declare const SelectValue: React.FC<any>;
export declare const SelectTrigger: React.ForwardRefExoticComponent<any>;
export declare const SelectContent: React.ForwardRefExoticComponent<any>;
export declare const SelectLabel: React.ForwardRefExoticComponent<any>;
export declare const SelectItem: React.ForwardRefExoticComponent<any>;
export declare const SelectSeparator: React.ForwardRefExoticComponent<any>;
export declare const SelectScrollUpButton: React.ForwardRefExoticComponent<any>;
export declare const SelectScrollDownButton: React.ForwardRefExoticComponent<any>;
export declare const AppSelect: React.ForwardRefExoticComponent<
  AppSelectProps & React.RefAttributes<HTMLButtonElement>
>;
