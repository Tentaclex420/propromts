
/* ---------- UTIL: výber elementu ---------- */
const el = sel => document.querySelector(sel);
const listEl = el('#list');
const placeholderEl = el('#placeholder');
const searchBarEl = el('#searchBar');
let currentMode = 'simple'; // 'simple' | 'chain'


/* ---------- DÁTA ---------- */
let items = JSON.parse(localStorage.getItem('prompts') || '[]');
let editingId = null; // id záznamu, ktorý upravujeme (alebo null pri novom)
let query = '';

// /* ---------- GENEROVANIE FARBY TAGU

function stringToColor(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
        hash = str.charCodeAt(i) + ((hash << 5) - hash);
    }
    const c = (hash & 0x00FFFFFF)
        .toString(16)
        .toUpperCase();
    return "#" + "00000".substring(0, 6 - c.length) + c;
}

// diakritika-agnostické porovnanie (užitočné pre SK/CZ)
function norm(s) {
    return (s || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/\p{Diacritic}/gu, "");
}

// vytiahni (aj nedokončené) hashtagy: "#s", "#sc", "#science"
function extractHashtags(q) {
    const re = /#([\p{L}\p{N}_-]*)/gu; // hviezdička = aj partial
    const out = [];
    let m;
    while ((m = re.exec(q)) !== null) {
        if (m[1]) out.push(norm(m[1])); // ulož normalizované
    }
    return out;
}

// karta musí obsahovať všetky požadované prefixy (AND logika)
function hasAllTagPrefixes(item, wanted) {
    const its = (item.tags || []).map(t => norm(t.trim()));
    return wanted.every(prefix => its.some(t => t.startsWith(prefix)));
}

function setMode(mode) {
    currentMode = mode;
    el('#modeSimpleBtn').classList.toggle('active', mode === 'simple');
    el('#modeSimpleBtn').setAttribute('aria-selected', mode === 'simple' ? 'true' : 'false');
    el('#modeChainBtn').classList.toggle('active', mode === 'chain');
    el('#modeChainBtn').setAttribute('aria-selected', mode === 'chain' ? 'true' : 'false');

    el('#simpleFields').style.display = mode === 'simple' ? 'block' : 'none';
    el('#chainFields').style.display = mode === 'chain' ? 'block' : 'none';

    // rozšír modal-content v chain režime
    document.querySelector('#modal .modal-content').classList.toggle('wide', mode === 'chain');
}

function createStepEl(initialText = '') {
    const wrap = document.createElement('div');
    wrap.className = 'step';

    const head = document.createElement('div');
    head.className = 'step-head';

    const label = document.createElement('div');
    label.textContent = 'Krok';

    const removeBtn = document.createElement('button');
    removeBtn.className = 'step-remove';
    removeBtn.type = 'button';
    removeBtn.textContent = 'Odstrániť';
    removeBtn.addEventListener('click', () => {
        wrap.remove();
        renumberSteps();
    });

    head.appendChild(label);
    head.appendChild(removeBtn);

    const ta = document.createElement('textarea');
    ta.placeholder = 'Text kroku…';
    ta.value = initialText;

    wrap.appendChild(head);
    wrap.appendChild(ta);
    return wrap;
}

function renumberSteps() {
    const steps = el('#chainSteps').querySelectorAll('.step');
    steps.forEach((s, i) => {
        const head = s.querySelector('.step-head div');
        if (head) head.textContent = `Krok ${i + 1}`;
    });
}

function getChainSteps() {
    return Array.from(el('#chainSteps').querySelectorAll('textarea'))
        .map(t => t.value.trim())
        .filter(Boolean);
}

function loadChainSteps(steps) {
    const cont = el('#chainSteps');
    cont.innerHTML = '';
    (steps && steps.length ? steps : ['']).forEach(txt => {
        cont.appendChild(createStepEl(txt));
    });
    renumberSteps();
}

