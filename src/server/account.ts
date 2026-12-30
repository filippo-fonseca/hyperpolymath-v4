import "server-only";
import { adminDb, AppError, type Ctx } from "./ctx";
import { disconnectAccount, listAccounts } from "./google/oauth";

/**
 * Delete an account and everything in it, for good. Every table points at
 * auth.users with "on delete cascade", so removing the user removes the rows.
 * Photos and Google access live outside the database and go first.
 */
export async function deleteAccount(ctx: Ctx, typedEmail: string) {
  const { data: found } = await adminDb().auth.admin.getUserById(ctx.userId);
  const email = found.user?.email;
  if (!email) throw new AppError("That account is already gone.", "not_found");
  if (typedEmail.trim().toLowerCase() !== email.toLowerCase()) throw new AppError("That isn't the email on this account, so nothing was deleted.");

  for (const a of await listAccounts(ctx.db, ctx.userId).catch(() => [])) await disconnectAccount(ctx.db, ctx.userId, a.id);
  const photos = adminDb().storage.from("avatars");
  const { data: files } = await photos.list(ctx.userId);
  if (files?.length) await photos.remove(files.map((f) => `${ctx.userId}/${f.name}`));

  const { error } = await adminDb().auth.admin.deleteUser(ctx.userId);
  if (error) {
    console.error("[account] delete failed", error.code ?? error.name);
    throw new AppError("Couldn't delete the account. Try again in a minute.");
  }
}
