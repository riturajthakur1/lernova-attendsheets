export interface DeviceInfo {
  id: string;
  name: string;
  browser: string;
  os: string;
  device: string;
  screen?: string;
  timezone?: string;
}

// Reuse existing cached identifiers so an upgrade does not revoke trusted devices.
// New identifiers are random and first-party; no canvas, audio, fonts or GPU probes.
const STORAGE_KEY = "lernova_device_fp";
let currentDeviceId: string | null = null;

function deviceIdentifier(): string {
  if (currentDeviceId) return currentDeviceId;
  try {
    const cached = localStorage.getItem(STORAGE_KEY);
    if (cached && /^[a-f0-9]{32}$/i.test(cached))
      return (currentDeviceId = cached);
  } catch {
    /* Memory fallback lasts for this page when storage is unavailable. */
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  currentDeviceId = Array.from(bytes, (value) =>
    value.toString(16).padStart(2, "0"),
  ).join("");
  try {
    localStorage.setItem(STORAGE_KEY, currentDeviceId);
  } catch {
    /* No fingerprint fallback. */
  }
  return currentDeviceId;
}

function getBrowserInfo(): { name: string; version: string } {
  const ua = navigator.userAgent;
  if (ua.includes("Firefox/"))
    return {
      name: "Firefox",
      version: ua.split("Firefox/")[1]?.split(" ")[0] || "",
    };
  if (ua.includes("Edg/"))
    return { name: "Edge", version: ua.split("Edg/")[1]?.split(" ")[0] || "" };
  if (ua.includes("Chrome/") && !ua.includes("Edg/"))
    return {
      name: "Chrome",
      version: ua.split("Chrome/")[1]?.split(" ")[0] || "",
    };
  if (ua.includes("Safari/") && !ua.includes("Chrome/"))
    return {
      name: "Safari",
      version: ua.split("Version/")[1]?.split(" ")[0] || "",
    };
  return { name: "Unknown Browser", version: "" };
}

function getOSInfo(): { name: string; version: string } {
  const ua = navigator.userAgent;
  if (ua.includes("Windows NT 10.0"))
    return { name: "Windows", version: "10/11" };
  if (ua.includes("Windows NT 6.3")) return { name: "Windows", version: "8.1" };
  if (ua.includes("Windows NT 6.2")) return { name: "Windows", version: "8" };
  if (ua.includes("Windows NT 6.1")) return { name: "Windows", version: "7" };
  if (ua.includes("Mac OS X")) {
    const v = ua.split("Mac OS X ")[1]?.split(")")[0]?.replace(/_/g, ".") || "";
    return { name: "macOS", version: v };
  }
  if (ua.includes("Android")) {
    return {
      name: "Android",
      version: ua.split("Android ")[1]?.split(";")[0] || "",
    };
  }
  if (ua.includes("iPhone") || ua.includes("iPad")) {
    return {
      name: "iOS",
      version: ua.split("OS ")[1]?.split(" ")[0]?.replace(/_/g, ".") || "",
    };
  }
  if (ua.includes("Linux")) return { name: "Linux", version: "" };
  return { name: "Unknown OS", version: "" };
}

function getDeviceType(): string {
  const ua = navigator.userAgent;
  if (/(tablet|ipad|playbook|silk)|(android(?!.*mobi))/i.test(ua))
    return "Tablet";
  if (/Mobile|Android|iP(hone|od)|IEMobile|BlackBerry|Kindle/.test(ua))
    return "Mobile";
  return "Desktop";
}

export const getDeviceFingerprint = async (): Promise<DeviceInfo> => {
  if (!isFingerprintingSupported())
    throw new Error(
      "Device verification requires a supported browser and secure connection.",
    );
  const browser = getBrowserInfo(),
    os = getOSInfo();
  return {
    id: deviceIdentifier(),
    name: `${browser.name} on ${os.name}`,
    browser: browser.name,
    os: os.name,
    device: getDeviceType(),
  };
};

export const isFingerprintingSupported = (): boolean =>
  typeof window !== "undefined" &&
  typeof navigator !== "undefined" &&
  typeof crypto !== "undefined" &&
  typeof crypto.getRandomValues === "function";

export const clearCachedFingerprint = (): void => {
  currentDeviceId = null;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* Storage may be disabled. */
  }
};