function checklistItemTemplate(item, idx) {
    const checked = item?.done ? 'checked' : '';
    const doneCls = item?.done ? ' done' : '';
    const text = escapeHtml(item?.text || '');
    return `
    <div class="check-item${doneCls}" data-index="${idx}">
      <input type="checkbox" class="check-toggle" ${checked} />
      <input type="text" class="check-text" value="${text}" />
      <div class="check-actions">
        <button class="icon-btn-mini check-delete" title="Odstrániť">
          <svg class="icon-mini" viewBox="0 0 24 24"><path d="M15.5 4l-1-1h-5l-1 1H5v2h14V4zM6 7v14h12V7H6zm3 3h2v8H9v-8zm4 0h2v8h-2v-8z"/></svg>
        </button>
      </div>
    </div>`;
}

function loadChecklist(itemsArr) {
    const cont = el('#checklist');
    cont.innerHTML = (Array.isArray(itemsArr) ? itemsArr : [])
        .map((it, i) => checklistItemTemplate(it, i)).join('');
}

function getChecklist() {
    return Array.from(el('#checklist').querySelectorAll('.check-item')).map(row => ({
        text: row.querySelector('.check-text').value.trim(),
        done: row.querySelector('.check-toggle').checked
    })).filter(it => it.text.length > 0);
}

// pridanie položky STARE 
// document.addEventListener('click', (e) => {
//     if (e.target && e.target.id === 'addChecklistBtn') {
//         const cont = el('#checklist');
//         const next = checklistItemTemplate({ text: '', done: false }, cont.children.length);
//         cont.insertAdjacentHTML('beforeend', next);
//     }
// });

// toggle done + delete + enter pridá ďalšiu
document.addEventListener('click', (e) => {
    const row = e.target.closest('.check-item');
    if (!row) return;
    if (e.target.closest('.check-delete')) {
        row.remove();
    }
    if (e.target.classList.contains('check-toggle')) {
        row.classList.toggle('done', e.target.checked);
    }
});

document.addEventListener('keydown', (e) => {
    if (
        e.target &&
        e.target.classList &&
        e.target.classList.contains('check-text') &&
        e.key === 'Enter' &&
        e.target.id !== 'checkComposerInput' // 👈 aby sa nespustilo pre composer
    ) {
        e.preventDefault();
        el('#addChecklistBtn').click();
        const rows = el('#checklist').querySelectorAll('.check-item .check-text');
        rows[rows.length - 1].focus();
    }
});

function closeModalEdit() {
    el('#modal').style.display = 'none';
    editingId = null;
}

function addChecklistItem() {
    const cont = el('#checklist');
    const html = checklistItemTemplate({ text: '', done: false }, cont.children.length);
    cont.insertAdjacentHTML('beforeend', html); // pridá na spodok
    // po pridaní fokus na prvý input hore
    const first = cont.querySelector('.check-text');
    if (first) first.focus();
}

function appendChecklistItem(text, done = false) {
    const cont = el('#checklist');
    const html = checklistItemTemplate({ text, done }, cont.children.length);
    cont.insertAdjacentHTML('beforeend', html);
}

function addFromComposer() {
    const inp = el('#checkComposerInput');
    const val = (inp.value || '').trim();
    if (!val) { inp.focus(); return; }
    appendChecklistItem(val, false);
    inp.value = '';
    inp.focus(); // nechaj focus hore
}

