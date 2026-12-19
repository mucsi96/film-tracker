// The options page: the API address and the extension key captures are sent with.
import { apiOrigin, loadSettings, saveSettings } from "./settings.ts";

const form = document.querySelector("form") as HTMLFormElement;
const addressField = form.elements.namedItem("api-address") as HTMLInputElement;
const keyField = form.elements.namedItem("key") as HTMLInputElement;
const status = form.querySelector('[role="status"]') as HTMLElement;

const settings = await loadSettings();
if (settings) {
  addressField.value = settings.apiOrigin;
  keyField.value = settings.key;
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  status.textContent = "";
  const origin = apiOrigin(addressField.value);
  const key = keyField.value.trim();
  showError(addressField, origin ? "" : "Enter an https:// address, such as https://film.example.com.");
  showError(keyField, key ? "" : "Enter the extension key.");
  if (!origin || !key) return;

  // Asked while handling the click, as Chrome requires: access to the API is what lets the
  // service worker send captures there.
  void chrome.permissions.request({ origins: [`${origin}/*`] }).then(async (granted) => {
    if (!granted) {
      showError(addressField, `Film Tracker needs access to ${origin} to send captures there.`);
      return;
    }
    await saveSettings({ apiOrigin: origin, key });
    addressField.value = origin;
    status.textContent = "Saved.";
  });
});

function showError(field: HTMLInputElement, message: string): void {
  (document.getElementById(`${field.id}-error`) as HTMLElement).textContent = message;
  field.setAttribute("aria-invalid", String(message !== ""));
}
