
import {useState,type ReactNode,type FormEvent, type ButtonHTMLAttributes} from 'react';
import {Link,useLocation} from 'react-router-dom';
import {ArrowUpRight, Image as ImageIcon, Leaf, MapPin} from 'lucide-react';
import {client,useImage} from './api';
import {priceLabel,type Listing} from './domain';
import {useAuth} from './session';

export const asset=(name:string)=>import.meta.env.BASE_URL+'images/'+name;
export const errorText=(e:unknown)=>e instanceof Error ? e.message : 'An error occurred. Please try again.';
export function Notice({children,error=false}:{children:ReactNode;error?:boolean}){return <p className={error?'notice error':'notice'} role={error?'alert':'status'}>{children}</p>;}
export function Empty({title,children}:{title:string;children?:ReactNode}){return <div className="empty"><Leaf size={24}/><h3>{title}</h3>{children}</div>;}
export function FetchState({pending,error,retry}:{pending:boolean;error:unknown;retry?:()=>void}){
 if(pending)return <div className="skeleton" role="status" aria-label="Loading"/>;
 if(error)return <Notice error>{errorText(error)} {retry&&<button type="button" className="text-button" onClick={retry}>Retry</button>}</Notice>;
 return null;
}
export function Require({children}:{children:ReactNode}){
 const {context,session,loading,error,refresh}=useAuth();
 const loc=useLocation();
 if(!client)return <Notice error>The backend is awaiting configuration.</Notice>;
 if(loading||error)return <FetchState pending={loading} error={error} retry={()=>void refresh()}/>;
 if(!session)return <Empty title="Sign in to continue"><Link className="btn primary" to={'/signin?next='+encodeURIComponent(loc.pathname+loc.search)}>Sign in</Link></Empty>;
 if(!context?.profile_id)return <Empty title="Your profile is unavailable">{session.user.is_anonymous&&<Link className="btn primary" to="/demo">Choose a demo profile</Link>}</Empty>;
 return children;
}
export function useAction(){
 const [busy,setBusy]=useState(false);
 const [feedback,setFeedback]=useState<{message:string;error:boolean}|null>(null);
 async function run<T>(task:()=>Promise<T>,success?:string){
  if(busy)return;
  setBusy(true);setFeedback(null);
  try{const result=await task(); if(success)setFeedback({message:success,error:false});return result;}
  catch(e){setFeedback({message:errorText(e),error:true});}
  finally{setBusy(false);}
 }
 return {busy,run,status:feedback&&<Notice error={feedback.error}>{feedback.message}</Notice>};
}
export function ActionButton({task,success,children,...p}:ButtonHTMLAttributes<HTMLButtonElement>&{task:()=>Promise<unknown>;success?:string}){
 const a=useAction();
 return <><button type="button" {...p} disabled={p.disabled||a.busy} onClick={()=>void a.run(task,success)}>{a.busy?'Working…':children}</button>{a.status}</>;
}
export function Submit({children,task,label='Save',className='',success}:{children:ReactNode;task:(data:FormData,e:HTMLFormElement)=>Promise<unknown>;label?:string;className?:string;success?:string}){
 const a=useAction();
 function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();const form=e.currentTarget;void a.run(()=>task(new FormData(form),form),success);}
 return <form className={'form '+className} onSubmit={submit}>{children}{a.status}<button className="btn primary" disabled={a.busy}>{a.busy?'Working…':label}</button></form>;
}
export function Select({values,blank,...rest}:{values:string[];blank?:string}&React.SelectHTMLAttributes<HTMLSelectElement>){
 return <select {...rest}>{blank&&<option value="">{blank}</option>}{values.map(v=><option key={v}>{v}</option>)}</select>;
}
const demoPhotos: Record<string, [file: string, author: string, license: string]> = {
  "demo-01": ["Stacks_of_timber.png","GeorgeHillTimber","CC BY-SA 4.0"],
  "demo-02": ["Palletswood.jpg","codmoe","CC BY-SA 4.0"],
  "demo-03": ["Wooden_shelves.jpg","Obuezie","CC BY-SA 4.0"],
  "demo-04": ["Moving-boxes.jpg","MoveON moving","CC BY-SA 4.0"],
  "demo-05": ["Amm19_entsorgterZeitungsstapel.jpg","Lusi Lindwurm","CC BY-SA 4.0"],
  "demo-06": ["Paper_plates_-_isolated.png","Alanthebox","CC0"],
  "demo-07": ["Empty_Coca_Cola_crate_01.jpg","Satirdan kahraman","CC BY-SA 4.0"],
  "demo-08": ["Glass_empty.jpg","Paweł Grzywocz","CC BY-SA 2.5"],
  "demo-09": ["Glass_beverage_bottles_and_crates.jpg","Raudah Mohammed Yaqeen","CC BY-SA 4.0"],
  "demo-10": ["Cherry_KC_1000-2491.jpg","© Raimond Spekking","CC BY-SA 4.0"],
  "demo-11": ["Computer_monitor.jpg","Zzubnik","Public domain"],
  "demo-12": ["Ethernet_cables.jpg","Deavmi","CC BY-SA 3.0"],
  "demo-13": ["Jeans_and_brown_shirt_folded.jpg","Ejdowning00","CC BY-SA 4.0"],
  "demo-14": ["Fabric_swatches.jpg","Thegreatmutata","CC0"],
  "demo-15": ["Aluminium_metal_pieces.jpg","W. Oelen","CC BY-SA 3.0"],
};
function getDemoPhoto(listing:Listing){
 return listing.sample_image ? demoPhotos[listing.sample_image] : undefined;
}
export function ListingPhoto({listing,index=0}:{listing:Listing;index?:number}){
 const {context}=useAuth();
 const photo=useImage('rescrap-listings',listing.images[index]??null,context?.profile_id);
 const demo=getDemoPhoto(listing);
 const src=photo.data || (demo?'https://commons.wikimedia.org/wiki/Special:FilePath/'+encodeURIComponent(demo[0])+'?width=500':listing.sample_image?asset('material-'+listing.sample_image+'.webp'):null);
 const [failed,setFailed]=useState<string|null>(null);
 return src&&failed!==src?<img src={src} alt={listing.title} title={demo?demo[1]+" / "+demo[2]+" via Wikimedia Commons":undefined} loading="lazy" onError={()=>setFailed(src)}/>:<div className="photo-empty"><ImageIcon aria-hidden="true"/></div>;
}
export function ListingCard({listing,aside,example=false}:{listing:Listing;aside?:ReactNode;example?:boolean}){
 const demo=getDemoPhoto(listing);
 return <article className="listing-card">
  {example?<div className="listing-photo"><ListingPhoto listing={listing}/></div>:<Link className="listing-photo" to={'/listing/'+listing.id}><ListingPhoto listing={listing}/></Link>}
  <div className="listing-info"><span className="eyebrow">{listing.category} · {listing.condition}</span><h3>{example?listing.title:<Link to={'/listing/'+listing.id}>{listing.title}</Link>}</h3>
  <div className="split"><span className="muted"><MapPin size={14}/>{listing.city}</span><strong>{priceLabel(listing.price)}</strong></div>
  <div className="split"><span>{listing.quantity} {listing.unit} · {example?'Sample':listing.status}</span>{!example&&<Link aria-label={'Details about '+listing.title} to={'/listing/'+listing.id}><ArrowUpRight size={19}/></Link>}</div>
  {demo&&<small>Illustrative photo by <a href={"https://commons.wikimedia.org/wiki/File:"+encodeURIComponent(demo[0])} target="_blank" rel="noreferrer">{demo[1]}</a> · {demo[2]}</small>}
  {example&&<details><summary>View sample details</summary><p>{listing.description}</p><p>{listing.availability}</p></details>}
  {aside}</div>
 </article>;
}
export function Report({type,id}:{type:string;id:string}){
 const {context}=useAuth();
 if(!context?.profile_id)return null;
 return <details><summary>Report {type}</summary><Submit label="Send report" success="Report submitted." task={data=>rpcReport(data)}>
  <label>Reason<textarea name="reason" required minLength={8} maxLength={1000}/></label>
 </Submit></details>;
 async function rpcReport(data:FormData){const {rpc}=await import('./api');await rpc('market','report',{type,id,reason:data.get('reason')});}
}

