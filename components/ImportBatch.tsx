'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import readXlsxFile from 'read-excel-file/browser';
import writeXlsxFile from 'write-excel-file/browser';
import { Dialog, NetTag, TypeTag, useToast } from './ui';
import { MOIS, isoDay, norm, type Format, type ItemType, type Network } from '@/lib/constants';
import { supabase } from '@/lib/supabase/client';

type Row = { network: Network | null; type: ItemType | null; format: Format | null; caption: string; month: string; date: string; time: string; notes: string; raw: string[]; errs: string[] };

const HEAD: Record<string, string[]> = {
  network: ['reseau', 'plateforme', 'network'],
  type: ['type', 'support'],
  format: ['format', 'forme'],
  caption: ['legende', 'caption', 'texte', 'texte du post', 'contenu', 'description', 'legende du post'],
  month: ['mois', 'month'],
  date: ['date', 'date de publication', 'publication'],
  time: ['heure', 'horaire'],
  notes: ['consignes', 'notes', 'note', 'brief', 'commentaire', 'instructions'],
};
function mapNet(v: string): Network | null { v = norm(v); if (!v || /insta|ig/.test(v)) return 'instagram'; if (/tik/.test(v)) return 'tiktok'; if (/pin/.test(v)) return 'pinterest'; return null; }
function mapType(v: string, n: Network | null): ItemType | null {
  v = norm(v);
  if (n === 'tiktok') return 'video';
  if (n === 'pinterest') return 'pin';
  if (/reel|video/.test(v)) return 'reel';
  if (/stor/.test(v)) return 'story';
  if (/post|publi|feed/.test(v)) return 'post';
  return null;
}
function mapFmt(v: string): Format | null { v = norm(v); if (!v) return 'seul'; if (/carr|carou|multi|slide/.test(v)) return 'carrousel'; if (/seul|simple|unique|single|^1$/.test(v)) return 'seul'; return null; }
function cell(v: unknown) { if (v instanceof Date && !isNaN(+v)) return v.toLocaleDateString('fr-FR'); return String(v ?? '').trim(); }
function isoFromFr(s: string) { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''; }
function parseCsv(text: string): string[][] {
  const sep = (text.split('\n')[0].match(/;/g)?.length ?? 0) > (text.split('\n')[0].match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = []; let row: string[] = []; let cur = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true;
    else if (c === sep) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows;
}

export async function downloadTemplate() {
  const H = (v: string) => ({ value: v, fontWeight: 'bold' as const });
  const data = [
    [H('Réseau'), H('Type'), H('Format'), H('Légende'), H('Mois'), H('Date'), H('Heure'), H('Consignes')],
    ['Instagram', 'Post', 'Carrousel', '« Il me laisse en vu depuis 4 jours et je ne pense qu’à ça. » On reçoit ce genre de message très souvent…', 'Janvier 2027', '08/01/2027', '12:00', ''],
    ['Instagram', 'Story', 'Carrousel', '3 signes que tu as besoin d’une pause dans ta vie amoureuse.', '', '', '19:00', 'Finir sur un sondage'],
    ['Instagram', 'Reel', 'Seul', 'Elia, ta coach IA, répond à 2h du matin quand personne d’autre ne le fait.', '', '', '', 'Vidéo verticale, 15 s'],
    ['TikTok', 'Vidéo', 'Seul', 'POV : il a vu ta story mais pas ton message.', '', '', '', 'Format meme, texte à l’écran'],
    ['Pinterest', 'Épingle', 'Seul', '10 phrases pour poser ses limites sans culpabiliser', '', '', '', 'Visuel liste, titre lisible'],
  ].map((r) => r.map((c) => (typeof c === 'string' ? { value: c } : c)));
  await writeXlsxFile(data, { columns: [{ width: 11 }, { width: 10 }, { width: 11 }, { width: 80 }, { width: 14 }, { width: 12 }, { width: 8 }, { width: 30 }] }).toFile('luma-modele-batch.xlsx');
}

export function useImport() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [name, setName] = useState('');
  const toast = useToast();

  async function pick() {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.xlsx,.csv';
    inp.onchange = () => { const f = inp.files?.[0]; if (f) read(f); };
    inp.click();
  }
  async function read(f: File) {
    let data: string[][];
    try {
      if (/\.csv$/i.test(f.name)) data = parseCsv(await f.text());
      else { const sheets = await readXlsxFile(f); data = (sheets[0]?.data ?? []).map((r) => r.map(cell)); }
    } catch (e) { toast('Fichier illisible : ' + (e instanceof Error ? e.message : '')); return; }
    const head = (data[0] ?? []).map(norm);
    const col: Record<string, number> = {};
    Object.entries(HEAD).forEach(([k, alts]) => { const i = head.findIndex((h) => alts.includes(h)); if (i >= 0) col[k] = i; });
    const get = (r: string[], k: string) => (col[k] !== undefined ? String(r[col[k]] ?? '').trim() : '');
    const parsed = data.slice(1).map((r) => {
      const network = mapNet(get(r, 'network'));
      const type = mapType(get(r, 'type'), network);
      const format = network && network !== 'instagram' ? 'seul' : type === 'story' ? 'carrousel' : mapFmt(get(r, 'format'));
      const caption = get(r, 'caption');
      const errs = [!network && 'réseau', !type && 'type', !format && 'format', !caption && 'légende'].filter(Boolean) as string[];
      return { network, type, format, caption, month: get(r, 'month'), date: get(r, 'date'), time: get(r, 'time'), notes: get(r, 'notes'), raw: r, errs } as Row;
    }).filter((r) => r.caption || r.raw.some((c) => c));
    if (!parsed.length) { toast('Aucune ligne trouvée. Vérifie les colonnes Réseau, Type, Format et Légende.'); return; }
    setName(f.name.replace(/\.[^.]+$/, ''));
    setRows(parsed);
  }
  return { pick, read, dialog: rows && <ImportDialog rows={rows} defName={name} onClose={() => setRows(null)} /> };
}