/* ---------- RENDER ZOZNAMU ---------- */
function render() {
    listEl.innerHTML = '';

    const visible = items.filter(it => {
        if (!query) return true;

        const tagsWanted = extractHashtags(query);
        if (tagsWanted.length > 0) {
            // hashtag mód: prefixové vyhľadávanie (#s -> science, scraping…)
            return hasAllTagPrefixes(it, tagsWanted);
        }

        // bežné fulltext hľadanie (bez #)
        if (query.length < 1) return true; // hľadaj až od 2 znakov
        const hay = norm([it.title || '', it.body || '', (it.tags || []).join(', ')].join(' '));
        return hay.includes(norm(query));
    });

    placeholderEl.style.display = items.length === 0 ? 'block' : 'none';

    if (visible.length === 0 && items.length > 0) {
        const empty = document.createElement('div');
        empty.style.gridColumn = '1 / -1';
        empty.style.color = 'var(--text-dim)';
        empty.textContent = 'Nenašli sa žiadne položky pre dané vyhľadávanie.';
        listEl.appendChild(empty);
        return;
    }

    visible.forEach(it => {
        const card = document.createElement('div');
        card.className = 'card';
        const isChain = it.type === 'chain';
        let bodyHtml = '';

        if (isChain) {
            const cl = Array.isArray(it.checklist) ? it.checklist : [];
            const done = cl.filter(x => x.done).length;
            const total = cl.length;
            const preview = cl.slice(0, 4).map(x =>
                `<li class="${x.done ? 'done' : ''}">${escapeHtml(x.text || '')}</li>`
            ).join('') || `<li style="opacity:.7;">— prázdny chain —</li>`;

            bodyHtml = `
      <div class="chain-meta">
        <span class="badge badge-chain">Prompt Chain</span>
        <span>${done}/${total} hotovo</span>
      </div>
      <ul class="chain-preview">${preview}</ul>
    `;
        } else {
            bodyHtml = `<p>${escapeHtml(it.body || '')}</p>`;
        }

        card.className = 'card' + (isChain ? ' chain' : '');
        card.innerHTML = `
    <h3>${escapeHtml(it.title || 'Bez názvu')}</h3>
    ${bodyHtml}
    <div class="card-tags">
        ${(it.tags || []).map(tag => {
            const color = stringToColor(tag);
            return `<span class="tag">
                        <span class="tag-dot" style="background:${color}"></span>
                        ${escapeHtml(tag)}
                    </span>`;
        }).join('')}
    </div>
    <div class="card-footer">
        <button class="icon-btn" data-id="${it.id}" data-action="view" title="Zobraziť">
            <svg class="icon" viewBox="0 0 24 24"><path d="M12 5c-7.633 0-11 7-11 7s3.367 7 11 7 11-7 11-7-3.367-7-11-7zm0 12c-2.761 0-5-2.239-5-5
            s2.239-5 5-5 5 2.239 5 5-2.239 5-5 5zm0-8a3 3 0 100 6 3 3 0 000-6z"/></svg>
        </button>
        <button class="icon-btn" data-id="${it.id}" data-action="edit" title="Upraviť">
            <svg class="icon" viewBox="0 0 24 24"><path d="M3 17.25V21h3.75l11.06-11.06-3.75-3.75L3 17.25zM20.71
            7.04a1.003 1.003 0 000-1.42l-2.34-2.34a1.003 1.003 0
            00-1.42 0l-1.83 1.83 3.75 3.75 1.84-1.82z"/></svg>
        </button>
        <button class="icon-btn icon-btn-danger delete-btn" data-id="${it.id}" title="Vymazať">
            <svg class="icon" viewBox="0 0 24 24"><path d="M6 7h12v14H6z" opacity=".3"/><path d="M15.5
            4l-1-1h-5l-1 1H5v2h14V4zM6 7v14h12V7H6z"/></svg>
        </button>
    </div>
`;

        listEl.appendChild(card);

        // 📌 Nové – klik na celú kartu otvorí view
        card.addEventListener('click', e => {
            // Zabránime spusteniu ak klik bol na tlačidlo v pätičke
            if (e.target.closest('.icon-btn')) return;
            openModalView(it.id);
        });

        // Handlery na tlačidlá karty
        card.querySelector('[data-action="view"]').addEventListener('click', e => {
            const id = Number(e.currentTarget.getAttribute('data-id'));
            openModalView(id);
        });
        card.querySelector('[data-action="edit"]').addEventListener('click', e => {
            const id = Number(e.currentTarget.getAttribute('data-id'));
            openModalEdit(id);
        });
        card.querySelector('.delete-btn').addEventListener('click', e => {
            const id = Number(e.currentTarget.getAttribute('data-id'));
            deleteItem(id);
        });
    });
}

/* ---------- ULOŽENIE / MAZANIE ---------- */
// function saveItem() {
//     const title = el('#title').value.trim();
//     const tags = el('#tags').value.split(',').map(t => t.trim()).filter(Boolean);
//     const body = el('#body').value.trim();

