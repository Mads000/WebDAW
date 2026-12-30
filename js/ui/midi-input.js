// MIDI-Geräte über Web MIDI: Tasten spielen und nehmen auf der ausgewählten Instrument- oder Drum-Spur auf,
// Dreh- und Schieberegler steuern zugewiesene Parameter. Das Fenster dazu liegt in midi-dialog.js.
'use strict';
(() => {
    const { bus, clamp } = WD;
    const M = WD.model;
    const WANTED = 'webdaw_midi', CONFIG = 'webdaw_midi_cfg';
    const GM_DRUMS = { 35: 0, 36: 0, 37: 1, 38: 1, 40: 1, 42: 2, 44: 2, 46: 3, 39: 4, 41: 5, 43: 5, 45: 5, 47: 5, 48: 5, 50: 5, 49: 6, 51: 6, 52: 6, 55: 6, 57: 6, 54: 7, 56: 7 };
    const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'H'];
    const noteName = n => NAMES[n % 12] + (Math.floor(n / 12) - 1);

    // --- Einstellungen: gehören zum Gerät am Rechner, nicht zum Projekt ---
    const cfg = { off: [], octave: 0, curve: 'normal', quant: 16, map: {} };
    try { Object.assign(cfg, JSON.parse(localStorage.getItem(CONFIG) || '{}')); } catch { /* Standardwerte */ }
    const save = () => { try { localStorage.setItem(CONFIG, JSON.stringify(cfg)); } catch { /* nur Komfort */ } };

    const CURVES = {
        soft: v => Math.pow(v, .6), normal: v => v, hard: v => Math.pow(v, 1.6), fixed: () => .8,
    };

    // --- Zuweisbare Ziele. set: Regler 0…1, press: Taste ---
    const onTrack = fn => v => { const t = M.selTrack(); if (t) fn(t, v); };
    const stepTrack = d => () => {
        const list = WD.project.tracks;
        if (!list.length) return;
        const i = list.findIndex(t => t.id === WD.view.selTrackId);
        WD.view.selTrackId = list[clamp(i + d, 0, list.length - 1)].id;
        bus.emit('track:selected');
    };
    const TARGETS = {
        vol: { label: 'Lautstärke der Spur', set: onTrack((t, v) => { t.vol = v; }) },
        pan: { label: 'Panorama der Spur', set: onTrack((t, v) => { t.pan = Math.abs(v - .5) < .006 ? 0 : v * 2 - 1; }) },
        rev: { label: 'Hall der Spur', set: onTrack((t, v) => { t.fxRev = v; }) },
        dly: { label: 'Echo der Spur', set: onTrack((t, v) => { t.fxDly = v; }) },
        lp: { label: 'Filter der Spur', set: onTrack((t, v) => { t.fx.lp = 1 - v; }) },
        drive: { label: 'Drive der Spur', set: onTrack((t, v) => { t.fx.drive = v; }) },
        master: { label: 'Master-Lautstärke', set: v => { WD.project.master.vol = v; } },
        play: { label: 'Wiedergabe / Stopp', press: () => WD.transport.toggle() },
        rec: { label: 'Aufnahme', press: () => WD.recorder.toggle() },
        prev: { label: 'Vorige Spur', press: stepTrack(-1) },
        next: { label: 'Nächste Spur', press: stepTrack(1) },
    };

    // Eine Reglerbewegung ist genau ein Undo-Schritt; er endet kurz nach der letzten Änderung
    let gesture = null;
    function endGesture() {
        if (!gesture) return;
        clearTimeout(gesture.timer);
        const { tx } = gesture;
        gesture = null;
        tx.end();
    }
    let drawQueued = false;
    function refreshControls() {
        if (drawQueued) return;
        drawQueued = true;
        requestAnimationFrame(() => {
            drawQueued = false;
            WD.topbar.refreshMaster();   // meldet auch 'mix' an Engine und Spurköpfe
            document.querySelectorAll('#bottomBody .knob, #bottomBody input[type=range]').forEach(c => { if (c.refresh) c.refresh(); });
        });
    }
    function control(id, value) {
        const key = id + '|' + WD.view.selTrackId;
        if (gesture && gesture.key !== key) endGesture();
        if (!gesture) gesture = { key, tx: WD.history.begin(TARGETS[id].label) };
        clearTimeout(gesture.timer);
        gesture.timer = setTimeout(endGesture, 600);
        TARGETS[id].set(value);
        refreshControls();
    }

    // --- Klingende Noten. Schlüssel ist die gedrückte Taste, nicht der Ton: So findet jedes Loslassen seine Note,
    // auch wenn inzwischen Spur, Oktave oder Tonart gewechselt wurden. ---
    const held = new Map();
    const sustained = new Set(), pedals = new Set();
    const pressed = new Set();   // zugewiesene Tasten, die gerade gedrückt sind

    function release(key) {
        sustained.delete(key);
        const h = held.get(key);
        if (!h) return;
        held.delete(key);
        h.released = true;
        if (h.stop) h.stop();
        WD.recorder.noteOff('midi:' + key);
    }
    function panic() {
        [...held.keys()].forEach(release);
        sustained.clear(); pedals.clear(); pressed.clear();
    }
    function sound(h, t, n, vel) {
        const start = () => {
            h.stop = WD.instruments.hold(t, n, vel);
            // Schon losgelassen, bevor die Audio-Engine bereit war: kurz anklingen lassen statt hängen zu bleiben
            if (h.released) setTimeout(h.stop, 150);
        };
        if (WD.engine.ready && WD.engine.ctx.state === 'running') { start(); return; }
        // Ohne Klick in die Seite lässt der Browser keinen Ton zu; MIDI zählt nicht als Klick
        if (navigator.userActivation && !navigator.userActivation.hasBeenActive) {
            hint('Klicke einmal in die Seite, dann ist dein MIDI-Keyboard zu hören.');
            return;
        }
        WD.engine.ensure().then(start);
    }
    let hintAt = -Infinity;
    function hint(msg, action) {
        if (performance.now() - hintAt < 8000) return;
        hintAt = performance.now();
        WD.ui.toast(msg, { ms: 6000, action });
    }

    function noteOn(key, d1, d2) {
        const t = M.selTrack();
        if (!t || t.type === 'audio') {
            hint('MIDI spielt auf Instrument- und Drum-Spuren. Wähle eine aus oder lege eine an.',
                { label: 'Neues Instrument', fn: () => WD.tracksView.addTrack('inst') });
            return;
        }
        let n;
        if (t.type === 'drum') n = GM_DRUMS[d1] !== undefined ? GM_DRUMS[d1] : d1 % 8;
        else n = WD.musicalKeyboard.snapToKey(clamp(d1 + cfg.octave * 12, 0, 127));
        const vel = clamp((CURVES[cfg.curve] || CURVES.normal)(d2 / 127), .01, 1);
        release(key);
        const h = { released: false, stop: null };
        held.set(key, h);
        sound(h, t, n, vel);
        WD.recorder.noteOn(t, n, t.type === 'drum' ? null : 'midi:' + key, vel, cfg.quant);
    }

    // --- Geräte ---
    let access = null, known = new Map(), learning = null;
    const failed = new Set();
    const inputs = () => (access ? [...access.inputs.values()].filter(i => i.state !== 'disconnected') : []);

    function bindInputs(announce) {
        const now = new Map(inputs().map(i => [i.id, i.name || 'MIDI-Gerät']));
        const added = [...now].filter(([id]) => !known.has(id)), gone = [...known].filter(([id]) => !now.has(id));
        known = now;
        inputs().forEach(inp => {
            const on = !cfg.off.includes(inp.id);
            inp.onmidimessage = on ? e => Midi.handle(e.data, inp.id) : null;
        });
        added.forEach(([id]) => {
            const inp = access.inputs.get(id);
            if (!inp.open) return;
            inp.open().then(() => failed.delete(id), () => { failed.add(id); bus.emit('midi:devices'); });
        });
        if (gone.length) { panic(); gone.forEach(([id]) => failed.delete(id)); }
        if (announce) {
            if (added.length) WD.ui.toast(`MIDI verbunden: ${added.map(a => a[1]).join(', ')}`, { type: 'ok' });
            if (gone.length) WD.ui.toast(`MIDI getrennt: ${gone.map(a => a[1]).join(', ')}`);
        }
        if (added.length || gone.length) bus.emit('midi:devices');
    }

    function signal(text, id) {
        Midi.last = { text, device: known.get(id) || '', id };
        bus.emit('midi:signal', Midi.last);
    }

    const Midi = WD.midi = {
        TARGETS, cfg, last: null, panic,
        get connected() { return inputs().length > 0; },
        get granted() { return !!access; },
        get supported() { return !!navigator.requestMIDIAccess; },
        get learning() { return learning; },
        deviceNames: () => inputs().map(i => i.name),
        devices: () => inputs().map(i => ({ id: i.id, name: i.name || 'MIDI-Gerät', on: !cfg.off.includes(i.id), failed: failed.has(i.id) })),

        set(key, value) { cfg[key] = value; save(); },
        setDevice(id, on) {
            cfg.off = cfg.off.filter(x => x !== id);
            if (!on) { cfg.off.push(id); panic(); }
            save(); bindInputs();
        },

        // Zuweisung: Der nächste bewegte Regler (oder bei Tasten-Zielen auch die nächste Taste) wird übernommen
        learn(id) { learning = id; bus.emit('midi:map'); },
        unmap(id) {
            Object.keys(cfg.map).forEach(k => { if (cfg.map[k] === id) delete cfg.map[k]; });
            save(); bus.emit('midi:map');
        },
        mappingLabel(id) {
            const k = Object.keys(cfg.map).find(x => cfg.map[x] === id);
            if (!k) return '';
            const [kind, ch, num] = k.split(':');
            return (kind === 'cc' ? 'Regler ' + num : 'Taste ' + noteName(+num)) + (ch === '0' ? '' : ` (Kanal ${+ch + 1})`);
        },

        // MIDI-Bytes verarbeiten; auch der Testeinstieg
        handle([status, d1 = 0, d2 = 0], id = 'test') {
            if (status >= 0xF0) return;   // Uhr und Lebenszeichen
            const cmd = status & 0xF0, ch = status & 0x0F;
            const isCC = cmd === 0xB0;
            const on = cmd === 0x90 && d2 > 0, off = cmd === 0x80 || (cmd === 0x90 && d2 === 0);
            if (!isCC && !on && !off) return;
            if (isCC && d1 >= 120) { panic(); return; }   // „Alle Noten aus“

            if (on) signal(`${noteName(d1)}, Stärke ${d2}`, id);
            else if (isCC) signal(d1 === 64 ? `Haltepedal ${d2 >= 64 ? 'gedrückt' : 'losgelassen'}` : `Regler ${d1}: ${d2}`, id);

            const mapKey = `${isCC ? 'cc' : 'note'}:${ch}:${d1}`;
            if (learning && !off && !(isCC && d1 === 64) && (isCC || TARGETS[learning].press)) {
                const target = learning;
                learning = null;
                Midi.unmap(target);
                cfg.map[mapKey] = target;
                pressed.add(mapKey);   // der Anlern-Druck selbst löst noch nichts aus
                save(); bus.emit('midi:map');
                return;
            }
            const target = cfg.map[mapKey];
            if (target && TARGETS[target]) {
                if (TARGETS[target].set) { control(target, d2 / 127); return; }
                const down = on || (isCC && d2 >= 64);
                if (!down) pressed.delete(mapKey);
                else if (!pressed.has(mapKey)) { pressed.add(mapKey); TARGETS[target].press(); }
                return;
            }

            const chan = id + ':' + ch;
            if (isCC) {
                if (d1 !== 64) return;
                if (d2 >= 64) pedals.add(chan);
                else {
                    pedals.delete(chan);
                    [...sustained].filter(k => k.startsWith(chan + ':')).forEach(release);
                }
                return;
            }
            const key = chan + ':' + d1;
            if (on) noteOn(key, d1, d2);
            else if (pedals.has(chan) && held.has(key)) sustained.add(key);
            else release(key);
        },

        // Rückgabe: 'ok', 'unsupported' oder 'denied'
        async connect() {
            if (!Midi.supported) return 'unsupported';
            if (access) return 'ok';
            try { access = await navigator.requestMIDIAccess(); }
            catch { return 'denied'; }
            access.onstatechange = () => bindInputs(true);
            bindInputs();
            try { localStorage.setItem(WANTED, '1'); } catch { /* nur Komfort */ }
            bus.emit('midi:devices');
            return 'ok';
        },
    };

    // Projektwechsel beendet klingende Noten der alten Spuren. Nach Rückgängig oder Wechsel ist der gemerkte
    // Ausgangsstand einer Reglerbewegung veraltet und darf keinen Undo-Schritt mehr ergeben.
    bus.on('project', o => {
        if (gesture) { clearTimeout(gesture.timer); gesture = null; }
        if (!o || !o.soft) panic();
    });

    // Wer MIDI einmal verbunden hat, muss es beim nächsten Start nicht erneut tun
    let wanted = false;
    try { wanted = localStorage.getItem(WANTED) === '1'; } catch { /* */ }
    if (wanted && Midi.supported) (async () => {
        let state = 'prompt';
        try { state = (await navigator.permissions.query({ name: 'midi' })).state; } catch { /* Abfrage nicht möglich */ }
        if (state === 'granted') Midi.connect();
        else if (state === 'prompt') addEventListener('pointerdown', () => Midi.connect(), { once: true });
    })();
})();
