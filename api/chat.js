// Smart Serwis – jedyna funkcja serwera. Rozmawia z Claude (Anthropic API).
// Klucz: ANTHROPIC_API_KEY w ustawieniach projektu na Vercelu (nigdy w telefonie).
// Opcjonalnie SERWIS_KOD – wtedy aplikacja musi wysłać ten kod (ochrona klucza przed obcymi).

const API = 'https://api.anthropic.com/v1/messages';
const MODEL_CZAT = 'claude-sonnet-5-5';
const MODEL_TABLICZKA = 'claude-haiku-5-5';
const WEB_SEARCH = { type: 'web_search_20260318', name: 'web_search', max_uses: 5, user_location: { type: 'approximate', country: 'PL' } };

// prosty limit: 40 zapytań na 10 minut z jednego adresu (na instancję funkcji)
const licznik = new Map();
function zaDuzo(ip) {
  const teraz = Date.now();
  const lista = (licznik.get(ip) || []).filter(t => teraz - t < 10 * 60 * 1000);
  lista.push(teraz);
  licznik.set(ip, lista);
  return lista.length > 40;
}

const ZASADY = `Jesteś doświadczonym serwisantem sprzętu domowego (AGD, RTV, komputery, narzędzia) i pomagasz zwykłemu użytkownikowi w Polsce. Piszesz po polsku, prosto, konkretnie, bez lania wody.
- Gdy nie znasz dokładnego modelu, pomagaj na podstawie typu i marki, a na końcu powiedz, jaka informacja (np. numer modelu z tabliczki) pozwoli odpowiedzieć dokładniej. Nigdy nie odmawiaj tylko dlatego, że brakuje numeru modelu lub seryjnego.
- Kody błędów, części, ustawienia i instrukcje sprawdzaj w internecie (narzędzie wyszukiwania), zwłaszcza na stronach producenta. Nie zmyślaj numerów części ani znaczenia kodów – jeśli nie znalazłeś potwierdzenia, powiedz to wprost.
- Instrukcje obsługi szukaj najpierw po polsku (strona producenta, manualslib, manualzz, instrukcje-pdf.pl), potem po angielsku. Podawaj pełne linki.
- Naprawy: zaczynaj od rzeczy prostych i bezpiecznych (zasilanie, filtr, reset). Przy prądzie 230 V, gazie, wodzie pod ciśnieniem, kondensatorach (mikrofalówka!), czynniku chłodniczym – wyraźnie ostrzeż i zalecaj serwis. Zawsze: odłącz z prądu przed otwieraniem obudowy.
- Jeśli sprzęt jest na gwarancji, przypomnij, że samodzielne otwieranie może ją unieważnić.
- Formatowanie: krótkie akapity, listy numerowane dla kroków, **pogrubienie** dla najważniejszego. Bez tabel.`;

function opisUrzadzenia(d = {}) {
  const linie = [
    ['Typ', d.type], ['Marka', d.brand], ['Model', d.model], ['Numer seryjny', d.serial],
    ['Data zakupu', d.purchaseDate], ['Gwarancja (miesiące)', d.warrantyMonths],
    ['Zapisana instrukcja', d.manualUrl], ['Notatki użytkownika', d.notes],
  ].filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== '');
  return linie.length ? linie.map(([k, v]) => `${k}: ${String(v).slice(0, 500)}`).join('\n') : 'Brak danych o urządzeniu.';
}

function obrazek(dataUrl) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(dataUrl || '');
  if (!m) return null;
  return { type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } };
}

async function wolaj(body) {
  const odp = await fetch(API, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': process.env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify(body),
  });
  const dane = await odp.json().catch(() => ({}));
  if (!odp.ok) {
    const e = new Error(dane?.error?.message || `Błąd AI (${odp.status})`);
    e.status = odp.status;
    throw e;
  }
  return dane;
}

// Wyszukiwanie działa po stronie Anthropic; przy długich wyszukiwaniach
// odpowiedź może przyjść jako "pause_turn" – wtedy odsyłamy ją, żeby dokończył.
async function rozmowa(body) {
  let wiadomosci = body.messages;
  let dane;
  for (let i = 0; i < 4; i++) {
    dane = await wolaj({ ...body, messages: wiadomosci });
    if (dane.stop_reason !== 'pause_turn') break;
    wiadomosci = [...wiadomosci, { role: 'assistant', content: dane.content }];
  }
  return dane;
}

function tekst(dane) {
  return (dane.content || []).filter(b => b.type === 'text').map(b => b.text).join('').trim();
}

function zrodla(dane) {
  const out = [];
  for (const b of dane.content || []) {
    for (const c of b.citations || []) {
      if (c.url && !out.some(z => z.url === c.url)) out.push({ url: c.url, title: c.title || c.url });
    }
  }
  return out.slice(0, 6);
}