//     if (editingId) {
//         const i = items.findIndex(x => x.id === editingId);
//         if (i !== -1) items[i] = { ...items[i], title, tags, body };
//         editingId = null;
//     } else {
//         items.unshift({ id: Date.now(), title, tags, body });
//     }

//     localStorage.setItem('prompts', JSON.stringify(items));
//     closeModalEdit();
//     render();
// }

function saveItem() {
    const title = el('#title').value.trim();
    const tags = el('#tags').value.split(',').map(t => t.trim()).filter(Boolean);

    let payload = { title, tags, type: currentMode };

    if (currentMode === 'simple') {
        payload.body = el('#body').value.trim();
        payload.checklist = undefined;
    } else {
        payload.body = undefined;
        payload.checklist = getChecklist(); // [{text, done}]
    }

    if (editingId) {
        const i = items.findIndex(x => x.id === editingId);
        if (i !== -1) items[i] = { ...items[i], ...payload };
        editingId = null;
    } else {
        items.unshift({ id: Date.now(), ...payload });
    }

    localStorage.setItem('prompts', JSON.stringify(items));
    closeModalEdit();
    render();
}

function deleteItem(id) {
    if (!confirm('Naozaj chceš vymazať tento prompt?')) return;
    items = items.filter(x => x.id !== id);
    localStorage.setItem('prompts', JSON.stringify(items));
    render();
}

/* ---------- MODAL #1: EDIT (nový / úprava) ---------- */
function openModalEdit(id) {
    const it = typeof id === 'number' ? items.find(x => x.id === id) : null;
    editingId = it ? it.id : null;

    el('#modal').style.display = 'flex';
    el('#title').value = it?.title || '';
    el('#tags').value = (it?.tags || []).join(', ');

    const mode = it?.type || 'simple';
    setMode(mode);

    if (mode === 'simple') {
        el('#body').value = it?.body || '';
        loadChecklist([]); // clear
    } else {
        el('#body').value = '';
        loadChecklist(it?.checklist || it?.steps || []); // kompatibilita s pôvodným "steps"
    }

    setTimeout(() => el('#title').focus(), 0);
}

/* ---------- MODAL #2: VIEW (iba zobrazenie) ---------- */
// function openModalView(id) {
//     const it = items.find(x => x.id === id);
//     if (!it) return;

//     // spoločné
//     el('#modal2').style.display = 'flex';
//     el('#viewTitle').textContent = it.title || 'Bez názvu';
//     el('#viewTags').textContent = (it.tags || []).join(', ');

//     // prepínače sekcií
//     const simpleBox = el('#viewSimple');
//     const chainBox = el('#viewChain');

//     if (it.type === 'chain') {
//         // zobrazi chain
//         simpleBox.style.display = 'none';
//         chainBox.style.display = 'block';

//         const cl = Array.isArray(it.checklist) ? it.checklist : [];
//         const done = cl.filter(x => x.done).length;
//         const total = cl.length;

//         el('#viewChainMeta').textContent = `${done}/${total} hotovo`;

//         el('#viewChecklist').innerHTML = cl.length
//             ? cl.map(x => `<li class="${x.done ? 'done' : ''}">${escapeHtml(x.text || '')}</li>`).join('')
//             : `<li style="opacity:.7;">— prázdny chain —</li>`;
//     } else {
//         // zobrazi simple
//         chainBox.style.display = 'none';
//         simpleBox.style.display = 'block';
//         el('#viewBody').textContent = it.body || '';
//     }
// }

function updateViewProgress(it) {
    const cl = Array.isArray(it.checklist) ? it.checklist : [];
    const done = cl.filter(x => x.done).length;
    const total = cl.length;
    const pct = total ? Math.round((done / total) * 100) : 0;

    el('#viewChainMeta').textContent = `${done}/${total} hotovo`;
    const fill = el('#viewProgressFill');
    const lab = el('#viewProgressLabel');
    if (fill) fill.style.width = `${pct}%`;
    if (lab) lab.textContent = `${pct}%`;
}

