const $=id=>document.getElementById(id), clone=x=>JSON.parse(JSON.stringify(x)), key='fm-live-beta5-sync-dtu8jigp-inventory';let state={rows:clone(SEED),history:[],undo:null,undoStack:[]}, recoveryLocked=false;
try{let raw=localStorage.getItem(key);if(raw!==null){try{state=Security.live(JSON.parse(raw))}catch(e){recoveryLocked=true;$('notice').textContent='Saved inventory failed validation. Original data retained. Download recovery or restore a valid backup.';let b=document.createElement('button');b.textContent='Download original saved data';b.onclick=()=>download('filament-invalid-recovery.json',raw,'application/json');$('notice').after(b)}}}catch(e){recoveryLocked=true;$('notice').textContent='Storage unavailable. Changes blocked until a valid backup is restored.'}
const names={u:'Unopened',p:'In use',s:'Storage'};const norm=x=>x.trim().toLowerCase();function save(reason = "local-change") {
    if (recoveryLocked) return false;

    try {
        if (syncLifecycle) {
            syncLifecycle.advanceInventory(reason);
        }

        Security.live(state);
        localStorage.setItem(key, JSON.stringify(state));
        render();
        window.dispatchEvent(new Event("fm-local-save"));

        return true;
    } catch (e) {
        if (syncLifecycle) {
            try {
                syncLifecycle.advanceInventory("save-failure");
            } catch (_) {
                // An unavailable tracker cannot authorize sync.
            }
        }

        $("notice").textContent =
            "Saving failed. Previous saved inventory retained.";

        return false;
    }
}const stable=x=>Array.isArray(x)?x.map(stable):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x;
const same=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));

// BEGIN SHARED SYNCHRONIZATION LIFECYCLE
const syncLifecycle = (() => {
    try {
        return globalThis.FMFilamentOperationLifecycle.create({
            validateState: Security.live,
            validateCloud: Security.cloud,
            same
        });
    } catch (_) {
        // Local inventory remains available.
        // Cloud synchronization must fail closed.
        return null;
    }
})();
// END SHARED SYNCHRONIZATION LIFECYCLE

