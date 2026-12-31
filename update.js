// Trang cập nhật: tự tải file ZIP từ GitHub, người dùng tự chép đè rồi tải lại extension.
const $ = (id) => document.getElementById(id);
const current = chrome.runtime.getManifest().version;
const done = location.search === '?done';
$('zip').href = `${REPO_PAGE}/archive/refs/heads/main.zip`;

function status(text, isError = false) {
  $('status').textContent = text;
  $('status').className = isError ? 'error' : '';
}

$('reload').addEventListener('click', async () => {
  await chrome.storage.local.set({ updating: true }); // tải lại xong thì mở lại trang này để báo kết quả
  chrome.runtime.reload();
});

checkForUpdate().then((latest) => {
  $('steps').hidden = !latest;
  if (latest && location.search === '?tai') $('zip').click();
  if (!latest) status(done ? `Đã cập nhật xong lên bản ${current}. Bạn có thể đóng trang này.` : `Bạn đang dùng bản mới nhất (${current}).`);
  else if (done) status(`Vẫn đang là bản ${current}, chưa phải bản ${latest}. Có thể các file được chép nhầm thư mục, bạn xem lại bước 2.`, true);
  else status(`Có bản mới ${latest}. Bạn đang dùng bản ${current}.`);
}).catch((e) => status(`Không kiểm tra được bản mới: ${e.message}`, true));