function ImportDialog({ rows, defName, onClose }: { rows: Row[]; defName: string; onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const ok = rows.filter((r) => !r.errs.length);
  const months = Array.from({ length: 14 }, (_, i) => { const d = new Date(); const x = new Date(d.getFullYear(), d.getMonth() + i, 1); return `${MOIS[x.getMonth()]} ${x.getFullYear()}`; });
  const [name, setName] = useState(defName);
  const [month, setMonth] = useState(months[new Date().getDate() > 15 ? 1 : 0]);
  const [busy, setBusy] = useState(false);
  async function create() {
    setBusy(true);
    const sb = supabase();
    const id = 'b' + Date.now().toString(36);
    const { error } = await sb.from('batches').insert({ id, name: name.trim() || defName, month, source: defName, item_count: ok.length });
    if (error) { setBusy(false); toast('Création impossible : ' + error.message); return; }
    const { error: e2 } = await sb.from('items').insert(ok.map((r, k) => ({
      id: `${id}-${String(k + 1).padStart(3, '0')}`, batch_id: id, idx: k + 1, network: r.network, type: r.type, format: r.format,
      caption: r.caption, month: r.month || month, date_iso: isoFromFr(r.date) || null, time: r.time || null, notes: r.notes || null,
      animated: r.type === 'reel' || r.type === 'video',
    })));
    if (e2) { setBusy(false); toast('Création impossible : ' + e2.message); return; }
    toast('Batch créé. Lance la génération quand tu veux.');
    onClose();
    router.push(`/batchs/${id}`);
  }
  return (
    <Dialog title={<>Nouveau batch <em className="s">{rows.length} lignes</em></>} onClose={onClose}>
      <div className="form">
        <label>Nom du batch<input value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label>Mois de publication (page Figma)<select value={month} onChange={(e) => setMonth(e.target.value)}>{months.map((m) => <option key={m}>{m}</option>)}</select></label>
      </div>
      <div className="scroll"><table><thead><tr><th>#</th><th>Réseau</th><th>Type</th><th>Légende</th><th>Date</th><th>Consignes</th></tr></thead><tbody>
        {rows.map((r, k) => (
          <tr key={k}>
            <td>{k + 1}</td>
            <td className={r.network ? '' : 'bad'}>{r.network ? <NetTag n={r.network} /> : 'inconnu'}</td>
            <td className={r.type && r.format ? '' : 'bad'}>{r.type && r.format ? <TypeTag type={r.type} format={r.format} /> : 'type ou format inconnu'}</td>
            <td className={r.caption ? '' : 'bad'}>{r.caption ? (r.caption.length > 140 ? r.caption.slice(0, 140) + '…' : r.caption) : 'manquante'}</td>
            <td>{r.date || r.month}{r.time ? ` · ${r.time}` : ''}</td>
            <td>{r.notes}</td>
          </tr>
        ))}
      </tbody></table></div>
      <p className="note">{ok.length} ligne(s) valide(s){rows.length - ok.length ? ` · ${rows.length - ok.length} ignorée(s) (en rouge)` : ''}. Sans colonne Réseau, la ligne est pour Instagram. Un mois indiqué dans le fichier prime sur celui choisi ici.</p>
      <div className="acts"><button className="pri" type="button" disabled={!ok.length || busy} onClick={create}>{busy ? 'Création…' : 'Créer le batch'}</button><button type="button" onClick={onClose}>Annuler</button></div>
    </Dialog>
  );
}
export { isoDay };
