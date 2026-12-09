import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "io.github.zarifahmed14.alusathi",
  appName: "AluSathi",
  webDir: "dist-mobile",
  loggingBehavior: "none",
  android: { webContentsDebuggingEnabled: process.env.ALUSATHI_DEBUG_WEBVIEW === "true" },
};

export default config;
