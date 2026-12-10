
import {useState} from 'react';
import {Link,useNavigate} from 'react-router-dom';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {ArrowUpRight,Bell,Boxes,CalendarDays,Heart,Leaf,MessageCircle,Repeat2,Settings} from 'lucide-react';
import {Bar,BarChart,CartesianGrid,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts';
import {db,get,rpc} from '../api';
import {formatDate,type Notification,type Profile} from '../domain';
import {useAuth} from '../session';
import {ActionButton,Empty,FetchState} from '../ui';

type Activity={listings:number;received:number;sent:number;unread:number;pickups:number;exchanges:number;saved:number};
type Impact={total:number;free:number;kg:number;categories:{name:string;value:number}[];months:{name:string;value:number}[]};
const links=[
 {title:'My listings',href:'/my-listings',icon:Boxes,key:'listings'}, {title:'Incoming requests',href:'/messages',icon:Repeat2,key:'received'},
 {title:'Outgoing requests',href:'/messages',icon:Repeat2,key:'sent'}, {title:'Unread messages',href:'/messages',icon:MessageCircle,key:'unread'},
 {title:'Upcoming pickups',href:'/exchanges?view=pickups',icon:CalendarDays,key:'pickups'}, {title:'Completed exchanges',href:'/exchanges',icon:Repeat2,key:'exchanges'},
 {title:'Saved items',href:'/saved',icon:Heart,key:'saved'}, {title:'Environmental impact',href:'/impact',icon:Leaf,key:null},
 {title:'Notifications',href:'/notifications',icon:Bell,key:null}, {title:'Settings',href:'/settings',icon:Settings,key:null},
] as const;
function Dashboard(){
 const {context}=useAuth();const pid=context!.profile_id!;
 const profile=useQuery({queryKey:['profiles',pid,pid],queryFn:()=>get<Profile>(db().from('profiles').select('*').eq('id',pid).single())});
 const figures=useQuery({queryKey:['workspace',pid],queryFn:()=>rpc<Activity>('insights','dashboard')});
 const feed=useQuery({queryKey:['notifications','dashboard',pid],queryFn:()=>get<Notification[]>(db().from('notifications').select('*').order('created_at',{ascending:false}).limit(4))});
 return <section className="shell section"><div className="dashboard-welcome"><div><p className="eyebrow">Your ReScrap workspace</p><h1>{profile.data?'Welcome, '+profile.data.display_name:'Dashboard'}</h1><p>Manage your materials, messages and pickups.</p></div><Link className="btn primary" to="/post">Post scrap <ArrowUpRight size={17}/></Link></div>
 <FetchState pending={figures.isPending} error={figures.error} retry={()=>void figures.refetch()}/>
 <div className="dashboard-grid">{links.map(({title,href,icon:Icon,key})=><Link key={title} className="stat-card" to={href}><Icon size={24}/>{key&&figures.data&&<strong>{figures.data[key]}</strong>}<span>{title}</span><ArrowUpRight size={17}/></Link>)}{context?.admin&&<Link className="stat-card" to="/admin"><Settings size={24}/>Administration <ArrowUpRight size={17}/></Link>}</div>
 <div className="section"><div className="section-head"><h2>Recent activity</h2><Link className="text-link" to="/notifications">All notifications</Link></div><FetchState pending={feed.isPending} error={feed.error}/>{feed.data?.length===0&&<Empty title="No recent activity"/>}
 <div className="records">{feed.data?.map(n=><Link className="panel record split" key={n.id} to={n.route}><strong>{n.title}</strong><small>{formatDate(n.created_at)}</small></Link>)}</div></div></section>;
}
function Notifications(){
 const {context}=useAuth();const pid=context!.profile_id!;const qc=useQueryClient();const navigate=useNavigate();
 const [page,setPage]=useState(0);const data=useQuery({queryKey:['notifications','page',pid,page],queryFn:()=>get<Notification[]>(db().from('notifications').select('*').order('created_at',{ascending:false}).range(page*25,(page+1)*25-1))});
 async function read(id?:string){await rpc('market','notification_read',{id});await qc.invalidateQueries({queryKey:['notifications']});}
 return <section className="shell section narrow"><div className="section-head"><h1>Notifications</h1><ActionButton className="btn secondary" task={()=>read()}>Mark all as read</ActionButton></div>
 <FetchState pending={data.isPending} error={data.error} retry={()=>void data.refetch()}/>{data.data?.length===0&&<Empty title="No notifications on this page"/>}
 <div className="records">{data.data?.map(n=><article className="panel record split" key={n.id}><div><strong>{n.title}</strong><p>{formatDate(n.created_at)}</p>{!n.read_at&&<span className="pill">Unread</span>}</div><ActionButton className="btn ghost" task={async()=>{if(!n.read_at)await read(n.id);navigate(n.route);}}>Open <ArrowUpRight size={16}/></ActionButton></article>)}</div>
 <div className="pagination">{page>0&&<button className="btn secondary" onClick={()=>setPage(page-1)}>Previous</button>}{data.data?.length===25&&<button className="btn secondary" onClick={()=>setPage(page+1)}>Next</button>}</div>
 </section>;
}
function ImpactPage(){
 const {context}=useAuth();const pid=context!.profile_id!;const [community,setCommunity]=useState(false);
 const stats=useQuery({queryKey:['impact',pid,community],queryFn:()=>rpc<Impact>('insights','impact',{community})});
 return <section className="shell section"><div className="page-heading"><h1>Environmental impact</h1><p>Material reuse based on completed ReScrap exchanges.</p></div>
 <div className="actions"><button aria-pressed={!community} className={'btn '+(!community?'primary':'secondary')} onClick={()=>setCommunity(false)}>My contributions</button><button aria-pressed={community} className={'btn '+(community?'primary':'secondary')} onClick={()=>setCommunity(true)}>Community</button></div>
 <FetchState pending={stats.isPending} error={stats.error} retry={()=>void stats.refetch()}/>
 {stats.data&&<><div className="dashboard-grid">{[[stats.data.total,'Completed exchanges'],[stats.data.free,'Free exchanges'],[Number(stats.data.kg).toLocaleString('en-IN')+' kg','Recorded weight']].map(([v,k])=><div className="stat-card" key={k}><Leaf size={20}/><strong>{v}</strong><span>{k}</span></div>)}</div>
 <p className="muted">Weight combines quantities recorded in kilograms and grams.</p>
 <div className="exchange-grid">{[{title:'Exchanges by month',data:stats.data.months},{title:'Exchanges by category',data:stats.data.categories}].map(c=><section key={c.title} className="panel"><h2>{c.title}</h2>{c.data.length?<><div className="chart" aria-hidden="true"><ResponsiveContainer width="100%" height={230}><BarChart data={c.data}><CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="name" tick={{fontSize:11}}/><YAxis allowDecimals={false}/><Tooltip/><Bar dataKey="value" fill="#059669" radius={[6,6,0,0]}/></BarChart></ResponsiveContainer></div><table><thead><tr><th scope="col">{c.title.includes('month')?'Month':'Material'}</th><th scope="col">Exchanges</th></tr></thead><tbody>{c.data.map(r=><tr key={r.name}><td>{r.name}</td><td>{r.value}</td></tr>)}</tbody></table></>:<Empty title="No completed exchanges yet"/>}</section>)}</div>
 </>}</section>;
}
export default function Workspace({mode}:{mode:string}){
 if(mode==='notifications')return <Notifications/>;if(mode==='impact')return <ImpactPage/>;return <Dashboard/>;
}

