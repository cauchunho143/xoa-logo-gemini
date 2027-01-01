const keys = ['down', 'jpg', 'up'];
chrome.storage.local.get({ down: true, up: true, jpg: true }).then((s) => {
  for (const key of keys) {
    const box = document.getElementById(key);
    box.checked = s[key];
    box.addEventListener('change', () => chrome.storage.local.set({ [key]: box.checked }));
  }
});

const $ = (id) => document.getElementById(id);
function showUpdate(latest) {
  $('update').hidden = !latest;
  $('update').textContent = `Có bản mới ${latest}: bấm để cập nhật`;
}
$('version').textContent = `Phiên bản ${chrome.runtime.getManifest().version}`;
$('update').addEventListener('click', () => chrome.tabs.create({ url: 'update.html?tai' }));
$('check').addEventListener('click', async () => {
  $('check').textContent = 'Đang kiểm tra...';
  try {
    const latest = await checkForUpdate();
    showUpdate(latest);
    $('check').textContent = latest ? 'Có bản mới' : 'Đang là bản mới nhất';
  } catch (e) {
    $('check').textContent = `Không kiểm tra được: ${e.message}`;
  }
});
chrome.storage.local.get('latest').then(({ latest }) =>
  showUpdate(latest && isNewer(latest, chrome.runtime.getManifest().version) ? latest : null));
