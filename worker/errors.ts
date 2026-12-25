/**
 * Safe upstream error helpers. Error text returned to clients is always a short,
 * fixed label derived from the failure class — never an upstream body, header,
 * URL with credentials, or secret value.
 */

export const UPSTREAM_TIMEOUT_MS = 25_000;

/** Nemotron 3.5 Super VL spends part of its budget on reasoning tokens, so vision calls get a longer window. */
export const NEBIUS_TIMEOUT_MS = 45_000;

export function describeUpstreamError(provider: string, error: unknown, timeoutMs: number = UPSTREAM_TIMEOUT_MS): string {
  if (error instanceof Error) {
    if (error.name === "TimeoutError" || error.name === "AbortError") {
      return `${provider} request timed out after ${Math.round(timeoutMs / 1000)}s`;
    }
    const status = /HTTP (\d{3})/.exec(error.message);
    if (status) return `${provider} returned HTTP ${status[1]}`;
    if (error instanceof SyntaxError) return `${provider} returned a non-JSON response`;
  }
  return `${provider} request failed`;
}

/** Strip an accidental markdown fence around a JSON model response. */
export function stripJsonFence(raw: string): string {
  const trimmed = raw.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenced ? fenced[1] : trimmed;
}
