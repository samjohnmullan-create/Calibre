import { permitsOrdinaryAds, updateGoogleAdConsent } from "./ad-consent";
import { onConsentChange } from "./consent";

export const GOOGLE_ADS_ID = "AW-18583351744";
export const FOUNDING_CLAIM_SEND_TO = "AW-18583351744/hOyDCJTXsb4dEMDjnZ1F";

// Basic consent route: the tag loads only once advertising is permitted.
export async function loadGoogleAds(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  if ((navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true) return false;
  if (!(await permitsOrdinaryAds())) return false;
  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
  updateGoogleAdConsent("granted");
  if (document.querySelector("script[data-google-ads]")) return true;
  window.gtag("set", "developer_id.dZjgwMW", true);
  window.gtag("js", new Date());
  window.gtag("config", GOOGLE_ADS_ID);
  const script = document.createElement("script");
  script.src = "https://www.googletagmanager.com/gtag/js?id=" + GOOGLE_ADS_ID;
  script.async = true;
  script.dataset["googleAds"] = "";
  document.head.appendChild(script);
  return true;
}

export function startGoogleAds(): () => void {
  void loadGoogleAds();
  return onConsentChange(() => { void loadGoogleAds(); });
}

export async function reportFoundingClaim(founderNumber: number): Promise<void> {
  if (!(await loadGoogleAds())) return;
  window.gtag?.("event", "conversion", { send_to: FOUNDING_CLAIM_SEND_TO, transaction_id: `founder-${founderNumber}` });
}