function rowDiff(before,after){let a=new Map(before.map(r=>[r.id,r])),b=new Map(after.map(r=>[r.id,r]));return [...new Set([...a.keys(),...b.keys()])].filter(id=>!same(a.get(id),b.get(id))).map(id=>({id,before:a.get(id)||null,after:b.has(id)?clone(b.get(id)):null}));}
function change(msg,fn){if(recoveryLocked){alert('Restore a valid backup before changing inventory.');return false}let previous=clone(state);try{fn();let changes=rowDiff(previous.rows,state.rows);if(!changes.length)return;let date=new Date().toISOString();state.undoStack.push({changes,msg,date});if(state.undoStack.length>30)state.undoStack.shift();state.history.unshift({msg,date});if(!save())throw Error();$('notice').textContent=msg;return true}catch(e){state=previous;render();alert('Change rejected. Previous inventory retained.');return false}}
function undoChange(){if(recoveryLocked)return;let previous=clone(state),entry=state.undoStack.at(-1);if(!entry)return;try{Security.undoEntry(entry);let rows=new Map(state.rows.map(r=>[r.id,r]));if(entry.changes.some(c=>!same(rows.get(c.id)||null,c.after)))throw Error();for(let c of entry.changes){if(c.before)rows.set(c.id,clone(c.before));else rows.delete(c.id)}state.rows=[...rows.values()];state.undoStack.pop();state.history.unshift({msg:'Undid: '+entry.msg,date:new Date().toISOString()});if(!save("undo"))throw Error();$('notice').textContent='Last change undone'}catch(e){state=previous;render();alert('Cannot safely undo. Previous inventory retained.')}}
const sortKey=key+'-sort';
const sortModes=['default','p','u','s','color','total'];
const defaultOrder=(a,b)=>a.brand.localeCompare(b.brand, 'en', {sensitivity:'base'}) || a.material.localeCompare(b.material, 'en', {sensitivity:'base'}) || a.color.localeCompare(b.color, 'en', {sensitivity:'base'});
function sortedInventory(rows,mode){return [...rows].sort((a,b)=>{let d=0;if(['p','u','s'].includes(mode))d=Number(b[mode]>0)-Number(a[mode]>0);else if(mode==='color')d=a.color.localeCompare(b.color,'en',{sensitivity:'base'});else if(mode==='total')d=(b.u+b.p+b.s)-(a.u+a.p+a.s);return d||defaultOrder(a,b)})}
try{let pref=localStorage.getItem(sortKey);if(sortModes.includes(pref))$('sort').value=pref}catch(e){}
$('sort').onchange=()=>{try{localStorage.setItem(sortKey,$('sort').value)}catch(e){}render()};
function el(tag,text){let e=document.createElement(tag);e.textContent=text;return e}function render(){let totals=['u','p','s'].map(k=>state.rows.reduce((a,r)=>a+r[k],0));$('stats').replaceChildren(...[...totals,totals.reduce((a,b)=>a+b,0)].map((n,i)=>{let d=el('div','');d.append(el('small',['Unopened','In use','Storage','Total'][i]),el('strong',n));return d}));$('list').replaceChildren();let last='';for(let r of sortedInventory(state.rows,$('sort').value)){if(![r.brand,r.material,r.color,r.code].join(' ').toLowerCase().includes(norm($('search').value))||($('filter').value!=='all'&&!r[$('filter').value]))continue;let group=r.brand+' · '+r.material;if($('sort').value==='default'&&group!==last){$('list').append(el('h2',group));last=group}let a=el('article','');let heading=el('h3','');heading.append(swatch(r),document.createTextNode(r.color));a.append(heading);if($('sort').value!=='default')a.append(el('p',group));a.append(el('p',r.code?'Code '+r.code:'Code not recorded'));let c=el('div','');c.className='counts';for(let k of 'ups')c.append(el('span',names[k]+': '+r[k]));a.append(c);let actions=el('div','');actions.className='actions';for(let [from,to,label] of [['u','p','Open → printer'],['s','p','Storage → printer'],['p','s','Return to storage'],['p',null,'Used up'],['s',null,'Discard stored']]){let b=el('button',label);b.disabled=!r[from];b.onclick=()=>{if(!to&&!confirm(label+' — '+r.color+'?'))return;change(r.color+': '+label,()=>{r[from]--;if(to)r[to]++})};actions.append(b)}let edit=el('button','Edit');edit.onclick=()=>editRow(r);actions.append(edit);a.append(actions);$('list').append(a)}if(!$('list').children.length)$('list').append(el('p','No matching inventory entries. Try changing your search or status filter.'));$('undo').disabled=recoveryLocked||!Array.isArray(state.undoStack.at(-1)?.changes);$('history').replaceChildren(...state.history.slice(0,200).map(h=>el('p',new Date(h.date).toLocaleString()+' — '+h.msg)))}$('search').oninput=render;$('filter').onchange=render;$('undo').onclick=undoChange;$('add').onclick=()=>{resetOCRSession();$('form').reset();$('scanmatch').replaceChildren();$('delta').textContent='';$('preview').hidden=true;$('scanstatus').textContent='Take a clear picture of the printed label, or enter details manually.';$('modal').showModal()};$('cancel').onclick=()=>{resetOCRSession();$('modal').close()};$('form').onsubmit = e => {
    e.preventDefault();
    resetOCRSession();

    const r = readAddFilamentFields();
    const q = Number($('qty').value);

    if (
        !r.brand || !r.material || !r.color ||
        !Number.isSafeInteger(q) || q < 1
    ) {
        return;
    }

    const match = resolveInventoryMatch(r);

    if (!match || match.status === 'conflict') {
        updatePreview();
        alert(inventoryMatchWarning(match));
        return;
    }

    const old = match.status === 'existing'
        ? state.rows.find(x => x.id === match.rowId)
        : null;

    if (match.status === 'existing' && !old) {
        alert('Inventory changed. Review the entry again.');
        return;
    }

    if (
        q > 999999 ||
        (old && old.u + q > 999999)
    ) {
        alert('Quantity exceeds the supported inventory limit.');
        return;
    }

    const product = match.product;
    const displayColor = old ? old.color : product.color;

    change('Added ' + q + ' unopened ' + displayColor, () => {
        if (old) {
            old.u += q;

            if (!old.code) {
                old.code = r.code;
            }
        } else {
            state.rows.push({
                ...product,
                id: crypto.randomUUID(),
                u: q,
                p: 0,
                s: 0
            });
        }
    });

    $('modal').close();
};
const ocrFields = Object.freeze([
    'brand', 'material', 'color', 'code'
]);

const ocrInitialStatus =
    'Take a clear picture of the printed label, ' +
    'or enter details manually.';

function clearOCRPhoto() {
    const preview = $('preview');
    const src = preview.getAttribute('src');

    if (src && src.startsWith('blob:')) {
        URL.revokeObjectURL(src);
    }

    preview.removeAttribute('src');
    preview.hidden = true;
    $('photo').value = '';
}

