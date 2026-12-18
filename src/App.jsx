import React, { useState, useEffect, useRef } from 'react';
import {
  Plus, Wrench, Calendar, Send, Bot, Trash2, AlertCircle, Loader2, Coffee, ShieldCheck, ShieldAlert,
  Zap, List, Edit2, ExternalLink, Camera, BookOpen, Settings, Download, Upload, X, ImagePlus, Search, ChevronLeft,
} from 'lucide-react';

const KLUCZ_SPRZET = 'smart_serwis_devices';
const KLUCZ_CZAT = 'smart_serwis_chat';
const KLUCZ_KOD = 'smart_serwis_kod';
const PUSTE = { type: '', brand: '', model: '', serial: '', purchaseDate: '', warrantyMonths: 24, manualUrl: '', notes: '' };

function wczytaj(klucz, domyslnie) {
  try { const v = localStorage.getItem(klucz); return v ? JSON.parse(v) : domyslnie; } catch { return domyslnie; }
}
const godzina = () => new Date().toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
const nazwa = d => [d.brand, d.model].filter(Boolean).join(' ') || d.type || 'Urządzenie';

// zdjęcie z aparatu → mniejszy JPEG (limit wielkości zapytania na Vercelu ~4,5 MB).
// Zdjęcia z telefonów mają nawet 50–200 Mpx; rozpakowanie całego w przeglądarce kończyło się
// „zbyt mało pamięci”, więc createImageBitmap od razu dekoduje zmniejszoną wersję.
async function zmniejsz(plik, max = 1400) {
  let zrodlo, w, h;
  try {
    zrodlo = await createImageBitmap(plik, { resizeWidth: max, resizeQuality: 'high' });
    w = zrodlo.width; h = zrodlo.height;
  } catch {
    zrodlo = await new Promise((ok, zle) => {
      const img = new Image();
      img.onload = () => ok(img);
      img.onerror = () => zle(new Error('Nie udało się otworzyć tego pliku jako zdjęcia (wybierz plik JPG lub PNG).'));
      img.src = URL.createObjectURL(plik);
    });
    w = zrodlo.naturalWidth; h = zrodlo.naturalHeight;
  }
  const s = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * s); c.height = Math.round(h * s);
  c.getContext('2d').drawImage(zrodlo, 0, 0, c.width, c.height);
  if (zrodlo.close) zrodlo.close(); else URL.revokeObjectURL(zrodlo.src);
  const wynik = c.toDataURL('image/jpeg', 0.82);
  c.width = c.height = 0;
  return wynik;
}

async function zapytajAI(body) {
  const odp = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-serwis-kod': localStorage.getItem(KLUCZ_KOD) || '' },
    body: JSON.stringify(body),
  });
  const dane = await odp.json().catch(() => ({}));
  if (!odp.ok) throw new Error(dane.error || `Błąd serwera (${odp.status})`);
  return dane;
}

function gwarancja(d) {
  if (!d.purchaseDate || !Number(d.warrantyMonths)) return null;
  const koniec = new Date(d.purchaseDate);
  koniec.setMonth(koniec.getMonth() + Number(d.warrantyMonths));
  return { minela: new Date() > koniec, data: koniec.toLocaleDateString('pl-PL') };
}

