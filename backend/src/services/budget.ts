import { AppError } from "../errors.js";

export const dailyLimit = 100;

// One key across all devices, instances and deployments. Run the check and
// increment atomically so simultaneous requests cannot take the same last slot.
const reserve = `
  local used = redis.call("GET", KEYS[1])
  if used and not string.match(used, "^[1-9][0-9]*$") then return -1 end
  if used and tonumber(used) >= tonumber(ARGV[1]) then return 0 end
  local next = redis.call("INCR", KEYS[1])
  if next == 1 then redis.call("EXPIRE", KEYS[1], 259200) end
  return next
`;

export async function reserveSearch(signal: AbortSignal) {
  const url = process.env.KV_REST_API_URL;
  const token = process.env.KV_REST_API_TOKEN;
  const unavailable = new AppError(
    "BUDGET_UNAVAILABLE",
    "Could not check the daily search allowance. Please try again shortly.",
    503,
  );
  if (!url || !/^https:\/\/[a-z0-9-]+\.upstash\.io\/?$/i.test(url) || !token)
    throw unavailable;

  const day = new Date().toISOString().slice(0, 10);
  let slot: unknown;
  try {
    const response = await fetch(url, {
      method: "POST",
      redirect: "error",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
      },
      body: JSON.stringify([
        "EVAL",
        reserve,
        1,
        "graphquery:usage:" + day,
        dailyLimit,
      ]),
      signal: AbortSignal.any([signal, AbortSignal.timeout(8500)]),
    });
    if (!response.ok) throw unavailable;
    const data = await response.json();
    if (
      !data ||
      typeof data !== "object" ||
      "error" in data ||
      !("result" in data)
    )
      throw unavailable;
    slot = data.result;
  } catch {
    // Do not retry an ambiguous write, or spend API credits without a reservation.
    throw unavailable;
  }
  if (slot === 0)
    throw new AppError(
      "DAILY_LIMIT",
      `All ${dailyLimit} searches for today have been used. Try again at 5:30 AM IST (midnight UTC).`,
      429,
    );
  if (
    typeof slot !== "number" ||
    !Number.isInteger(slot) ||
    slot < 1 ||
    slot > dailyLimit
  )
    throw unavailable;
}