function showOCRSuggestion(product) {
    const panel = $('ocrsuggestion');

    $('ocrsuggestiontext').textContent = product
        ? [
            product.brand,
            product.material,
            product.color,
            product.code
        ].filter(Boolean).join(' · ')
        : '';

    panel.hidden = !product;

    $('ocraccept').disabled = !product;
    $('ocrdismiss').disabled = !product;
}

function populateOCRFields(product) {
    for (const key of ocrFields) {
        $(key).value = product[key];
    }

    updatePreview();
}

const ocrSession = globalThis.FMOCRAppSession.create({
    isOpen: () => $('modal').open,

    readFields: () => Object.fromEntries(
        ocrFields.map(key => [key, $(key).value])
    ),

    getCatalog: () => FILAMENT_LIBRARY,

    getInventory: () => state.rows,

    onStatus: message => {
        $('scanstatus').textContent = message;
    },

    onPopulate: populateOCRFields,

    onSuggestion: showOCRSuggestion
});

function resetOCRSession() {
    ocrSession.invalidate();
    clearOCRPhoto();
}

$('ocraccept').onclick = () => {
    ocrSession.acceptSuggestion();
};

$('ocrdismiss').onclick = () => {
    ocrSession.dismissSuggestion();
};

for (const key of ocrFields) {
    for (const eventName of ['input', 'change']) {
        $(key).addEventListener(
            eventName,
            () => {
                if ($('modal').open) {
                    ocrSession.manualEdit();
                }
            },
            true
        );
    }
}

$('modal').addEventListener('cancel', () => {
    resetOCRSession();
});

$('modal').addEventListener('close', () => {
    if (!$('modal').open) {
        resetOCRSession();
    }
});

$('photo').onchange = async () => {
    const file = $('photo').files[0];

    resetOCRSession();

    if (!file || !$('modal').open) {
        return;
    }

    const allowedTypes = [
        'image/jpeg', 'image/png'
    ];

    if (
        file.size < 1 ||
        file.size > 20 * 1024 * 1024 ||
        (file.type && !allowedTypes.includes(file.type))
    ) {
        $('scanstatus').textContent =
            'Choose a JPEG or PNG photograph ' +
            'under 20 MB, or enter details manually.';

        return;
    }

    await ocrSession.recognize(file);
};

