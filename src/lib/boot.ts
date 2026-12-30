// Whether to show the start-up screen: once for each browser tab, unless it
// was switched off in Settings. Both choices stay on this device.

const SEEN = "hyperpolymath-booted";
const OFF = "hyperpolymath-no-dialup";
const listeners = new Set<() => void>();

export function dialupOn() {
  try {
    return localStorage.getItem(OFF) !== "1";
  } catch {
    return true;
  }
}

export function setDialup(on: boolean) {
  try {
    if (on) localStorage.removeItem(OFF);
    else localStorage.setItem(OFF, "1");
  } catch {
    // Private windows may refuse storage.
  }
  listeners.forEach((l) => l());
}

export function onDialupChange(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function shouldBoot() {
  try {
    return dialupOn() && sessionStorage.getItem(SEEN) !== "1";
  } catch {
    // Nowhere to remember it, so it would show on every load. Leave it out.
    return false;
  }
}

export function markBooted() {
  try {
    sessionStorage.setItem(SEEN, "1");
  } catch {
    // See shouldBoot.
  }
}

/** The same check as shouldBoot, run by the page before React wakes up, so nothing flashes. */
export const BOOT_SCRIPT = `try{if(localStorage.getItem("${OFF}")!=="1"&&sessionStorage.getItem("${SEEN}")!=="1")document.getElementById("boot").hidden=false}catch(e){}`;
