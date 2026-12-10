
import {useState} from 'react';
import {Link} from 'react-router-dom';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {db,get,rpc} from '../api';
import {formatDate,priceLabel,type Exchange,type Listing} from '../domain';
import {useAuth} from '../session';
import {ActionButton,Empty,FetchState,Submit} from '../ui';

type AdminUser={id:string;display_name:string;city:string;suspended:boolean;admin:boolean};
type AdminReport={id:string;target_id:string;target_type:string;reason:string;status:string;created_at:string};
type Log={id:number;action:string;target_id:string;created_at:string};
type Overview={users:number;listings:number;available:number;reserved:number;open_reports:number;free:number;paid:number;active_users:number;materials:{name:string;value:number}[];workspaces:{id:string;expires_at:string}[]};
const tabs=['Overview','Users','Listings','Categories','Reports','Exchanges','Demo workspaces','Audit log'];
const queryFields:Record<string,{table:string;fields:string;sort:string}>={
 Listings:{table:'listings',fields:'id,title,status,city,created_at',sort:'created_at'},
 Categories:{table:'categories',fields:'name,active',sort:'name'},
 Reports:{table:'reports',fields:'id,target_id,target_type,reason,status,created_at',sort:'created_at'},
 Exchanges:{table:'transactions',fields:'id,status,price,created_at,listings(title)',sort:'created_at'},
 'Audit log':{table:'audit_logs',fields:'id,action,target_id,created_at',sort:'id'}
};
export default function Admin(){
 const {context}=useAuth();
 if(!context?.admin)return <section className="shell section"><Empty title="Administrator access required"><Link to="/dashboard">Dashboard</Link></Empty></section>;
 return <Panel pid={context.profile_id!}/>;
}
function Panel({pid}:{pid:string}){
 const [tab,setTab]=useState('Overview');const [page,setPage]=useState(0);const qc=useQueryClient();
 const overview=useQuery({queryKey:['admin','overview',pid],queryFn:()=>rpc<Overview>('insights','overview')});
 const data=useQuery({queryKey:['admin',tab,pid,page],enabled:Boolean(queryFields[tab]||tab==='Users'),queryFn:()=>{
  if(tab==='Users')return rpc<AdminUser[]>('insights','users',{offset:page*50});
  const {table,fields,sort}=queryFields[tab];
  return get<unknown[]>(db().from(table).select(fields).order(sort,{ascending:tab==='Categories'}).range(page*50,(page+1)*50-1));
 }});
 async function change(op:string,p:Record<string,unknown>){
  await rpc('insights',op,p);
  await Promise.all(['admin','listings','categories','listing','transactions'].map(k=>qc.invalidateQueries({queryKey:[k]})));
 }
 const stats=overview.data;
 const count=data.data?.length;
 return <section className="shell section"><div className="section-head"><h1>Administration</h1><Link className="btn secondary" to="/dashboard">Dashboard</Link></div>
 <nav className="tab-row" aria-label="Administration">{tabs.map(v=><button className={'btn '+(v===tab?'primary':'secondary')} aria-pressed={tab===v} key={v} onClick={()=>{setTab(v);setPage(0);}}>{v}</button>)}</nav>
 {['Overview','Demo workspaces'].includes(tab)?<FetchState pending={overview.isPending} error={overview.error} retry={()=>void overview.refetch()}/>:<FetchState pending={data.isPending} error={data.error} retry={()=>void data.refetch()}/>}
 {tab==='Overview'&&stats&&<><div className="dashboard-grid">{[[stats.users,'Registered users'],[stats.active_users,'Active users (30 days)'],[stats.listings,'Listings'],[stats.available,'Available'],[stats.reserved,'Reserved'],[stats.free,'Completed free exchanges'],[stats.paid,'Completed paid exchanges'],[stats.open_reports,'Open reports']].map(([v,k])=><div className="stat-card" key={k}><strong>{v}</strong><span>{k}</span></div>)}</div><section className="panel"><h2>Listings by material</h2>{stats.materials.length?<table><thead><tr><th>Category</th><th>Listings</th></tr></thead><tbody>{stats.materials.map(m=><tr key={m.name}><td>{m.name}</td><td>{m.value}</td></tr>)}</tbody></table>:<p>No published material data yet.</p>}</section></>}
 {tab==='Categories'&&<div className="panel"><h2>Add or activate a category</h2><Submit label="Save category" task={d=>change('category',{name:d.get('name'),active:true})}><label>Name<input name="name" maxLength={60} required/></label></Submit></div>}
 {count===0&&<Empty title={'No '+tab.toLowerCase()+' on this page'}/>}
 <div className="records">
 {tab==='Users'&&(data.data as AdminUser[]|undefined)?.map(u=><article className="panel record split" key={u.id}><div><Link to={'/profile/'+u.id}>{u.display_name}</Link><p>{u.city} · {u.admin?'Administrator':u.suspended?'Suspended':'Active'}</p></div>{!u.admin&&<ActionButton className="btn secondary" task={()=>change('user',{id:u.id,suspended:!u.suspended})}>{u.suspended?'Restore access':'Suspend'}</ActionButton>}</article>)}
 {tab==='Listings'&&(data.data as Listing[]|undefined)?.map(l=><article className="panel record split" key={l.id}><div><Link to={'/listing/'+l.id}>{l.title}</Link><p>{l.city} · {l.status}</p></div>{['draft','paused','available'].includes(l.status)&&<ActionButton className="btn secondary" task={async()=>{if(confirm('Archive this listing?'))await change('archive',{id:l.id});}}>Archive</ActionButton>}</article>)}
 {tab==='Categories'&&(data.data as {name:string;active:boolean}[]|undefined)?.map(c=><article className="panel record split" key={c.name}><strong>{c.name}</strong><ActionButton className="btn secondary" task={()=>change('category',{name:c.name,active:!c.active})}>{c.active?'Deactivate':'Activate'}</ActionButton></article>)}
 {tab==='Reports'&&(data.data as AdminReport[]|undefined)?.map(r=><article className="panel record" key={r.id}><div className="split"><strong>{r.target_type} report</strong><span className="pill">{r.status}</span><small>{formatDate(r.created_at)}</small></div><p className="long-text">{r.reason}</p>
 {r.target_type!=='conversation'&&<Link className="text-link" to={(r.target_type==='transaction'?'/exchanges/':'/'+r.target_type+'/')+r.target_id}>View record</Link>}
 {r.target_type==='conversation'&&<small>Conversation reference {r.target_id}</small>}
 {r.status==='open'&&<div className="actions">{['resolved','dismissed'].map(v=><ActionButton key={v} className="btn secondary" task={()=>change('report',{id:r.id,status:v})}>{v==='resolved'?'Resolve':'Dismiss'}</ActionButton>)}</div>}</article>)}
 {tab==='Exchanges'&&(data.data as Exchange[]|undefined)?.map(x=><article className="panel record split" key={x.id}><div><Link to={'/exchanges/'+x.id}>{x.listings?.title??'Material exchange'}</Link><p>{x.status} · {priceLabel(x.price)}</p></div>{x.status==='disputed'&&<ActionButton className="btn secondary" task={async()=>{if(confirm('Resolve this dispute by cancelling the exchange?'))await change('dispute',{id:x.id});}}>Resolve and release listing</ActionButton>}</article>)}
 {tab==='Demo workspaces'&&stats?.workspaces.length===0&&<Empty title="No demo workspaces"/>}
 {tab==='Demo workspaces'&&stats?.workspaces.map(w=><article className="panel record split" key={w.id}><div><span className="mono">{w.id}</span><p>Expires {formatDate(w.expires_at)}</p></div>{Date.parse(w.expires_at)>Date.now()&&<ActionButton className="btn secondary" task={async()=>{if(confirm('Close this demo now?'))await change('expire_demo',{id:w.id});}}>Close demo</ActionButton>}</article>)}
 {tab==='Audit log'&&(data.data as Log[]|undefined)?.map(l=><article className="panel record split" key={l.id}><div><strong>{l.action.replaceAll('_',' ')}</strong><p>{l.target_id}</p></div><small>{formatDate(l.created_at)}</small></article>)}
 </div>
 {queryFields[tab]||tab==='Users'?<div className="pagination">{page>0&&<button className="btn secondary" onClick={()=>setPage(page-1)}>Previous</button>}{count===50&&<button className="btn secondary" onClick={()=>setPage(page+1)}>Next</button>}</div>:null}</section>;
}

