"use client";

import {
  cloneElement,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
  useId,
  useState,
} from "react";

type TooltipChildProps = {
  "aria-describedby"?: string;
  onBlur?: (event: FocusEvent<HTMLElement>) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLElement>) => void;
  onMouseLeave?: (event: MouseEvent<HTMLElement>) => void;
};

type Props = {
  label: string;
  children: ReactElement<TooltipChildProps>;
  className?: string;
};

/** A short description that shows under its control on keyboard focus or hover. Escape hides it until focus leaves. */
export function Tooltip({ label, children, className }: Props) {
  const id = useId();
  const [dismissed, setDismissed] = useState(false);
  const existing = children.props;

  const control = cloneElement(children, {
    "aria-describedby": id,
    onKeyDown: (event) => {
      existing.onKeyDown?.(event);
      if (event.key === "Escape") setDismissed(true);
    },
    onBlur: (event) => {
      existing.onBlur?.(event);
      setDismissed(false);
    },
    onMouseLeave: (event) => {
      existing.onMouseLeave?.(event);
      setDismissed(false);
    },
  });

  return (
    <span
      className={className === undefined ? "tip-wrap" : `tip-wrap ${className}`}
      data-dismissed={dismissed ? "true" : undefined}
    >
      {control}
      <span className="tip" role="tooltip" id={id}>
        {label}
      </span>
    </span>
  );
}
