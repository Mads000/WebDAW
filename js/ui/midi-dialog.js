// Fenster „MIDI-Geräte“: Geräteliste, Signalanzeige, Spieleinstellungen und Zuweisung von Reglern und Tasten.
'use strict';
(() => {
    const { el, bus, $ } = WD;
    const Midi = WD.midi;

    const MESSAGES = {
        unsupported: 'Dieser Browser unterstützt kein MIDI. Nutze Chrome oder Edge am Computer.',
        denied: 'Der Browser hat den Zugriff auf MIDI-Geräte abgelehnt. Erlaube ihn über das Symbol links in der Adressleiste und klicke auf „Erneut verbinden“.',
        wait: 'Der Browser fragt jetzt nach der Erlaubnis für MIDI-Geräte. Bitte zulassen.',
        ok: 'Kein Gerät gefunden. Schließe dein Keyboard an, es erscheint dann automatisch hier.',
    };

    function select(label, options, value, onChange) {
        const s = el('select', { 'aria-label': label }, options.map(([v, l]) => new Option(l, v, false, String(v) === String(value))));
        s.onchange = () => onChange(s.value);
        return el('div', { class: 'form-row' }, el('label', {}, label), s);
    }

    Midi.dialog = () => {
        let state = Midi.granted ? 'ok' : 'wait';
        const offs = [];
        const cleanup = () => { offs.forEach(f => f()); Midi.learn(null); };

        WD.ui.modal((box, close) => {
            const devices = el('div', { class: 'list-table', id: 'midiDevices' });
            const signal = el('div', { class: 'modal-note', id: 'midiSignal', role: 'status' });
            const map = el('div', { class: 'list-table', id: 'midiMap', style: { maxHeight: '210px' } });
            const retry = el('button', { class: 'left', onclick: () => connect() }, 'Erneut verbinden');

            const drawDevices = () => {
                const list = Midi.devices();
                devices.replaceChildren(...(list.length ? list.map(d => {
                    const cb = el('input', { type: 'checkbox', checked: d.on, 'aria-label': d.name + ' verwenden', onchange: () => Midi.setDevice(d.id, cb.checked) });
                    return el('label', { class: 'list-row' }, cb, el('div', { class: 'name' }, d.name),
                        el('div', { class: 'meta' }, d.failed ? 'belegt, anderes Musikprogramm schließen' : 'verbunden'));
                }) : [el('div', { class: 'list-empty' }, MESSAGES[state])]));
                retry.hidden = state !== 'denied';
            };
            const drawSignal = () => {
                const l = Midi.last;
                signal.textContent = l ? `Letztes Signal: ${l.text}${l.device ? ' · ' + l.device : ''}` : 'Letztes Signal: noch keines. Drücke eine Taste auf deinem Keyboard.';
            };
            const drawMap = () => map.replaceChildren(...Object.entries(Midi.TARGETS).map(([id, t]) => {
                const cur = Midi.mappingLabel(id), active = Midi.learning === id;
                return el('div', { class: 'list-row' + (active ? ' current' : ''), dataset: { target: id } },
                    el('div', { class: 'name' }, t.label),
                    el('div', { class: 'meta' }, active ? (t.press ? 'Jetzt Taste drücken …' : 'Jetzt Regler bewegen …') : cur || 'nicht zugewiesen'),
                    cur && !active ? el('button', { onclick: () => Midi.unmap(id) }, 'Entfernen') : null,
                    el('button', { onclick: () => Midi.learn(active ? null : id) }, active ? 'Abbrechen' : 'Zuweisen'));
            }));
            const connect = async () => {
                state = 'wait'; drawDevices();
                state = await Midi.connect();
                drawDevices();
            };

            offs.push(bus.on('midi:devices', drawDevices), bus.on('midi:signal', drawSignal), bus.on('midi:map', drawMap));
            drawDevices(); drawSignal(); drawMap();

            const oct = [-3, -2, -1, 0, 1, 2, 3].map(o => [o, o === 0 ? 'Normal' : `${o > 0 ? '+' : '−'}${Math.abs(o)} Oktave${Math.abs(o) > 1 ? 'n' : ''}`]);
            box.append(
                el('h2', {}, 'MIDI-Geräte'),
                el('p', {}, 'Dein Keyboard spielt immer die ausgewählte Instrument- oder Drum-Spur. Mit Aufnahme (R) werden die Noten dort aufgezeichnet.'),
                devices, signal,
                select('Tonlage', oct, Midi.cfg.octave, v => Midi.set('octave', +v)),
                select('Anschlag', [['soft', 'Leicht (schneller laut)'], ['normal', 'Normal'], ['hard', 'Schwer (mehr Kraft nötig)'], ['fixed', 'Immer gleich laut']], Midi.cfg.curve, v => Midi.set('curve', v)),
                select('Aufnahme-Raster', [[8, '1/8'], [16, '1/16'], [32, '1/32'], [0, 'Aus, genau wie gespielt']], Midi.cfg.quant, v => Midi.set('quant', +v)),
                el('h2', {}, 'Regler und Tasten zuweisen'),
                map,
                el('div', { class: 'modal-btns' }, retry,
                    el('button', { onclick: Midi.panic, 'data-tip': 'Beendet hängende Töne sofort' }, 'Alle Töne aus'),
                    el('button', { class: 'primary', onclick: () => { cleanup(); close(); } }, 'Fertig')));
            if (!Midi.granted) connect();
        }, { wide: true, onEscape: cleanup });
    };

    // Knopf in der Kopfleiste leuchtet bei jedem Signal kurz auf
    const btn = $('btnMidi');
    let timer = null;
    const tip = () => { btn.dataset.tip = Midi.connected ? 'MIDI: ' + Midi.deviceNames().join(', ') : 'MIDI-Keyboard verbinden'; };
    btn.onclick = Midi.dialog;
    bus.on('midi:devices', tip);
    bus.on('midi:signal', () => {
        btn.classList.add('on');
        clearTimeout(timer);
        timer = setTimeout(() => btn.classList.remove('on'), 120);
    });
    tip();
})();
