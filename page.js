// Chạy chung môi trường với trang Flow / Gemini. Xóa logo ở hai chỗ:
//  - Tải lên: chọn file, kéo thả, dán ảnh -> đưa cho trang ảnh đã sạch.
//  - Tải xuống: trang bấm link tải -> đổi sang ảnh đã sạch, dạng JPG, rồi bấm tiếp.
// Chỉ đổi đuôi file khi chuyển sang JPG, không gọi chrome.downloads, nên không tranh chỗ với extension đặt tên file.
(() => {
  if (window.__xoaLogoGemini) return;
  window.__xoaLogoGemini = true;
  const { cleanBlob, cleanFile, sniff } = XoaLogoGemini;
  const on = (key) => document.documentElement?.dataset['xlg' + key] !== '0'; // bridge.js ghi cài đặt vào đây

  // ---------- Thông báo nhỏ ở góc màn hình ----------
  let toast, timer;
  function say(text) {
    if (!document.body) return;
    if (!toast) {
      toast = document.createElement('div');
      toast.setAttribute('role', 'status');
      toast.style.cssText = 'position:fixed;left:16px;bottom:16px;z-index:2147483647;padding:10px 14px;border-radius:10px;'
        + 'background:#1f2937;color:#fff;font:14px/1.4 system-ui,sans-serif;box-shadow:0 4px 16px #0006;pointer-events:none';
    }
    toast.textContent = text;
    document.body.append(toast);
    clearTimeout(timer);
    timer = setTimeout(() => toast.remove(), 3500);
  }

  // ---------- Tải lên ----------
  const finished = new WeakSet(); // file đã qua xử lý
  const ownEvents = new WeakSet();
  const maybeImage = (f) => /^image\/(png|jpe?g|webp)$/i.test(f.type) || /\.(png|jpe?g|webp)$/i.test(f.name);
  const needsWork = (files) => [...files].some((f) => maybeImage(f) && !finished.has(f));

  async function cleanAll(files) {
    const out = new DataTransfer();
    let removed = 0;
    for (const f of files) {
      let file = f;
      if (maybeImage(f) && !finished.has(f)) {
        try {
          const r = await cleanFile(f);
          file = r.file;
          if (r.spot) removed++;
        } catch (e) {
          console.warn('[Xóa logo Gemini] Giữ nguyên ảnh:', f.name, e);
        }
      }
      finished.add(file);
      out.items.add(file);
    }
    // Trình duyệt có thể tạo đối tượng File mới khi lấy lại danh sách.
    for (const f of out.files) finished.add(f);
    if (removed) say(`Đã xóa logo / nhãn AI trên ${removed} ảnh trước khi tải lên`);
    return out;
  }

  function hold(event) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  const busy = new WeakSet();
  function onPick(event) {
    const input = event.composedPath()[0];
    if (ownEvents.has(event) || !(input instanceof HTMLInputElement) || input.type !== 'file' || !on('Up')) return;
    if (busy.has(input)) return event.stopImmediatePropagation(); // sự kiện "change" đi sau "input"
    if (!input.files?.length || !needsWork(input.files)) return;
    event.stopImmediatePropagation();
    busy.add(input);
    cleanAll([...input.files]).then((dt) => {
      busy.delete(input);
      input.files = dt.files;
      for (const f of input.files) finished.add(f);
      for (const type of ['input', 'change']) {
        const e = new Event(type, { bubbles: true, composed: type === 'input' });
        ownEvents.add(e);
        input.dispatchEvent(e);
      }
    }).catch((e) => { busy.delete(input); console.error('[Xóa logo Gemini]', e); });
  }

  function onDrop(event) {
    if (ownEvents.has(event) || !on('Up')) return;
    const dt = event.dataTransfer;
    if (!dt?.files.length || !needsWork(dt.files)) return;
    // Thả cả thư mục: trang phải tự đọc thư mục từ sự kiện gốc.
    if ([...dt.items].some((i) => i.webkitGetAsEntry?.()?.isDirectory)) return;
    const target = event.composedPath()[0], files = [...dt.files];
    const { clientX, clientY, screenX, screenY, ctrlKey, shiftKey, altKey, metaKey } = event;
    hold(event);
    cleanAll(files).then((dataTransfer) => {
      const e = new DragEvent('drop', {
        bubbles: true, cancelable: true, composed: true, dataTransfer,
        clientX, clientY, screenX, screenY, ctrlKey, shiftKey, altKey, metaKey,
      });
      ownEvents.add(e);
      (target.isConnected ? target : document.elementFromPoint(clientX, clientY) || document.body).dispatchEvent(e);
    }).catch((e) => console.error('[Xóa logo Gemini]', e));
  }

  function onPaste(event) {
    if (ownEvents.has(event) || !on('Up')) return;
    const data = event.clipboardData;
    if (!data?.files.length || !needsWork(data.files)) return;
    const target = event.composedPath()[0], files = [...data.files];
    hold(event);
    cleanAll(files).then((clipboardData) => {
      const e = new ClipboardEvent('paste', { bubbles: true, cancelable: true, composed: true, clipboardData });
      ownEvents.add(e);
      (target.isConnected ? target : document.activeElement || document.body).dispatchEvent(e);
    }).catch((e) => console.error('[Xóa logo Gemini]', e));
  }

  for (const type of ['input', 'change']) window.addEventListener(type, onPick, true);
  window.addEventListener('drop', onDrop, true);
  window.addEventListener('paste', onPaste, true);

  // Ô chọn file không gắn vào trang thì window không nghe được: nghe thẳng trên ô đó.
  const watched = new WeakSet();
  function watchDetached(input) {
    if (input.isConnected || watched.has(input)) return;
    watched.add(input);
    for (const type of ['input', 'change']) input.addEventListener(type, (e) => { if (!input.isConnected) onPick(e); }, true);
  }
  for (const name of ['click', 'showPicker']) {
    const native = HTMLInputElement.prototype[name];
    if (!native) continue;
    HTMLInputElement.prototype[name] = function (...args) {
      if (this.type === 'file') watchDetached(this);
      return native.apply(this, args);
    };
  }

  // ---------- Tải xuống ----------
  const isGoogleImage = (url) => /^https:\/\/([\w-]+\.)*(googleusercontent\.com|flow-content\.google)\//.test(url);

  // Ảnh ở máy chủ khác thì trang có thể không được đọc: nhờ phần nền của extension đọc hộ.
  function readViaExtension(url) {
    return new Promise((resolve, reject) => {
      const id = crypto.randomUUID();
      const done = (e) => {
        if (e.source !== window || e.data?.xlgReply !== id) return;
        window.removeEventListener('message', done);
        clearTimeout(limit);
        if (e.data.blob) resolve(e.data.blob); else reject(new Error(e.data.error || 'không đọc được ảnh'));
      };
      const limit = setTimeout(() => { window.removeEventListener('message', done); reject(new Error('quá thời gian')); }, 30000);
      window.addEventListener('message', done);
      window.postMessage({ xlgRead: id, url }, location.origin);
    });
  }

  function readImage(url) {
    const direct = fetch(url).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); });
    return /^https:/.test(url) ? direct.catch(() => readViaExtension(url)) : direct;
  }

  const JPG_QUALITY = 0.95;
  // Trả về ảnh JPG, hoặc null nếu không phải PNG, WebP, JPG (video, GIF...: để nguyên).
  async function toJpg(blob) {
    const type = await sniff(blob);
    if (!type) return null;
    if (type === 'image/jpeg') return blob; // đã là JPG thì không nén lại
    const image = await createImageBitmap(blob);
    try {
      const canvas = new OffscreenCanvas(image.width, image.height), ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff'; // JPG không có nền trong suốt
      ctx.fillRect(0, 0, image.width, image.height);
      ctx.drawImage(image, 0, 0);
      return await canvas.convertToBlob({ type: 'image/jpeg', quality: JPG_QUALITY });
    } finally {
      image.close();
    }
  }
  const jpgName = (name) => (/\.jpe?g$/i.test(name) ? name : `${name.replace(/\.(png|webp)$/i, '') || 'anh'}.jpg`);

  // Xử lý một ảnh tải xuống theo cài đặt. Bước nào lỗi thì giữ ảnh của bước trước.
  async function prepare(blob, name) {
    let removed = 0;
    if (on('Down')) {
      try {
        const r = await cleanBlob(blob);
        blob = r.blob;
        if (r.spot) removed = 1;
      } catch (e) { console.warn('[Xóa logo Gemini] Không xóa được logo:', name, e); }
    }
    if (on('Jpg')) {
      try {
        const jpg = await toJpg(blob);
        if (jpg) { blob = jpg; name = jpgName(name); }
      } catch (e) { console.warn('[Xóa logo Gemini] Không chuyển được sang JPG:', name, e); }
    }
    return { blob, name, removed };
  }

  async function cleanZip(blob) {
    const files = await XlgZip.read(blob);
    const names = new Set(files.map((f) => f.name));
    let removed = 0, changed = false;
    for (const f of files) {
      if (!/\.(png|jpe?g|webp)$/i.test(f.name)) continue;
      const source = new Blob([f.data]), r = await prepare(source, f.name);
      if (r.blob !== source) f.data = new Uint8Array(await r.blob.arrayBuffer());
      else if (r.name === f.name) continue;
      if (r.name !== f.name) { // a.png và a.jpg cùng nằm trong ZIP: không để trùng tên
        const stem = r.name.replace(/\.jpg$/, '');
        for (let n = 1; names.has(r.name); n++) r.name = `${stem} (${n}).jpg`;
        names.add(r.name);
        f.name = r.name;
      }
      removed += r.removed;
      changed = true;
    }
    return { blob: changed ? XlgZip.write(files) : blob, removed };
  }

  const cleanedLinks = new WeakMap(); // link -> địa chỉ đã xử lý
  const wants = (a) => a instanceof HTMLAnchorElement && a.hasAttribute('download') && (on('Down') || on('Jpg'))
    && (/^(blob|data):/.test(a.href) || isGoogleImage(a.href)) && cleanedLinks.get(a) !== a.href;

  // go(): bấm lại link sau khi đã xử lý.
  async function cleanLink(a, go) {
    const original = a.href;
    let name = a.download;
    // Phải đọc ngay: trang thu hồi địa chỉ blob liền sau khi bấm.
    const reading = readImage(original);
    let href = original;
    try {
      let blob = await reading;
      const isZip = /zip/i.test(blob.type) || /\.zip$/i.test(name);
      let removed = 0;
      if (isZip) ({ blob, removed } = await cleanZip(blob).catch(() => ({ blob, removed: 0 })));
      else ({ blob, name, removed } = await prepare(blob, name));
      if (removed) say(removed > 1 ? `Đã xóa logo / nhãn AI trên ${removed} ảnh tải xuống` : 'Đã xóa logo / nhãn AI trên ảnh tải xuống');
      // Địa chỉ gốc có thể đã bị thu hồi, nên luôn dùng địa chỉ mới.
      href = URL.createObjectURL(blob);
      setTimeout(() => URL.revokeObjectURL(href), 120000);
    } catch (e) {
      console.warn('[Xóa logo Gemini] Không đọc được ảnh, tải bản gốc:', e);
    }
    a.href = href;
    a.download = name;
    cleanedLinks.set(a, a.href);
    go();
  }

  // Trang tự bấm link bằng code. Gọi tiếp hàm cũ để các extension khác vẫn chạy phần của chúng.
  const nativeClick = HTMLElement.prototype.click;
  HTMLElement.prototype.click = function () {
    if (!wants(this)) return nativeClick.call(this);
    cleanLink(this, () => {
      if (this.isConnected || !document.body) return nativeClick.call(this);
      this.style.display = 'none';
      document.body.append(this);
      nativeClick.call(this);
      setTimeout(() => this.remove(), 60000);
    });
  };

  // Người dùng bấm thẳng vào link, hoặc trang phát sự kiện click.
  window.addEventListener('click', (event) => {
    const a = event.composedPath().find((el) => el instanceof HTMLAnchorElement);
    if (!a || !wants(a)) return;
    hold(event);
    cleanLink(a, () => nativeClick.call(a));
  }, true);
})();
