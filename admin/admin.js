import { Grid, keep } from './grid.js';
import { patient } from './patient.js';

const $ = (s) => document.querySelector(s), door = $('#door'), room = $('#room'), ask = $('#ask'), sql = $('#sql');
const grid = new Grid($('#grid'), $('#names'), $('#rows'));
const READY = {
  'Visits per day': 'SELECT day, sum(views) AS visits\nFROM visits\nGROUP BY day\nORDER BY day DESC',
  'Visits per country': 'SELECT country, sum(views) AS visits\nFROM visits\nGROUP BY country\nORDER BY visits DESC',
  'All visits': 'SELECT sum(views) AS visits, count(DISTINCT country) AS countries\nFROM visits',
  'What admins did': 'SELECT at, action, detail\nFROM admin_log\nORDER BY id DESC\nLIMIT 500',
  'Database changes': 'SELECT name, ran_at\nFROM schema_migrations\nORDER BY name',
};
let csrf = '';

const say = (form, text, bad) => { const p = form.querySelector('.say'); p.textContent = text; p.classList.toggle('bad', !!bad); };
const call = (body) => patient(() => fetch('/api/admin', body ? { method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': csrf }, body: JSON.stringify(body) } : {}));
function enter({ csrf: token, database }) { csrf = token; door.hidden = true; room.hidden = false; $('#nodb').hidden = database; if (database && sql.value && keep.get('ran')) run(); }
function out(text = '') { csrf = ''; room.hidden = true; door.hidden = false; say(door, text, !!text); door.user.focus(); }

door.addEventListener('submit', async (e) => {
  e.preventDefault(); const button = door.querySelector('button'); button.disabled = true; say(door, 'Checking…');
  try { const { status, data } = await call({ do: 'sign in', user: door.user.value.trim(), password: door.password.value }); if (status === 200) { door.password.value = ''; say(door, ''); enter(data); } else say(door, data.error, true); }
  catch { say(door, 'No connection. Check your internet and try again.', true); }
  button.disabled = false;
});

async function run() {
  const button = ask.querySelector('button'), text = sql.value.trim(); keep.set('sql', sql.value); button.disabled = true; say(ask, 'Running…');
  try {
    const { status, data } = await call({ do: 'query', sql: text });
    if (status === 401) return out(data.error);
    if (status !== 200) { say(ask, data.error, true); if (data.position) { sql.focus(); sql.setSelectionRange(data.position - 1, data.position - 1); } return; }
    keep.set('ran', true); grid.show(text, data.fields, data.rows);
    say(ask, `${data.rows.length.toLocaleString('en-US')} ${data.rows.length === 1 ? 'row' : 'rows'} in ${data.ms} ms${data.more ? '. There are more: only the first 5,000 are shown.' : ''}`);
  } catch { say(ask, 'No connection. Check your internet and try again.', true); }
  finally { button.disabled = false; }
}
ask.addEventListener('submit', (e) => { e.preventDefault(); run(); });
sql.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run(); } });
for (const [name, text] of Object.entries(READY)) { const b = document.createElement('button'); b.type = 'button'; b.textContent = name; b.addEventListener('click', () => { sql.value = text; run(); }); $('#ready').append(b); }
$('#leave').addEventListener('click', async () => { await call({ do: 'sign out' }).catch(() => {}); try { sessionStorage.clear(); } catch { /* fine */ } location.reload(); });

sql.value = keep.get('sql') || READY['Visits per day'];
call().then(({ status, data }) => (status === 200 ? enter(data) : out(status === 503 ? data.error : ''))).catch(() => out('No connection. Check your internet and reload.'));
