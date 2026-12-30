// Rahmen des klassischen Motivs: Titelleisten, Fensterknöpfe und Statusleiste.
// Die Elemente sind immer da, sichtbar macht sie nur css/retro.css.
'use strict';
(() => {
    const { $, bus } = WD;
    const GLYPH = {
        help: 'M2.500 3.300a2.500 2.200 0 1 1 3.600 2c-.8.4-1.100.8-1.100 1.500M5 8.200v1.300',
        min: 'M1.500 8.500h6',
        max: 'M1 1.500h8v7.500H1zM1 2.700h8',
        close: 'M1.500 1.500l7 7M8.500 1.500l-7 7',
    };
    const glyph = name => {
        const NS = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path');
        svg.setAttribute('viewBox', '0 0 10 10'); svg.setAttribute('aria-hidden', 'true');
        path.setAttribute('d', GLYPH[name]);
        svg.append(path);
        return svg;
    };
    document.querySelectorAll('[data-glyph]').forEach(b => b.append(glyph(b.dataset.glyph)));

    // Zeigt nur noch die Spuren; ein zweiter Klick stellt Bibliothek und unteren Bereich wieder her
    let hidden = null;
    function togglePanels() {
        const v = WD.view;
        if (v.libraryOpen || v.bottom) {
            hidden = { library: v.libraryOpen, bottom: v.bottom };
            if (v.libraryOpen) WD.libraryPanel.toggle();
            if (v.bottom) WD.bottom.hide();
        } else {
            const back = hidden || { library: true, bottom: null };
            if (back.library) WD.libraryPanel.toggle();
            if (back.bottom) WD.bottom.show(back.bottom);
        }
    }
    function toggleFullscreen() {
        const p = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
        p.catch(() => WD.ui.toast('Vollbild ist in diesem Browser nicht möglich.'));
    }
    $('winHelp').onclick = () => WD.projectDialogs.firstStepsDialog();
    $('winMin').onclick = togglePanels;
    $('winMax').onclick = toggleFullscreen;
    $('winName').onclick = () => WD.storage.rename();
    $('libClose').onclick = () => WD.libraryPanel.toggle();
    $('bottomClose').onclick = () => WD.bottom.hide();

    // Projektname und Speicherstand kommen aus der Kopfleiste, damit es nur eine Quelle gibt
    const mirror = (from, fn) => {
        fn();
        new MutationObserver(fn).observe($(from), { childList: true, characterData: true, subtree: true, attributes: true });
    };
    mirror('projectName', () => { $('winName').textContent = $('projectName').textContent + ' - WebDAW'; });
    mirror('saveState', () => {
        const s = $('saveState'), out = $('stSave');
        out.textContent = s.textContent || 'Noch nicht gespeichert';
        out.classList.toggle('err', s.classList.contains('err'));
    });

    // Statusleiste: links die Erklärung zum Element unter der Maus, sonst der Zustand
    let tipFor = null;
    function refreshHint() {
        const rec = WD.recorder.state();
        $('stHint').textContent = tipFor && tipFor.isConnected ? tipFor.dataset.tip
            : rec === 'rec' ? 'Aufnahme läuft' : rec === 'count' ? 'Einzähler' : WD.transport.playing ? 'Wiedergabe' : 'Bereit';
    }
    document.addEventListener('pointerover', e => {
        const t = e.target.closest ? e.target.closest('[data-tip]') : null;
        if (t !== tipFor) { tipFor = t; refreshHint(); }
    });
    function refreshTracks() {
        const n = WD.project.tracks.length, t = WD.model.selTrack();
        $('stCount').textContent = n + (n === 1 ? ' Spur' : ' Spuren');
        $('stTrack').textContent = t ? 'Ausgewählt: ' + t.name : 'Keine Spur ausgewählt';
    }
    ['transport', 'rec:state'].forEach(ev => bus.on(ev, refreshHint));
    ['tracks', 'project', 'track:selected'].forEach(ev => bus.on(ev, refreshTracks));

    WD.retro = { glyph };
})();
