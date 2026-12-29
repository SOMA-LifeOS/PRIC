import type { Profile } from "./model";

// The public function URL is not an account identifier. The installation and
// the product-specific bearer never leave this JS context except to the fixed API.
const origin = "https://cpdcoomwikycgksnwwdo.supabase.co";
export const endpoint = origin + "/functions/v1/soma-pric/v1/";
export type SignupOptions = { invite: boolean; email: boolean };
export type EmailChallenge = { challenge: string; expiresIn: number };
type SignIn = Omit<Profile,"nonce"|"login"> & {token:string};
let active: {profile: Profile; token:string}|null=null;
let installation = "";
let timeout: ReturnType<typeof setTimeout> | undefined;
let generation=0;
const changes=new Set<()=>void>();

export function subscribe(fn:()=>void) {
  changes.add(fn);
  return ()=>{changes.delete(fn);};
}
export function profile(){return active?.profile??null;}
export const serverProfile=()=>null;
function notify(){for(const fn of changes)fn();}
function clear() {
  generation++;
  active=null;
  clearTimeout(timeout);
  notify();
}
export class SomaError extends Error {
  constructor(readonly reason:string,readonly status:number) {
    super(reason);
  }
}
async function request<T>(route:string, body:object, auth=false, signal?:AbortSignal):Promise<T> {
  const session=active;
  const step=generation;
  if(auth && !session)throw new SomaError("expired",401);
  installation ||= crypto.randomUUID();
  const headers:Record<string,string>={"Content-Type":"application/json"};
  if(auth && session)headers.Authorization="Bearer "+session.token;
  const data=JSON.stringify({...body,installation});
  const controller=new AbortController();
  const cancel=()=>controller.abort();
  if(signal?.aborted)cancel();
  signal?.addEventListener("abort",cancel,{once:true});
  const timer=setTimeout(cancel,20000);
  try{
    const response=await fetch(endpoint+route,{
      method:"POST",headers,body:data,cache:"no-store",credentials:"omit",
      redirect:"error",referrerPolicy:"no-referrer",signal:controller.signal,
    });
    const reply=await response.json();
    if(auth && step!==generation)throw new SomaError("expired",401);
    if(!response.ok) {
      if(auth && response.status===401)clear();
      throw new SomaError(typeof reply.error==="string"?reply.error:"unavailable",response.status);
    }
    if(auth && (route.startsWith("records/") || reply.account) && reply.account!==session?.profile.account){
      clear();
      throw new SomaError("expired",401);
    }
    return reply as T;
  }catch(error){
    if(error instanceof SomaError)throw error;
    throw new SomaError("unavailable",503);
  }finally{
    clearTimeout(timer);
    signal?.removeEventListener("abort",cancel);
  }
}

// Translate only known account error codes into the copy used by all SOMA forms.
async function accountAction<T>(work:()=>Promise<T>):Promise<T>{
  try {return await work();}catch(e){throw e instanceof SomaError?e.reason:"unavailable";}
}
async function authenticate(route:string,login:string,payload:object) {
  const start=++generation;
  const result=await request<SignIn>(route,payload);
  const expires=Date.parse(result.expires);
  if(start!==generation||!result.account||!/^([a-f0-9]{64})$/.test(result.token)||!Number.isFinite(expires)||expires<=Date.now())throw new SomaError("expired",401);
  const value:Profile={account:result.account,nonce:crypto.randomUUID(),login,email:result.email??null,emailVerified:result.emailVerified===true,expires:result.expires};
  active={profile:value,token:result.token};
  clearTimeout(timeout);
  timeout=setTimeout(clear,Math.min(expires-Date.now(),2147483647));
  notify();
  return value;
}
export const options=()=>accountAction(()=>request<SignupOptions>("accounts/options",{}));
export const requestCode=(email:string)=>accountAction(()=>request<EmailChallenge>("accounts/request",{email}));
export const invite=(login:string,password:string,invite:string,email:string|null)=>
  accountAction(()=>authenticate("accounts/invite",login,{login,password,invite,email}));
export const login=(login:string,password:string,proof?:{challenge:string;code:string})=>
  accountAction(()=>authenticate(proof?"accounts":"sessions",login,
    login.includes("@")?{email:login,password,...proof}:{login,password}));
function current(nonce:string){
  if(!active||active.profile.nonce!==nonce)throw new SomaError("expired",401);
  return active;
}
export const requestLink=(nonce:string,email:string)=>accountAction(()=>{
  current(nonce);
  return request<EmailChallenge>("me/email/request",{email},true);
});
export const confirmLink=(nonce:string,email:string,challenge:string,code:string)=>accountAction(async()=>{
  current(nonce);
  const emailLink=await request<{email:string;emailVerified:boolean}>("me/email/confirm",{email,challenge,code},true);
  const session=current(nonce);
  session.profile={...session.profile,email:emailLink.email,emailVerified:emailLink.emailVerified};
  notify();
  return session.profile;
});
export async function logout(all=false) {
  const step=generation;
  try{
    if(active)await request(all?"sessions/revoke-all":"sessions/end",{},true);
  }finally{
    if(step===generation)clear();
  }
}
export async function verifySession(){
  if(active)await request("me",{},true);
}
export function privateRequest<T>(nonce:string,route:"records/list"|"records/save",body:object,signal?:AbortSignal){
  current(nonce);
  return request<T>(route,body,true,signal);
}
