'use strict';

const captureButton = document.querySelector('#capture');
let captureAttempt = 0;
window.cancelAshlineCapture = () => {
  captureAttempt++;
  captureButton.hidden = true;
};
window.captureAshlineMouse = async canvas => {
  const attempt = ++captureAttempt;
  try {
    canvas.focus({ preventScroll: true });
    await canvas.requestPointerLock();
    if (attempt === captureAttempt) captureButton.hidden = document.pointerLockElement === canvas;
  } catch {
    if (attempt === captureAttempt) captureButton.hidden = false;
  }
};
captureButton.addEventListener('click', () => window.captureAshlineMouse(document.querySelector('#canvas')));
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement) captureButton.hidden = true;
});

async function startAshline() {
  const required = Engine.getMissingFeatures({ threads: false });
  if (required.length) throw new Error('Для запуска нужны ' + required.join(', '));
  if (!window.DecompressionStream) throw new Error('Обнови браузер для загрузки сжатой сборки.');
  const manifestResponse = await fetch('content.json', { cache: 'no-cache' });
  if (!manifestResponse.ok) throw new Error('Список ресурсов игры недоступен.');
  const manifest = await manifestResponse.json();
  const total = Object.values(manifest).flat().reduce((sum, part) => sum + part.transfer, 0);
  let loaded = 0;
  const message = document.querySelector('#message');
  async function unpack(file) {
    const entries = manifest[file];
    const result = new Uint8Array(entries.reduce((sum, entry) => sum + entry.size, 0));
    let offset = 0;
    for (let start = 0; start < entries.length; start += 3) {
      const blocks = await Promise.all(entries.slice(start, start + 3).map(async part => {
        const response = await fetch(part.url);
        if (!response.ok) throw new Error('Не удалось загрузить часть игры. Проверь соединение.');
        const bytes = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
        if (bytes.byteLength !== part.size) throw new Error('Неполная загрузка данных игры.');
        loaded += part.transfer;
        document.querySelector('#progress').value = 100 * loaded / total;
        message.textContent = loaded === total ? 'Открываем карту…' :
          'Загрузка · ' + Math.round(loaded / 1000000) + ' из ' + Math.ceil(total / 1000000) + ' МБ';
        return new Uint8Array(bytes);
      }));
      for (const block of blocks) {
        result.set(block, offset);
        offset += block.length;
      }
    }
    return result;
  }
  window.loadAshlineWasm = async () => new Response(await unpack('index.wasm'), {
    headers: { 'Content-Type': 'application/wasm' },
  });
  const canvas = document.querySelector('#canvas');
  const engine = new Engine({ executable: 'index', canvas, canvasResizePolicy: 2, focusCanvas: true });
  await Promise.all([engine.init('index'), unpack('index.pck').then(pack => engine.preloadFile(pack.buffer, 'index.pck'))]);
  await engine.start({ args: ['--main-pack', 'index.pck'] });
  document.querySelector('#status').hidden = true;
  canvas.focus();
}
startAshline().catch(error => {
  console.error(error);
  document.querySelector('#message').textContent = error.message || String(error);
  document.querySelector('#retry').hidden = false;
});
