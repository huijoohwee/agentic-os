export function renderPortalPage({ token, styles }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Agentic OS</title>
${styles.map(href => `<link rel="stylesheet" href="${href}">`).join('\n')}
<style>
  :root { color-scheme: light dark }
  body { margin: 0; padding: 24px; font: var(--agentic-font-size-body, .875rem)/var(--agentic-line-height-body, 1.25rem) var(--agentic-font-sans, system-ui, sans-serif); background: var(--kg-app-bg, Canvas); color: var(--kg-text-primary, CanvasText) }
  main { max-width: 760px; margin: auto }
  h1 { font-size: 1.5rem; line-height: 2rem; margin: 0 0 4px }
  p { margin: 0 0 16px; color: var(--kg-text-secondary, GrayText) }
  ul { list-style: none; margin: 0; padding: 0; background: var(--kg-panel-bg, Canvas); border: var(--agentic-control-border-width, 1px) solid var(--kg-border, ButtonBorder); border-radius: var(--agentic-panel-radius, 8px) }
  li { display: grid; grid-template-columns: 1fr auto; gap: 4px 12px; align-items: center; padding: 10px 12px }
  li + li { border-top: var(--agentic-control-border-width, 1px) solid var(--kg-border, ButtonBorder) }
  .name { font-weight: var(--agentic-heading-weight, 600) }
  .note { color: var(--kg-text-secondary, GrayText); overflow-wrap: anywhere }
  .note a { color: var(--agentic-control-selected-foreground, LinkText); margin-right: 8px }
  button { min-height: var(--agentic-control-height, 28px); min-width: 72px; padding: 0 12px; font: inherit; color: inherit; background: var(--kg-panel-bg, ButtonFace); border: var(--agentic-control-border, 1px solid ButtonBorder); border-radius: var(--agentic-control-radius, 6px); cursor: pointer }
  button:hover:enabled { background: var(--agentic-control-hover-background, ButtonFace) }
  button:disabled { cursor: default; opacity: .5 }
  button:focus-visible, a:focus-visible { outline: var(--agentic-control-focus-width, 2px) solid var(--agentic-control-focus, Highlight); outline-offset: var(--agentic-control-focus-offset, 2px) }
  pre { grid-column: 1 / -1; margin: 4px 0 0; max-height: 12rem; overflow: auto; white-space: pre-wrap; font: .75rem/1rem var(--agentic-font-mono, ui-monospace, monospace) }
  @media (pointer: coarse) { button { min-height: var(--agentic-control-height-touch, 48px) } }
</style>
</head>
<body>
<main>
  <h1>Agentic OS</h1>
  <p id="summary" role="status">Looking for local servers…</p>
  <ul id="apps"></ul>
</main>
<script>
const token = '${token}';
const apps = document.getElementById('apps');
const summary = document.getElementById('summary');
const rows = new Map();
const words = { running: 'Running', starting: 'Starting…', stopped: 'Stopped', failed: 'Failed to start', outside: 'Running, started outside this page' };
const make = (tag, className, text) => Object.assign(document.createElement(tag), { className, textContent: text ?? '' });
function row(name) {
  const item = make('li'), label = make('div'), note = make('div', 'note'), button = make('button'), log = make('pre');
  button.type = 'button';
  button.onclick = async () => {
    button.disabled = true;
    await fetch('/' + button.dataset.action + '/' + name, { method: 'POST', headers: { 'x-portal-token': token } });
    await refresh();
  };
  label.append(make('div', 'name', name), note);
  item.append(label, button, log);
  apps.append(item);
  rows.set(name, { note, button, log });
  return rows.get(name);
}
async function refresh() {
  let state;
  try { state = await (await fetch('/state')).json(); }
  catch { summary.textContent = 'The portal is not running. Start it again with npm run portal.'; return; }
  for (const app of state) {
    const { note, button, log } = rows.get(app.name) ?? row(app.name);
    const on = app.status === 'running' || app.status === 'starting';
    const key = JSON.stringify([app.status, app.urls, app.detail]);
    if (note.dataset.key !== key) {
      note.dataset.key = key;
      note.replaceChildren(...app.urls.map(url => Object.assign(make('a', '', url), { href: url, target: '_blank', rel: 'noopener' })),
        words[app.status] + (app.detail ? ': ' + app.detail : ''));
    }
    button.textContent = on ? 'Stop' : 'Start';
    button.dataset.action = on ? 'stop' : 'start';
    button.disabled = app.status === 'outside';
    button.title = app.status === 'outside' ? 'Stop it where you started it' : '';
    button.setAttribute('aria-label', button.textContent + ' ' + app.name);
    log.hidden = !(app.status === 'starting' || app.status === 'failed');
    log.textContent = log.hidden ? '' : app.log.slice(-2000);
  }
  const live = state.filter(app => app.status === 'running' || app.status === 'outside').length;
  summary.textContent = live + ' of ' + state.length + ' apps are running on this computer.';
}
(async function poll() { await refresh(); setTimeout(poll, 2000); })();
</script>
</body>
</html>
`;
}
