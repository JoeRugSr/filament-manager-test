// Stage B7: conflict presentation and device-local recovery guidance. Stage B6: foreground automatic sync using the guarded B4 transaction path.
(()=>{
const status=$('cloudstatus'), signin=$('testsignin'), signout=$('testsignout'), sync=$('testsync');
let auth,db,user,busy=false,base=null,baseUid=null;
const metaKey=key+"-cloud-b3:";

// BEGIN PROTECTED BASELINE ACCESS
const syncValidation = Object.freeze({
    validateState: Security.live,
    validateCloud: Security.cloud,
    same
});

function inspectBase(uid) {
    return globalThis.FMFilamentBaselineInspection.read(
        localStorage,
        metaKey,
        uid,
        syncValidation
    );
}

function readBase(uid) {
    const inspected = inspectBase(uid);

    return inspected.status === "valid"
        ? clone(inspected.baseline)
        : null;
}

function requireStoredBaseline(uid, expected) {
    const inspected = inspectBase(uid);

    if (
        inspected.status !== "valid" &&
        inspected.status !== "absent"
    ) {
        throw Error(
            "Saved synchronization baseline requires recovery"
        );
    }

    if (!same(inspected.baseline, expected)) {
        throw Error(
            "Saved synchronization baseline changed; " +
            "reload or export recovery data"
        );
    }

    return inspected.baseline;
}

function recoveryBaseline(uid) {
    const raw = localStorage.getItem(metaKey + uid);

    let baseline = null;
    let baselineStatus = "unavailable";

    try {
        const inspected =
            globalThis.FMFilamentBaselineInspection.inspect(
                raw,
                syncValidation
            );

        baseline = inspected.baseline;
        baselineStatus = inspected.status;
    } catch (_) {}

    return {
        baseline,
        baselineRaw: raw,
        baselineStatus
    };
}

function verifyBaselineRevision(previous, candidate) {
    if (previous === null) return;

    if (candidate.rev < previous.rev) {
        throw Error("Cloud revision rollback detected");
    }

    if (
        candidate.rev === previous.rev &&
        !same(candidate, previous)
    ) {
        throw Error("Same-revision cloud mismatch");
    }
}

function verifySavedInventory(expected, allowMissing = false) {
    const raw = localStorage.getItem(key);

    if (raw === null && allowMissing) {
        return false;
    }

    if (typeof raw !== "string") {
        throw Error("Persisted inventory missing");
    }

    const saved = Security.live(JSON.parse(raw));

    if (!same(saved, expected)) {
        throw Error(
            "Saved inventory differs from active inventory; " +
            "reload or export recovery data"
        );
    }

    return true;
}
// END PROTECTED BASELINE ACCESS

function describe(){if(user&&!syncSessionReady())return show('Synchronization safeguards unavailable · manual check required');if(user&&localStorage.getItem(metaKey+user.uid+"-conflict"))return show("Conflict saved · tap Resolve conflict");if(!user)return show("Ready for Google sign-in");if(!navigator.onLine)return show("Offline · local inventory retained");show(base?(same(state,base.state)?"Saved baseline · check cloud · revision "+base.rev:"Pending local changes · revision "+base.rev):"Signed in · Cloud not yet checked")}
let timer=null, paused=false, queued=false, autoRunning=false, retryCount=0;
function transient(e){return ['unavailable','deadline-exceeded','aborted','network-request-failed','auth/network-request-failed','firestore/unavailable','firestore/deadline-exceeded','firestore/aborted'].includes(e.code)||!navigator.onLine||['Cloud changed during verification; retry','Local inventory changed during request; retry','Dialog open; check cloud after closing'].includes(e.message)}
function schedule(delay=1200){clearTimeout(timer);timer=null;if(paused||!user||!base||!navigator.onLine||document.hidden||recoveryLocked||!syncSessionReady())return;timer=setTimeout(()=>{timer=null;if(busy){queued=true;return}runSync(true)},delay)}
window.addEventListener("fm-local-save",()=>{if(!busy){describe();schedule()}else if(!autoRunning)queued=true});

// BEGIN AUTHENTICATION LIFECYCLE WIRING
function syncSessionReady() {
    if (!syncLifecycle || !user || !auth) {
        return false;
    }

    try {
        const session =
            syncLifecycle.status().authentication;

        return (
            session.initialized &&
            !session.disabled &&
            session.activeUid === user.uid &&
            auth.currentUser?.uid === user.uid
        );
    } catch (_) {
        return false;
    }
}

function lifecycleInput() {
    return {
        currentUid: user?.uid ?? null,
        authUid: auth?.currentUser?.uid ?? null,
        currentLocal: state,
        recoveryLocked
    };
}

function assertSyncCurrent(operation) {
    if (!syncSessionReady()) {
        throw Error(
            "Authentication session unavailable"
        );
    }

    return syncLifecycle.assertCurrent(
        operation,
        lifecycleInput()
    );
}

function invalidateCloudSession() {
    try {
        syncLifecycle?.invalidateAuth();
    } catch (_) {
        // An unavailable tracker cannot authorize sync.
    }

    paused = true;

    clearTimeout(timer);
    timer = null;
}

function observeCloudAuth(account) {
    const uid = account?.uid ?? null;

    user = account;

    try {
        if (!syncLifecycle) {
            throw Error(
                "Synchronization safeguards unavailable"
            );
        }

        syncLifecycle.observeAuth(uid);

        if (uid !== baseUid) {
            base = uid ? readBase(uid) : null;
            baseUid = uid;
        }

        paused = false;

        if (!busy) describe();

        controls();
        schedule();

    } catch (_) {
        invalidateCloudSession();

        base = null;
        baseUid = null;

        show(
            "Synchronization safeguards unavailable" +
            " · manual check required"
        );

        controls();
    }
}

function cloudAuthenticationUnavailable() {
    invalidateCloudSession();

    user = null;
    base = null;
    baseUid = null;

    show("Authentication unavailable");
    controls();
}
// END AUTHENTICATION LIFECYCLE WIRING

const action=$('cloudaction');
function updateAction(){const t=status.textContent;const conflict=/^TEST MODE · Conflict/.test(t);const needsCheck=conflict||/manual check required|Cloud not yet checked|check cloud|Different inventory|baseline storage failed/i.test(t);action.hidden=!needsCheck;action.textContent=conflict?'Resolve conflict':'Check / sync';action.disabled=sync.disabled;}
const show=t=>{status.textContent='TEST MODE · '+t;updateAction()};

function controls(){$("exportrecovery").disabled=busy||!user;signin.hidden=!!user;signout.hidden=!user;signin.disabled=busy;signout.disabled=busy;sync.disabled=busy||!user||!db||!navigator.onLine||recoveryLocked||!syncSessionReady();updateAction();}
async function boot(){if(auth||busy)return;busy=true;controls();try{const firebase=await FMFirebaseLoader.load();const app=firebase.apps.find(a=>a.name==='fm-test-auth')||firebase.initializeApp({apiKey:'AIzaSyApnf2150qDI3Pp0q2IPWONPprq9g2Wd90',authDomain:'filament-manager-test.firebaseapp.com',projectId:'filament-manager-test',appId:'1:304445102169:web:942151bbc9c906623e7948'},'fm-test-auth');db=app.firestore();auth=app.auth();auth.onAuthStateChanged(observeCloudAuth,cloudAuthenticationUnavailable);}catch(e){show('SDK unavailable: '+(e.code||e.message))}finally{busy=false;controls();if(user){describe();schedule()}}}
signin.onclick=async()=>{if(!auth){await boot();return}busy=true;controls();try{invalidateCloudSession();await auth.signInWithPopup(new firebase.auth.GoogleAuthProvider())}catch(e){show('Sign-in failed: '+(e.code||e.message))}finally{busy=false;controls();if(user)describe()}};
signout.onclick=async()=>{busy=true;controls();try{invalidateCloudSession();await auth.signOut()}catch(e){show('Sign-out failed')}finally{busy=false;controls();if(!user)describe()}};
function preserve(uid,local,remote){const k=metaKey+uid+"-conflict";const data={base,local,remote};const old=localStorage.getItem(k);if(old&&!same(JSON.parse(old),data)){const archive=k+"-"+crypto.randomUUID();localStorage.setItem(archive,old);if(localStorage.getItem(archive)!==old)throw Error("Recovery archive failed")}localStorage.setItem(k,JSON.stringify(data));if(!same(JSON.parse(localStorage.getItem(k)),data))throw Error("Recovery save failed");return data}
function choose(data){return new Promise(resolve=>{
 const d=$("conflictmodal"),box=$("differences"),choices=Object.create(null),apply=$("keepmerge");
 box.replaceChildren();
 const conflicts=Merge.plan(data.base?.state||{rows:[]},data.local,data.remote.state).filter(x=>x.conflict);
 if(!conflicts.length)box.append(el("p","Combined inventory failed validation (for example, duplicate filament identities). Choose a complete version or decide later."));
 const fields=[["brand","Brand"],["material","Material"],["color","Color"],["code","Code"],["swatch","Custom swatch"]];
 for(const [i,x] of conflicts.entries()){
  const group=el("fieldset","");group.className="conflict-group";
  const r=x.l||x.c;const legend=el("legend","");legend.append(swatch(r),document.createTextNode(r.color));group.append(legend);
  group.append(el("p",[r.brand,r.material,r.code||"Code not recorded"].join(" · ")));
  for(const [v,row] of [["local",x.l],["cloud",x.c]]){
   const card=el("label","");card.className="conflict-choice";
   const head=el("span","");head.className="conflict-choice-head";
   const radio=document.createElement("input");radio.type="radio";radio.name="conflict-choice-"+i;radio.value=v;
   head.append(radio,el("strong",v==="local"?"Local version — this device":"Cloud version"));card.append(head);
   if(row){const counts=el("span","");counts.className="conflict-counts";
    for(const [k,name] of [["u","Unopened"],["p","In use"],["s","Storage"]]){const cell=el("span","");cell.append(el("small",name),el("strong",String(row[k])));counts.append(cell)}card.append(counts);
    for(const [k,name] of fields){if(x.l?.[k]!==x.c?.[k]){const detail=el("span",name+": "+(row[k]||"Not recorded"));detail.className="conflict-detail";card.append(detail)}}
   }else card.append(el("span","Deleted in this version"));
   radio.onchange=()=>{choices[x.id]=v;for(const c of group.querySelectorAll(".conflict-choice"))c.classList.toggle("selected",c.querySelector("input").checked);apply.disabled=Object.keys(choices).length!==conflicts.length||!conflicts.length};
   group.append(card);
  }box.append(group);
 }
 const finish=v=>{d.close();resolve(v)};
 $("keeplocal").onclick=()=>finish("local");$("keepcloud").onclick=()=>finish("cloud");apply.onclick=()=>finish(choices);apply.disabled=true;$("decidelater").onclick=()=>finish(null);d.oncancel=e=>{e.preventDefault();finish(null)};d.showModal();
})}
const snapshot=()=>clone(Security.live(state));
function recoveryExport(uid){const prefix=metaKey+uid+'-';const records=Object.create(null);for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k&&(k===prefix+'pending'||k===prefix+'conflict'||k.startsWith(prefix+'conflict-')))records[k.slice(prefix.length)]=localStorage.getItem(k)}return {format:'fm-test-cloud-recovery-v1',exportedAt:new Date().toISOString(),local:clone(state),...recoveryBaseline(uid),records}}
$('exportrecovery').onclick=()=>{if(busy||!user)return;try{if(!confirm('Export private, unencrypted recovery data? Keep this file secure.'))return;download('filament-test-cloud-recovery.json',JSON.stringify(recoveryExport(user.uid),null,2),'application/json')}catch(e){alert('Recovery export failed. Saved data retained.')}};