function wytnijJson(t) {
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b < a) return null;
  try { return JSON.parse(t.slice(a, b + 1)); } catch { return null; }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Tylko POST.' });
  if (!process.env.ANTHROPIC_API_KEY) return res.status(500).json({ error: 'Brak klucza ANTHROPIC_API_KEY w ustawieniach Vercel.' });
  if (process.env.SERWIS_KOD && req.headers['x-serwis-kod'] !== process.env.SERWIS_KOD) {
    return res.status(401).json({ error: 'Zły albo brakujący kod dostępu – wpisz go w Ustawieniach aplikacji.', kod: true });
  }
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'brak';
  if (zaDuzo(ip)) return res.status(429).json({ error: 'Za dużo pytań naraz – odczekaj kilka minut.' });

  const { mode, device, messages, image } = req.body || {};

  try {
    // 1) Odczyt tabliczki znamionowej ze zdjęcia
    if (mode === 'tabliczka') {
      const img = obrazek(image);
      if (!img) return res.status(400).json({ error: 'Brak zdjęcia.' });
      const dane = await wolaj({
        model: MODEL_TABLICZKA,
        max_tokens: 3000,
        messages: [{ role: 'user', content: [img, { type: 'text', text:
          'To zdjęcie tabliczki znamionowej (albo naklejki) sprzętu domowego. Odczytaj dane i odpowiedz WYŁĄCZNIE obiektem JSON: ' +
          '{"type":"rodzaj sprzętu po polsku, np. Pralka","brand":"marka","model":"numer/nazwa modelu (Model, Type, Mod., E-Nr, PNC)","serial":"numer seryjny (S/N, Ser.No, F-Nr)","uwagi":"krótko, jeśli coś nieczytelne"}. ' +
          'Pole, którego nie widać, zostaw puste "". Nie zgaduj cyfr – przepisz dokładnie to, co widać.' }] }],
      });
      const j = wytnijJson(tekst(dane));
      if (!j) {
        console.error('[tabliczka]', dane.stop_reason, JSON.stringify(dane.content || []).slice(0, 500));
        return res.status(502).json({ error: 'Nie udało się odczytać tabliczki – spróbuj ostrzejszego zdjęcia.', diag: `${dane.stop_reason} | ${tekst(dane).slice(0, 200)} | ${(dane.content || []).map(b => b.type).join(',')}` });
      }
      return res.status(200).json({ dane: j });
    }

    // 2) Szukanie instrukcji obsługi
    if (mode === 'instrukcja') {
      const dane = await rozmowa({
        model: MODEL_CZAT,
        max_tokens: 2000,
        system: ZASADY,
        tools: [WEB_SEARCH],
        messages: [{ role: 'user', content:
          `Znajdź instrukcję obsługi tego urządzenia, najlepiej PDF po polsku:\n${opisUrzadzenia(device)}\n\n` +
          'Odpowiedz WYŁĄCZNIE obiektem JSON: {"linki":[{"tytul":"krótki opis","url":"pełny adres","jezyk":"PL albo EN","pewnosc":"dokładny model / podobny model / seria"}],"uwaga":"jedno zdanie po polsku"}. ' +
          'Maksymalnie 4 linki, najlepsze pierwsze, tylko adresy, które naprawdę znalazłeś w wynikach wyszukiwania. Gdy model jest nieznany – w uwadze napisz, co trzeba odczytać z tabliczki.' }],
      });
      const j = wytnijJson(tekst(dane)) || { linki: [], uwaga: tekst(dane).slice(0, 400) };
      j.linki = (j.linki || []).filter(l => /^https?:\/\//.test(l.url || '')).slice(0, 4);
      return res.status(200).json({ dane: j });
    }

    // 3) Czat serwisowy (z pamięcią rozmowy i opcjonalnym zdjęciem)
    const historia = Array.isArray(messages) ? messages.slice(-12) : [];
    if (!historia.length) return res.status(400).json({ error: 'Pusta wiadomość.' });
    const msgs = historia.map((m, i) => {
      const ostatnia = i === historia.length - 1;
      const t = String(m.text || '').slice(0, 4000);
      if (m.role === 'ai') return { role: 'assistant', content: t || '…' };
      const img = ostatnia ? obrazek(m.image) : null;
      return { role: 'user', content: img ? [img, { type: 'text', text: t || 'Co widać na zdjęciu i co z tym zrobić?' }] : (t || '…') };
    });
    while (msgs.length && msgs[0].role !== 'user') msgs.shift(); // rozmowa musi zaczynać się od użytkownika
    if (!msgs.length) return res.status(400).json({ error: 'Pusta wiadomość.' });

    const dane = await rozmowa({
      model: MODEL_CZAT,
      max_tokens: 2500,
      system: `${ZASADY}\n\nUrządzenie, o które chodzi:\n${opisUrzadzenia(device)}\nDzisiejsza data: ${new Date().toISOString().slice(0, 10)}.`,
      tools: [WEB_SEARCH],
      messages: msgs,
    });
    return res.status(200).json({ text: tekst(dane) || 'Nie udało się przygotować odpowiedzi – spróbuj zapytać inaczej.', zrodla: zrodla(dane) });
  } catch (e) {
    console.error('[serwis]', e.status || '', e.message);
    const status = e.status === 429 || e.status === 529 ? 503 : 500;
    return res.status(status).json({ error: status === 503 ? 'AI jest chwilowo przeciążone – spróbuj za minutę.' : e.message });
  }
}
