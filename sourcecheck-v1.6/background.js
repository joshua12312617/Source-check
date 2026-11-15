const MENU_ID = "sourcecheck-selection";

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: "Find academic sources for selected text",
      contexts: ["selection"]
    });
  });
});

chrome.contextMenus.onClicked.addListener(async (info) => {
  if (info.menuItemId !== MENU_ID || !info.selectionText) return;
  const selected = info.selectionText.trim().slice(0, 2000);
  await chrome.storage.local.set({
    sourcecheckClaim: selected,
    sourcecheckClaimUpdatedAt: Date.now(),
    sourcecheckAutoSearch: true
  });
  chrome.tabs.create({ url: chrome.runtime.getURL("popup.html?autosearch=1") });
});