// BEGIN PROTECTED SYNCHRONIZATION TRANSACTIONS

function pendingStorage() {
    return globalThis.FMFilamentPendingStorage.create(
        localStorage,
        metaKey,
        syncValidation
    );
}

function readPending(uid) {
    const inspected =
        globalThis.FMFilamentPendingInspection.read(
            localStorage,
            metaKey,
            uid,
            syncValidation
        );

    if (inspected.status === "absent") {
        return null;
    }

    if (inspected.status !== "valid") {
        throw Error(
            "Pending write requires recovery; " +
            "export recovery data"
        );
    }

    return inspected.pending;
}

function checkOperation(operation, automatic) {
    assertSyncCurrent(operation);

    if (
        automatic &&
        document.querySelector("dialog[open]")
    ) {
        throw Error(
            "Dialog open; check cloud after closing"
        );
    }
}

function verifyPendingStorage(uid, pending) {
    const verified = pendingStorage().verify(
        uid,
        pending
    );

    if (verified.status !== "verified") {
        throw Error(
            "Pending storage verification failed: " +
            verified.reason
        );
    }

    return verified.pending;
}

function inspectPendingOperation(
    operation,
    pending,
    actualCloud
) {
    return syncLifecycle.inspectPending(
        operation,
        lifecycleInput(),
        pending,
        actualCloud
    ).decision.action;
}

