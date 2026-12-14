// Right-click a selection -> "Find a reply in PitchGix": opens the popup with the selected text.
const MENU = "pgx-find";

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: MENU, title: "Find a reply in PitchGix", contexts: ["selection"] });
});

function channelFor(url) {
  let host = "";
  try { host = new URL(url).hostname; } catch { /* no url */ }
  if (/(^|\.)whatsapp\.com$/.test(host)) return "whatsapp";
  if (/(^|\.)linkedin\.com$/.test(host)) return "linkedin";
  if (/^mail\.google\.com$|outlook\.(live|office)\.com$|(^|\.)mail\.yahoo\.com$/.test(host)) return "email";
  return "other";
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== MENU || !info.selectionText) return;
  await chrome.storage.session.set({ pending: { text: info.selectionText.slice(0, 20000), channel: channelFor(tab?.url || info.pageUrl || ""), auto: true } });
  try {
    await chrome.action.openPopup();
  } catch {
    // older browsers cannot open the toolbar popup from here: use a small window instead
    await chrome.windows.create({ url: chrome.runtime.getURL("popup.html?window=1"), type: "popup", width: 440, height: 680 });
  }
});
