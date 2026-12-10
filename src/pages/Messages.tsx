
import {useEffect,useRef,useState} from 'react';
import {Link,useParams,useSearchParams} from 'react-router-dom';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {ArrowLeft,Paperclip,Send} from 'lucide-react';
import type {RealtimeChannel} from '@supabase/supabase-js';
import {db,get,rpc,uploadImage,useImage} from '../api';
import {formatDate,priceLabel,safeText,toPaise,type Conversation,type Exchange,type Message,type Offer,type Profile} from '../domain';
import {useAuth} from '../session';
import {ActionButton,Empty,FetchState,Notice,Report,Submit,useAction} from '../ui';

const conversationFields='*,listings(id,title,status,pricing,price)';
export default function Messages(){
 const {id}=useParams();const {context}=useAuth();const pid=context!.profile_id!;
 const [q,setQ]=useState('');
 const [page,setPage]=useState(0);
 const list=useQuery({queryKey:['conversations',pid,page],queryFn:()=>get<Conversation[]>(db().from('conversations').select(conversationFields).order('created_at',{ascending:false}).range(page*50,page*50+49))});
 const selected=useQuery({queryKey:['conversations',pid,id],enabled:Boolean(id),queryFn:()=>get<Conversation|null>(db().from('conversations').select(conversationFields).eq('id',id!).maybeSingle())});
 const userIds=[...new Set((list.data??[]).map(c=>c.buyer_id===pid?c.seller_id:c.buyer_id))];
 const people=useQuery({queryKey:['profiles','chat',userIds,pid],enabled:Boolean(userIds.length),queryFn:()=>get<Profile[]>(db().from('profiles').select('id,display_name').in('id',userIds))});
 const badge=useQuery({queryKey:['unread',pid,userIds,list.data?.map(c=>[c.id,c.buyer_read_at,c.seller_read_at])],enabled:Boolean(list.data?.length),queryFn:async()=>{
   const flags=await Promise.all((list.data??[]).map(async(c)=>{
    let request=db().from('messages').select('id',{head:true,count:'exact'}).eq('conversation_id',c.id).neq('sender_id',pid);
    const read=c.buyer_id===pid?c.buyer_read_at:c.seller_read_at;
    if(read)request=request.gt('created_at',read);
    const r=await request;if(r.error)throw new Error(r.error.message);return [c.id,r.count??0] as const;
   }));return Object.fromEntries(flags);
 }});
 const shown=list.data?.filter(c=>{
  const person=people.data?.find(p=>p.id===(c.buyer_id===pid?c.seller_id:c.buyer_id));
  return ((c.listings?.title??'')+' '+(person?.display_name??'')).toLowerCase().includes(q.trim().toLowerCase());
 });
 return <section className="shell section"><div className="section-head"><h1>Messages</h1><Link className="btn secondary" to="/dashboard">Dashboard</Link></div>
 <div className={'chat panel '+(id?'chat-selected':'')}><aside className="chat-side"><label>Search these conversations<input value={q} onChange={e=>setQ(e.target.value)} type="search"/></label>
 <FetchState pending={list.isPending} error={list.error} retry={()=>void list.refetch()}/>
 {shown?.map(c=><Link className={'chat-link '+(c.id===id?'selected':'')} to={'/messages/'+c.id} key={c.id}><strong>{people.data?.find(p=>p.id===(c.buyer_id===pid?c.seller_id:c.buyer_id))?.display_name??'Member'}</strong><span>{c.listings?.title??'Listing'}</span>{Boolean(badge.data?.[c.id])&&<span className="pill">{badge.data?.[c.id]} unread</span>}</Link>)}
 {shown?.length===0&&<Empty title="No conversations found"/>}
 <div className="actions">{page>0&&<button className="btn ghost" onClick={()=>setPage(page-1)}>Previous</button>}{list.data?.length===50&&<button className="btn ghost" onClick={()=>setPage(page+1)}>Next</button>}</div></aside>
 <div className="chat-body">{!id?<Empty title="Choose a conversation"><Link to="/marketplace">Find materials</Link></Empty>:selected.data?<ConversationView key={id} c={selected.data} pid={pid}/>:<>
 <Link className="text-link" to="/messages"><ArrowLeft size={16}/> Conversations</Link><FetchState pending={selected.isPending} error={selected.error} retry={()=>void selected.refetch()}/>{selected.data===null&&<Empty title="Conversation unavailable"/>}</>}</div>
 </div></section>;
}
function MessageLine({m,pid,read}:{m:Message;pid:string;read:string|null}){
 const photo=useImage('rescrap-chat',m.attachment,pid);
 return <article className={'bubble '+(m.sender_id===pid?'own':'')}>
 {m.body&&<p className="long-text">{m.body}</p>}{photo.data&&<a href={photo.data} target="_blank" rel="noreferrer"><img src={photo.data} alt="Message attachment" loading="lazy"/></a>}
 {m.attachment&&photo.error&&<small>Attachment unavailable</small>}
 <small>{formatDate(m.created_at)} {m.sender_id===pid&&(read&&new Date(read)>=new Date(m.created_at)?'· Read':'· Sent')}</small></article>;
}
function ConversationView({c,pid}:{c:Conversation;pid:string}){
 const {context}=useAuth(), qc=useQueryClient();const [params]=useSearchParams();
 const other=c.seller_id===pid?c.buyer_id:c.seller_id;
 const myRead=c.seller_id===pid?c.seller_read_at:c.buyer_read_at;
 const theirRead=c.seller_id===pid?c.buyer_read_at:c.seller_read_at;
 const blocked=context?.blocks.includes(other);
 const person=useQuery({queryKey:['profiles',other,pid],queryFn:()=>get<Profile|null>(db().from('profiles').select('id,display_name').eq('id',other).maybeSingle())});
 const [limit,setLimit]=useState(40);
 const messages=useQuery({queryKey:['messages',c.id,pid,limit],enabled:!blocked,queryFn:async()=>{
  const events=await get<Message[]>(db().from('messages').select('*').eq('conversation_id',c.id).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(limit));
  return events.slice().reverse();
 }});
 const offers=useQuery({queryKey:['offers',c.id,pid],enabled:!blocked,queryFn:()=>get<Offer[]>(db().from('offers').select('*').eq('conversation_id',c.id).order('created_at',{ascending:false}).limit(60))});
 const exchanges=useQuery({queryKey:['transactions',c.id,pid],queryFn:()=>get<Exchange[]>(db().from('transactions').select('id,status,price').eq('conversation_id',c.id).order('created_at',{ascending:false}).limit(10))});
 const latest=messages.data?.at(-1);
 const latestIncoming=messages.data?.findLast(m=>m.sender_id!==pid);
 const lastReadRequest=useRef('');
 useEffect(()=>{
  if(!latestIncoming||(myRead&&new Date(myRead)>=new Date(latestIncoming.created_at))||lastReadRequest.current===latestIncoming.id)return;
  lastReadRequest.current=latestIncoming.id;
  void rpc('market','read',{conversation:c.id,through:latestIncoming.created_at})
   .then(()=>{void qc.invalidateQueries({queryKey:['conversations']});}).catch(()=>{lastReadRequest.current='';});
 },[c.id,myRead,latestIncoming,qc]);
 const chatLog=useRef<HTMLDivElement>(null);
 useEffect(()=>{const el=chatLog.current;if(el)el.scrollTop=el.scrollHeight;},[latest?.id]);
 const [typing,setTyping]=useState(false);
 const channel=useRef<RealtimeChannel|null>(null);
 const lastTyped=useRef(0);
 useEffect(()=>{
  if(blocked)return;
  let timeout:ReturnType<typeof setTimeout>;
  const api=db();
  const subscribed=api.channel('typing:'+c.id,{config:{private:true}}).on('broadcast',{event:'typing'},()=>{
   setTyping(true);clearTimeout(timeout);timeout=setTimeout(()=>setTyping(false),2000);
  }).subscribe();
  channel.current=subscribed;
  return()=>{channel.current=null;clearTimeout(timeout);void api.removeChannel(subscribed);};
 },[c.id,blocked]);
 const [draft,setDraft]=useState('');
 const [file,setFile]=useState<File|null>(null);
 const [fileKey,setFileKey]=useState(0);
 const attempt=useRef<{id:string;body:string;file:File|null;attachment?:string}|null>(null);
 const action=useAction();
 const pending=offers.data?.find(o=>o.status==='pending');
 const counterable=c.listings?.pricing==='negotiable';
 const canRequest=c.buyer_id===pid&&c.listings?.status==='available'&&!pending;
 async function send(){
  const body=draft.trim();if(!body&&!file)throw new Error('Write a message or choose a photograph.');
  if(!attempt.current||attempt.current.body!==body||attempt.current.file!==file)attempt.current={id:crypto.randomUUID(),body,file};
  const message=attempt.current;
  if(file&&!message.attachment)message.attachment=await uploadImage('rescrap-chat',pid,file,c.id);
  await rpc('market','message',{id:message.id,conversation:c.id,body,attachment:message.attachment});
  attempt.current=null;setDraft('');setFile(null);setFileKey(k=>k+1);await qc.invalidateQueries({queryKey:['messages',c.id]});
 }
 async function offer(amount?:number,parent?:string){
  await rpc('exchange','offer',{id:crypto.randomUUID(),conversation:c.id,price:amount,parent});await qc.invalidateQueries({queryKey:['offers',c.id]});
 }
 async function decide(id:string,value:string){
  await rpc('exchange','offer_action',{id,conversation:c.id,action:value});
  await Promise.all(['offers','transactions','listing','listings','conversations'].map(k=>qc.invalidateQueries({queryKey:[k]})));
 }
 return <><div className="chat-top"><Link className="text-link" to="/messages"><ArrowLeft size={16}/> Conversations</Link>
 <h2>{person.data?.display_name??'Member'}</h2>
 <Link className="text-link" to={'/listing/'+c.listing_id}>{c.listings?.title??'View listing'}</Link>
 <div className="actions"><Report type="conversation" id={c.id}/><Link className="btn ghost" to={'/profile/'+other}>View member</Link></div></div>
 {blocked?<Notice>This conversation is blocked. Manage blocked members in <Link to="/settings">Settings</Link>.</Notice>:<>
 <div className="chat-log" ref={chatLog} role="log" aria-label="Conversation history">
 <FetchState pending={messages.isPending} error={messages.error} retry={()=>void messages.refetch()}/>
 {messages.data?.length===limit&&<button className="btn secondary" onClick={()=>setLimit(limit+40)}>Load older messages</button>}
 {messages.data?.length===0&&<p className="muted">Start the conversation with a message.</p>}
 {messages.data?.map(m=><MessageLine key={m.id} m={m} pid={pid} read={theirRead}/>)}
 </div>
 {typing&&<p className="typing" aria-live="polite">{person.data?.display_name??'The other member'} is typing…</p>}
 <form className="composer" onSubmit={e=>{e.preventDefault();void action.run(send);}}>
 <input aria-label="Message" maxLength={2000} value={draft} onChange={e=>{
  setDraft(e.target.value);if(Date.now()-lastTyped.current>1100&&e.target.value){lastTyped.current=Date.now();void channel.current?.send({type:'broadcast',event:'typing',payload:{}});}
 }} placeholder="Write a message"/>
 <label className="btn secondary icon-btn upload-chat"><Paperclip size={17}/><span className="sr-only">Attach image</span><input key={fileKey} type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setFile(e.target.files?.[0]??null)}/></label>
 <button className="btn primary icon-btn" aria-label="Send message" disabled={action.busy||(!draft.trim()&&!file)}><Send size={17}/></button></form>
 {action.busy&&<Notice>Sending…</Notice>}{file&&<span className="muted">{file.name} <button type="button" className="text-button" onClick={()=>{setFile(null);setFileKey(k=>k+1);}}>Remove</button></span>}{action.status}
 <div className="chat-offers"><h3>Offers and requests</h3><FetchState pending={offers.isPending} error={offers.error} retry={()=>void offers.refetch()}/>
 {canRequest&&<div className="actions"><ActionButton className="btn secondary" task={()=>offer()} success="Request sent.">Request at listed price</ActionButton></div>}
 {canRequest&&counterable&&<details open={params.get('offer')==='1'||undefined}><summary>Make an offer</summary><Submit label="Send offer" task={d=>offer(toPaise(safeText(d.get('price'))))}><label>Amount (₹)<input type="number" name="price" required min=".01" max="1000000" step=".01"/></label></Submit></details>}
 {offers.data?.map(o=><article className="record" key={o.id}><div className="split"><strong>{priceLabel(o.price)}</strong><span className="pill">{o.status}</span><small>{o.proposer_id===pid?'You':'Other member'} · {formatDate(o.created_at)}</small></div>
 {o.status==='pending'&&<><div className="actions">
 {o.proposer_id===pid?<ActionButton className="btn secondary" task={()=>decide(o.id,'withdrawn')}>Withdraw</ActionButton>:<>
 {pid===c.seller_id?<ActionButton className="btn primary" task={()=>decide(o.id,'accepted')}>Accept and reserve</ActionButton>:counterable&&<ActionButton className="btn primary" task={()=>offer(o.price,o.id)} success="Price agreed. The seller can now reserve the listing.">Agree to price</ActionButton>}
 <ActionButton className="btn secondary" task={()=>decide(o.id,'rejected')}>Reject</ActionButton></>}</div>
 {o.proposer_id!==pid&&counterable&&<details><summary>Send counteroffer</summary><Submit label="Counteroffer" task={d=>offer(toPaise(safeText(d.get('price'))),o.id)}><label>Amount (₹)<input name="price" type="number" min=".01" max="1000000" step=".01" required/></label></Submit></details>}</>}</article>)}
 </div></>}
 {exchanges.data?.map(x=><Link className="chat-link" key={x.id} to={'/exchanges/'+x.id}>Exchange · {x.status} · {priceLabel(x.price)}</Link>)}
 </>;
}