async function transmit(
    uid,
    ref,
    pending,
    operation,
    automatic
) {
    checkOperation(operation, automatic);
    verifyPendingStorage(uid, pending);

    await db.runTransaction(async tx => {
        const current = await tx.get(ref);

        checkOperation(operation, automatic);

        verifyPendingStorage(uid, pending);

        const actual = current.exists
            ? Security.cloud(current.data())
            : null;

        const decision = inspectPendingOperation(
            operation,
            pending,
            actual
        );

        if (decision === "already-committed") {
            return;
        }

        if (decision !== "write-candidate-verified") {
            throw Error(
                "Unexpected pending transaction decision"
            );
        }

        checkOperation(operation, automatic);

        tx.set(ref, clone(pending.payload));
    });

    checkOperation(operation, automatic);
}

async function sendPending(
    uid,
    ref,
    local,
    previous,
    payload,
    operation,
    automatic
) {
    checkOperation(operation, automatic);

    syncLifecycle.assertCandidate(
        operation,
        lifecycleInput(),
        payload.state
    );

    const pending = {
        local,
        previous,
        payload
    };

    const decision = inspectPendingOperation(
        operation,
        pending,
        previous
    );

    if (decision !== "write-candidate-verified") {
        throw Error(
            "New pending operation requires review"
        );
    }

    verifySavedInventory(local, true);

    const prepared = pendingStorage().prepare(
        uid,
        pending
    );

    if (
        prepared.status !== "stored" &&
        prepared.status !== "preserved"
    ) {
        throw Error(
            "Pending write retained for review: " +
            prepared.reason
        );
    }

    checkOperation(operation, automatic);

    await transmit(
        uid,
        ref,
        prepared.pending,
        operation,
        automatic
    );

    return prepared.pending;
}

