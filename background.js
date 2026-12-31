importScripts('release.js');

// ---------- Báo bản mới: kiểm tra mỗi 6 giờ và mỗi khi mở trình duyệt, mỗi bản chỉ báo một lần ----------
async function checkAndNotify() {
  try {
    const latest = await checkForUpdate();
    const { notified } = await chrome.storage.local.get('notified');
    if (!latest || latest === notified) return;
    await chrome.notifications.create('update', {
      type: 'basic', iconUrl: 'icon128.png',
      title: `Xóa logo Gemini có bản mới ${latest}`, message: 'Bấm vào đây để cập nhật.',
    });
    await chrome.storage.local.set({ notified: latest });
  } catch (e) {
    console.warn('Không kiểm tra được bản mới:', e);
  }
}
chrome.alarms.get('update').then((a) => {
  if (!a) chrome.alarms.create('update', { delayInMinutes: 1, periodInMinutes: 360 });
});
chrome.alarms.onAlarm.addListener(checkAndNotify);
chrome.runtime.onStartup.addListener(checkAndNotify);
chrome.notifications.onClicked.addListener((id) => {
  chrome.notifications.clear(id);
  chrome.tabs.create({ url: 'update.html?tai' });
});
chrome.runtime.onInstalled.addListener(async () => {
  checkAndNotify();
  const { updating } = await chrome.storage.local.get('updating');
  if (!updating) return;
  await chrome.storage.local.remove('updating');
  chrome.tabs.create({ url: 'update.html?done' });
});

// ---------- Đọc hộ ảnh cho trang ----------
// Chỉ đọc ảnh từ máy chủ ảnh của Google, theo yêu cầu của trang Flow / Gemini đang mở.
const ALLOWED = /^https:\/\/([\w-]+\.)*(googleusercontent\.com|flow-content\.google)\//;

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id || typeof msg?.read !== 'string') return;
  (async () => {
    if (!ALLOWED.test(msg.read)) throw new Error('địa chỉ không được phép');
    const r = await fetch(msg.read, { credentials: 'include' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const type = r.headers.get('content-type') || '';
    if (!type.startsWith('image/')) throw new Error('không phải ảnh');
    const bytes = new Uint8Array(await r.arrayBuffer());
    let s = '';
    for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
    reply({ base64: btoa(s), type });
  })().catch((e) => reply({ error: String(e?.message || e) }));
  return true; // trả lời sau
});
