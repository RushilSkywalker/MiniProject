import { get, put, BlobPreconditionFailedError } from "@vercel/blob";
import { AppError } from "../errors.js";

export const dailyLimit = 40;

// The count is shared by all instances and deployments. Never store questions,
// API keys, IPs or access codes. Refuse the search if a slot cannot be reserved.
export async function reserveSearch(signal: AbortSignal) {
  const day = new Date().toISOString().slice(0, 10);
  const path = "graphquery/usage/" + day + ".txt";
  const options = {
    access: "private" as const,
    abortSignal: AbortSignal.any([signal, AbortSignal.timeout(8500)]),
  };
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const previous = await get(path, { ...options, useCache: false });
      let count = 0;
      if (previous) {
        if (previous.statusCode !== 200 || !previous.blob.etag) break;
        const value = await new Response(previous.stream).text();
        if (!/^[1-9][0-9]*$/.test(value)) break;
        count = Number(value);
      }
      if (count >= dailyLimit) {
        throw new AppError(
          "DAILY_LIMIT",
          "All 40 searches for today have been used. Try again after midnight UTC.",
          429,
        );
      }
      await put(path, String(count + 1), {
        ...options,
        addRandomSuffix: false,
        ttlDays: 3,
        ...(previous
          ? { ifMatch: previous.blob.etag, allowOverwrite: true }
          : { allowOverwrite: false }),
      });
      return;
    } catch (e) {
      if (e instanceof AppError) throw e;
      // A concurrent creator can also win the first write of a new day.
      if (
        e instanceof BlobPreconditionFailedError ||
        (e instanceof Error && /already exists/i.test(e.message))
      )
        continue;
      break;
    }
  }
  throw new AppError(
    "BUDGET_UNAVAILABLE",
    "Could not check the daily search allowance. Please try again shortly.",
    503,
  );
}
