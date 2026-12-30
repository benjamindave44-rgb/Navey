"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { useGuestSaves } from "@/lib/guest-saves";
import { useViewer } from "@/lib/use-viewer";

/**
 * Asks a visitor to keep the list they have already built.
 *
 * Saving works signed out on purpose (see guest-saves.ts): the save happens
 * immediately, in the browser, and the account is how you keep it rather than
 * the price of making it. What was missing was the second half -- nothing ever
 * said so. Somebody could collect five cafes, close the tab, and lose them on
 * their next phone without Navey once offering to hold on to them.
 *
 * So this is a prompt and deliberately not a wall. A wall at the heart asks
 * for commitment before anything has been given, which on a site with four
 * accounts and about a hundred visitors a month converts roughly nobody and
 * turns away some of the few who came. This asks at the one moment the answer
 * is likely to be yes: when there is already something to lose.
 *
 * Costs nothing to run. It is text in the visitor's own browser -- no request,
 * no server work, nothing that touches a metered allowance.
 */

/** Two saves can be idle curiosity. Three is a list, and a list is worth keeping. */
const ENOUGH_TO_ASK = 3;

const DISMISSED_KEY = "navey.keep-saves-dismissed";

/**
 * Dismissal is remembered, because being asked the same question on every page
 * is how a prompt becomes something people learn to ignore. Wrapped, like every
 * other storage read here: in a private window the accessor itself can throw.
 */
function wasDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}

function remember() {
  try {
    localStorage.setItem(DISMISSED_KEY, "1");
  } catch {
    // Storage unavailable. The prompt reappears next visit, which is a far
    // smaller problem than it failing to render at all.
  }
}

/** Nothing changes this between renders; dismissing uses local state below. */
const noopSubscribe = () => () => {};

export function KeepSavesPrompt() {
  const viewer = useViewer();
  const saved = useGuestSaves();

  /**
   * Read through useSyncExternalStore rather than in an effect.
   *
   * The server has no localStorage, so reading it while rendering would make
   * the server and the browser disagree about the first paint. Setting state
   * in an effect avoids that but is the one pattern this project's lint rules
   * forbid (react-hooks/set-state-in-effect), and it fails the build. This is
   * the shape that satisfies both: the server snapshot says "dismissed", so
   * nothing renders until the browser has read the real answer.
   *
   * getSnapshot returns a boolean, which compares by value, so React does not
   * see a new object on every render.
   */
  const alreadyDismissed = useSyncExternalStore(
    noopSubscribe,
    wasDismissed,
    () => true
  );
  const [dismissedNow, setDismissedNow] = useState(false);
  const dismissed = alreadyDismissed || dismissedNow;

  // `loading` matters: without it the bar flashes up for a moment on every
  // page load before the session resolves, including for people who are
  // already signed in and have nothing to be asked.
  if (viewer.status !== "signed-out") return null;
  if (dismissed) return null;
  if (saved.size < ENOUGH_TO_ASK) return null;

  return (
    <div
      // aria-live, because for somebody using a screen reader this appears
      // without them having navigated anywhere.
      aria-live="polite"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-navey-ink px-4 py-3 text-white shadow-[0_-8px_24px_rgba(20,18,11,0.18)]"
    >
      <div className="mx-auto flex max-w-3xl items-center gap-3">
        <p className="flex-1 text-sm leading-snug">
          <strong className="font-bold text-navey-yellow">
            {saved.size} spot{saved.size === 1 ? "" : "s"} saved.
          </strong>{" "}
          <span className="text-white/75">
            Create a free account to keep them on any phone.
          </span>
        </p>
        <Link
          href="/sign-in"
          prefetch={false}
          className="shrink-0 bg-navey-yellow px-4 py-2 text-xs font-bold text-navey-ink hover:opacity-90"
        >
          Keep them
        </Link>
        <button
          type="button"
          aria-label="Dismiss"
          onClick={() => {
            remember();
            setDismissedNow(true);
          }}
          className="shrink-0 px-2 py-2 text-lg leading-none text-white/50 hover:text-white"
        >
          <span aria-hidden>×</span>
        </button>
      </div>
    </div>
  );
}
