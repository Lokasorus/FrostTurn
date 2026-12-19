import { useEffect, useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { download } from './downloads';
import { operatorApi } from './client';
import { PanelDialog, SettingsForm } from './Dialogs';
import { clockText, type PlanSettings } from './domain/model';
import { parseDirectoryCsv } from './domain/plot-csv';
import { directoryInput, type AuditEntry, type DirectoryInput, type DirectoryPlot, type Pump } from './domain/workspace';

export function PumpManager({ token, selected, pumps, setPump, loadMore, close }: {
  token: string; selected: Pump; pumps: Pump[]; setPump: (pump: Pump) => void; loadMore?: () => void; close: () => void;
}) {
  const [editing, setEditing] = useState<Pump | 'new' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [archive, setArchive] = useState(false);

  async function save(settings: PlanSettings) {
    setBusy(true);
    setError('');
    try {
      const service = operatorApi(token, '');
      const result = editing && editing !== 'new' ? await service.savePump({ ...editing, settings }) : await service.addPump(settings);
      setPump(result.pump);
      setEditing(null);
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }

  async function setArchived(pump: Pump) {
    setBusy(true);
    setError('');
    try {
      const { pump: updated } = await operatorApi(token, '').savePump({ ...pump, archived: !pump.archived });
      setPump(updated);
      setEditing(null);
      setArchive(false);
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }

  return <PanelDialog title={editing === 'new' ? 'Add a pump' : editing ? 'Edit pump defaults' : 'Manage pumps'} close={() => { if (!busy) close(); }}>
    {error && <p className="error-banner" role="alert">{error}</p>}
    {!editing && <>
      <ul className="starter-plots">{pumps.map((pump) => <li key={pump.id}><span><strong>{pump.settings.pump}</strong><small>{pump.archived ? 'Archived' : `${clockText(pump.settings.start)}–${clockText(pump.settings.end)} IST`}{selected.id === pump.id ? ' · selected' : ''}</small></span><button className="button secondary" onClick={() => setEditing(pump)}>Edit {pump.settings.pump}</button></li>)}</ul>
      <div className="detail-actions"><button className="button primary" onClick={() => setEditing('new')}><Plus size={17} />Add pump</button>{loadMore && <button className="button secondary" onClick={loadMore}>More pumps</button>}</div>
    </>}
    {editing && <SettingsForm settings={editing === 'new' ? undefined : editing.settings} initialLocation={selected.settings.location} action={editing === 'new' ? 'Save pump' : 'Save pump defaults'} busy={busy} submit={(settings) => void save(settings)} />}
    {editing && editing !== 'new' && <div className="detail-actions">
      {archive && <p>Archive this pump? Its saved dates stay available.</p>}
      <button className="button text-button danger" disabled={busy} onClick={() => { if (editing.archived || archive) void setArchived(editing); else setArchive(true); }}>
        {editing.archived ? 'Restore pump' : archive ? 'Confirm archive' : 'Archive pump'}
      </button>
    </div>}
    {editing && <button className="button text-button" disabled={busy} onClick={() => { setEditing(null); setArchive(false); setError(''); }}>Back to pumps</button>}
  </PanelDialog>;
}

function DirectoryFields({ value }: { value?: DirectoryPlot }) {
  return <>
    <label>Plot label<input name="name" defaultValue={value?.name} minLength={2} maxLength={42} required /></label>
    <label>Grower name<input name="grower" defaultValue={value?.grower} maxLength={60} /></label>
    <label>Crop<input name="crop" defaultValue={value?.crop} minLength={2} maxLength={30} required /></label>
    <label>Phone (optional)<input name="phone" type="tel" defaultValue={value?.phone} pattern="[+][1-9][0-9]{7,14}" /></label>
    <div className="field-pair"><label>Preferred language<select name="language" defaultValue={value?.language ?? 'en'}><option value="en">English</option><option value="hi">हिन्दी</option></select></label>
      <label>Pump minutes<input name="minutes" type="number" min={15} max={120} step={15} defaultValue={value?.minutes ?? 30} required /></label></div>
    <label>Notes<input name="notes" defaultValue={value?.notes} maxLength={200} /></label>
  </>;
}

export function Directory({ token, select }: { token: string; select?: (plot: DirectoryPlot) => void }) {
  const [rows, setRows] = useState<DirectoryPlot[]>([]);
  const [query, setQuery] = useState('');
  const [currentQuery, setCurrentQuery] = useState('');
  const [cursor, setCursor] = useState<string | null>(null);
  const [editor, setEditor] = useState<DirectoryPlot | 'new' | null>(null);
  const [preview, setPreview] = useState<DirectoryInput[]>([]);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const current = typeof editor === 'object' ? editor ?? undefined : undefined;

  async function load(search: string, after?: string) {
    setBusy(true);
    setError('');
    try {
      const page = await operatorApi(token, '').directory(search, after);
      setRows((plots) => after ? [...plots, ...page.plots] : page.plots);
      setCursor(page.cursor);
      setCurrentQuery(search);
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }

  useEffect(() => { void load(''); }, []);

  async function save(plot: DirectoryInput, archived = false) {
    setBusy(true);
    setError('');
    try {
      const api = operatorApi(token, '');
      if (current) await api.updateDirectoryPlot(current.id, current.version, plot, archived);
      else await api.addDirectoryPlot(plot);
      setEditor(null);
      setConfirmArchive(false);
      setNotice(archived ? 'Plot archived.' : 'Plot saved.');
      await load(currentQuery);
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const checked = directoryInput.safeParse({ ...fields, minutes: Number(fields.minutes) });
    if (checked.success) void save(checked.data, current?.archived);
    else setError(checked.error.issues[0]?.message ?? 'Check the plot fields.');
  }

  async function importPlots() {
    setBusy(true);
    setError('');
    try {
      const { plots } = await operatorApi(token, '').importDirectory(preview);
      setPreview([]);
      setNotice(`${plots.length} plots imported.`);
      await load(currentQuery);
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }

  return <div className="directory">
    {error && <p className="error-banner" role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {editor ? <>
      <form className="dialog-form" onSubmit={submit}><DirectoryFields value={current} /><button className="button primary" disabled={busy}>Save plot</button></form>
      <div className="detail-actions">
        <button className="button secondary" disabled={busy} onClick={() => { setEditor(null); setConfirmArchive(false); }}>Cancel</button>
        {current && <button className="button text-button danger" disabled={busy} onClick={() => { if (confirmArchive || current.archived) void save(current, !current.archived); else setConfirmArchive(true); }}>
          {confirmArchive ? 'Confirm archive' : current.archived ? 'Restore plot' : 'Archive plot'}
        </button>}
      </div>
    </> : <>
      <form className="search-toolbar" onSubmit={(event) => { event.preventDefault(); void load(query); }}>
        <input aria-label="Plot label starts with" placeholder="Search plot labels" value={query} onChange={(event) => setQuery(event.target.value)} />
        <button className="button secondary" disabled={busy}>Search plots</button>
      </form>
      {busy && <p role="status">Loading plots…</p>}
      {!busy && !rows.length && <p>No plots found.</p>}
      <ul className="starter-plots">{rows.filter((plot) => !select || !plot.archived).map((plot) => <li key={plot.id}>
        <span><strong>{plot.name}</strong><small>{plot.crop} · {plot.minutes} min{plot.archived ? ' · Archived' : ''}</small></span>
        <button className="button secondary" aria-label={select ? `Use ${plot.name}` : `Edit ${plot.name}`} onClick={() => select ? select(plot) : setEditor(plot)}>{select ? 'Use' : 'Edit'}</button>
      </li>)}</ul>
      {cursor && <button className="button secondary" disabled={busy} onClick={() => void load(currentQuery, cursor)}>More plots</button>}
      {!select && <>
        <button className="button primary" disabled={busy} onClick={() => setEditor('new')}><Plus size={17} />Add directory plot</button>
        <div className="detail-actions"><button className="button secondary" onClick={() => download('plot-directory.csv', '\uFEFFplot,grower,crop,phone,language,minutes,notes\r\n', 'text/csv')}>Download CSV template</button>
        <label className="button secondary csv-upload"><span>Upload CSV to preview</span><input type="file" aria-label="Upload CSV to preview" accept=".csv,text/csv" disabled={busy} onChange={async (event) => {
          const input = event.currentTarget;
          const file = input.files?.[0];
          setError('');
          setPreview([]);
          if (!file) return;
          try {
            if (file.size > 16_384) throw new Error('Choose a CSV smaller than 16 KB.');
            const candidates = parseDirectoryCsv(await file.text());
            setBusy(true);
            const service = operatorApi(token, '');
            const matches = await Promise.all(candidates.map((entry) => service.directory(`${entry.name}#`)));
            const duplicates = candidates.filter((entry, index) => matches[index].plots.some((plot) => plot.name.normalize('NFKC').toLowerCase() === entry.name.normalize('NFKC').toLowerCase()));
            if (duplicates.length) throw new Error(`Already in your directory: ${duplicates.map((plot) => plot.name).join(', ')}.`);
            setPreview(candidates);
          } catch (failure) { setError((failure as Error).message); }
          finally { input.value = ''; setBusy(false); }
        }} /></label></div>
        <p className="step-label">CSV columns in order: plot, grower, crop, phone, language, minutes, notes.</p>
        {preview.length > 0 && <><ul className="starter-plots">{preview.map((plot) => <li key={plot.name}><strong>{plot.name}</strong><span>{plot.crop} · {plot.minutes} min</span></li>)}</ul><button className="button primary" disabled={busy} onClick={() => void importPlots()}>Import {preview.length} plots</button></>}
      </>}
    </>}
  </div>;
}

export function AuditLog({ token }: { token: string }) {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');

  async function load(after?: string) {
    setError('');
    setBusy(true);
    try {
      const page = await operatorApi(token, '').audit(after);
      setEntries((current) => after ? [...current, ...page.entries] : page.entries);
      setCursor(page.cursor);
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }
  useEffect(() => { void load(); }, []);

  return <>
    {error && <p className="error-banner" role="alert">{error}</p>}
    {busy && <p role="status">Loading activity…</p>}
    {!busy && !entries.length && <p>No workspace changes yet.</p>}
    <ol className="event-list">{entries.map((entry) => <li key={entry.id}><div>
      <strong>{entry.action.toLowerCase().replaceAll('_', ' ')}</strong>
      <time dateTime={entry.at}>{new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(entry.at))} IST</time>
      <small>{entry.actor}</small>
    </div></li>)}</ol>
    {cursor && <button className="button secondary" disabled={busy} onClick={() => void load(cursor)}>More activity</button>}
  </>;
}
