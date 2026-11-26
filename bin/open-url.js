// Opens an address in the person's browser. On WSL it uses the Windows URL handler:
// explorer.exe does not open web addresses reliably.
const fs = require('fs');
const { spawnSync } = require('child_process');

function isWsl() {
  try {
    return /microsoft/i.test(fs.readFileSync('/proc/version', 'utf8'));
  } catch {
    return false;
  }
}

function candidates(url) {
  if (process.platform === 'win32') return [['rundll32.exe', ['url.dll,FileProtocolHandler', url]]];
  if (process.platform === 'darwin') return [['open', [url]]];
  if (isWsl()) {
    const system = ['/mnt/c/Windows/System32', '/mnt/c/WINDOWS/System32'].find((dir) => fs.existsSync(`${dir}/rundll32.exe`));
    return [...(system ? [[`${system}/rundll32.exe`, ['url.dll,FileProtocolHandler', url]]] : []), ['wslview', [url]], ['rundll32.exe', ['url.dll,FileProtocolHandler', url]]];
  }
  return [['xdg-open', [url]]];
}

function openUrl(url) {
  if (!/^https?:\/\//i.test(url)) return { ok: false, message: `Not a web address: ${url}` };
  for (const [command, args] of candidates(url)) {
    const result = spawnSync(command, args, { stdio: 'ignore', timeout: 15000 });
    if (!result.error && result.status === 0) return { ok: true, message: `Opened in the browser: ${url}`, url };
  }
  return { ok: false, code: 'no-browser', message: `Could not open the browser. Copy the address: ${url}`, url };
}

module.exports = { openUrl };
