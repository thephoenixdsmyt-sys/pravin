
import {useEffect,useState} from 'react';
import {Link,useNavigate,useParams,useSearchParams} from 'react-router-dom';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {Eye,EyeOff,Leaf,Recycle,UserRound} from 'lucide-react';
import {useForm} from 'react-hook-form';
import {z} from 'zod';
import {client,db,get,rpc,signOut,uploadImage,useImage} from '../api';
import {accountTypes,formatDate,safeText,type Listing,type Profile,type Review} from '../domain';
import {useAuth} from '../session';
import {ActionButton,asset,Empty,FetchState,ListingCard,Notice,Report,Select,Submit,useAction} from '../ui';

type Creds={name:string;city:string;category:string;email:string;password:string;confirm:string;terms:boolean};
const strongPassword=z.string().min(8,'Use at least eight characters.').max(72,'Use at most 72 characters.');
const signUp=z.object({name:z.string().trim().min(1),city:z.string().trim().min(2),category:z.enum(accountTypes as [string,...string[]]),email:z.email(),password:strongPassword,confirm:z.string(),terms:z.literal(true)}).refine(x=>x.password===x.confirm,{message:'Passwords do not match.'});
function returnUrl(recover=false){return location.origin+location.pathname+(recover?'?flow=recovery':'');}
function CredentialForm({mode}:{mode:string}){
 const registering=mode==='register',forgot=mode==='forgot',reset=mode==='reset';
 const {session}=useAuth();
 const [params]=useSearchParams();
 const next=params.get('next');
 const destination=next&&/^\/(?!\/)[a-z][^\\]*$/.test(next)?next:'/dashboard';
 const navigate=useNavigate();
 const {register,handleSubmit,watch}=useForm<Creds>();
 const [show,setShow]=useState(false);
 const [done,setDone]=useState('');
 const action=useAction();
 const password=watch('password')??'';
 const strength=[password.length>=8,/[a-z]/.test(password)&&/[A-Z]/.test(password),/\d/.test(password),/[^\w]/.test(password)].filter(Boolean).length;
 const heading=registering?'Create an account':forgot?'Reset your password':reset?'Choose a new password':'Welcome back';
 const submit=handleSubmit(values=>void action.run(async()=>{
  const auth=db().auth;
  if(forgot){await get(auth.resetPasswordForEmail(values.email,{redirectTo:returnUrl(true)}));setDone('Check your inbox for a password reset link.');return;}
  if(reset){
   strongPassword.parse(values.password);
   if(values.password!==values.confirm)throw new Error('Passwords do not match.');
   if(!session)throw new Error('Open the reset link from your email first.');
   await get(auth.updateUser({password:values.password}));
   navigate('/settings',{replace:true});return;
  }
  if(registering){
   const check=signUp.safeParse(values);
   if(!check.success)throw new Error(check.error.issues[0]?.message||'Check your registration details.');
   const result=await get<{session:unknown}>(auth.signUp({email:values.email,password:values.password,options:{emailRedirectTo:returnUrl(),data:{name:check.data.name,city:check.data.city,category:values.category,terms_accepted:true}}}));
   if(result.session)navigate(destination,{replace:true});else setDone('Check your inbox to verify your email address, then sign in.');
  }else{await get(auth.signInWithPassword({email:values.email,password:values.password}));navigate(destination,{replace:true});}
 }));
 return <section className="shell section auth-layout"><div className="auth-decor"><img src={asset('hero.png')} alt="" onError={e=>{e.currentTarget.hidden=true;}}/><div><Recycle size={42}/><h2>Good materials deserve another use.</h2><p>Exchange what you have. Find what you need.</p></div></div>
 <div className="auth-panel panel"><h1>{heading}</h1>{!client&&<Notice error>The backend is awaiting configuration.</Notice>}{done?<Notice>{done}</Notice>:<form className="form" onSubmit={submit}>
 {registering&&<><label>Full name<input {...register('name')} required maxLength={80} autoComplete="name"/></label><div className="fields"><label>City or locality<input {...register('city')} required minLength={2} maxLength={80} autoComplete="address-level2"/></label><label>Account type<Select {...register('category')} values={accountTypes}/></label></div></>}
 {!reset&&<label>Email<input {...register('email')} type="email" required autoComplete="email"/></label>}
 {!forgot&&<label>{reset?'New password':'Password'}<span className="password"><input {...register('password')} type={show?'text':'password'} required minLength={registering||reset?8:1} maxLength={72} autoComplete={registering||reset?'new-password':'current-password'}/><button type="button" aria-label={show?'Hide password':'Show password'} onClick={()=>setShow(!show)}>{show?<EyeOff size={18}/>:<Eye size={18}/>}</button></span></label>}
 {(registering||reset)&&<><label>Password strength<meter min={0} max={4} value={strength}/></label><label>Confirm password<input {...register('confirm')} type="password" required minLength={8} maxLength={72} autoComplete="new-password"/></label></>}
 {registering&&<label className="check"><input {...register('terms')} type="checkbox" required/><span>I accept the <Link to="/terms">terms</Link> and have read the <Link to="/privacy">privacy policy</Link>.</span></label>}
 {action.status}<button className="btn primary" disabled={action.busy||!client}>{action.busy?'Working…':registering?'Create account':forgot?'Send reset link':reset?'Update password':'Sign in'}</button></form>}
 {!registering&&!forgot&&!reset?<div className="split"><Link to="/forgot">Forgot password?</Link><Link to={'/register'+(next?'?next='+encodeURIComponent(next):'')}>Create an account</Link></div>:<Link className="text-link" to="/signin">Back to sign in</Link>}
 </div></section>;
}
type Demo={code:string;expires_at:string;host:boolean;missing?:boolean;slots:{slot:number;name:string;category:string;available:boolean}[]};
function DemoPage(){
 const {session,context,refresh}=useAuth();const [workspace,setWorkspace]=useState<Demo>();const [params]=useSearchParams();const navigate=useNavigate();const qc=useQueryClient();
 const action=useAction();const code=params.get('code')??'';
 async function load(op:string,entered?:string){
  const auth=db().auth;
  const {session:current}=await get<{session:{user:{is_anonymous?:boolean}}|null}>(auth.getSession());
  if(current&&!current.user.is_anonymous)throw new Error('Sign out or use another browser session to join a demo.');
  if(!current)await get(auth.signInAnonymously());
  const room=await rpc<Demo>('demo',op,{code:entered});
  if(room.missing)throw new Error('This demo code is invalid or has expired.');
  setWorkspace(room);
 }
 async function copy(){
  const share=location.origin+location.pathname+'#/demo?code='+encodeURIComponent(context?.code??workspace?.code??'');
  await navigator.clipboard.writeText(share);
 }
 return <section className="shell section narrow"><div className="page-heading"><p className="eyebrow">College demonstration</p><h1>Try ReScrap</h1><p>Start a private demo workspace or join one from a second device. Each device chooses a fictional profile.</p></div>
 {!client&&<Notice error>The demo backend is awaiting configuration.</Notice>}
 {session&&!session.user.is_anonymous?<Notice>Use a separate browser session to keep your regular account signed in.</Notice>:context?.workspace_id? <div className="panel form">
 <h2>Your workspace is ready</h2><p className="mono">{context.code}</p>
 <div className="actions"><Link className="btn primary" to="/marketplace">Open demo marketplace</Link><ActionButton className="btn secondary" task={copy} success="Invite link copied.">Copy invite link</ActionButton></div>
 <ActionButton className="btn ghost" task={async()=>{await signOut();navigate('/');}}>Leave demo on this device</ActionButton>
 {context.host&&<ActionButton className="btn danger" task={async()=>{if(!confirm('Close this demo for everyone?'))return;await rpc('demo','reset');await signOut();await refresh();setWorkspace(undefined);}}>Close workspace for everyone</ActionButton>}
 </div>:<div className="panel form">
 <div className="actions"><button className="btn primary" disabled={!client||action.busy} onClick={()=>void action.run(()=>load('create'))}>Start new workspace</button></div>
 <form className="form" onSubmit={e=>{e.preventDefault();const data=new FormData(e.currentTarget);void action.run(()=>load('lookup',safeText(data.get('code'))));}}>
 <label>Workspace code<input name="code" defaultValue={code} required minLength={32} maxLength={32} pattern="[A-Fa-f0-9]{32}" autoComplete="off"/></label><button className="btn secondary" disabled={!client||action.busy}>Find workspace</button></form>
 {action.status}
 {workspace&&<><div className="split"><h2>Choose a profile</h2><ActionButton className="btn secondary" task={copy} success="Invite link copied.">Copy invite link</ActionButton></div><p>Expires {formatDate(workspace.expires_at)}</p><div className="demo-slots">
 {workspace.slots.map(slot=><button key={slot.slot} type="button" className="demo-slot" disabled={!slot.available||action.busy} onClick={()=>void action.run(async()=>{
   await rpc('demo','join',{code:workspace.code,slot:slot.slot});
   await qc.invalidateQueries({queryKey:['context']});navigate('/marketplace');
 })}><UserRound size={21}/><strong>{slot.name}</strong><span>{slot.available?slot.category:'In use'}</span></button>)}</div></>}
 </div>}
 </section>;
}
function PublicProfile(){
 const {id}=useParams();const {context}=useAuth(), qc=useQueryClient();
 const pid=context?.profile_id;
 const data=useQuery({queryKey:['profiles',id,pid],enabled:Boolean(client&&id),queryFn:()=>get<Profile|null>(db().from('profiles').select('*').eq('id',id!).maybeSingle())});
 const reviews=useQuery({queryKey:['reviews',id,pid],enabled:Boolean(data.data),queryFn:()=>get<Review[]>(db().from('reviews').select('*').eq('subject_id',id!).order('created_at',{ascending:false}).limit(50))});
 const listing=useQuery({queryKey:['listings','seller',id,pid],enabled:Boolean(data.data),queryFn:()=>get<Listing[]>(db().from('listings').select('*').eq('seller_id',id!).eq('status','available').limit(12))});
 const pic=useImage('rescrap-avatars',data.data?.avatar??null,pid);
 const profile=data.data;
 if(!client)return <section className="shell section"><Notice error>The backend is awaiting configuration.</Notice></section>;
 if(!profile)return <section className="shell section"><FetchState pending={data.isPending} error={data.error} retry={()=>void data.refetch()}/>{!data.isPending&&!data.error&&<Empty title="Profile unavailable"/>}</section>;
 const blocked=context?.blocks.includes(profile.id);
 const score=reviews.data?.length?(reviews.data.reduce((sum,r)=>sum+r.rating,0)/reviews.data.length).toFixed(1):null;
 return <section className="shell section"><div className="profile-header panel"><div className="avatar">{pic.data?<img src={pic.data} alt=""/>:<UserRound size={36}/>}</div><div><p className="eyebrow">{profile.category} · {profile.city}</p><h1>{profile.display_name}</h1><p>Member since {new Date(profile.created_at).toLocaleDateString('en-IN',{month:'long',year:'numeric'})}{score&&' · ★ '+score}</p><p className="long-text">{profile.bio}</p></div>
 {pid===profile.id?<Link className="btn secondary" to="/settings">Edit profile</Link>:pid&&<ActionButton className="btn secondary" task={async()=>{await rpc('market','block',{id:profile.id,enabled:!blocked});await qc.invalidateQueries({queryKey:['context']});await qc.invalidateQueries({queryKey:['messages']});}}>{blocked?'Unblock member':'Block member'}</ActionButton>}
 </div><div className="section"><h2>Active listings</h2><FetchState pending={listing.isPending} error={listing.error}/><div className="listing-grid">{listing.data?.map(l=><ListingCard key={l.id} listing={l}/>)}</div>{listing.data?.length===0&&<Empty title="No active listings"/>}</div>
 <div className="section"><h2>Exchange reviews</h2><FetchState pending={reviews.isPending} error={reviews.error}/>{reviews.data?.length===0&&<Empty title="No reviews yet"/>}<div className="records">{reviews.data?.map(r=><article className="panel record" key={r.id}><strong>{'★'.repeat(r.rating)} <span className="muted">Verified exchange</span></strong><p className="long-text">{r.body}</p><small>{formatDate(r.created_at)}</small></article>)}</div></div>{pid!==profile.id&&<Report type="profile" id={profile.id}/>}</section>;
}
function Settings(){
 const {context,session}=useAuth(),qc=useQueryClient(),navigate=useNavigate();
 const id=context!.profile_id!;
 const [file,setFile]=useState<File|null>(null);
 const [preview,setPreview]=useState('');
 useEffect(()=>{if(!file){setPreview('');return;}const src=URL.createObjectURL(file);setPreview(src);return()=>URL.revokeObjectURL(src);},[file]);
 const data=useQuery({queryKey:['profiles',id,id],queryFn:()=>get<Profile>(db().from('profiles').select('*').eq('id',id).single())});
 const avatar=useImage('rescrap-avatars',data.data?.avatar??null,id);
 const profile=data.data;
 if(!profile)return <section className="shell section"><FetchState pending={data.isPending} error={data.error} retry={()=>void data.refetch()}/></section>;
 return <section className="shell section narrow"><div className="section-head"><h1>Account settings</h1><Link className="btn secondary" to={'/profile/'+id}>View profile</Link></div>
 <div className="panel"><h2>Public profile</h2><Submit label="Save profile" success="Your profile was updated." task={async input=>{
  const photo=file?await uploadImage('rescrap-avatars',id,file,undefined,true):undefined;
  await rpc('market','profile',{name:input.get('name'),city:input.get('city'),bio:input.get('bio'),category:input.get('category'),...(photo?{avatar:photo}:{})});
  await qc.invalidateQueries({queryKey:['profiles',id]});setFile(null);
 }}>
 <div className="avatar">{preview||avatar.data?<img src={preview||avatar.data} alt="Avatar preview, centre crop"/>:<UserRound size={32}/>}</div>
 <label>Profile photograph (square centre crop)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setFile(e.target.files?.[0]??null)}/></label>
 <label>Display name<input name="name" required maxLength={80} defaultValue={profile.display_name}/></label><label>City<input name="city" maxLength={80} defaultValue={profile.city}/></label>
 <label>Account category<Select name="category" values={accountTypes} defaultValue={profile.category}/></label><label>Bio<textarea name="bio" maxLength={600} defaultValue={profile.bio}/></label>
 </Submit></div>
 <div className="panel"><h2>Privacy and notifications</h2><Submit label="Save preferences" success="Preferences saved." task={async data=>{
  await rpc('market','preferences',{notifications:data.has('notifications'),public_profile:data.has('public_profile')});await qc.invalidateQueries({queryKey:['context']});
 }}><label className="check"><input type="checkbox" name="public_profile" defaultChecked={context?.preferences.public_profile??true}/>Show my profile in public</label>
 <small>People can still view your profile from an active listing or a shared conversation.</small><label className="check"><input type="checkbox" name="notifications" defaultChecked={context?.preferences.notifications??true}/>Receive in-app notifications</label></Submit>
 <h3>Blocked members</h3>{context?.blocks.length?<div className="records">{context.blocks.map(pid=><div key={pid} className="split"><Link to={'/profile/'+pid}>View member</Link><ActionButton className="btn secondary" task={async()=>{await rpc('market','block',{id:pid,enabled:false});await qc.invalidateQueries({queryKey:['context']});}}>Unblock</ActionButton></div>)}</div>:<p className="muted">No blocked members.</p>}</div>
 {!session?.user.is_anonymous&&<><div className="panel"><h2>Password</h2><Submit label="Change password" success="Password changed." task={async d=>{
  const password=safeText(d.get('password'));strongPassword.parse(password);if(password!==d.get('confirm'))throw new Error('Passwords do not match.');await get(db().auth.updateUser({password}));
 }}><label>New password<input required minLength={8} maxLength={72} name="password" type="password" autoComplete="new-password"/></label><label>Confirm password<input required name="confirm" type="password" autoComplete="new-password"/></label></Submit></div>
 <div className="panel"><h2>Delete account</h2><p>Active exchanges must be resolved first. Shared exchange records remain under an anonymized profile.</p><ActionButton className="btn danger" task={async()=>{if(!confirm('Permanently remove this account?'))return;await get(db().functions.invoke('delete-account',{body:{confirm:true}}));await db().auth.signOut({scope:'local'});navigate('/');}}>Delete my account</ActionButton></div></>}
 <ActionButton className="btn secondary" task={async()=>{await signOut();navigate('/');}}>Sign out</ActionButton></section>;
}
export default function Account({mode}:{mode:string}){
 if(mode==='demo')return <DemoPage/>;
 if(mode==='settings')return <Settings/>;
 if(mode.startsWith('profile'))return <PublicProfile/>;
 return <CredentialForm mode={mode}/>;
}

