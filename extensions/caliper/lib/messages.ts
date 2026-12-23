import type { CaliperMessage, CaliperState } from './types';

async function isContentScriptInjected(tabId: number): Promise<boolean> {
  try {
    await browser.tabs.sendMessage(tabId, { action: 'get-state' });
    return true;
  } catch {
    return false;
  }
}

async function injectContentScript(tabId: number): Promise<boolean> {
  try {
    await browser.scripting.executeScript({
      target: { tabId },
      files: ['/content-scripts/content.js'],
    });
    return true;
  } catch (err) {
    console.error('[Caliper] Injection failed:', err);
    return false;
  }
}

async function ensureContentScript(tabId: number): Promise<boolean> {
  if (await isContentScriptInjected(tabId)) return true;
  if (!(await injectContentScript(tabId))) return false;

  // The message listener is only registered once the React tree has mounted
  for (let attempt = 0; attempt < 40; attempt++) {
    if (await isContentScriptInjected(tabId)) return true;
    await new Promise(r => setTimeout(r, 50));
  }
  return false;
}

export async function sendToContent(tabId: number, message: CaliperMessage): Promise<CaliperState | void> {
  if (!(await ensureContentScript(tabId))) return;
  try {
    return await browser.tabs.sendMessage(tabId, message);
  } catch {
    // Tab may have navigated away
  }
}

export async function sendToActiveTab(message: CaliperMessage): Promise<CaliperState | void> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (tab?.id == null) return;
  return sendToContent(tab.id, message);
}
