export const NATIVE_AUTH_SCHEME = "io.github.zarifahmed14.alusathi";
export const NATIVE_AUTH_REDIRECT = `${NATIVE_AUTH_SCHEME}://auth/callback`;

export function parseAuthLink(value: string): { code: string } | { error: true } | null {
  try {
    if (value.length > 4096) return null;
    const url = new URL(value);
    if (url.protocol !== `${NATIVE_AUTH_SCHEME}:` || url.hostname !== "auth" || url.pathname !== "/callback"
      || url.username || url.password || url.port || url.hash) return null;
    if (url.searchParams.has("error")) return { error: true };
    const codes = url.searchParams.getAll("code");
    return codes.length === 1 && /^[A-Za-z0-9._~-]{16,2048}$/.test(codes[0]) ? { code: codes[0] } : null;
  } catch { return null; }
}
