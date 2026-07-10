// Messages from content script
browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'callAI') {
    callAI(message.text, message.mode, message.apiKey, message.model)
      .then(sendResponse)
      .catch(e => sendResponse({ error: e.message }));
    return true;
  }
  if (message.action === 'exportNotion') {
    exportToNotion(message)
      .then(sendResponse)
      .catch(e => sendResponse({ error: e.message }));
    return true;
  }
  if (message.action === 'openLibrary') {
    browser.tabs.create({ url: browser.runtime.getURL('library/library.html') });
    return false;
  }
});

// Toolbar icon click → always open the library
browser.action.onClicked.addListener(() => {
  browser.tabs.create({ url: browser.runtime.getURL('library/library.html') });
});

// Keyboard shortcut (Ctrl+Shift+L) for library
browser.commands.onCommand.addListener((command) => {
  if (command === 'open-library') {
    browser.tabs.create({ url: browser.runtime.getURL('library/library.html') });
  }
});

browser.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    browser.runtime.openOptionsPage();
  }
});

// Placeholder functions (can be removed if not used)
async function callAI(text, mode, apiKey, model) {
  throw new Error('AI service not configured.');
}
async function exportToNotion(data) {
  throw new Error('Notion export not configured.');
}