async function verifyCloud(
    ref,
    expected,
    operation,
    automatic
) {
    checkOperation(operation, automatic);

    const snapshot = await ref.get({
        source: "server"
    });

    checkOperation(operation, automatic);

    if (!snapshot.exists) {
        throw Error(
            "Cloud inventory missing during verification"
        );
    }

    const verified = Security.cloud(
        snapshot.data()
    );

    if (!same(verified, expected)) {
        throw Error(
            "Cloud changed during verification; retry"
        );
    }

    return verified;
}

function acceptVerified(
    uid,
    operation,
    expectedLocal,
    expectedBase,
    expectedCloud,
    verifiedCloud,
    pending,
    automatic
) {
    checkOperation(operation, automatic);

    syncLifecycle.assertAcceptance(
        operation,
        lifecycleInput(),
        expectedCloud,
        verifiedCloud,
        automatic,
        Boolean(document.querySelector("dialog[open]"))
    );

    if (!same(state, expectedLocal)) {
        throw Error(
            "Local inventory changed during request; retry"
        );
    }

    requireStoredBaseline(uid, expectedBase);
    verifyBaselineRevision(expectedBase, verifiedCloud);

    if (pending !== null) {
        verifyPendingStorage(uid, pending);
    }

    const alreadySaved = verifySavedInventory(
        expectedLocal,
        true
    );

    if (
        !alreadySaved &&
        expectedBase !== null &&
        !same(expectedLocal, expectedBase.state) &&
        pending === null
    ) {
        throw Error(
            "Expected saved local inventory missing"
        );
    }

    let completionToken = operation;

    try {
        if (
            !same(state, verifiedCloud.state) ||
            !alreadySaved
        ) {
            checkOperation(operation, automatic);

            const previous = state;

            state = clone(verifiedCloud.state);

            if (!save("cloud-acceptance")) {
                state = previous;
                render();

                throw Error(
                    "Local save failed; recovery data retained"
                );
            }

            if (
                !syncSessionReady() ||
                syncLifecycle.status()
                    .authentication.generation !==
                    operation.authGeneration
            ) {
                throw Error(
                    "Authentication changed during acceptance"
                );
            }

            completionToken = syncLifecycle.capture(
                lifecycleInput()
            );

            if (
                completionToken.inventoryGeneration !==
                operation.inventoryGeneration + 1 ||
                !same(state, verifiedCloud.state)
            ) {
                throw Error(
                    "Inventory changed during acceptance"
                );
            }
        }

        checkOperation(completionToken, automatic);

        verifySavedInventory(verifiedCloud.state);

        const baselines =
            globalThis.FMFilamentBaselineStorage.create(
                localStorage,
                metaKey,
                {
                    ...syncValidation,

                    assertContinuity(token, accountUid) {
                        checkOperation(token, automatic);

                        return (
                            token.uid === accountUid &&
                            accountUid === uid
                        );
                    }
                }
            );

        const persisted = baselines.persist({
            uid,
            expected: expectedBase,
            candidate: expectedCloud,
            verifiedCloud,
            token: completionToken
        });

        if (!persisted.persistenceVerified) {
            throw Error(
                "Baseline persistence requires recovery: " +
                persisted.reason
            );
        }

        const verifiedBaseline = baselines.verify({
            uid,
            expected: verifiedCloud,
            token: completionToken
        });

        if (verifiedBaseline.status !== "verified") {
            throw Error(
                "Persisted baseline verification failed: " +
                verifiedBaseline.reason
            );
        }

        base = clone(verifiedCloud);
        baseUid = uid;

        if (pending !== null) {
            const completion =
                globalThis.FMFilamentPendingCompletion.create(
                    localStorage,
                    metaKey,
                    key,
                    {
                        ...syncValidation,

                        assertContinuity(
                            token,
                            accountUid,
                            currentLocal
                        ) {
                            checkOperation(
                                token,
                                automatic
                            );

                            return (
                                token.uid === accountUid &&
                                accountUid === uid &&
                                same(state, currentLocal)
                            );
                        }
                    }
                );

            const result = completion.complete({
                uid,
                pending,
                verifiedCloud,
                currentLocal: clone(state),
                completionToken
            });

            if (!result.removalVerified) {
                throw Error(
                    "Pending completion requires recovery: " +
                    result.reason
                );
            }
        }

        return true;

    } finally {
        if (completionToken !== operation) {
            syncLifecycle.retire(completionToken);
        }
    }
}

