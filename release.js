// Nơi phát hành bản mới. Ai cài extension cũng nhận bản mới từ kho GitHub này.
const REPO = 'cauchunho143/xoa-logo-gemini';
const REPO_PAGE = `https://github.com/${REPO}`;

function isNewer(a, b) {
  const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  }
  return false;
}

// Trả về số phiên bản mới, hoặc null nếu đang dùng bản mới nhất.
async function checkForUpdate() {
  const res = await fetch(`https://raw.githubusercontent.com/${REPO}/main/manifest.json`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`GitHub trả về lỗi ${res.status}`);
  const { version } = await res.json();
  const latest = isNewer(version, chrome.runtime.getManifest().version) ? version : null;
  await chrome.storage.local.set({ latest });
  await chrome.action.setBadgeBackgroundColor({ color: '#d1242f' });
  await chrome.action.setBadgeText({ text: latest ? 'MỚI' : '' });
  return latest;
}
