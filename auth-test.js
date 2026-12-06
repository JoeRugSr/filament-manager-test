// Authentication-only stage. No Firestore SDK, database calls or production config.
(()=>{
const status=document.getElementById('cloudstatus'), signIn=document.getElementById('testsignin'), signOut=document.getElementById('testsignout');
let auth, busy=false;
const show=t=>status.textContent='TEST MODE · '+t+' · Cloud inventory disabled';
async function load(name){await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='https://www.gstatic.com/firebasejs/10.14.1/firebase-'+name+'-compat.js';s.onload=resolve;s.onerror=()=>{s.remove();reject(new Error('SDK unavailable'))};document.head.append(s)})}
async function boot(){if(auth||busy)return;busy=true;signIn.disabled=true;try{if(!window.firebase)await load('app');if(!firebase.auth)await load('auth');const app=firebase.apps.find(a=>a.name==='fm-test-auth')||firebase.initializeApp({apiKey:'AIzaSyApnf2150qDI3Pp0q2IPWONPprq9g2Wd90',authDomain:'filament-manager-test.firebaseapp.com',projectId:'filament-manager-test',appId:'1:304445102169:web:942151bbc9c906623e7948'},'fm-test-auth');auth=app.auth();auth.onAuthStateChanged(u=>{signIn.hidden=!!u;signOut.hidden=!u;show(u?(u.emailVerified?'Google account signed in (verified)':'Account not verified'):'Ready for Google sign-in')},()=>show('Authentication unavailable'));}catch(e){show('Authentication unavailable; retry sign-in when online')}finally{busy=false;signIn.disabled=false}}
signIn.onclick=async()=>{if(!auth){await boot();return}signIn.disabled=true;try{await auth.signInWithPopup(new firebase.auth.GoogleAuthProvider())}catch(e){show('Sign-in failed: '+(e.code||'unknown error'))}finally{signIn.disabled=false}};
signOut.onclick=async()=>{try{await auth.signOut()}catch(e){show('Sign-out failed')}};
window.addEventListener('online',boot);if(navigator.onLine)boot();else show('Offline; local inventory retained');
})();