async function recoverPending(
    uid,
    ref,
    remote,
    local,
    expectedBase,
    operation,
    automatic
) {
    checkOperation(operation, automatic);

    const pending = readPending(uid);

    if (pending === null) {
        return false;
    }

    verifyPendingStorage(uid, pending);

    // Following a restart, local acceptance may have
    // succeeded before baseline or pending completion.
    const completionOnly =
        !same(local, pending.local) &&
        same(local, pending.payload.state) &&
        same(remote, pending.payload);

    if (!completionOnly) {
        const decision = inspectPendingOperation(
            operation,
            pending,
            remote
        );

        if (decision === "write-candidate-verified") {
            if (
                !same(local, pending.local) ||
                (
                    expectedBase !== null &&
                    localStorage.getItem(key) === null &&
                    !same(local, expectedBase.state)
                )
            ) {
                throw Error(
                    "Pending local inventory requires recovery"
                );
            }

            await transmit(
                uid,
                ref,
                pending,
                operation,
                automatic
            );

        } else if (decision !== "already-committed") {
            throw Error(
                "Pending operation requires recovery review"
            );
        }
    }

    const verified = await verifyCloud(
        ref,
        pending.payload,
        operation,
        automatic
    );

    acceptVerified(
        uid,
        operation,
        local,
        expectedBase,
        pending.payload,
        verified,
        pending,
        automatic
    );

    return true;
}

