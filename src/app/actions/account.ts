"use server";

import { z } from "zod";
import { deleteAccount } from "@/server/account";
import { supabaseServer } from "@/lib/supabase/server";
import { asUser } from "./run";

/** Delete the signed-in account. The typed email has to match, as a last check. */
export async function deleteAccountAction(typedEmail: string) {
  const res = await asUser((ctx) => deleteAccount(ctx, z.string().max(320).parse(typedEmail)), { write: false });
  if (!res.ok) return res;
  const supabase = await supabaseServer();
  await supabase.auth.signOut({ scope: "local" });
  return res;
}
