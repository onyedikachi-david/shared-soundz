import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { clsx } from "clsx";

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

export interface SelectOption {
  value: string;
  label: string;
  keywords?: string;
  disabled?: boolean;
}

export interface SelectProps {
  value: string;
  onChange: (value: string) => void;
  options: readonly SelectOption[];
  id?: string;
  name?: string;
  ariaLabel?: string;
  placeholder?: string;
  disabled?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
  variant?: "default" | "dark" | "ghost";
  shape?: "rounded" | "pill";
  size?: "md" | "sm";
  align?: "start" | "end";
  minMenuWidth?: number;
  className?: string;
  menuClassName?: string;
}

interface MenuPosition {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  placement: "bottom" | "top";
}

export function Select({
  value,
  onChange,
  options,
  id,
  name,
  ariaLabel,
  placeholder = "Select an option",
  disabled = false,
  searchable = false,
  searchPlaceholder = "Search…",
  variant = "default",
  shape = "rounded",
  size = "md",
  align = "start",
  minMenuWidth,
  className,
  menuClassName,
}: SelectProps) {
  const generatedId = useId();
  const triggerId = id ?? `select-${generatedId}`;
  const listboxId = `${triggerId}-listbox`;

  const reduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);
  const [position, setPosition] = useState<MenuPosition | null>(null);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const typeaheadRef = useRef<{ buffer: string; timer: number | null }>({
    buffer: "",
    timer: null,
  });

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value],
  );

  const filteredOptions = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!searchable || !trimmed) return options;
    return options.filter((opt) => {
      const haystack = `${opt.label} ${opt.value} ${opt.keywords ?? ""}`.toLowerCase();
      return haystack.includes(trimmed);
    });
  }, [options, query, searchable]);

  const computePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const margin = 12;
    const gap = 6;
    const desiredMaxHeight = searchable ? 312 : 280;

    const spaceBelow = viewportH - rect.bottom - margin - gap;
    const spaceAbove = rect.top - margin - gap;
    const placement: "bottom" | "top" =
      spaceBelow < 200 && spaceAbove > spaceBelow ? "top" : "bottom";

    const availableVertical = Math.max(140, placement === "bottom" ? spaceBelow : spaceAbove);
    const maxHeight = Math.min(desiredMaxHeight, availableVertical);

    const width = Math.min(
      viewportW - margin * 2,
      Math.max(rect.width, minMenuWidth ?? 0),
    );

    let left = align === "end" ? rect.right - width : rect.left;
    if (left + width > viewportW - margin) {
      left = viewportW - margin - width;
    }
    if (left < margin) {
      left = margin;
    }

    const top = placement === "bottom" ? rect.bottom + gap : rect.top - gap;

    setPosition({ top, left, width, maxHeight, placement });
  }, [align, minMenuWidth, searchable]);

  const closeMenu = useCallback((returnFocus = false) => {
    setOpen(false);
    setQuery("");
    if (returnFocus) {
      window.requestAnimationFrame(() => {
        triggerRef.current?.focus();
      });
    }
  }, []);

  const openMenu = useCallback(
    (initialDirection?: "first" | "last") => {
      if (disabled) return;
      computePosition();
      setOpen(true);
      setQuery("");
      if (initialDirection === "first") {
        setActiveIndex(options.findIndex((o) => !o.disabled));
      } else if (initialDirection === "last") {
        let idx = options.length - 1;
        while (idx >= 0 && options[idx]?.disabled) idx--;
        setActiveIndex(idx);
      } else {
        const selectedIdx = options.findIndex((o) => o.value === value && !o.disabled);
        setActiveIndex(selectedIdx >= 0 ? selectedIdx : options.findIndex((o) => !o.disabled));
      }
    },
    [computePosition, disabled, options, value],
  );

  const selectOption = useCallback(
    (opt: SelectOption) => {
      if (opt.disabled) return;
      onChange(opt.value);
      closeMenu(true);
    },
    [closeMenu, onChange],
  );

  // Keep position aligned while open (resize / scroll)
  useLayoutEffect(() => {
    if (!open) return;
    computePosition();
  }, [open, computePosition]);

  useEffect(() => {
    if (!open) return;
    const onViewportChange = (e: Event) => {
      // Ignore scrolling inside the dropdown list itself
      if (e.type === "scroll" && menuRef.current?.contains(e.target as Node)) {
        return;
      }
      computePosition();
    };
    window.addEventListener("resize", onViewportChange);
    window.addEventListener("scroll", onViewportChange, true);
    return () => {
      window.removeEventListener("resize", onViewportChange);
      window.removeEventListener("scroll", onViewportChange, true);
    };
  }, [open, computePosition]);

  // Focus search input when searchable menu opens
  useEffect(() => {
    if (!open || !searchable) return;
    const frame = window.requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open, searchable]);

  // Reset active highlight when filter query changes
  useEffect(() => {
    if (!open) return;
    if (filteredOptions.length === 0) {
      setActiveIndex(-1);
      return;
    }
    const selectedIdx = filteredOptions.findIndex((o) => o.value === value && !o.disabled);
    setActiveIndex(selectedIdx >= 0 ? selectedIdx : filteredOptions.findIndex((o) => !o.disabled));
  }, [query, open, filteredOptions, value]);

  // Keep active option scrolled into view
  useEffect(() => {
    if (!open || activeIndex < 0) return;
    const el = optionRefs.current[activeIndex];
    if (el) {
      el.scrollIntoView({ block: "nearest" });
    }
  }, [open, activeIndex]);

  // Close on outside click + capture Escape so parent dialogs/sheets stay open
  useEffect(() => {
    if (!open) return;

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      // If clicking the associated <label>, let native label activation toggle the button cleanly
      const wrappingLabel = triggerRef.current?.closest("label");
      if (wrappingLabel?.contains(target)) {
        return;
      }
      const explicitLabel = document.querySelector(`label[for="${CSS.escape(triggerId)}"]`);
      if (explicitLabel?.contains(target)) {
        return;
      }
      closeMenu(false);
    };

    const onKeyDownCapture = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeMenu(true);
      }
    };

    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDownCapture, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDownCapture, true);
    };
  }, [open, closeMenu, triggerId]);

  // Clear pending typeahead timer on unmount
  useEffect(() => {
    return () => {
      if (typeaheadRef.current.timer !== null) {
        window.clearTimeout(typeaheadRef.current.timer);
      }
    };
  }, []);

  const moveHighlight = (delta: 1 | -1) => {
    if (filteredOptions.length === 0) return;
    const len = filteredOptions.length;
    let next = activeIndex;
    for (let step = 0; step < len; step++) {
      next = (next + delta + len) % len;
      if (!filteredOptions[next]?.disabled) {
        setActiveIndex(next);
        return;
      }
    }
  };

  const jumpToEdge = (edge: "first" | "last") => {
    if (filteredOptions.length === 0) return;
    if (edge === "first") {
      const idx = filteredOptions.findIndex((o) => !o.disabled);
      if (idx >= 0) setActiveIndex(idx);
    } else {
      for (let i = filteredOptions.length - 1; i >= 0; i--) {
        if (!filteredOptions[i]?.disabled) {
          setActiveIndex(i);
          return;
        }
      }
    }
  };

  const handleTypeahead = (char: string) => {
    const state = typeaheadRef.current;
    state.buffer += char.toLowerCase();
    if (state.timer !== null) window.clearTimeout(state.timer);
    state.timer = window.setTimeout(() => {
      state.buffer = "";
      state.timer = null;
    }, 500);

    const list = open ? filteredOptions : options;
    const matchIdx = list.findIndex(
      (o) => !o.disabled && o.label.toLowerCase().startsWith(state.buffer),
    );
    if (matchIdx >= 0) {
      if (open) {
        setActiveIndex(matchIdx);
      } else {
        onChange(list[matchIdx]!.value);
      }
    }
  };

  const handleKeyNavigation = (e: React.KeyboardEvent, inSearchInput = false) => {
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openMenu();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        openMenu("last");
      } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        handleTypeahead(e.key);
      }
      return;
    }

    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        moveHighlight(1);
        break;
      case "ArrowUp":
        e.preventDefault();
        moveHighlight(-1);
        break;
      case "Home":
        if (!inSearchInput) {
          e.preventDefault();
          jumpToEdge("first");
        }
        break;
      case "End":
        if (!inSearchInput) {
          e.preventDefault();
          jumpToEdge("last");
        }
        break;
      case "Enter":
        e.preventDefault();
        if (activeIndex >= 0 && filteredOptions[activeIndex]) {
          selectOption(filteredOptions[activeIndex]!);
        }
        break;
      case " ":
        if (!inSearchInput) {
          e.preventDefault();
          if (activeIndex >= 0 && filteredOptions[activeIndex]) {
            selectOption(filteredOptions[activeIndex]!);
          }
        }
        break;
      case "Tab":
        closeMenu(false);
        break;
      default:
        if (!inSearchInput && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          handleTypeahead(e.key);
        }
        break;
    }
  };

  const isDark = variant === "dark";
  const isGhost = variant === "ghost";

  const triggerClasses = clsx(
    "inline-flex items-center justify-between gap-2 text-left select-none transition-[border-color,background-color,color,outline-color] duration-150 ease-out cursor-pointer disabled:cursor-not-allowed",
    shape === "pill" ? "rounded-full" : "rounded-[10px]",
    // Variant styling
    variant === "default" && [
      "w-full border bg-[var(--surface)] text-[var(--ink)] outline-2 outline-transparent -outline-offset-1",
      open
        ? "border-[var(--accent)] outline-[var(--accent)] outline-offset-[1px]"
        : "border-[var(--line-strong)] enabled:hover:border-[rgba(20,20,19,0.42)]",
      "focus-visible:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-[var(--accent)] focus-visible:outline-offset-[1px]",
      "disabled:bg-[var(--surface-subtle)] disabled:text-[var(--ink-muted)]",
    ],
    isDark && [
      "border bg-[var(--stage-elevated)] text-white",
      open
        ? "border-[var(--champagne)] bg-white/15"
        : "border-white/20 enabled:hover:bg-white/15 enabled:hover:border-white/30",
      "focus-visible:outline-2 focus-visible:outline-[var(--champagne)] focus-visible:outline-offset-2",
      "disabled:opacity-50",
    ],
    isGhost && [
      "border border-transparent bg-transparent text-[var(--ink)] enabled:hover:bg-[var(--surface)]",
      open && "bg-[var(--surface)]",
      "focus-visible:outline-2 focus-visible:outline-[var(--accent)] focus-visible:outline-offset-1",
      "disabled:opacity-45",
    ],
    // Size styling
    size === "md" && !isGhost && !isDark && "py-[0.625rem] pl-[0.85rem] pr-[0.75rem] text-[0.875rem] leading-[1.45]",
    size === "sm" && !isGhost && !isDark && "py-1.5 pl-3 pr-2.5 text-[13px] leading-[1.4]",
    isDark && "h-9 px-3.5 text-[12.5px] font-medium",
    isGhost && "h-8 px-2.5 text-[12.5px] font-medium",
    className,
  );

  const chevronClasses = clsx(
    "shrink-0 transition-transform duration-150 ease-out",
    size === "sm" || isDark || isGhost ? "h-3.5 w-3.5" : "h-4 w-4",
    isDark ? "text-white/70" : "text-[var(--ink-muted)]",
    open && "rotate-180",
    open && (isDark ? "text-[var(--champagne)]" : "text-[var(--accent)]"),
  );

  const menuPortal =
    typeof document !== "undefined"
      ? createPortal(
          <AnimatePresence>
            {open && position && (
              <motion.div
                ref={menuRef}
                key="conservatory-select-menu"
                initial={
                  reduced
                    ? { opacity: 0 }
                    : {
                        opacity: 0,
                        scale: 0.98,
                        y: position.placement === "bottom" ? -4 : 4,
                      }
                }
                animate={reduced ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
                exit={
                  reduced
                    ? { opacity: 0, transition: { duration: 0.1 } }
                    : {
                        opacity: 0,
                        scale: 0.98,
                        y: position.placement === "bottom" ? -4 : 4,
                        transition: { duration: 0.11, ease: EASE_OUT },
                      }
                }
                transition={{ duration: 0.15, ease: EASE_OUT }}
                style={{
                  position: "fixed",
                  top: position.placement === "bottom" ? position.top : undefined,
                  bottom:
                    position.placement === "top"
                      ? window.innerHeight - position.top
                      : undefined,
                  left: position.left,
                  width: position.width,
                  transformOrigin: position.placement === "bottom" ? "top center" : "bottom center",
                  boxShadow: "var(--shadow-popover)",
                }}
                onClick={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                className={clsx(
                  "z-[70] overflow-hidden rounded-xl border flex flex-col",
                  isDark
                    ? "bg-[var(--stage-elevated)] border-white/15 text-white"
                    : "bg-[var(--surface)] border-[var(--line-strong)] text-[var(--ink)]",
                  menuClassName,
                )}
              >
                {searchable && (
                  <div
                    className={clsx(
                      "p-2 border-b shrink-0",
                      isDark ? "border-white/10" : "border-[var(--line)]",
                    )}
                  >
                    <div className="relative">
                      <Search
                        aria-hidden="true"
                        className={clsx(
                          "h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none",
                          isDark ? "text-white/50" : "text-[var(--ink-muted)]",
                        )}
                      />
                      <input
                        ref={searchInputRef}
                        type="text"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        onKeyDown={(e) => handleKeyNavigation(e, true)}
                        placeholder={searchPlaceholder}
                        aria-label={searchPlaceholder}
                        className={clsx(
                          "w-full rounded-lg border pl-8 pr-7 py-1.5 text-[13px] outline-none transition-colors",
                          isDark
                            ? "bg-[var(--stage)] border-white/15 text-white placeholder:text-white/45 focus:border-[var(--champagne)]"
                            : "bg-[var(--canvas)] border-[var(--line)] text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:bg-[var(--surface)]",
                        )}
                      />
                      {query && (
                        <button
                          type="button"
                          onClick={() => {
                            setQuery("");
                            searchInputRef.current?.focus();
                          }}
                          aria-label="Clear search"
                          className={clsx(
                            "absolute right-1.5 top-1/2 -translate-y-1/2 grid h-5 w-5 place-items-center rounded-full cursor-pointer transition-colors",
                            isDark
                              ? "text-white/60 hover:bg-white/10 hover:text-white"
                              : "text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]",
                          )}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <div
                  ref={listRef}
                  id={listboxId}
                  role="listbox"
                  aria-label={ariaLabel}
                  style={{ maxHeight: searchable ? position.maxHeight - 52 : position.maxHeight }}
                  className="overflow-y-auto overscroll-contain p-1.5 space-y-0.5"
                >
                  {filteredOptions.length === 0 ? (
                    <div
                      className={clsx(
                        "px-3 py-5 text-center text-[13px]",
                        isDark ? "text-white/55" : "text-[var(--ink-muted)]",
                      )}
                    >
                      No matching options
                    </div>
                  ) : (
                    filteredOptions.map((opt, idx) => {
                      const isSelected = opt.value === value;
                      const isActive = idx === activeIndex;
                      return (
                        <button
                          key={opt.value}
                          ref={(el) => {
                            optionRefs.current[idx] = el;
                          }}
                          id={`${triggerId}-opt-${idx}`}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          disabled={opt.disabled}
                          onMouseEnter={() => {
                            if (!opt.disabled) setActiveIndex(idx);
                          }}
                          onClick={() => selectOption(opt)}
                          className={clsx(
                            "w-full flex items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-[13.5px] leading-snug transition-colors duration-100 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed",
                            isDark
                              ? [
                                  isSelected
                                    ? "bg-white/14 text-[var(--champagne)] font-medium"
                                    : isActive
                                      ? "bg-white/10 text-white"
                                      : "text-white/85",
                                ]
                              : [
                                  isSelected
                                    ? "bg-[var(--accent-soft)] text-[var(--accent)] font-medium"
                                    : isActive
                                      ? "bg-[var(--surface-subtle)] text-[var(--ink)]"
                                      : "text-[var(--ink-2)]",
                                ],
                          )}
                        >
                          <span className="truncate">{opt.label}</span>
                          {isSelected && (
                            <Check
                              aria-hidden="true"
                              className={clsx(
                                "h-4 w-4 shrink-0",
                                isDark ? "text-[var(--champagne)]" : "text-[var(--accent)]",
                              )}
                              strokeWidth={2.2}
                            />
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )
      : null;

  return (
    <>
      {name && <input type="hidden" name={name} value={value} />}
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={
          open && activeIndex >= 0 ? `${triggerId}-opt-${activeIndex}` : undefined
        }
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => {
          if (open) {
            closeMenu(false);
          } else {
            openMenu();
          }
        }}
        onKeyDown={(e) => handleKeyNavigation(e, false)}
        className={triggerClasses}
      >
        <span
          className={clsx(
            "truncate",
            !selectedOption && (isDark ? "text-white/55" : "text-[var(--ink-muted)]"),
          )}
        >
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown aria-hidden="true" className={chevronClasses} strokeWidth={2} />
      </button>
      {menuPortal}
    </>
  );
}