function openModalView(id) {
    const it = items.find(x => x.id === id);
    if (!it) return;

    // otvor modal + meta
    el('#modal2').style.display = 'flex';
    el('#viewTitle').textContent = (it.title || '').trim() || 'Bez názvu';
    el('#viewTags').textContent = (it.tags || []).join(', ');

    const simpleBox = el('#viewSimple');
    const chainBox = el('#viewChain');

    // prevent „zvyškov“ z predošlého view
    const bodyEl = el('#viewBody');
    const listEl = el('#viewChecklist');
    if (bodyEl) bodyEl.textContent = '';
    if (listEl) listEl.innerHTML = '';

    // chain vs simple
    if ((it.type || 'simple') === 'chain') {
        simpleBox.style.display = 'none';
        chainBox.style.display = 'block';

        let cl = Array.isArray(it.checklist) ? it.checklist : [];
        cl = cl.map(s => typeof s === 'string' ? ({ text: s, done: false }) : s)
            .filter(x => (x.text || '').trim().length);

        listEl.innerHTML = cl.length ? cl.map((x, i) => `
    <li class="view-check-li ${x.done ? 'done' : ''}">
      <label class="view-check-row">
        <input type="checkbox" class="view-check-toggle" data-id="${it.id}" data-index="${i}" ${x.done ? 'checked' : ''}/>
        <span class="view-check-text">${escapeHtml(x.text || '')}</span>
      </label>
    </li>
  `).join('') : `<li style="opacity:.7;">— prázdny chain —</li>`;

        // uložíme normalizovaný checklist do dočasnej premeny zobrazovaného itemu
        it.checklist = cl;
        updateViewProgress(it);
    } else {
        chainBox.style.display = 'none';
        simpleBox.style.display = 'block';
        bodyEl.textContent = it.body || '';
    }
}


function closeModalView() {
    el('#modal2').style.display = 'none';
}

/* ---------- OCHRANA PRED HTML INJECTION ---------- */
function escapeHtml(str) {
    return String(str)
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
}

/* ---------- EVENTY ---------- */
// Tlačidlá v modal #1 (edit)
el('#cancelBtn').addEventListener('click', closeModalEdit);
el('#saveBtn').addEventListener('click', saveItem);
// Tlačidlo v modal #2 (view)
el('#closeViewBtn').addEventListener('click', closeModalView);

el('#closeViewBtn').addEventListener('click', closeModalView);

// ✅ Toggle checkboxov vo VIEW (modal #2)
el('#modal2').addEventListener('change', (e) => {
    const cb = e.target.closest('.view-check-toggle');
    if (!cb) return;

    const id = Number(cb.dataset.id);
    const idx = Number(cb.dataset.index);
    const it = items.find(x => x.id === id);
    if (!it || !Array.isArray(it.checklist) || isNaN(idx)) return;

    it.checklist[idx].done = cb.checked;
    localStorage.setItem('prompts', JSON.stringify(items));

    cb.closest('.view-check-li')?.classList.toggle('done', cb.checked);

    updateViewProgress(it);
    render(); // nech sa zaktualizuje karta v pozadí
});

// Enter v composer inpute
el('#checkComposerInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
        e.preventDefault();
        addFromComposer();
    }
});

// Klik na tlačidlo +
el('#checkComposerAdd').addEventListener('click', (e) => {
    e.preventDefault();
    addFromComposer();
});

// Tlačidlo „+ Pridať položku“ robí to isté (alebo len fokusuje composer)
document.addEventListener('click', (e) => {
    if (e.target && e.target.id === 'addChecklistBtn') {
        e.preventDefault();
        addFromComposer();
    }
});

// Klávesové skratky: ESC zavrie otvorené modaly, Alt+N → nový
window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        if (el('#modal').style.display === 'flex') closeModalEdit();
        if (el('#modal2').style.display === 'flex') closeModalView();
    }
    if (e.altKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        openModalEdit(null); // nový záznam
    }
});

// A event na klik prepínača (niekde pri „EVENTY“):
document.addEventListener('click', (e) => {
    const b = e.target.closest('.mode-btn');
    if (!b) return;
    setMode(b.dataset.mode);
});

// Vyhľadávanie
searchBarEl.addEventListener('input', (e) => {
    query = e.target.value || '';
    render();
});

// Štart
render();