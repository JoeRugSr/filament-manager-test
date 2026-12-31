const Merge=(()=>{
function plan(base,local,cloud){const maps=[base,local,cloud].map(s=>new Map(s.rows.map(r=>[r.id,r])));return [...new Set(maps.flatMap(m=>[...m.keys()]))].map(id=>{const [b,l,c]=maps.map(m=>m.get(id)||null);return {id,b,l,c,conflict:!same(l,c)&&!same(l,b)&&!same(c,b),row:same(l,b)?c:l}})}

function validateChoices(p,choices){
    if(
        choices===null ||
        typeof choices!=="object" ||
        Array.isArray(choices)
    ){
        throw Error("Invalid merge choice map");
    }

    const prototype=Object.getPrototypeOf(choices);

    if(prototype!==null && prototype!==Object.prototype){
        throw Error("Invalid merge choice map prototype");
    }

    const required=new Set(
        p.filter(x=>x.conflict).map(x=>x.id)
    );

    const keys=Reflect.ownKeys(choices);

    if(keys.length>required.size){
        throw Error("Unexpected merge choice");
    }

    const validated=Object.create(null);

    for(const id of keys){
        if(typeof id!=="string" || !required.has(id)){
            throw Error("Unexpected merge choice");
        }

        const descriptor=Object.getOwnPropertyDescriptor(
            choices,id
        );

        if(
            !descriptor ||
            !descriptor.enumerable ||
            !Object.hasOwn(descriptor,"value")
        ){
            throw Error("Invalid merge choice property");
        }

        const value=descriptor.value;

        if(value!=="local" && value!=="cloud"){
            throw Error("Invalid merge choice value");
        }

        validated[id]=value;
    }

    for(const id of required){
        if(!Object.hasOwn(validated,id)){
            throw Error("Unresolved record");
        }
    }

    return Object.freeze(validated);
}
function combine(base,local,cloud,choices={}){const p=plan(base,local,cloud);const validated=validateChoices(p,choices);const rows=p.map(x=>{if(!x.conflict)return x.row;if(validated[x.id]==="local")return x.l;if(validated[x.id]==="cloud")return x.c;throw Error("Unresolved record")}).filter(Boolean);const unique=a=>a.filter((x,i)=>a.findIndex(y=>same(x,y))===i);const history=unique([...local.history,...cloud.history]).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));const entries=unique([...local.undoStack,...cloud.undoStack]).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));const m=new Map(rows.map(r=>[r.id,r]));const undoStack=[];for(const e of entries){if(e.changes.every(c=>same(m.get(c.id)||null,c.after))){undoStack.unshift(e);for(const c of e.changes){if(c.before)m.set(c.id,c.before);else m.delete(c.id)}}}return Security.live(clone({rows,history,undo:null,undoStack:undoStack.slice(-30)}))}
return {plan,combine};})();
