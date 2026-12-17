"use client";

import {
  type KeyboardEvent,
  type SelectHTMLAttributes,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";

type Props = SelectHTMLAttributes<HTMLSelectElement> & { label: string };

type Choice = { value: string; label: string };

// The native picker flips above the field by itself but keeps growing from its top edge,
// and CSS cannot ask a picker whether it flipped. Mark the side before it opens.
function markSide(select: HTMLSelectElement) {
  const height = Math.min(select.options.length * 37 + 10, 320, window.innerHeight * 0.5);
  const below = window.innerHeight - select.getBoundingClientRect().bottom;
  if (below < height + 6) select.dataset.side = "top";
  else delete select.dataset.side;
}

function readChoices(select: HTMLSelectElement): Choice[] {
  return Array.from(select.options, (option) => ({
    value: option.value,
    label: (option.textContent ?? "").trim(),
  }));
}

function sameChoices(a: Choice[], b: Choice[]): boolean {
  return (
    a.length === b.length &&
    a.every((choice, index) => choice.value === b[index]?.value && choice.label === b[index]?.label)
  );
}

/** A native select that becomes an animated, fully styled combobox where the browser cannot style it. */
export function SelectBox({ label, className, children, ...rest }: Props) {
  const [enhanced, setEnhanced] = useState(false);
  const [open, setOpen] = useState(false);
  const [choices, setChoices] = useState<Choice[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);
  const [side, setSide] = useState<"bottom" | "top">("bottom");

  const selectRef = useRef<HTMLSelectElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<Array<HTMLDivElement | null>>([]);
  const typeahead = useRef("");
  const typeaheadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const listId = useId();

  useEffect(() => {
    const canStyle =
      typeof CSS !== "undefined" &&
      typeof CSS.supports === "function" &&
      CSS.supports("appearance", "base-select");
    const finePointer =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    if (canStyle || !finePointer) return;
    const select = selectRef.current;
    if (select) {
      setChoices(readChoices(select));
      setSelectedIndex(Math.max(select.selectedIndex, 0));
    }
    setEnhanced(true);
  }, []);

  useEffect(() => {
    if (!enhanced) return;
    const select = selectRef.current;
    if (!select) return;
    const sync = () => {
      const next = readChoices(select);
      setChoices((current) => (sameChoices(current, next) ? current : next));
      const index = select.selectedIndex;
      setSelectedIndex((current) => (current === index ? current : Math.max(index, 0)));
    };
    sync();
    select.addEventListener("change", sync);
    return () => select.removeEventListener("change", sync);
  });

  useEffect(
    () => () => {
      if (typeaheadTimer.current !== null) clearTimeout(typeaheadTimer.current);
    },
    [],
  );

  const openList = useCallback(
    (initial?: number) => {
      const select = selectRef.current;
      const trigger = triggerRef.current;
      const list = listRef.current;
      const start = initial ?? select?.selectedIndex ?? 0;
      const count = choices.length;
      setActiveIndex(count > 0 ? Math.min(Math.max(start, 0), count - 1) : 0);
      if (trigger !== null) {
        const rect = trigger.getBoundingClientRect();
        // offsetHeight already honours the CSS max-height.
        const listHeight = list?.offsetHeight ?? 0;
        const below = window.innerHeight - rect.bottom;
        setSide(below < listHeight + 6 ? "top" : "bottom");
      }
      setOpen(true);
    },
    [choices.length],
  );

  const closeList = useCallback(() => {
    setOpen(false);
    if (typeaheadTimer.current !== null) {
      clearTimeout(typeaheadTimer.current);
      typeaheadTimer.current = null;
    }
    typeahead.current = "";
  }, []);

  useEffect(() => {
    if (!enhanced || !open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (boxRef.current?.contains(target) || selectRef.current?.contains(target)) return;
      closeList();
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [enhanced, open, closeList]);

  useEffect(() => {
    if (!enhanced) return;
    const onClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const labelElement = target.closest("label[for]");
      const select = selectRef.current;
      if (labelElement === null || select?.id === undefined || select.id === "") return;
      if (labelElement.getAttribute("for") !== select.id) return;
      event.preventDefault();
      triggerRef.current?.focus();
      openList();
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [enhanced, openList]);

  useEffect(() => {
    if (!open) return;
    const option = optionRefs.current[activeIndex];
    if (option !== null && option !== undefined && typeof option.scrollIntoView === "function") {
      option.scrollIntoView({ block: "nearest" });
    }
  }, [open, activeIndex]);

  function pick(index: number) {
    const select = selectRef.current;
    const choice = choices[index];
    if (select === null || choice === undefined) return;
    select.value = choice.value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
    setSelectedIndex(index);
    closeList();
    triggerRef.current?.focus();
  }

  function typeToMatch(character: string) {
    if (choices.length === 0) return;
    typeahead.current += character.toLowerCase();
    if (typeaheadTimer.current !== null) clearTimeout(typeaheadTimer.current);
    typeaheadTimer.current = setTimeout(() => {
      typeahead.current = "";
      typeaheadTimer.current = null;
    }, 500);
    const query = typeahead.current;
    const match = choices.findIndex((choice) => choice.label.toLowerCase().startsWith(query));
    if (match < 0) return;
    if (open) setActiveIndex(match);
    else openList(match);
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const { key } = event;
    if (key === "Tab") {
      if (open) closeList();
      return;
    }
    if (open) {
      if (key === "ArrowDown" || key === "ArrowUp") {
        event.preventDefault();
        if (choices.length === 0) return;
        const step = key === "ArrowDown" ? 1 : -1;
        setActiveIndex((current) => (current + step + choices.length) % choices.length);
        return;
      }
      if (key === "Home") {
        event.preventDefault();
        setActiveIndex(0);
        return;
      }
      if (key === "End") {
        event.preventDefault();
        setActiveIndex(Math.max(choices.length - 1, 0));
        return;
      }
      if (key === "Enter" || key === " ") {
        event.preventDefault();
        pick(activeIndex);
        return;
      }
      if (key === "Escape") {
        event.preventDefault();
        closeList();
        return;
      }
    } else if (key === "ArrowDown" || key === "ArrowUp" || key === "Enter" || key === " ") {
      event.preventDefault();
      openList();
      return;
    }
    if (key.length === 1 && key !== " " && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      typeToMatch(key);
    }
  }

  const selectProps = { ...rest, className: className ?? "" };
  const selectedLabel = choices[selectedIndex]?.label ?? "";

  const native = (
    <select
      {...selectProps}
      ref={selectRef}
      className={enhanced ? "select-native" : selectProps.className}
      aria-label={rest["aria-label"] ?? label}
      aria-hidden={enhanced ? "true" : rest["aria-hidden"]}
      tabIndex={enhanced ? -1 : rest.tabIndex}
      onPointerDown={(event) => {
        markSide(event.currentTarget);
        rest.onPointerDown?.(event);
      }}
      onKeyDown={(event) => {
        markSide(event.currentTarget);
        rest.onKeyDown?.(event);
      }}
    >
      {children}
    </select>
  );

  if (!enhanced) return native;

  return (
    <>
      {native}
      <div ref={boxRef} className="select-box">
        <button
          ref={triggerRef}
          type="button"
          className={`select-trigger${className ? ` ${className}` : ""}`}
          role="combobox"
          aria-label={label}
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={open ? `${listId}-option-${activeIndex}` : undefined}
          onClick={() => (open ? closeList() : openList())}
          onKeyDown={onKeyDown}
        >
          <span className="select-value">{selectedLabel}</span>
          <span className="select-chevron" aria-hidden="true" />
        </button>
        <div
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label={label}
          className={`select-list${open ? " is-open" : ""}`}
          data-side={side === "top" ? "top" : undefined}
        >
          {choices.map((choice, index) => (
            // biome-ignore lint/a11y/useKeyWithClickEvents: keyboard navigation lives on the combobox trigger
            <div
              key={`${choice.value}-${index}`}
              ref={(node) => {
                optionRefs.current[index] = node;
              }}
              id={`${listId}-option-${index}`}
              role="option"
              tabIndex={-1}
              className="select-option"
              aria-selected={index === selectedIndex}
              data-active={index === activeIndex || undefined}
              onClick={() => pick(index)}
              onPointerMove={() => setActiveIndex(index)}
              onMouseEnter={() => setActiveIndex(index)}
            >
              {choice.label}
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