export default function App() {
  const [devices, setDevices] = useState(() => wczytaj(KLUCZ_SPRZET, []));
  const [chats, setChats] = useState(() => wczytaj(KLUCZ_CZAT, {}));
  const [widok, setWidok] = useState('lista'); // lista | formularz | czat | ustawienia
  const [wybrane, setWybrane] = useState(null);
  const [edycja, setEdycja] = useState(null);
  const [doUsuniecia, setDoUsuniecia] = useState(null);

  useEffect(() => { localStorage.setItem(KLUCZ_SPRZET, JSON.stringify(devices)); }, [devices]);
  useEffect(() => {
    try { localStorage.setItem(KLUCZ_CZAT, JSON.stringify(chats)); } catch { /* pełna pamięć – trudno */ }
  }, [chats]);

  const zapisz = (d) => {
    if (d.id) setDevices(devices.map(x => x.id === d.id ? d : x));
    else setDevices([...devices, { ...d, id: Date.now() }]);
    setEdycja(null); setWidok('lista');
  };
  const usun = (id) => {
    setDevices(devices.filter(d => d.id !== id));
    const c = { ...chats }; delete c[id]; setChats(c);
    setDoUsuniecia(null);
  };
  const aktualizujUrzadzenie = (d) => { setDevices(devices.map(x => x.id === d.id ? d : x)); setWybrane(d); };
  const otworzCzat = (d) => { setWybrane(d); setWidok('czat'); };

  return (
    <div className="h-[100dvh] bg-slate-50 flex flex-col font-sans overflow-hidden">
      <header className="bg-blue-600 text-white shadow-md px-3 py-2.5 flex items-center gap-2 shrink-0">
        <button onClick={() => { setEdycja(null); setWidok('lista'); }} className="flex items-center gap-2 min-w-0 flex-1 text-left">
          <Wrench className="w-5 h-5 shrink-0" />
          <h1 className="text-lg font-bold truncate">Smart Serwis</h1>
        </button>
        <button onClick={() => { setEdycja({ ...PUSTE }); setWidok('formularz'); }} className="p-2 rounded-lg bg-blue-500 hover:bg-blue-400" title="Dodaj urządzenie"><Plus className="w-5 h-5" /></button>
        <button onClick={() => setWidok('ustawienia')} className="p-2 rounded-lg bg-blue-500 hover:bg-blue-400" title="Ustawienia i kopia"><Settings className="w-5 h-5" /></button>
        <a href="https://buycoffee.to/magiccolor" target="_blank" rel="noopener noreferrer" className="p-2 rounded-lg bg-amber-500 hover:bg-amber-400" title="Postaw kawę"><Coffee className="w-5 h-5" /></a>
      </header>

      <main className="flex-1 w-full max-w-3xl mx-auto overflow-hidden flex flex-col">
        {widok === 'lista' && (
          <div className="p-3 sm:p-5 overflow-y-auto h-full">
            {devices.length === 0 ? (
              <div className="flex flex-col items-center justify-center text-center py-16 px-4">
                <Bot className="w-16 h-16 text-blue-600 mb-4" />
                <h2 className="text-2xl font-bold text-slate-800 mb-2">Twój domowy serwisant</h2>
                <p className="text-slate-600 mb-6">Dodaj sprzęt – wystarczy np. „Pralka AEG”. Numer modelu najłatwiej wpisać zdjęciem tabliczki znamionowej.</p>
                <button onClick={() => { setEdycja({ ...PUSTE }); setWidok('formularz'); }} className="bg-blue-600 text-white font-semibold py-3 px-6 rounded-full flex items-center gap-2"><Plus className="w-5 h-5" /> Dodaj pierwsze urządzenie</button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {devices.map(d => {
                  const g = gwarancja(d);
                  return (
                    <div key={d.id} className="relative bg-white border border-slate-200 rounded-xl p-4 flex flex-col">
                      {doUsuniecia === d.id && (
                        <div className="absolute inset-0 bg-white/95 z-10 rounded-xl flex flex-col items-center justify-center gap-3">
                          <p className="font-bold text-slate-800">Usunąć {nazwa(d)}?</p>
                          <div className="flex gap-2">
                            <button onClick={() => setDoUsuniecia(null)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg">Anuluj</button>
                            <button onClick={() => usun(d.id)} className="px-4 py-2 text-sm bg-red-600 text-white rounded-lg">Usuń</button>
                          </div>
                        </div>
                      )}
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-semibold uppercase tracking-wide text-blue-700 bg-blue-100 px-2 py-1 rounded-full">{d.type || 'Sprzęt'}</span>
                        <div className="flex">
                          <button onClick={() => { setEdycja(d); setWidok('formularz'); }} className="p-1.5 text-slate-400 hover:text-blue-600" title="Edytuj"><Edit2 className="w-4 h-4" /></button>
                          <button onClick={() => setDoUsuniecia(d.id)} className="p-1.5 text-slate-400 hover:text-red-600" title="Usuń"><Trash2 className="w-4 h-4" /></button>
                        </div>
                      </div>
                      <h3 className="text-lg font-bold text-slate-800 mt-2">{d.brand || d.type}</h3>
                      <p className="text-slate-600 text-sm">{d.model || <span className="italic text-slate-400">model nieznany</span>}</p>
                      <div className="flex flex-wrap gap-1.5 mt-3 text-xs">
                        {d.purchaseDate && <span className="flex items-center gap-1 text-slate-500"><Calendar className="w-3 h-3" /> {d.purchaseDate}</span>}
                        {g && (g.minela
                          ? <span className="flex items-center gap-1 text-red-700 bg-red-50 px-1.5 py-0.5 rounded"><ShieldAlert className="w-3 h-3" /> po gwarancji</span>
                          : <span className="flex items-center gap-1 text-green-700 bg-green-50 px-1.5 py-0.5 rounded"><ShieldCheck className="w-3 h-3" /> gwarancja do {g.data}</span>)}
                        {d.manualUrl && <a href={d.manualUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded"><BookOpen className="w-3 h-3" /> instrukcja</a>}
                      </div>
                      <button onClick={() => otworzCzat(d)} className="mt-3 w-full flex items-center justify-center gap-2 bg-blue-50 hover:bg-blue-100 text-blue-700 py-2.5 rounded-lg font-medium"><Bot className="w-4 h-4" /> Zapytaj serwisanta AI</button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {widok === 'formularz' && edycja && <Formularz start={edycja} onZapisz={zapisz} onAnuluj={() => { setEdycja(null); setWidok('lista'); }} />}

        {widok === 'czat' && wybrane && (
          <Czat
            key={wybrane.id}
            device={wybrane}
            historia={chats[wybrane.id] || []}
            ustawHistorie={(h) => setChats(c => ({ ...c, [wybrane.id]: h }))}
            onWstecz={() => setWidok('lista')}
            onZapiszInstrukcje={(url) => aktualizujUrzadzenie({ ...wybrane, manualUrl: url })}
          />
        )}

        {widok === 'ustawienia' && <Ustawienia devices={devices} chats={chats} setDevices={setDevices} setChats={setChats} onWstecz={() => setWidok('lista')} />}
      </main>
    </div>
  );
}

function Pole({ label, children, podpowiedz }) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-slate-700 mb-1">{label}</span>
      {children}
      {podpowiedz && <span className="block text-xs text-slate-500 mt-1">{podpowiedz}</span>}
    </label>
  );
}
const klasaPola = 'w-full border border-slate-300 rounded-lg px-3 py-2.5 bg-white focus:ring-2 focus:ring-blue-500 outline-none';

function Formularz({ start, onZapisz, onAnuluj }) {
  const [d, setD] = useState({ ...PUSTE, ...start });
  const [czyta, setCzyta] = useState(false);
  const [komunikat, setKomunikat] = useState('');
  const aparat = useRef(null);
  const pliki = useRef(null);
  const ustaw = (k) => (e) => setD({ ...d, [k]: e.target.value });

  const tabliczka = async (e) => {
    const plik = e.target.files?.[0];
    e.target.value = '';
    if (!plik) return;
    setCzyta(true); setKomunikat('');
    try {
      const image = await zmniejsz(plik, 1600);
      const { dane } = await zapytajAI({ mode: 'tabliczka', image });
      const nowe = { ...d };
      for (const k of ['type', 'brand', 'model', 'serial']) if (dane[k] && !String(d[k] || '').trim()) nowe[k] = String(dane[k]).trim();
      // model i numer seryjny ze zdjęcia nadpisują – po to się je robi
      if (dane.model) nowe.model = String(dane.model).trim();
      if (dane.serial) nowe.serial = String(dane.serial).trim();
      setD(nowe);
      setKomunikat(`Odczytane – sprawdź, czy wszystko się zgadza.${dane.uwagi ? ' ' + dane.uwagi : ''}`);
    } catch (err) {
      setKomunikat(err.message);
    } finally { setCzyta(false); }
  };

  const wyslij = (e) => {
    e.preventDefault();
    if (!d.type.trim() && !d.brand.trim()) { setKomunikat('Wpisz przynajmniej, co to za sprzęt (np. Pralka).'); return; }
    onZapisz(d);
  };

  return (
    <form onSubmit={wyslij} className="p-4 sm:p-6 overflow-y-auto h-full space-y-4 pb-24">
      <h2 className="text-xl font-bold text-slate-800">{d.id ? 'Edytuj urządzenie' : 'Nowe urządzenie'}</h2>

      {czyta ? (
        <div className="w-full flex items-center justify-center gap-2 border-2 border-dashed border-blue-300 bg-blue-50 text-blue-700 rounded-xl py-4 font-medium"><Loader2 className="w-5 h-5 animate-spin" /> Czytam tabliczkę…</div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => aparat.current?.click()} className="flex items-center justify-center gap-2 border-2 border-dashed border-blue-300 bg-blue-50 text-blue-700 rounded-xl py-4 font-medium"><Camera className="w-5 h-5" /> Aparat</button>
          <button type="button" onClick={() => pliki.current?.click()} className="flex items-center justify-center gap-2 border-2 border-dashed border-blue-300 bg-blue-50 text-blue-700 rounded-xl py-4 font-medium"><ImagePlus className="w-5 h-5" /> Z plików</button>
        </div>
      )}
      <input ref={aparat} type="file" accept="image/*" capture="environment" className="hidden" onChange={tabliczka} />
      <input ref={pliki} type="file" className="hidden" onChange={tabliczka} />
      <p className="text-xs text-slate-500 -mt-2">Zrób zdjęcie tabliczki znamionowej – AI wpisze dane samo. Tabliczka jest zwykle z tyłu, w drzwiach (pralka, zmywarka) albo pod spodem (laptop). Wszystkie pola poniżej są nieobowiązkowe – wystarczy typ albo marka.</p>
      {komunikat && <div className="text-sm bg-amber-50 border border-amber-200 text-amber-900 rounded-lg p-3">{komunikat}</div>}

      <Pole label="Co to za sprzęt"><input className={klasaPola} value={d.type} onChange={ustaw('type')} placeholder="np. Pralka, Telewizor, Laptop" /></Pole>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Pole label="Marka"><input className={klasaPola} value={d.brand} onChange={ustaw('brand')} placeholder="np. AEG" /></Pole>
        <Pole label="Model"><input className={klasaPola} value={d.model} onChange={ustaw('model')} placeholder="np. LTR7E373AP" /></Pole>
      </div>
      <Pole label="Numer seryjny (S/N)"><input className={klasaPola} value={d.serial} onChange={ustaw('serial')} placeholder="przyda się przy gwarancji" /></Pole>
      <div className="grid grid-cols-2 gap-4">
        <Pole label="Data zakupu"><input type="date" className={klasaPola} value={d.purchaseDate} onChange={ustaw('purchaseDate')} /></Pole>
        <Pole label="Gwarancja (mies.)"><input type="number" min="0" className={klasaPola} value={d.warrantyMonths} onChange={ustaw('warrantyMonths')} /></Pole>
      </div>
      <Pole label="Link do instrukcji" podpowiedz="Nie musisz szukać sam – w czacie jest przycisk „Znajdź instrukcję”."><input type="url" className={klasaPola} value={d.manualUrl} onChange={ustaw('manualUrl')} placeholder="https://..." /></Pole>
      <Pole label="Notatki" podpowiedz="Np. gdzie stoi, co już było naprawiane, numer serwisu. AI je przeczyta."><textarea rows={3} className={klasaPola} value={d.notes} onChange={ustaw('notes')} /></Pole>

      <div className="flex gap-3 pt-2">
        <button type="submit" className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-medium py-3 rounded-lg">Zapisz</button>
        <button type="button" onClick={onAnuluj} className="px-6 py-3 border border-slate-300 rounded-lg text-slate-700">Anuluj</button>
      </div>
    </form>
  );
}

// **pogrubienie**, linki i nowe linie – bez żadnej biblioteki
function Tekst({ text }) {
  return String(text || '').split('\n').map((linia, i) => (
    <React.Fragment key={i}>
      {i > 0 && <br />}
      {linia.split(/(\*\*[^*]+\*\*|https?:\/\/[^\s)\]]+)/g).map((cz, j) => {
        if (/^\*\*[^*]+\*\*$/.test(cz)) return <strong key={j} className="font-semibold text-slate-900">{cz.slice(2, -2)}</strong>;
        if (/^https?:\/\//.test(cz)) return <a key={j} href={cz} target="_blank" rel="noopener noreferrer" className="text-blue-700 underline break-all">{cz.replace(/^https?:\/\/(www\.)?/, '').slice(0, 45)}…</a>;
        return <React.Fragment key={j}>{cz.replace(/^#+\s/, '')}</React.Fragment>;
      })}
    </React.Fragment>
  ));
}

function Czat({ device, historia, ustawHistorie, onWstecz, onZapiszInstrukcje }) {
  const [input, setInput] = useState('');
  const [zdjecie, setZdjecie] = useState(null);
  const [pisze, setPisze] = useState(false);
  const [instrukcje, setInstrukcje] = useState(null); // {linki, uwaga} | 'szuka'
  const [pytajCzysc, setPytajCzysc] = useState(false);
  const dol = useRef(null);
  const aparat = useRef(null);
  const pliki = useRef(null);

  useEffect(() => { dol.current?.scrollIntoView({ behavior: 'smooth' }); }, [historia, pisze, instrukcje]);

  const wyslij = async (tekst) => {
    const t = (tekst ?? input).trim();
    if ((!t && !zdjecie) || pisze) return;
    const moja = { role: 'user', text: t, image: zdjecie || undefined, timestamp: godzina() };
    const nowa = [...historia, moja];
    // zdjęcia nie zapisujemy w pamięci telefonu – tylko informację, że było
    const doZapisu = (h) => h.map(m => m.image ? { ...m, image: undefined, zdjecie: true } : m);
    ustawHistorie(doZapisu(nowa));
    setInput(''); setZdjecie(null); setPisze(true);
    try {
      const { text, zrodla } = await zapytajAI({ device, messages: nowa.map(m => ({ role: m.role, text: m.text, image: m.image })) });
      ustawHistorie(doZapisu([...nowa, { role: 'ai', text, zrodla, timestamp: godzina() }]));
    } catch (e) {
      ustawHistorie(doZapisu([...nowa, { role: 'ai', text: `⚠️ ${e.message}`, blad: true, timestamp: godzina() }]));
    } finally { setPisze(false); }
  };

  const szukajInstrukcji = async () => {
    setInstrukcje('szuka');
    try { setInstrukcje((await zapytajAI({ mode: 'instrukcja', device })).dane); }
    catch (e) { setInstrukcje({ linki: [], uwaga: e.message }); }
  };

  const dodajZdjecie = async (e) => {
    const plik = e.target.files?.[0];
    e.target.value = '';
    if (!plik) return;
    try { setZdjecie(await zmniejsz(plik)); } catch (err) { alert(err.message); }
  };

  const szybkie = [
    'Pokazuje kod błędu: ',
    'Nie działa, objawy: ',
    'Jak to wyczyścić / odkamienić?',
    'Jakie części eksploatacyjne pasują?',
  ];

  return (
    <div className="flex flex-col h-full bg-white">
      <div className="border-b border-slate-200 p-2.5 flex items-center gap-2 shrink-0">
        <button onClick={onWstecz} className="p-1.5 text-slate-500"><ChevronLeft className="w-5 h-5" /></button>
        <div className="min-w-0 flex-1">
          <h3 className="font-bold text-slate-800 truncate">{nazwa(device)}</h3>
          <p className="text-xs text-slate-500 truncate">{device.type}{device.serial ? ` · S/N ${device.serial}` : ''}</p>
        </div>
        {device.manualUrl && <a href={device.manualUrl} target="_blank" rel="noopener noreferrer" className="p-2 text-blue-600" title="Instrukcja"><BookOpen className="w-5 h-5" /></a>}
        <button onClick={() => setPytajCzysc(true)} className="p-2 text-slate-400 hover:text-red-600" title="Wyczyść rozmowę"><Trash2 className="w-5 h-5" /></button>
      </div>
      {pytajCzysc && (
        <div className="bg-red-50 border-b border-red-200 p-3 flex items-center gap-2 text-sm">
          <span className="flex-1">Wyczyścić rozmowę o tym sprzęcie?</span>
          <button onClick={() => setPytajCzysc(false)} className="px-3 py-1.5 bg-white rounded-lg">Nie</button>
          <button onClick={() => { ustawHistorie([]); setPytajCzysc(false); setInstrukcje(null); }} className="px-3 py-1.5 bg-red-600 text-white rounded-lg">Tak</button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto bg-slate-50 p-3 flex flex-col gap-3">
        {historia.length === 0 && (
          <div className="bg-white border border-slate-200 rounded-2xl p-4 text-sm text-slate-700">
            Opisz problem albo wybierz coś poniżej. Możesz dołączyć zdjęcie (np. kodu błędu na wyświetlaczu).
            {!device.model && <div className="mt-2 text-amber-800 bg-amber-50 rounded-lg p-2">Nie znam dokładnego modelu – pomogę ogólnie. Dokładniej będzie po dopisaniu modelu (Edytuj → zdjęcie tabliczki).</div>}
            <button onClick={szukajInstrukcji} className="mt-3 flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg"><Search className="w-4 h-4" /> Znajdź instrukcję po polsku</button>
          </div>
        )}

        {historia.map((m, i) => (
          <div key={i} className={`flex max-w-[88%] ${m.role === 'user' ? 'ml-auto' : 'mr-auto'}`}>
            <div className={`p-3 rounded-2xl text-sm leading-relaxed break-words ${m.role === 'user' ? 'bg-blue-600 text-white rounded-tr-none' : m.blad ? 'bg-red-50 border border-red-200 text-red-800 rounded-tl-none' : 'bg-white border border-slate-200 text-slate-700 rounded-tl-none'}`}>
              {m.image && <img src={m.image} alt="" className="rounded-lg mb-2 max-h-48" />}
              {m.zdjecie && !m.image && <div className="text-xs opacity-75 mb-1">📷 zdjęcie</div>}
              {m.role === 'ai' ? <Tekst text={m.text} /> : m.text}
              {m.zrodla?.length > 0 && (
                <div className="mt-2 pt-2 border-t border-slate-100 text-xs space-y-1">
                  {m.zrodla.map((z, j) => <a key={j} href={z.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-blue-700"><ExternalLink className="w-3 h-3 shrink-0" /><span className="truncate">{z.title}</span></a>)}
                </div>
              )}
              <div className={`text-[10px] mt-1 text-right ${m.role === 'user' ? 'text-blue-200' : 'text-slate-400'}`}>{m.timestamp}</div>
            </div>
          </div>
        ))}

        {instrukcje && (
          <div className="bg-white border border-blue-200 rounded-2xl p-3 text-sm">
            {instrukcje === 'szuka' ? (
              <div className="flex items-center gap-2 text-slate-600"><Loader2 className="w-4 h-4 animate-spin" /> Szukam instrukcji w internecie (do minuty)…</div>
            ) : (
              <>
                <div className="font-semibold text-slate-800 mb-2 flex items-center gap-2"><BookOpen className="w-4 h-4" /> Znalezione instrukcje</div>
                {instrukcje.linki?.length ? instrukcje.linki.map((l, i) => (
                  <div key={i} className="border border-slate-100 rounded-lg p-2 mb-2">
                    <a href={l.url} target="_blank" rel="noopener noreferrer" className="text-blue-700 underline font-medium">{l.tytul || l.url}</a>
                    <div className="text-xs text-slate-500">{[l.jezyk, l.pewnosc].filter(Boolean).join(' · ')}</div>
                    <button onClick={() => { onZapiszInstrukcje(l.url); setInstrukcje({ ...instrukcje, zapisany: l.url }); }} className="mt-1 text-xs bg-blue-50 text-blue-700 px-2 py-1 rounded">
                      {instrukcje.zapisany === l.url ? '✓ Zapisana przy urządzeniu' : 'Zapisz przy urządzeniu'}
                    </button>
                  </div>
                )) : <div className="text-slate-600">Nic pewnego nie znalazłem.</div>}
                {instrukcje.uwaga && <div className="text-xs text-slate-500 mt-1">{instrukcje.uwaga}</div>}
              </>
            )}
          </div>
        )}

        {pisze && <div className="mr-auto bg-white border border-slate-200 rounded-2xl p-3 text-sm text-slate-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Sprawdzam… (przy szukaniu w internecie do minuty)</div>}
        <div ref={dol} />
      </div>

      <div className="p-2 border-t border-slate-200 shrink-0 bg-white">
        <div className="flex gap-2 overflow-x-auto pb-2">
          <button onClick={szukajInstrukcji} disabled={instrukcje === 'szuka'} className="whitespace-nowrap flex items-center gap-1 px-3 py-1.5 bg-blue-50 text-blue-700 text-xs rounded-full border border-blue-200"><BookOpen className="w-3 h-3" /> Znajdź instrukcję</button>
          {szybkie.map(s => (
            <button key={s} onClick={() => s.endsWith(': ') ? setInput(s) : wyslij(s)} className="whitespace-nowrap flex items-center gap-1 px-3 py-1.5 bg-slate-50 text-slate-600 text-xs rounded-full border border-slate-200"><Zap className="w-3 h-3 text-amber-500" /> {s.replace(/: $/, '')}</button>
          ))}
        </div>
        {zdjecie && (
          <div className="relative inline-block mb-2">
            <img src={zdjecie} alt="" className="h-16 rounded-lg" />
            <button onClick={() => setZdjecie(null)} className="absolute -top-2 -right-2 bg-slate-700 text-white rounded-full p-0.5"><X className="w-3 h-3" /></button>
          </div>
        )}
        <form onSubmit={(e) => { e.preventDefault(); wyslij(); }} className="flex gap-2 items-end">
          <button type="button" onClick={() => aparat.current?.click()} className="p-2.5 text-slate-500 bg-slate-100 rounded-xl" title="Zrób zdjęcie"><Camera className="w-5 h-5" /></button>
          <button type="button" onClick={() => pliki.current?.click()} className="p-2.5 text-slate-500 bg-slate-100 rounded-xl" title="Zdjęcie z plików"><ImagePlus className="w-5 h-5" /></button>
          <input ref={aparat} type="file" accept="image/*" capture="environment" className="hidden" onChange={dodajZdjecie} />
          <input ref={pliki} type="file" className="hidden" onChange={dodajZdjecie} />
          <textarea rows={1} value={input} onChange={(e) => setInput(e.target.value)} placeholder="Opisz problem…" className="flex-1 bg-slate-100 rounded-xl px-3 py-2.5 outline-none text-sm resize-none max-h-32 min-w-0" disabled={pisze} />
          <button type="submit" disabled={(!input.trim() && !zdjecie) || pisze} className="bg-blue-600 disabled:bg-slate-300 text-white p-2.5 rounded-xl"><Send className="w-5 h-5" /></button>
        </form>
      </div>
    </div>
  );
}

function Ustawienia({ devices, chats, setDevices, setChats, onWstecz }) {
  const [kod, setKod] = useState(() => localStorage.getItem(KLUCZ_KOD) || '');
  const [info, setInfo] = useState('');
  const plik = useRef(null);

  const pobierz = () => {
    const blob = new Blob([JSON.stringify({ wersja: 1, data: new Date().toISOString(), devices, chats }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `smart-serwis-kopia-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    setInfo('Kopia pobrana – zachowaj plik (np. wyślij sobie mailem).');
  };

  const wczytajKopie = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      if (!Array.isArray(j.devices)) throw new Error();
      const znane = new Set(devices.map(d => d.id));
      const nowe = j.devices.filter(d => !znane.has(d.id));
      setDevices([...devices, ...nowe]);
      setChats({ ...(j.chats || {}), ...chats });
      setInfo(`Dodano ${nowe.length} urządzeń z kopii (istniejące zostały bez zmian).`);
    } catch { setInfo('To nie jest plik kopii Smart Serwisu.'); }
  };

  return (
    <div className="p-4 sm:p-6 overflow-y-auto h-full space-y-5">
      <button onClick={onWstecz} className="flex items-center gap-1 text-slate-500 text-sm"><ChevronLeft className="w-4 h-4" /> Wróć</button>
      <h2 className="text-xl font-bold text-slate-800">Ustawienia</h2>

      <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <h3 className="font-semibold text-slate-800">Kopia zapasowa</h3>
        <p className="text-sm text-slate-600">Sprzęt jest zapisany tylko w tym telefonie. Raz na jakiś czas pobierz kopię – po zmianie telefonu wczytasz ją tutaj.</p>
        <div className="flex flex-wrap gap-2">
          <button onClick={pobierz} className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg text-sm"><Download className="w-4 h-4" /> Pobierz kopię</button>
          <button onClick={() => plik.current?.click()} className="flex items-center gap-2 border border-slate-300 px-4 py-2 rounded-lg text-sm"><Upload className="w-4 h-4" /> Wczytaj kopię</button>
          <input ref={plik} type="file" accept=".json,application/json" className="hidden" onChange={wczytajKopie} />
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <h3 className="font-semibold text-slate-800">Kod dostępu do AI</h3>
        <p className="text-sm text-slate-600">Jeśli na serwerze ustawiony jest kod, wpisz go tu raz. Dzięki temu obcy nie korzystają z Twojego konta AI.</p>
        <input className={klasaPola} value={kod} onChange={(e) => setKod(e.target.value)} placeholder="kod" />
        <button onClick={() => { localStorage.setItem(KLUCZ_KOD, kod.trim()); setInfo('Kod zapisany.'); }} className="bg-slate-800 text-white px-4 py-2 rounded-lg text-sm">Zapisz kod</button>
      </section>

      {info && <div className="flex items-center gap-2 text-sm bg-green-50 border border-green-200 text-green-800 rounded-lg p-3"><AlertCircle className="w-4 h-4 shrink-0" /> {info}</div>}
      <p className="text-xs text-slate-400 flex items-center gap-1"><List className="w-3 h-3" /> Urządzeń: {devices.length}</p>
    </div>
  );
}
