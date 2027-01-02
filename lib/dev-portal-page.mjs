// The portal's only page. Rows, status chips, buttons and icons come from the design system; this file adds layout.
export function renderPortalPage({ token, styles, design }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Agentic OS</title>
${styles.map(href => `<link rel="stylesheet" href="${href}">`).join('\n')}
<script>
const scheme = matchMedia('(prefers-color-scheme: dark)');
const theme = () => { document.documentElement.dataset.theme = scheme.matches ? 'dark' : 'light'; };
scheme.addEventListener('change', theme); theme();
</script>
<style>
  :root { color-scheme: light }
  :root[data-theme='dark'] { color-scheme: dark }
  body { margin: 0; padding: 48px 16px; background: var(--kg-app-bg, Canvas); color: var(--kg-text-primary, CanvasText) }
  main { display: grid; gap: 16px; max-inline-size: 40rem; margin-inline: auto }
  h1, p { margin: 0 }
  header p, footer p, .note { color: var(--kg-text-secondary, GrayText) }
  header, footer { text-align: center }
  ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px }
  li .note a { color: var(--agentic-control-selected-foreground, LinkText); margin-inline-end: 8px }
  .end { display: flex; flex-wrap: wrap; justify-content: flex-end; align-items: center; gap: 8px }
  @media (max-width: 30rem) { li .end { grid-column: 1 / -1 } }
  li pre { grid-column: 1 / -1; margin: 0; max-block-size: 12rem; overflow: auto; white-space: pre-wrap; font-size: var(--kg-text-xs, .75rem) }
</style>
</head>
<body data-agentic-typography>
<main data-agentic-heading-scale="interface">
  <header>
    <h1>Agentic OS</h1>
    <p id="summary" role="status">Looking for local servers…</p>
  </header>
  <ul id="apps" class="agentic-collection" data-layout="list"></ul>
  <footer><p>Start and stop each app's local server. Servers started elsewhere are shown, not stopped.</p></footer>
</main>
<script type="module">
const token = '${token}';
const shared = ${design ? `await Promise.all([import('/design/action.js'), import('/design/toolbar-icons.js')])` : 'null'};
const apps = document.getElementById('apps');
const summary = document.getElementById('summary');
const rows = new Map();
const make = (tag, className, text) => Object.assign(document.createElement(tag), { className, textContent: text ?? '' });
const icon = name => shared ? shared[1].createDesignIcon(name) : make('span');
// One state per row: what the chip says, and the one action that fits it.
const states = {
  running: { word: 'Running', intent: 'success', action: 'stop', label: 'Stop', icon: 'Square' },
  starting: { word: 'Starting', intent: 'info', action: 'stop', label: 'Stop', icon: 'Square' },
  stopped: { word: 'Stopped', intent: 'neutral', action: 'start', label: 'Start', icon: 'Play' },
  failed: { word: 'Failed', intent: 'danger', action: 'start', label: 'Restart', icon: 'RotateCcw' },
  outside: { word: 'Running elsewhere', intent: 'success' },
};
function button(state, name) {
  const node = shared ? shared[0].createActionButton({ label: state.label, icon: state.icon })
    : make('button', 'agentic-action', state.label);
  node.type = 'button';
  node.setAttribute('aria-label', state.label + ' ' + name);
  node.onclick = async () => {
    node.disabled = true;
    await fetch('/' + state.action + '/' + name, { method: 'POST', headers: { 'x-portal-token': token } });
    await refresh();
  };
  return node;
}
function row(name) {
  const item = make('li', 'agentic-collection-item'), leading = make('span', 'agentic-collection-leading');
  const label = make('div'), note = make('div', 'note'), end = make('div', 'end'), log = make('pre');
  item.dataset.layout = 'list';
  leading.append(icon('Server'));
  label.append(make('div', 'agentic-collection-title', name), note);
  item.append(leading, label, end, log);
  apps.append(item);
  rows.set(name, { note, end, log });
  return rows.get(name);
}
async function refresh() {
  let list;
  try { list = await (await fetch('/state')).json(); }
  catch { summary.textContent = 'The portal is not running. Start it again with npm run portal.'; return; }
  for (const app of list) {
    const { note, end, log } = rows.get(app.name) ?? row(app.name);
    const state = states[app.status];
    const key = JSON.stringify([app.status, app.urls, app.detail]);
    if (end.dataset.key !== key) {
      end.dataset.key = key;
      note.replaceChildren(...app.urls.map(url => Object.assign(make('a', '', url), { href: url, target: '_blank', rel: 'noopener' })),
        app.detail ?? '');
      note.hidden = !note.hasChildNodes() || (!app.urls.length && !app.detail);
      const chip = make('span', 'agentic-status', state.word);
      chip.dataset.intent = state.intent;
      end.replaceChildren(chip, ...(state.action ? [button(state, app.name)] : []));
    }
    log.hidden = !(app.status === 'starting' || app.status === 'failed');
    log.textContent = log.hidden ? '' : app.log.slice(-2000);
  }
  const live = list.filter(app => app.status === 'running' || app.status === 'outside').length;
  summary.textContent = live + ' of ' + list.length + ' apps are running on this computer.';
}
(async function poll() { await refresh(); setTimeout(poll, 2000); })();
</script>
</body>
</html>
`;
}