function download(name,data,type){let a=document.createElement('a'),url=URL.createObjectURL(new Blob([data],{type}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}$('backup').onclick=()=>download('filament-test-backup.json',JSON.stringify(state,null,2),'application/json');$('csv').onclick=()=>{let quote=Security.csv;let rows=[['Brand','Material','Color','Filament code','Unopened','In use','Storage','Total'],...state.rows.map(r=>[r.brand,r.material,r.color,r.code,r.u,r.p,r.s,r.u+r.p+r.s])];download('filament-test-inventory.csv','\ufeff'+rows.map(r=>r.map(quote).join(',')).join('\r\n'),'text/csv')};$('restore').onclick=()=>$('restorefile').click();$('encryptedbackup').onclick=async()=>{let p=await backupPassword(true);if(p===null)return;try{let v=await Security.encrypt(clone(state),p);download('filament-test-encrypted.json',JSON.stringify(v),'application/json')}catch(e){alert('Encrypted backup failed: '+e.message)}};
$('restorefile').onchange=async()=>{let f=$('restorefile').files[0];$('restorefile').value='';if(!f)return;try{if(f.size>Security.MAX)throw Error();let raw=JSON.parse(await f.text()),v;if(raw?.format==='fm-encrypted-v1'){let p=await backupPassword(false);if(p===null)return;v=await Security.decrypt(raw,p)}else v=Security.validate(raw);if(confirm('Replace current inventory and history with backup? Undo history will be cleared.')){let previous=state,locked=recoveryLocked;state=v;recoveryLocked=false;if(!save("backup-restore")){state=previous;recoveryLocked=locked;render();throw Error()}$('notice').textContent='Backup restored. Undo history cleared.'}}catch(e){alert('Backup rejected: invalid file, incorrect password, or damaged data. Inventory unchanged.')}};$('form').addEventListener('input',e=>{if(e.target.id==='code')lookupManualCode();updatePreview()});render();if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js',{scope:'./'}).catch(()=>{});
function readAddFilamentFields() {
    return Object.fromEntries(
        ['brand', 'material', 'color', 'code'].map(
            key => [key, $(key).value.trim()]
        )
    );
}

function resolveInventoryMatch(product, excludedId = null) {
    try {
        return globalThis.FMFilamentInventoryMatching.resolve(
            state.rows,
            product,
            excludedId
        );
    } catch (error) {
        return null;
    }
}

function inventoryMatchWarning(match) {
    if (!match) {
        return 'Inventory matching unavailable. Reload and try again.';
    }

    if (match.reason === 'registered-code-required') {
        return 'Bambu Lab PETG Basic Flesh and Dark Beige ' +
            'require filament code 30403. Verify the printed ' +
            'label and correct the code before continuing.';
    }

    if (match.reason === 'multiple-inventory-matches') {
        return 'Multiple equivalent inventory entries exist. ' +
            'Review the existing entries before adding filament.';
    }

    return 'Filament identity or code conflicts with an existing entry. ' +
        'Review the existing entry and printed label.';
}

function updatePreview() {
    const r = readAddFilamentFields();

    if (!r.brand || !r.material || !r.color) {
        $('scanmatch').replaceChildren();
        $('delta').textContent = '';
        return;
    }

    const match = resolveInventoryMatch(r);

    if (!match || match.status === 'conflict') {
        $('scanmatch').replaceChildren();
        $('delta').textContent = inventoryMatchWarning(match);
        return;
    }

    const old = match.status === 'existing'
        ? state.rows.find(x => x.id === match.rowId)
        : null;

    if (match.status === 'existing' && !old) {
        $('scanmatch').replaceChildren();
        $('delta').textContent =
            'Inventory changed. Review the entry again.';
        return;
    }

    const product = old || match.product;
    const q = Number($('qty').value);

    $('scanmatch').replaceChildren(
        swatch(product),
        document.createTextNode(product.color)
    );

    if (
        !Number.isSafeInteger(q) ||
        q < 1 ||
        q > 999999 ||
        (old && old.u + q > 999999)
    ) {
        $('delta').textContent = 'Enter a valid quantity.';
        return;
    }

    $('delta').textContent =
        'Unopened: ' + (old?.u || 0) +
        ' → ' + ((old?.u || 0) + q);
}
let editing=null;function editRow(r){editing=r;for(let k of ['brand','material','color','code','u','p','s'])$('e'+k).value=r[k];$('eswatch').value=colors(r).join(',');$('picker').value='#'+colors(r)[0];$('editmodal').showModal()}
$('editcancel').onclick=()=>$('editmodal').close();$('editform').onsubmit=e=>{e.preventDefault();let r={};for(let k of ['brand','material','color','code'])r[k]=$('e'+k).value.trim();for(let k of ['u','p','s'])r[k]=Number($('e'+k).value);r.swatch=$('eswatch').value.trim().replace(/#/g,'');if(!r.brand||!r.material||!r.color||!['u','p','s'].every(k=>Number.isSafeInteger(r[k])&&r[k]>=0)||!/^([a-f0-9]{6})(,[a-f0-9]{6}){0,2}$/i.test(r.swatch)){alert('Check quantities and swatch (six-digit hex colors, separated by commas).');return}if(!editing || !state.rows.includes(editing)){
    alert('Inventory changed. Reopen the entry before editing.');
    return;
}
const match = resolveInventoryMatch(r, editing.id);
if(!match || match.status !== 'new'){
    alert(
        match && match.status === 'existing'
            ? 'An equivalent filament already exists.'
            : inventoryMatchWarning(match)
    );
    return;
}change('Edited '+editing.color,()=>Object.assign(editing,r));$('editmodal').close()};

function lookupManualCode(){const code=$('code').value.trim();if(!/^\d{5}$/.test(code)||norm($('brand').value)!=='bambu lab')return;const matches=FILAMENT_LIBRARY.filter(r=>r.code===code&&!r.material.includes('2.85'));if(matches.length!==1){$('scanstatus').textContent='No unique manufacturer match. Verify or enter details manually.';return;}const hit=matches[0];for(const k of ['material','color'])$(k).value=hit[k];$('scanstatus').textContent='Manufacturer code matched. Verify all fields before adding.';}

$("picker").oninput=()=>$("eswatch").value=$("picker").value.slice(1);

function backupPassword(create){return new Promise(resolve=>{let d=$('passwordmodal'),f=$('passwordform');f.reset();$('confirmwrap').hidden=!create;$('backupconfirm').required=create;$('backuppassword').minLength=create?12:1;let value=null;f.onsubmit=e=>{e.preventDefault();let p=$('backuppassword').value;if(create&&(p.length<12||p!==$('backupconfirm').value)){alert('Use at least 12 characters and matching passwords.');return}value=p;d.close()};$('passwordcancel').onclick=()=>d.close();d.onclose=()=>{f.reset();resolve(value)};d.showModal()})}
