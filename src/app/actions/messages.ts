"use server";

import { z } from "zod";
import { messageAgent } from "@/server/messages";
import { asUser } from "./run";

/** Say something to your agent. `delivered` is true when it was woken by webhook. */
export async function messageAgentAction(text: string) {
  return asUser((ctx) => messageAgent(ctx, z.string().max(2000).parse(text)));
}
