"use client";

import { useSyncExternalStore } from "react";

const never = () => () => {};

/** This site's address, known once the page is in a browser. */
export const useOrigin = () =>
  useSyncExternalStore(
    never,
    () => window.location.origin,
    () => "",
  );
