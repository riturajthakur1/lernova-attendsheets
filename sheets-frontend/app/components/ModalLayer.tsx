"use client";

import { useEffect, useRef, type ReactNode } from "react";
import "./modal-layer.css";

const scrollLocks = new WeakMap<Document, { count: number; bodyOverflow: string; rootOverflow: string }>();

/** A native top layer keeps dialogs in the viewport, including inside animated
 * or transformed pages, while retaining the page's inherited component styles. */
export default function ModalLayer({ children, onClose, closeDisabled = false, label, labelledBy, describedBy }: {
  children: ReactNode;
  onClose?: () => void;
  closeDisabled?: boolean;
  label?: string;
  labelledBy?: string;
  describedBy?: string;
}) {
  const layer = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = layer.current;
    if (!dialog) return;
    const doc = dialog.ownerDocument;
    const previous = doc.activeElement instanceof HTMLElement ? doc.activeElement : null;
    let lock = scrollLocks.get(doc);
    if (!lock) {
      lock = { count: 0, bodyOverflow: doc.body.style.overflow, rootOverflow: doc.documentElement.style.overflow };
      scrollLocks.set(doc, lock);
    }
    lock.count++;
    doc.body.style.overflow = "hidden";
    doc.documentElement.style.overflow = "hidden";
    const viewport = window.visualViewport;
    const fitViewport = () => {
      dialog.style.setProperty("--modal-viewport-height", `${viewport?.height ?? window.innerHeight}px`);
      dialog.style.setProperty("--modal-viewport-width", `${viewport?.width ?? window.innerWidth}px`);
      dialog.style.setProperty("--modal-viewport-top", `${viewport?.offsetTop ?? 0}px`);
      dialog.style.setProperty("--modal-viewport-left", `${viewport?.offsetLeft ?? 0}px`);
    };
    fitViewport();
    if (!dialog.open) dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-initial-focus]")?.focus({ preventScroll: true });
    viewport?.addEventListener("resize", fitViewport);
    viewport?.addEventListener("scroll", fitViewport);
    window.addEventListener("resize", fitViewport);
    return () => {
      viewport?.removeEventListener("resize", fitViewport);
      viewport?.removeEventListener("scroll", fitViewport);
      window.removeEventListener("resize", fitViewport);
      dialog.close();
      const current = scrollLocks.get(doc);
      if (current && --current.count === 0) {
        doc.body.style.overflow = current.bodyOverflow;
        doc.documentElement.style.overflow = current.rootOverflow;
        scrollLocks.delete(doc);
      }
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);

  return <dialog ref={layer} className="lernova-modal-layer" data-modal-layer aria-label={label} aria-labelledby={labelledBy} aria-describedby={describedBy} onCancel={event => {
    event.preventDefault();
    event.stopPropagation();
    if (!closeDisabled) onClose?.();
  }}>{children}</dialog>;
}
