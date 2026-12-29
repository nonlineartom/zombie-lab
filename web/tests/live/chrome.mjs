// A headless Chrome of our own over the DevTools protocol, no packages. Everything it writes goes to the folder in LIVE_TMP, or a temporary one.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const EXE = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

export async function open(url, { w = 1280, h = 720, dpr = 1, downloads = null, before = null, flags = [] } = {}) {
  const profile = mkdtempSync(join(process.env.LIVE_TMP ?? tmpdir(), 'zl-chrome-'));
  const proc = spawn(EXE, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--hide-scrollbars', `--window-size=${w},${h}`, `--force-device-scale-factor=${dpr}`, '--disable-background-timer-throttling', '--disable-renderer-backgrounding', ...flags, 'about:blank'], { stdio: 'ignore' });
  const portFile = join(profile, 'DevToolsActivePort'); for (let i = 0; i < 100 && !existsSync(portFile); i++) await sleep(100); await sleep(100);
  const port = readFileSync(portFile, 'utf8').split('\n')[0], tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json(), ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0; const waiting = new Map(), logs = [];
  ws.onmessage = (m) => { const d = JSON.parse(m.data);
    if (d.id) { const p = waiting.get(d.id); waiting.delete(d.id); d.error ? p[1](new Error(JSON.stringify(d.error))) : p[0](d.result); }
    else if (d.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(d.params.type)) logs.push(`${d.params.type}: ${d.params.args.map((a) => a.value ?? a.description).join(' ')}`);
    else if (d.method === 'Runtime.exceptionThrown') logs.push(`EXCEPTION ${d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text}`); };
  const send = (method, params = {}) => new Promise((ok, no) => { waiting.set(++id, [ok, no]); ws.send(JSON.stringify({ id, method, params })); });
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: false }); await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  if (before) await send('Page.addScriptToEvaluateOnNewDocument', { source: before });
  if (downloads) await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
  await send('Page.navigate', { url }); await send('Page.bringToFront');
  const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: false }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  const until = async (expression, ms = 30000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await ev(expression).catch(() => false)) return true; await sleep(60); } throw new Error(`timed out: ${expression}\n${logs.join('\n')}`); };
  const shot = async (file) => { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 90 }); writeFileSync(file, Buffer.from(r.data, 'base64')); };
  const close = async () => { try { await Promise.race([send('Browser.close'), sleep(500)]); } catch { /* gone */ } await sleep(300); proc.kill('SIGKILL'); await sleep(200); rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); };
  return { send, ev, until, shot, close, logs };
}
