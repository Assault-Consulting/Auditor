// SPDX-FileCopyrightText: Assault Consulting
// SPDX-License-Identifier: Apache-2.0

/**
 * The window's menu bar: File, Check, Evidence, View, Help.
 *
 * WAI-ARIA menubar pattern, because a desktop reader expects one and a
 * screen reader announces it as such: Left and Right move between the
 * menus, Down (or Enter) opens one, Up and Down move inside it, Enter runs
 * an item, Escape closes and puts focus back on the menu's name. A click
 * outside closes too. An item that cannot run now is shown disabled with
 * the reason as its description, never hidden — a menu whose items come
 * and go teaches nothing about where things are.
 */

import { useEffect, useRef, useState, type KeyboardEvent } from "react";

export interface MenuItem {
  label: string;
  run: () => void;
  disabled?: boolean;
  /** Said beside a disabled item: why it cannot run now. */
  reason?: string;
  /** A key shown at the item's end, as text only. */
  hint?: string;
}

export interface Menu {
  label: string;
  items: (MenuItem | "separator")[];
}

export function MenuBar({ menus, label }: { menus: Menu[]; label: string }) {
  const [open, setOpen] = useState<number | null>(null);
  const [active, setActive] = useState(0);
  const bar = useRef<HTMLDivElement>(null);
  const tops = useRef<(HTMLButtonElement | null)[]>([]);
  const items = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    if (open === null) return;
    const away = (e: MouseEvent) => {
      if (bar.current !== null && !bar.current.contains(e.target as Node)) setOpen(null);
    };
    window.addEventListener("mousedown", away);
    return () => window.removeEventListener("mousedown", away);
  }, [open]);

  useEffect(() => {
    if (open !== null) items.current[active]?.focus();
  }, [open, active]);

  const runnable = (m: number) =>
    menus[m]!.items.flatMap((it, i) => (it !== "separator" && !it.disabled ? [i] : []));

  const openMenu = (m: number) => {
    setOpen(m);
    setActive(runnable(m)[0] ?? 0);
  };
  const close = (m: number) => {
    setOpen(null);
    tops.current[m]?.focus();
  };
  const move = (m: number, delta: number) => {
    const ids = runnable(m);
    if (ids.length === 0) return;
    const at = ids.indexOf(active);
    setActive(ids[(at + delta + ids.length) % ids.length]!);
  };

  const onTopKey = (m: number) => (e: KeyboardEvent) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const to = (m + (e.key === "ArrowRight" ? 1 : -1) + menus.length) % menus.length;
      tops.current[to]?.focus();
      if (open !== null) openMenu(to);
    } else if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openMenu(m);
    } else if (e.key === "Escape" && open !== null) {
      e.preventDefault();
      close(m);
    }
  };

  const onItemKey = (m: number) => (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      move(m, e.key === "ArrowDown" ? 1 : -1);
    } else if (e.key === "Escape") {
      e.preventDefault();
      close(m);
    } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const to = (m + (e.key === "ArrowRight" ? 1 : -1) + menus.length) % menus.length;
      openMenu(to);
      tops.current[to]?.focus();
    } else if (e.key === "Tab") {
      setOpen(null);
    }
  };

  return (
    <div aria-label={label} className="menubar" ref={bar} role="menubar">
      {menus.map((menu, m) => (
        <div className="menubar-entry" key={menu.label}>
          <button
            aria-expanded={open === m}
            aria-haspopup="menu"
            className="menubar-top"
            onClick={() => (open === m ? setOpen(null) : openMenu(m))}
            onKeyDown={onTopKey(m)}
            onMouseEnter={() => {
              if (open !== null && open !== m) openMenu(m);
            }}
            ref={(el) => {
              tops.current[m] = el;
            }}
            role="menuitem"
            tabIndex={m === 0 ? 0 : -1}
            type="button"
          >
            {menu.label}
          </button>
          {open === m && (
            <div aria-label={menu.label} className="menu" role="menu">
              {menu.items.map((it, i) =>
                it === "separator" ? (
                  <div className="menu-separator" key={`s${i}`} role="separator" />
                ) : (
                  <button
                    aria-disabled={it.disabled ? true : undefined}
                    className="menu-item"
                    key={it.label}
                    onClick={() => {
                      if (it.disabled) return;
                      setOpen(null);
                      it.run();
                    }}
                    onKeyDown={onItemKey(m)}
                    onMouseEnter={() => {
                      if (!it.disabled) setActive(i);
                    }}
                    ref={(el) => {
                      items.current[i] = el;
                    }}
                    role="menuitem"
                    tabIndex={-1}
                    title={it.disabled ? it.reason : undefined}
                    type="button"
                  >
                    <span>{it.label}</span>
                    {it.disabled && it.reason !== undefined ? (
                      <span className="menu-reason">{it.reason}</span>
                    ) : (
                      it.hint !== undefined && <span className="menu-hint">{it.hint}</span>
                    )}
                  </button>
                ),
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
