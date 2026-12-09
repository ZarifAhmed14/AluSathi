import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import { Preferences } from "@capacitor/preferences";
const id = 4101, key = "alusathi-daily-reminder";
export const androidDevice = Capacitor.getPlatform() === "android";
export async function reminderTime() { return androidDevice ? (await Preferences.get({ key })).value : null; }
export async function setReminder(time: string | null) {
  if (!androidDevice) throw new Error("android_only");
  if (time !== null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error("invalid_time");
  if (time !== null && (await LocalNotifications.requestPermissions()).display !== "granted") throw new Error("notification_permission");
  await LocalNotifications.cancel({ notifications: [{ id }] }); await Preferences.remove({ key });
  if (time === null) return;
  const [hour, minute] = time.split(":").map(Number);
  await LocalNotifications.createChannel({ id: "daily-tasks", name: "আলুসাথীর কাজ / AluSathi tasks", importance: 3, visibility: -1 });
  await LocalNotifications.schedule({ notifications: [{ id, channelId: "daily-tasks", isExactNotification: false, title: "আলুসাথী / AluSathi", body: "আজকের কাজগুলো দেখে নিন। / Check today's tasks.", schedule: { on: { hour, minute }, repeats: true }, extra: { route: "/farmer" } }] });
  await Preferences.set({ key, value: time });
}
if (androidDevice) void LocalNotifications.addListener("localNotificationActionPerformed", event => { if (event.notification.id === id) location.assign("/farmer"); }).catch(() => {});