function archiveResolvedConflict(uid) {
    const conflictKey = metaKey + uid + "-conflict";

    const raw = localStorage.getItem(conflictKey);

    if (raw === null) return;

    const archive =
        conflictKey + "-resolved-" + crypto.randomUUID();

    localStorage.setItem(archive, raw);

    if (localStorage.getItem(archive) !== raw) {
        throw Error(
            "Conflict archive verification failed"
        );
    }

    localStorage.removeItem(conflictKey);
}

async function runSync(automatic = false) {
    if (
        busy ||
        !user ||
        !db ||
        !navigator.onLine ||
        recoveryLocked
    ) return;

    if (!syncSessionReady()) {
        paused = true;

        show(
            "Synchronization safeguards unavailable" +
            " · manual check required"
        );

        controls();
        return;
    }

    if (
        automatic &&
        (
            paused ||
            document.hidden ||
            document.querySelector("dialog[open]")
        )
    ) return;

    if (
        automatic &&
        localStorage.getItem(
            metaKey + user.uid + "-conflict"
        )
    ) {
        paused = true;
        show("Conflict saved · tap Resolve conflict");
        return;
    }

    busy = true;
    autoRunning = automatic;

    clearTimeout(timer);
    timer = null;

    if (!automatic) {
        paused = false;
        retryCount = 0;
    }

    controls();

    const uid = user.uid;
    let operation = null;

    try {
        operation = syncLifecycle.capture(
            lifecycleInput()
        );

        const token = await user.getIdTokenResult();

        checkOperation(operation, automatic);

        if (
            !user.emailVerified ||
            token.signInProvider !== "google.com"
        ) {
            throw Error(
                "Verified Google account required"
            );
        }

        if (baseUid !== uid) {
            throw Error("Baseline account mismatch");
        }

        const expectedBase = requireStoredBaseline(
            uid,
            base
        );

        const local = snapshot();

        const savedLocalExists = verifySavedInventory(
            local,
            true
        );

        const ref = db.doc("inventory/shared");

        const remoteSnapshot = await ref.get({
            source: "server"
        });

        checkOperation(operation, automatic);

        const remote = remoteSnapshot.exists
            ? Security.cloud(remoteSnapshot.data())
            : null;

        if (expectedBase !== null && remote !== null) {
            verifyBaselineRevision(
                expectedBase,
                remote
            );
        }

        if (
            await recoverPending(
                uid,
                ref,
                remote,
                local,
                expectedBase,
                operation,
                automatic
            )
        ) {
            archiveResolvedConflict(uid);

            retryCount = 0;

            $("notice").textContent = "";

            show(
                "Recovered verified write · revision " +
                base.rev
            );

            return;
        }

        checkOperation(operation, automatic);

        if (
            !savedLocalExists &&
            expectedBase !== null &&
            !same(local, expectedBase.state)
        ) {
            throw Error(
                "Saved local inventory missing; " +
                "restore or export recovery data"
            );
        }

        const decision =
            globalThis.FMFilamentAliasBaseline.assess(
                {
                    uid,
                    baseUid,
                    base: expectedBase,
                    local,
                    remote
                },
                syncValidation
            );

        if (decision.action === "review") {
            if (remote !== null) {
                preserve(uid, local, remote);
            }

            paused = true;

            show(
                "Inventory identity or baseline review required" +
                " · no changes made · manual check required"
            );

            return;
        }

        let expected = remote;
        let pending = null;

        switch (decision.action) {
            case "manual-create-candidate":
                if (automatic) {
                    throw Error(
                        "Manual cloud setup required"
                    );
                }

                if (!confirm(
                    "Create test cloud inventory from this device?"
                )) return;

                checkOperation(operation, automatic);

                pending = await sendPending(
                    uid,
                    ref,
                    local,
                    null,
                    Security.cloudWrite(
                        1,
                        local,
                        crypto.randomUUID()
                    ),
                    operation,
                    automatic
                );

                expected = pending.payload;
                break;

            case "unchanged":
            case "download-candidate":
                break;

            case "manual-baseline":
                if (automatic) {
                    throw Error(
                        "Manual baseline confirmation required"
                    );
                }

                if (!confirm(
                    "Cloud inventory differs. Replace local test " +
                    "inventory with cloud copy? Cancel preserves " +
                    "local data."
                )) {
                    show(
                        "Different inventory · no changes made"
                    );

                    return;
                }

                checkOperation(operation, automatic);
                break;

            case "upload-candidate":
                pending = await sendPending(
                    uid,
                    ref,
                    local,
                    remote,
                    Security.cloudWrite(
                        remote.rev + 1,
                        local,
                        crypto.randomUUID(),
                        remote.appliedIds
                    ),
                    operation,
                    automatic
                );

                expected = pending.payload;
                break;

            case "merge-candidate": {
                const data = preserve(
                    uid,
                    local,
                    remote
                );

                let merged;

                try {
                    merged = Merge.combine(
                        expectedBase.state,
                        local,
                        remote.state
                    );

                } catch (_) {
                    if (automatic) {
                        paused = true;

                        show(
                            "Conflict · both copies preserved" +
                            " · tap Resolve conflict"
                        );

                        return;
                    }

                    const choice = await choose(data);

                    checkOperation(
                        operation,
                        automatic
                    );

                    if (choice === null) {
                        paused = true;

                        show(
                            "Conflict · both copies preserved"
                        );

                        return;
                    }

                    if (choice === "local") {
                        merged = local;

                    } else if (choice === "cloud") {
                        merged = remote.state;

                    } else {
                        merged = Merge.combine(
                            expectedBase.state,
                            local,
                            remote.state,
                            choice
                        );
                    }
                }

                checkOperation(operation, automatic);

                syncLifecycle.assertCandidate(
                    operation,
                    lifecycleInput(),
                    merged
                );

                if (!same(merged, remote.state)) {
                    pending = await sendPending(
                        uid,
                        ref,
                        local,
                        remote,
                        Security.cloudWrite(
                            remote.rev + 1,
                            merged,
                            crypto.randomUUID(),
                            remote.appliedIds
                        ),
                        operation,
                        automatic
                    );

                    expected = pending.payload;
                }

                break;
            }

            default:
                throw Error(
                    "Unrecognized synchronization decision"
                );
        }

        const verified = await verifyCloud(
            ref,
            expected,
            operation,
            automatic
        );

        acceptVerified(
            uid,
            operation,
            local,
            expectedBase,
            expected,
            verified,
            pending,
            automatic
        );

        archiveResolvedConflict(uid);

        retryCount = 0;

        $("notice").textContent = "";

        show(
            "Verified sync · revision " +
            verified.rev
        );

    } catch (e) {
        if (transient(e)) {
            paused = false;

            retryCount = Math.min(
                retryCount + 1,
                6
            );

            show(
                navigator.onLine
                    ? "Temporary sync interruption · retry scheduled"
                    : "Offline · local inventory retained"
            );

        } else {
            paused = true;

            show(
                "Sync stopped: " +
                (e.code || e.message) +
                " · manual check required"
            );
        }

    } finally {
        if (operation !== null) {
            syncLifecycle.retire(operation);
        }

        busy = false;
        autoRunning = false;

        controls();

        if (!paused && retryCount) {
            queued = false;

            schedule(
                Math.min(
                    60000,
                    1500 * 2 ** (retryCount - 1)
                )
            );

        } else if (queued) {
            queued = false;
            schedule();
        }
    }
}
// END PROTECTED SYNCHRONIZATION TRANSACTIONS

sync.onclick=()=>runSync(false);action.onclick=()=>sync.click();
window.addEventListener('online',()=>{boot();if(!busy&&!paused)describe();controls();schedule()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)schedule()});
setInterval(()=>{if(!busy&&!timer&&!document.hidden&&!paused&&user&&base&&navigator.onLine&&!recoveryLocked)runSync(true)},30000);window.addEventListener('offline',()=>{show('Offline · local inventory retained');controls()});if(navigator.onLine)boot();else{show('Offline · local inventory retained');controls()}
})();
