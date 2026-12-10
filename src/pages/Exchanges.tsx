
import {useState} from 'react';
import {Link,useParams,useSearchParams} from 'react-router-dom';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {CalendarDays,CheckCircle2,MapPin} from 'lucide-react';
import {db,get,rpc} from '../api';
import {formatDate,priceLabel,safeText,type Exchange,type Pickup,type Review} from '../domain';
import {useAuth} from '../session';
import {ActionButton,Empty,FetchState,Notice,Submit} from '../ui';

const fields='*,listings(title),conversations(id,buyer_id,seller_id)';
const labels=['Reserved','Pickup proposed','Pickup confirmed','Collection confirmed'];
export default function Exchanges(){
 const {id}=useParams();const {context}=useAuth();const pid=context!.profile_id!;
 return <section className="shell section"><div className="section-head"><h1>{id?'Exchange details':'Exchanges'}</h1><Link className="btn secondary" to={id?'/exchanges':'/dashboard'}>{id?'All exchanges':'Dashboard'}</Link></div>
 {id?<ExchangeDetail key={id} id={id} pid={pid}/>:<ExchangeList pid={pid}/>}</section>;
}
function ExchangeList({pid}:{pid:string}){
 const [params,setParams]=useSearchParams();const pickups=params.get('view')==='pickups';
 const [page,setPage]=useState(0);
 const data=useQuery({queryKey:['transactions','mine',pid,pickups,page],queryFn:()=>{
  let query=db().from('transactions').select(fields).order('created_at',{ascending:false});
  if(pickups)query=query.in('status',['pickup proposed','pickup confirmed','awaiting completion']);
  return get<Exchange[]>(query.range(page*20,(page+1)*20-1));
 }});
 return <><div className="actions"><button className={'btn '+(!pickups?'primary':'secondary')} onClick={()=>{setPage(0);setParams({});}}>All exchanges</button><button className={'btn '+(pickups?'primary':'secondary')} onClick={()=>{setPage(0);setParams({view:'pickups'});}}>Pickups</button></div>
 <FetchState pending={data.isPending} error={data.error} retry={()=>void data.refetch()}/>
 {data.data?.length===0&&<Empty title={pickups?'No open pickup arrangements':'No exchanges on this page'}><Link to="/marketplace">Browse marketplace</Link></Empty>}
 <div className="records">{data.data?.map(t=><Link className="panel record split" key={t.id} to={'/exchanges/'+t.id}><div><strong>{t.listings?.title??'Material exchange'}</strong><p>{t.conversations?.buyer_id===pid?'Buying':'Selling'} · {priceLabel(t.price)} · {t.quantity} {t.unit}</p></div><span className="pill">{t.status}</span></Link>)}</div>
 <div className="pagination">{page>0&&<button className="btn secondary" onClick={()=>setPage(page-1)}>Previous</button>}{data.data?.length===20&&<button className="btn secondary" onClick={()=>setPage(page+1)}>Next</button>}</div>
 </>;
}
function ExchangeDetail({id,pid}:{id:string;pid:string}){
 const qc=useQueryClient();
 const exchange=useQuery({queryKey:['transactions',id,pid],queryFn:()=>get<Exchange|null>(db().from('transactions').select(fields).eq('id',id).maybeSingle())});
 const pickups=useQuery({queryKey:['pickup_proposals',id,pid],enabled:Boolean(exchange.data),queryFn:()=>get<Pickup[]>(db().from('pickup_proposals').select('*').eq('transaction_id',id).order('created_at',{ascending:false}).limit(20))});
 const reviews=useQuery({queryKey:['reviews','exchange',id,pid],enabled:exchange.data?.status==='completed',queryFn:()=>get<Review[]>(db().from('reviews').select('*').eq('transaction_id',id))});
 const x=exchange.data;
 async function action(op:string,data:Record<string,unknown>={}){
  await rpc('exchange',op,{id,...data});
  await Promise.all(['transactions','pickup_proposals','listings','listing','reviews','impact','workspace'].map(k=>qc.invalidateQueries({queryKey:[k]})));
 }
 if(!x)return <><FetchState pending={exchange.isPending} error={exchange.error} retry={()=>void exchange.refetch()}/>{exchange.data===null&&<Empty title="This exchange is unavailable"/>}</>;
 const member=x.conversations?.buyer_id===pid||x.conversations?.seller_id===pid;
 const isBuyer=x.conversations?.buyer_id===pid;
 const pickup=pickups.data?.find(q=>q.status==='accepted'||q.status==='pending');
 const canSchedule=['reserved','pickup proposed','pickup confirmed'].includes(x.status);
 const handover=x.status==='pickup confirmed'||x.status==='awaiting completion';
 const myConfirmation=isBuyer?x.buyer_confirmed:x.seller_confirmed;
 const reviewed=reviews.data?.some(r=>r.reviewer_id===pid);
 const steps:Record<string,number>={reserved:1,'pickup proposed':2,'pickup confirmed':3,'awaiting completion':3,completed:4};
 const minTime=new Date(Date.now()-new Date().getTimezoneOffset()*60_000+60_000).toISOString().slice(0,16);
 return <div className="exchange-grid">
 <div className="panel form"><div className="split"><h2>{x.listings?.title??'Material exchange'}</h2><span className="pill">{x.status}</span></div><p className="product-price">{priceLabel(x.price)}</p><p>{x.quantity} {x.unit} · {isBuyer?'Buyer':'Seller'}</p>
 {x.price>0&&<Notice>Arrange payment directly with the other participant. ReScrap records the agreed price.</Notice>}
 <Link className="btn secondary" to={'/messages/'+x.conversation_id}>Open conversation</Link>
 {steps[x.status]&&<ol className="timeline">{labels.map((l,i)=><li key={l} className={steps[x.status]>i?'done':''}><CheckCircle2 size={17}/>{l}</li>)}</ol>}
 <div className="split"><span>Buyer confirmed {x.buyer_confirmed?'✓':'—'}</span><span>Seller confirmed {x.seller_confirmed?'✓':'—'}</span></div>
 {member&&handover&&!myConfirmation&&<ActionButton className="btn primary" task={()=>action('collect')}>Confirm collection</ActionButton>}
 {member&&canSchedule&&<ActionButton className="btn danger" task={async()=>{if(confirm('Cancel this exchange and release the listing?'))await action('cancel');}}>Cancel exchange</ActionButton>}
 {member&&(canSchedule||handover)&&<details><summary>Report a dispute</summary><Submit label="Submit dispute" task={d=>action('dispute',{reason:safeText(d.get('reason'))})}><label>Describe the disagreement<textarea name="reason" minLength={8} maxLength={1000} required/></label></Submit></details>}
 {member&&x.status==='completed'&&(reviewed?<Notice>You reviewed this exchange.</Notice>:<details><summary>Review the other member</summary>
 <Submit label="Post review" task={d=>action('review',{rating:Number(d.get('rating')),body:safeText(d.get('body'))})}><label>Rating<select name="rating" defaultValue="5">{[5,4,3,2,1].map(r=><option value={r} key={r}>{r} of 5 stars</option>)}</select></label><label>Review<textarea name="body" required maxLength={1000}/></label></Submit></details>)}
 </div>
 <div className="panel form"><h2>Pickup</h2><FetchState pending={pickups.isPending} error={pickups.error} retry={()=>void pickups.refetch()}/>
 {pickup?<article className="record"><p className="muted"><CalendarDays size={17}/>{formatDate(pickup.scheduled_at)}</p><p className="muted"><MapPin size={17}/>{pickup.address}</p>{pickup.instructions&&<p className="long-text">{pickup.instructions}</p>}
 {pickup.status==='pending'&&pickup.proposer_id!==pid&&member&&<ActionButton className="btn primary" task={()=>action('pickup_accept',{proposal:pickup.id})}>Accept pickup</ActionButton>}
 {pickup.status==='pending'&&pickup.proposer_id===pid&&<p>Waiting for the other member to accept.</p>}</article>:<p className="muted">No active pickup time.</p>}
 {member&&canSchedule&&<details open={!pickup||undefined}><summary>{pickup?'Reschedule pickup':'Propose pickup'}</summary><Submit label={pickup?'Send new time':'Propose pickup'} task={d=>{
  const local=new Date(safeText(d.get('time')));if(!Number.isFinite(local.getTime())||local.getTime()<=Date.now())throw new Error('Choose a future pickup time.');
  return action('pickup',{time:local.toISOString(),address:safeText(d.get('address')),instructions:safeText(d.get('instructions'))});
 }}><label>Pickup date and time<input type="datetime-local" name="time" min={minTime} required/></label>
 <label>Exact pickup address<input name="address" required minLength={3} maxLength={350} defaultValue={pickup?.address}/></label><label>Collection instructions<textarea name="instructions" maxLength={500} defaultValue={pickup?.instructions}/></label></Submit></details>}
 </div></div>;
}

