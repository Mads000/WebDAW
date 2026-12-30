// MIDI-Test mit nachgebildeten Geräten: Fenster, Noten, Haltepedal, Aufnahme, Zuweisungen, An- und Abstecken.
// Aufruf: node tests/midi.mjs [Ordner für Screenshots]
import { launch, makeRunner, sleep } from './lib/cdp.mjs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const url = pathToFileURL(join(root, 'index.html')).href;
const shots = process.argv[2];
const { check, summary } = makeRunner();
const { page, close } = await launch({ width: 1700 });
const E = expr => page.eval(expr);

// Ersetzt nur die Browser-Schnittstelle; alles dahinter ist der echte Code
await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
  const mk = (id, name, busy) => ({ id, name, state: 'connected', onmidimessage: null, open() { return busy ? Promise.reject(new Error('busy')) : Promise.resolve(this); } });
  const access = { inputs: new Map([['a', mk('a', 'Test Keys 49')]]), onstatechange: null };
  window.fake = { access, asked: 0, deny: false,
    send(id, ...b) { const i = access.inputs.get(id); if (i && i.onmidimessage) i.onmidimessage({ data: new Uint8Array(b) }); },
    plug(id, name, busy) { access.inputs.set(id, mk(id, name, busy)); access.onstatechange && access.onstatechange({}); },
    unplug(id) { access.inputs.delete(id); access.onstatechange && access.onstatechange({}); } };
  navigator.requestMIDIAccess = async () => { fake.asked++; if (fake.deny) throw new DOMException('x', 'NotAllowedError'); return access; };
})()` });
await page.goto(url, { settle: 700 });
await page.mouseClick(700, 12);
await E(`WD.engine.ensure().then(()=>0)`);
await E(`(()=>{
  window.stops=0; window.starts=[]; const hold=WD.instruments.hold;
  WD.instruments.hold=(t,n,v)=>{starts.push({n,v}); const s=hold(t,n,v); return ()=>{stops++; s();};};
  window.wait=ms=>new Promise(r=>setTimeout(r,ms));
  window.fresh=type=>{WD.storage.activate(WD.newProject()); WD.project.bpm=120; const t=WD.model.addTrack(type||'inst','I',type==='drum'?{kit:'Sampled Kit'}:{inst:'Sampled Grand'}); WD.view.selTrackId=t.id; WD.bus.emit('tracks'); WD.bus.emit('track:selected'); starts.length=0; stops=0; return t;};
  return 0})()`);

console.log('\n=== Fenster ===');
await E(`fake.deny=true`);
await page.click('#btnMidi'); await sleep(150);
check('Abgelehnter Zugriff wird erklärt', /abgelehnt/.test(await E(`document.getElementById('midiDevices').textContent`)));
await E(`fake.deny=false;[...document.querySelectorAll('.modal button')].find(b=>b.textContent==='Erneut verbinden').click()`); await sleep(150);
check('Gerät erscheint nach „Erneut verbinden“', /Test Keys 49/.test(await E(`document.getElementById('midiDevices').textContent`)));
await E(`(()=>{fresh();fake.send('a',0x90,60,100);fake.send('a',0x80,60,0)})()`);
check('Letztes Signal wird angezeigt', /C4, Stärke 100 · Test Keys 49/.test(await E(`document.getElementById('midiSignal').textContent`)));
await E(`fake.plug('b','Pad Box',true)`); await sleep(50);
check('Neues Gerät erscheint sofort, belegt wird gemeldet', /Pad Box.*belegt/.test(await E(`document.getElementById('midiDevices').textContent`)));

console.log('\n=== Zuweisen ===');
const click = (id, i) => E(`(()=>{const b=document.querySelectorAll('[data-target=${id}] button');b[${i ?? 'b.length-1'}].click()})()`);
await click('vol'); await E(`fake.send('a',0x90,62,90);fake.send('a',0x80,62,0)`);
check('Taste belegt keinen Regler', await E(`WD.midi.learning`) === 'vol');
await E(`fake.send('a',0xB0,21,10)`);
check('Regler ist zugewiesen', /Regler 21/.test(await E(`document.querySelector('[data-target=vol]').textContent`)));
await click('play'); await E(`fake.send('a',0x99,40,90)`);
const playing0 = await E(`WD.transport.playing`);
check('Anlernen löst die Funktion noch nicht aus', playing0 === false);
await E(`fake.send('a',0x89,40,0)`);
if (shots) await page.screenshot(join(shots, 'midi-fenster.png'));
await page.key('Escape');
check('Fenster schließt mit Escape', await E(`!document.querySelector('.modal')`));
if (shots) { await sleep(3500); await page.screenshot(join(shots, 'midi-leiste.png')); }

const cc = await E(`(async()=>{const t=fresh(); WD.history.clear(); const v0=t.vol; WD.bottom.show('mixer');
  for(const v of [30,64,127]) {fake.send('a',0xB0,21,v); await wait(30);} const vol=t.vol; await wait(800);
  const label=WD.history.undoLabel(); WD.history.undo(); const back=WD.model.selTrack().vol; const more=WD.history.canUndo(); WD.bottom.hide();
  return{v0,vol,label,back,more}})()`);
check('Regler ändert die Lautstärke', cc.vol === 1, JSON.stringify(cc));
check('Reglerbewegung ist genau ein Undo-Schritt', cc.back === cc.v0 && !cc.more, JSON.stringify(cc));
const sw = await E(`(async()=>{fresh(); fake.send('a',0xB0,21,100); WD.storage.activate(WD.newProject()); await wait(800); return WD.history.canUndo()})()`);
check('Projektwechsel während der Bewegung vermischt nichts', sw === false);
const pl = await E(`(async()=>{fresh(); fake.send('a',0x99,40,90); await wait(200); const on=WD.transport.playing; fake.send('a',0x89,40,0); fake.send('a',0x99,40,90); await wait(100); const off=!WD.transport.playing; fake.send('a',0x89,40,0); return{on,off,n:starts.length}})()`);
check('Zugewiesene Taste startet und stoppt, ohne zu klingen', pl.on && pl.off && pl.n === 0, JSON.stringify(pl));

console.log('\n=== Spielen ===');
const n1 = await E(`(()=>{const t=fresh(); fake.send('a',0x90,60,127); WD.midi.set('octave',1); fake.send('a',0x80,60,0); const s=stops; fake.send('a',0x90,60,127); fake.send('a',0x90,60,0); WD.midi.set('octave',0); return{s,all:stops,ns:starts.map(x=>x.n)}})()`);
check('Note endet auch nach Wechsel der Tonlage', n1.s === 1 && n1.all === 2, JSON.stringify(n1));
check('Tonlage verschiebt um eine Oktave', n1.ns.join() === '60,72', n1.ns.join());
const ped = await E(`(()=>{fresh(); fake.send('a',0xB0,64,127); fake.send('a',0x90,60,90); fake.send('a',0x80,60,0); const a=stops; fake.send('a',0xB0,64,0); return{a,b:stops}})()`);
check('Haltepedal hält und gibt frei', ped.a === 0 && ped.b === 1, JSON.stringify(ped));
const cur = await E(`(()=>{fresh(); for(const c of ['soft','normal','hard','fixed']){WD.midi.set('curve',c); fake.send('a',0x90,60,40); fake.send('a',0x80,60,0);} WD.midi.set('curve','normal'); return starts.map(x=>x.v)})()`);
check('Anschlagkurven', cur[0] > cur[1] && cur[1] > cur[2] && cur[3] === .8, cur.map(v => v.toFixed(2)).join());
const un = await E(`(async()=>{fresh(); fake.send('a',0x90,60,90); fake.unplug('a'); const s=stops; fake.plug('a','Test Keys 49'); await wait(20); fake.send('a',0x90,61,90); fake.send('a',0x80,61,0); return{s,n:starts.length}})()`);
check('Abstecken lässt keinen Ton hängen, Anstecken geht wieder', un.s === 1 && un.n === 2, JSON.stringify(un));
const off = await E(`(()=>{fresh(); WD.midi.setDevice('a',false); fake.send('a',0x90,60,90); const n=starts.length; WD.midi.setDevice('a',true); return n})()`);
check('Abgeschaltetes Gerät bleibt stumm', off === 0);
await E(`(()=>{WD.storage.activate(WD.newProject()); fake.send('a',0x90,60,90); fake.send('a',0x80,60,0)})()`);
check('Ohne passende Spur kommt ein Hinweis', /MIDI spielt auf/.test(await E(`document.getElementById('toasts').textContent`)));

console.log('\n=== Aufnahme ===');
const rec = q => E(`(async()=>{const t=fresh(); WD.midi.set('quant',${q}); await WD.recorder.start(); await wait(330);
  fake.send('a',0x90,60,64); await wait(290); fake.send('a',0x80,60,0); await wait(60); WD.recorder.stop(); WD.transport.stop(); WD.midi.set('quant',16);
  const n=t.regions[0]&&t.regions[0].notes[0]; return n})()`);
const grid = (v, q) => Math.abs(v * q - Math.round(v * q)) < 1e-9;
const r8 = await rec(8), r0 = await rec(0);
check('Raster 1/8 richtet den Einsatz aus', grid(r8.t, 8) && grid(r8.d, 16), JSON.stringify(r8));
check('Raster aus behält das gespielte Timing', !grid(r0.t, 32) && !grid(r0.d, 32) && r0.d > .1 && r0.d < .25, JSON.stringify(r0));

console.log('\n=== Neustart ===');
await page.goto(url, { settle: 700 });
await page.mouseClick(700, 12); await sleep(200);
check('Nach Neuladen automatisch verbunden, Zuweisung bleibt', await E(`WD.midi.connected && WD.midi.mappingLabel('vol')`) === 'Regler 21');

check('Keine JavaScript-Fehler', page.errors.length === 0, page.errors.join(' | '));
await close();
process.exit(summary().failed ? 1 : 0);
