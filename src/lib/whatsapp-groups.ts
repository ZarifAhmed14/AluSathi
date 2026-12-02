export const whatsappGroups: { name: string; nameBn: string; url: string }[] = [];

export function whatsappInvite(value: string): string {
  try {
    const url = new URL(value);
    if (url.origin !== "https://chat.whatsapp.com" || url.username || url.password || !/^\/[A-Za-z0-9]{16,64}\/?$/.test(url.pathname)) return "";
    return `${url.origin}${url.pathname}`;
  } catch {
    return "";
  }
}
