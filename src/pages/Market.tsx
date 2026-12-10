
import {useEffect,useState,type FormEvent} from 'react';
import {Link,useNavigate,useParams,useSearchParams} from 'react-router-dom';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {ArrowLeft,ArrowRight,Heart,MapPin,Search,Share2} from 'lucide-react';
import {client,db,get,rpc,uploadImage} from '../api';
import {categories,conditions,priceLabel,safeText,toPaise,units,type Listing,type Profile,type Review} from '../domain';
import {useAuth} from '../session';
import {ActionButton,Empty,FetchState,ListingCard,ListingPhoto,Notice,Report,Select,useAction} from '../ui';

const pageSize=12;
const pageTitle={mine:'My listings',saved:'Saved items'};
function useCategories(){
 const data=useQuery({queryKey:['categories'],enabled:Boolean(client),queryFn:()=>get<{name:string}[]>(db().from('categories').select('name').eq('active',true).order('name'))});
 return data.data?.map(x=>x.name)??categories;
}
function useSaved(){
 const {context}=useAuth();
 return useQuery({queryKey:['favourites',context?.profile_id],enabled:Boolean(context?.profile_id),queryFn:()=>get<{listing_id:string}[]>(db().from('favourites').select('listing_id').order('created_at',{ascending:false}))});
}
function Save({listing,saved}:{listing:Listing;saved:boolean}){
 const {context}=useAuth();const qc=useQueryClient();
 if(!context?.profile_id)return <Link className="text-link" to={'/signin?next='+encodeURIComponent('/listing/'+listing.id)}>Sign in to save</Link>;
 return <ActionButton className={'btn secondary '+(saved?'active':'')} aria-pressed={saved} task={async()=>{
   await rpc('market','favourite',{id:listing.id,saved:!saved});await qc.invalidateQueries({queryKey:['favourites']});
 }}><Heart size={16} fill={saved?'currentColor':'none'}/>{saved?'Saved':'Save'}</ActionButton>;
}
function useListing(id:string|undefined){
 const {context}=useAuth();
 return useQuery({queryKey:['listing',id,context?.profile_id],enabled:Boolean(id&&client),queryFn:()=>get<Listing|null>(db().from('listings').select('*').eq('id',id!).maybeSingle())});
}
function Browse(){
 const [params,setParams]=useSearchParams();
 const {context}=useAuth();
 const cats=useCategories();
 const saved=useSaved();
 const page=Math.max(1,Math.min(10000,Math.floor(Number(params.get('page'))||1)));
 const query=params.toString();
 const data=useQuery({queryKey:['listings','browse',query,context?.profile_id],enabled:Boolean(client),queryFn:async()=>{
  const category=params.get('category'), pricing=params.get('pricing'), condition=params.get('condition');
  const status=params.get('status'), order=params.get('sort'),q=params.get('q')?.trim(),city=params.get('city')?.trim();
  const min=params.get('min'),max=params.get('max');
  let request=db().from('listings').select('*',{count:'exact'});
  request=context?.workspace_id?request.eq('workspace_id',context.workspace_id):request.is('workspace_id',null);
  request=status==='available'||status==='reserved'?request.eq('status',status):request.in('status',['available','reserved']);
  if(q)request=request.textSearch('search',q,{type:'websearch',config:'simple'});
  if(category)request=request.eq('category',category);
  if(pricing)request=request.eq('pricing',pricing);
  if(condition)request=request.eq('condition',condition);
  if(city)request=request.ilike('city','%'+city.replace(/[%_\\]/g,'')+'%');
  if(min)request=request.gte('price',toPaise(min));
  if(max)request=request.lte('price',toPaise(max));
  const response=await request.order(order==='low'||order==='high'?'price':'created_at',{ascending:order==='low'}).order('id').range((page-1)*pageSize,page*pageSize-1);
  if(response.error)throw new Error(response.error.message);
  return {rows:response.data as Listing[],count:response.count??0};
 }});
 function filter(e:FormEvent<HTMLFormElement>){e.preventDefault();const next=new URLSearchParams();for(const [k,v] of new FormData(e.currentTarget)){const value=safeText(v);if(value)next.set(k,value);}setParams(next);}
 return <section className="shell section"><div className="page-heading"><p className="eyebrow">Local material exchange</p><h1>Marketplace</h1><p>Find materials near you and put them back to work.</p></div>
 <form className="filter-panel" key={query} onSubmit={filter}>
  <div className="filter-search"><Search size={20}/><input aria-label="Search materials" type="search" name="q" maxLength={100} defaultValue={params.get('q')??''} placeholder="Search materials"/></div>
  <div className="filter-fields">
   <label>Category<Select name="category" blank="All categories" values={cats} defaultValue={params.get('category')??''}/></label>
   <label>Pickup area<input name="city" defaultValue={params.get('city')??''} maxLength={80}/></label>
   <label>Pricing<select name="pricing" defaultValue={params.get('pricing')??''}><option value="">Any price type</option><option value="free">Free</option><option value="fixed">Fixed price</option><option value="negotiable">Negotiable</option></select></label>
   <label>Condition<Select name="condition" blank="Any condition" values={conditions} defaultValue={params.get('condition')??''}/></label>
   <label>Availability<select name="status" defaultValue={params.get('status')??''}><option value="">Any</option><option value="available">Available</option><option value="reserved">Reserved</option></select></label>
   <label>Minimum (₹)<input type="number" min="0" max="1000000" step=".01" name="min" defaultValue={params.get('min')??''}/></label>
   <label>Maximum (₹)<input type="number" min="0" max="1000000" step=".01" name="max" defaultValue={params.get('max')??''}/></label>
   <label>Sort by<select name="sort" defaultValue={params.get('sort')??''}><option value="">Newest</option><option value="low">Lowest price</option><option value="high">Highest price</option></select></label>
  </div><div className="actions"><button className="btn primary">Apply filters</button>{query&&<Link className="btn ghost" to="/marketplace">Clear filters</Link>}</div>
 </form>
 {!client?<Notice error>The marketplace backend is awaiting configuration.</Notice>:<FetchState pending={data.isPending} error={data.error} retry={()=>void data.refetch()}/>}
 {data.data&&<><p className="result-count">{data.data.count} {data.data.count===1?'listing':'listings'} found</p><div className="listing-grid">{data.data.rows.map(l=><ListingCard key={l.id} listing={l} aside={<Save listing={l} saved={Boolean(saved.data?.some(s=>s.listing_id===l.id))}/>}/>)}</div>
 {!data.data.rows.length&&<Empty title="No listings match your search"><Link to="/marketplace">Clear filters</Link></Empty>}
 <div className="pagination">{page>1&&<button className="btn secondary" onClick={()=>turn(-1)}><ArrowLeft size={15}/> Previous</button>}{page*pageSize<data.data.count&&<button className="btn secondary" onClick={()=>turn(1)}>Next <ArrowRight size={15}/></button>}</div></>}
 </section>;
 function turn(by:number){const next=new URLSearchParams(params);next.set('page',String(page+by));setParams(next);}
}
function Detail(){
 const {id}=useParams();
 const {context}=useAuth();const pid=context?.profile_id;
 const listing=useListing(id);const l=listing.data;
 const saved=useSaved();
 const navigate=useNavigate();
 const [index,setIndex]=useState(0);const [zoom,setZoom]=useState(false);
 useEffect(()=>{setIndex(0);setZoom(false);},[id]);
 const seller=useQuery({queryKey:['profiles',l?.seller_id,pid],enabled:Boolean(l?.seller_id),queryFn:()=>get<Profile|null>(db().from('profiles').select('*').eq('id',l!.seller_id).maybeSingle())});
 const ratings=useQuery({queryKey:['reviews',l?.seller_id,pid],enabled:Boolean(l?.seller_id),queryFn:()=>get<Pick<Review,'rating'>[]>(db().from('reviews').select('rating').eq('subject_id',l!.seller_id))});
 const near=useQuery({queryKey:['listings','similar',l?.category,id,pid],enabled:Boolean(l),queryFn:()=>{
  let query=db().from('listings').select('*').eq('category',l!.category).eq('status','available').neq('id',l!.id);
  query=l!.workspace_id?query.eq('workspace_id',l!.workspace_id):query.is('workspace_id',null);
  return get<Listing[]>(query.order('created_at',{ascending:false}).limit(3));
 }});
 const work=useAction();
 if(!client)return <section className="shell section"><Notice error>The backend is awaiting configuration.</Notice></section>;
 if(!l)return <section className="shell section"><FetchState pending={listing.isPending} error={listing.error} retry={()=>void listing.refetch()}/>{!listing.isPending&&!listing.error&&<Empty title="This listing is unavailable"><Link to="/marketplace">Browse marketplace</Link></Empty>}</section>;
 const self=l.seller_id===pid,available=l.status==='available';
 const score=ratings.data?.length?(ratings.data.reduce((sum,r)=>sum+r.rating,0)/ratings.data.length).toFixed(1):null;
 async function start(kind:string){
  if(!pid){navigate('/signin?next='+encodeURIComponent('/listing/'+id));return;}
  const cid=await rpc<string>('market','conversation',{id});
  if(kind==='request')await rpc('exchange','offer',{id:crypto.randomUUID(),conversation:cid});
  navigate('/messages/'+cid+(kind==='offer'?'?offer=1':''));
 }
 return <section className="shell section"><Link className="text-link" to="/marketplace"><ArrowLeft size={16}/> Marketplace</Link>
 <div className="product"><div><button type="button" className={'product-image '+(zoom?'zoom':'')} aria-label={zoom?'Zoom out':'Zoom in'} aria-pressed={zoom} onClick={()=>setZoom(!zoom)}><ListingPhoto listing={l} index={index}/></button>
 {l.images.length>1&&<div className="thumbs">{l.images.map((path,i)=><button type="button" key={path} aria-label={'View photo '+(i+1)} aria-pressed={index===i} onClick={()=>{setIndex(i);setZoom(false);}}><ListingPhoto listing={l} index={i}/></button>)}</div>}</div>
 <div className="product-copy"><p className="eyebrow">{l.category} · {l.condition} · {l.status}</p><h1>{l.title}</h1><p className="product-price">{priceLabel(l.price)} {l.pricing==='negotiable'&&<span>Negotiable</span>}</p>
 <p className="muted"><MapPin size={17}/>{l.city} · {l.quantity} {l.unit}</p><p className="long-text">{l.description}</p>{l.availability&&<p><strong>Pickup availability</strong><br/>{l.availability}</p>}
 {seller.data&&<p>Listed by <Link to={'/profile/'+seller.data.id}>{seller.data.display_name}</Link> {score&&<span>· ★ {score}</span>}</p>}
 <div className="actions">
 {self&&['available','draft','paused'].includes(l.status)&&<Link className="btn primary" to={'/post/'+id}>Edit listing</Link>}
 {!self&&available&&<><button className="btn primary" disabled={work.busy} onClick={()=>void work.run(()=>start('message'))}>Message seller</button><button className="btn secondary" disabled={work.busy} onClick={()=>void work.run(()=>start('request'))}>Request item</button>{l.pricing==='negotiable'&&<button className="btn secondary" disabled={work.busy} onClick={()=>void work.run(()=>start('offer'))}>Make an offer</button>}</>}
 {['available','reserved'].includes(l.status)&&<Save listing={l} saved={Boolean(saved.data?.some(s=>s.listing_id===l.id))}/>}
 <ActionButton className="btn ghost" success="Listing link copied." task={()=>navigator.clipboard.writeText(location.href)}><Share2 size={16}/> Share</ActionButton></div>
 {work.status}{!self&&<Report type="listing" id={l.id}/>}</div></div>
 {Boolean(near.data?.length)&&<div className="section"><h2>Similar materials</h2><div className="listing-grid">{near.data?.map(x=><ListingCard listing={x} key={x.id}/>)}</div></div>}</section>;
}
function ListCollection({mode}:{mode:'mine'|'saved'}){
 const {context}=useAuth();const pid=context?.profile_id;
 const qc=useQueryClient();
 const [page,setPage]=useState(0);
 const data=useQuery({queryKey:[mode==='mine'?'listings':'favourites',mode,pid,page],enabled:Boolean(pid),queryFn:async()=>{
  if(mode==='mine')return get<Listing[]>(db().from('listings').select('*').eq('seller_id',pid!).order('created_at',{ascending:false}).range(page*pageSize,(page+1)*pageSize-1));
  const r=await get<{listings:Listing|null}[]>(db().from('favourites').select('listings(*)').order('created_at',{ascending:false}).range(page*pageSize,(page+1)*pageSize-1));
  return r.flatMap(x=>x.listings?[x.listings]:[]);
 }});
 async function status(id:string,value:string){if((value==='delete'||value==='archived')&&!confirm(value==='delete'?'Delete this draft permanently?':'Archive this listing?'))return;await rpc('market','listing_status',{id,status:value});await qc.invalidateQueries({queryKey:['listings']});}
 return <section className="shell section"><div className="section-head"><h1>{pageTitle[mode]}</h1><Link className="btn primary" to={mode==='mine'?'/post':'/marketplace'}>{mode==='mine'?'Post scrap':'Browse materials'}</Link></div>
 <FetchState pending={data.isPending} error={data.error} retry={()=>void data.refetch()}/>
 {data.data?.length===0&&<Empty title={mode==='mine'?'You have no listings on this page':'You have no saved listings on this page'}/>}
 <div className="listing-grid">{data.data?.map(l=><ListingCard key={l.id} listing={l} aside={mode==='saved'?<Save listing={l} saved/>:<div className="actions">
 {['draft','paused','available'].includes(l.status)&&<Link className="btn secondary" to={'/post/'+l.id}>Edit</Link>}
 {l.status==='available'&&<ActionButton className="btn ghost" task={()=>status(l.id,'paused')}>Pause</ActionButton>}
 {l.status==='paused'&&<ActionButton className="btn ghost" task={()=>status(l.id,'available')}>Reactivate</ActionButton>}
 {['draft','available','paused','completed'].includes(l.status)&&<ActionButton className="btn ghost" task={()=>status(l.id,'archived')}>Archive</ActionButton>}
 {l.status==='draft'&&<ActionButton className="btn danger" task={()=>status(l.id,'delete')}>Delete draft</ActionButton>}
 </div>}/>)}</div>
 <div className="pagination">{page>0&&<button className="btn secondary" onClick={()=>setPage(page-1)}>Previous</button>}{data.data?.length===pageSize&&<button className="btn secondary" onClick={()=>setPage(page+1)}>Next</button>}</div></section>;
}
function Editor(){
 const {id}=useParams();const {context}=useAuth();const pid=context!.profile_id!;
 const existing=useListing(id);
 const privateNotes=useQuery({queryKey:['listing-note',id,pid],enabled:Boolean(id&&existing.data?.seller_id===pid),queryFn:()=>rpc<string>('market','listing_notes',{id})});
 const cats=useCategories();
 if(id&&(!existing.data||privateNotes.isPending&&existing.data.seller_id===pid)){
  return <section className="shell section"><FetchState pending={existing.isPending||Boolean(existing.data?.seller_id===pid&&privateNotes.isPending)} error={existing.error} retry={()=>void existing.refetch()}/>{!existing.isPending&&!existing.error&&!existing.data&&<Empty title="Listing unavailable"/>}</section>;
 }
 if(existing.data&&(existing.data.seller_id!==pid||!['draft','paused','available'].includes(existing.data.status)))return <Empty title="This listing cannot be edited"/>;
 if(privateNotes.error)return <FetchState pending={false} error={privateNotes.error} retry={()=>void privateNotes.refetch()}/>;
 return <EditorForm key={id??'new'} l={existing.data??null} notes={privateNotes.data??''} cats={cats} pid={pid}/>;
}
function EditorForm({l,notes,cats,pid}:{l:Listing|null;notes:string;cats:string[];pid:string}){
 const qc=useQueryClient(), navigate=useNavigate(), act=useAction();
 const [pricing,setPricing]=useState(l?.pricing??'free');
 const [paths,setPaths]=useState(l?.images??[]);
 const [files,setFiles]=useState<File[]>([]);
 const [shared,setShared]=useState<Record<string,string>>({});
 const [progress,setProgress]=useState('');
 const [step,setStep]=useState(1);
 function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  const form=e.currentTarget;
  const button=(e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement|null;
  if(step<3){setStep(step+1);return;}
  const input=new FormData(form);
  const status=button?.value==='draft'?'draft':button?.value==='paused'?'paused':'available';
  void act.run(async()=>{
   const price=pricing==='free'?0:toPaise(safeText(input.get('price')));
   if(pricing!=='free'&&price===0)throw new Error('Enter a price above zero.');
   if(status==='available'&&!paths.length&&!files.length&&!l?.sample_image)throw new Error('Add at least one photograph before publishing.');
   if(paths.length+files.length>6)throw new Error('Add at most six photographs.');
   const result=[...paths];
   for(let i=0;i<files.length;i++){
    setProgress('Uploading image '+(i+1)+' of '+files.length);
    const file=files[i],key=JSON.stringify([file.name,file.lastModified,file.size,i]);
    const path=shared[key]??await uploadImage('rescrap-listings',pid,file);
    setShared(prev=>({...prev,[key]:path}));result.push(path);
   }
   const payload=Object.fromEntries([...input.entries()].filter(([key])=>key!=='files'));
   const target=await rpc<string>('market','listing_save',{...payload,id:l?.id,pricing,price,images:result,status});
   await qc.invalidateQueries({queryKey:['listings']});await qc.invalidateQueries({queryKey:['listing',target]});await qc.invalidateQueries({queryKey:['listing-note',target]});
   navigate(status==='available'?'/listing/'+target:'/my-listings');
  }).finally(()=>setProgress(''));
 }
 return <section className="shell section narrow"><div className="page-heading"><p className="eyebrow">Step {step} of 3</p><h1>{l?'Edit your listing':'Post your scrap'}</h1><p>Enter the general pickup area. Share an exact address in a reserved exchange.</p></div>
 <form onSubmit={submit} className="form panel">
 <div className="form" hidden={step!==1}>
  <label>Item title<input name="title" required minLength={3} maxLength={100} defaultValue={l?.title}/></label>
  <label>Description<textarea name="description" required minLength={10} maxLength={2000} defaultValue={l?.description}/></label>
  <div className="fields"><label>Category<Select name="category" values={[...new Set([...cats,...(l?[l.category]:[])])]} defaultValue={l?.category??cats[0]}/></label>
  <label>Condition<Select name="condition" values={conditions} defaultValue={l?.condition??'Good'}/></label>
  <label>Quantity<input name="quantity" type="number" min=".001" max="999999999" step=".001" required defaultValue={l?.quantity??1}/></label>
  <label>Unit<Select name="unit" values={units} defaultValue={l?.unit??'pieces'}/></label></div>
 </div>
 <div className="form" hidden={step!==2}>
  <div className="fields"><label>Price type<select value={pricing} onChange={e=>setPricing(e.target.value)}><option value="free">Free</option><option value="fixed">Fixed price</option><option value="negotiable">Negotiable</option></select></label>
  <label hidden={pricing==='free'}>Total price (₹)<input name="price" type="number" min=".01" max="1000000" step=".01" required={pricing!=='free'&&step>=2} disabled={pricing==='free'} defaultValue={l?.price?l.price/100:''}/></label></div>
  <label>Pickup area<input name="city" required={step>=2} minLength={2} maxLength={100} defaultValue={l?.city}/></label>
  <label>Pickup availability<input name="availability" maxLength={160} defaultValue={l?.availability}/></label>
  <label>Private collection instructions<textarea name="instructions" maxLength={500} defaultValue={notes}/></label>
 </div>
 <div className="form" hidden={step!==3}>
  <label>Photographs<input type="file" name="files" multiple accept="image/jpeg,image/png,image/webp" onChange={e=>{setFiles(Array.from(e.target.files??[]));setShared({});}}/></label>
  <small>{paths.length+files.length} of 6 photos selected.</small>
  {l&&<div className="thumbs">{paths.map(x=><button type="button" key={x} aria-label={'Remove photo '+(l.images.indexOf(x)+1)} onClick={()=>setPaths(paths.filter(p=>p!==x))}><ListingPhoto listing={l} index={l.images.indexOf(x)}/><span>Remove</span></button>)}</div>}
 </div>
 {progress&&<Notice>{progress}</Notice>}{act.status}
 <div className="actions">{step>1&&<button type="button" className="btn ghost" onClick={()=>setStep(step-1)}>Back</button>}
 {step<3?<button className="btn primary">Continue <ArrowRight size={16}/></button>:<><button className="btn primary" value="available" disabled={act.busy}>{l?.status==='available'?'Save changes':'Publish listing'}</button>
 {(!l||l.status==='draft')&&<button className="btn secondary" value="draft" disabled={act.busy}>Save draft</button>}
 {l?.status==='paused'&&<button className="btn secondary" value="paused" disabled={act.busy}>Save paused listing</button>}</>}</div>
 </form></section>;
}
export default function Market({mode}:{mode:'browse'|'detail'|'edit'|'mine'|'saved'}){
 if(mode==='browse')return <Browse/>;if(mode==='detail')return <Detail/>;if(mode==='edit')return <Editor/>;return <ListCollection mode={mode}/>;
}

