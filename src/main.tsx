
import {Component,lazy,Suspense,useEffect,useState,type ReactNode} from 'react';
import {createRoot} from 'react-dom/client';
import {HashRouter,Link,Navigate,NavLink,Route,Routes,useLocation} from 'react-router-dom';
import {QueryClient,QueryClientProvider,useQuery} from '@tanstack/react-query';
import {ArrowRight,ArrowUpRight,Bell,Boxes,ChevronRight,Leaf,Menu,PackagePlus,Recycle} from 'lucide-react';
import {MotionConfig,motion} from 'motion/react';
import {SessionProvider,useAuth} from './session';
import {client,db,get} from './api';
import {categories,type Listing} from './domain';
import {asset,Empty,FetchState,ListingCard,Notice,Require} from './ui';
import './styles.css';

const Market=lazy(()=>import('./pages/Market'));
const Account=lazy(()=>import('./pages/Account'));
const Workspace=lazy(()=>import('./pages/Workspace'));
const Messages=lazy(()=>import('./pages/Messages'));
const Exchanges=lazy(()=>import('./pages/Exchanges'));
const Admin=lazy(()=>import('./pages/Admin'));
if(new URLSearchParams(location.search).get("flow")==="recovery" && location.hash!=="#/reset"){history.replaceState(null,"",location.pathname+location.search+"#/reset");}
const queryClient=new QueryClient({defaultOptions:{queries:{staleTime:20_000,retry:1}}});
class ErrorBoundary extends Component<{children:ReactNode},{error:boolean}>{
 state={error:false};
 static getDerivedStateFromError(){return {error:true};}
 render(){return this.state.error?<main className="shell"><Notice error>Something interrupted ReScrap. <button className="text-button" onClick={()=>location.reload()}>Reload the page</button></Notice></main>:this.props.children;}
}
function Brand(){return <Link className="brand" to="/" aria-label="ReScrap home"><span className="brand-mark"><Recycle size={22}/></span>Re<span>Scrap</span><i>.</i></Link>;}
function Header(){
 const {context,session}=useAuth();
 const {pathname}=useLocation();
 const unread=useQuery({queryKey:['notifications','count',context?.profile_id],enabled:Boolean(context?.profile_id),queryFn:async()=>{
  const result=await db().from('notifications').select('id',{head:true,count:'exact'}).is('read_at',null);
  if(result.error)throw result.error;
  return result.count??0;
 }});
 return <header className="site-header">
 <div className="nav-inner"><Brand/><nav className="main-nav" aria-label="Main">
  <NavLink to="/marketplace">Marketplace</NavLink><NavLink to="/how-it-works">How it works</NavLink><NavLink to="/about">About</NavLink>
 </nav><div className="nav-actions">
  {session&&context?.profile_id?<><Link className="btn ghost icon-btn" to="/notifications" aria-label={'Notifications'+(unread.data?' ('+unread.data+' unread)':'')}><Bell size={19}/>{Boolean(unread.data)&&<span className="alarm-dot"/>}</Link><Link className="btn secondary desktop-action" to="/dashboard">Dashboard</Link></>:<><Link className="btn ghost desktop-action" to="/signin">Sign in</Link><Link className="btn secondary desktop-action" to="/register">Create account</Link></>}
  <Link className="btn primary nav-post" to="/post"><PackagePlus size={17}/> <span>Post scrap</span></Link>
  <details className="mobile-menu" key={pathname}><summary aria-label="Open menu"><Menu size={23}/></summary><nav aria-label="Mobile"><Link to="/marketplace">Marketplace</Link><Link to="/how-it-works">How it works</Link><Link to="/about">About</Link><Link to={session?'/dashboard':'/signin'}>{session?'Dashboard':'Sign in'}</Link></nav></details>
 </div></div>
 </header>;
}
function Footer(){return <footer><div className="footer-inner"><div><Brand/><p>Your Waste. Someone’s Resource.</p></div><nav aria-label="Footer"><Link to="/marketplace">Marketplace</Link><Link to="/safety">Safety</Link><Link to="/privacy">Privacy</Link><Link to="/terms">Terms</Link></nav><span>© {new Date().getFullYear()} ReScrap</span></div></footer>;}
function Home(){
 const {context}=useAuth();
 const recent=useQuery({queryKey:['listings','recent',context?.profile_id],enabled:Boolean(client),queryFn:()=>get<Listing[]>(db().from('listings').select('*').eq('status','available').order('created_at',{ascending:false}).limit(3))});
 return <>
 <section className="hero shell">
  <motion.div className="hero-copy" initial={{opacity:0,y:12}} animate={{opacity:1,y:0}} transition={{duration:.45}}>
   <span className="hero-tag"><Leaf size={15}/> The local reuse marketplace</span>
   <h1>Give waste<br/>a <em>second life.</em></h1>
   <p>Discover reusable materials, exchange unwanted scrap and build a more sustainable community.</p>
   <div className="actions"><Link className="btn primary" to="/marketplace">Explore marketplace <ArrowUpRight size={18}/></Link><Link className="btn secondary" to="/post">Post your scrap</Link></div>
  </motion.div>
  <motion.div className="hero-art" initial={{opacity:0,scale:.98}} animate={{opacity:1,scale:1}} transition={{duration:.55}}>
   <img src={asset('hero.png')} alt="Reclaimed wood, metal and recycled glass on a workshop table" fetchPriority="high" onError={e=>{e.currentTarget.hidden=true;}}/>
   <div className="hero-frame" aria-hidden="true"/><span className="hero-stamp" aria-hidden="true"><Recycle size={39}/></span>
   <div className="hero-caption"><span className="caption-icon"><Boxes size={20}/></span><div><strong>Materials worth keeping</strong><span>Find them in your neighbourhood</span></div></div>
  </motion.div>
 </section>
 <section className="shell section"><div className="section-head"><div><p className="eyebrow">Find what you need</p><h2>Browse by material</h2></div><Link className="text-link" to="/marketplace">All materials <ArrowUpRight size={17}/></Link></div>
  <div className="categories">{categories.slice(0,8).map((name,i)=><Link key={name} className="category-tile" to={'/marketplace?category='+encodeURIComponent(name)}><span aria-hidden="true">{['▤','◇','▧','▱','▣','⌁','◈','⊞'][i]}</span>{name}<ChevronRight size={15}/></Link>)}</div>
 </section>
 {client&&<section className="shell section"><div className="section-head"><h2>Recently listed</h2><Link className="text-link" to="/marketplace">See all <ArrowUpRight size={16}/></Link></div>
  <FetchState pending={recent.isPending} error={recent.error} retry={()=>void recent.refetch()}/>
  {recent.data?.length===0&&<Empty title="The marketplace is ready for its first listing"><Link to="/post">Post an item</Link></Empty>}
  <div className="listing-grid">{recent.data?.map(l=><ListingCard key={l.id} listing={l}/>)}</div>
 </section>}
 <section className="shell section"><HowContent/></section>
 <section className="shell section"><div className="callout"><div><h2>Put good materials back to work.</h2><p>Give an item away, set a price, or make a deal with someone local.</p></div><Link className="btn primary" to="/register">Create an account <ArrowRight size={18}/></Link></div></section>
 </>;
}
function HowContent(){return <><h2>How ReScrap works</h2><div className="steps">{[['List or discover','Post reusable material with photos and a pickup area, or search nearby listings.'],['Make an arrangement','Message the seller, request the item or negotiate the price.'],['Collect and confirm','Agree on the pickup and confirm collection from both accounts.']].map(([title,body])=><article key={title}><h3>{title}</h3><p>{body}</p></article>)}</div></>;}
function Info({page}:{page:string}){
 if(page==='how-it-works')return <section className="shell section"><HowContent/><div className="prose"><h2>Frequently asked questions</h2><details><summary>How do I pay for a listing?</summary><p>Arrange payment directly with the seller. ReScrap records the agreed amount and coordinates pickup.</p></details><details><summary>Can the same account buy and sell?</summary><p>Yes. You can post listings, message sellers and send requests from the same account.</p></details></div></section>;
 const pages:Record<string,[string,string[]]>={about:['About ReScrap',['ReScrap connects households, students, workshops and local businesses that have surplus materials with people who can reuse them.','Our marketplace supports free exchanges, fixed-price listings and negotiated offers.']],safety:['Pickup and listing safety',['Keep discussions in ReScrap and use a public or otherwise safe pickup location whenever possible. Inspect the material before arranging payment.','Hazardous chemicals, medical waste, explosives, stolen goods and dangerous regulated materials are prohibited. Use the report option on a listing or conversation if you see a concern.']],privacy:['Privacy',['Public listings show the pickup area and listing details. Exact pickup details are shared with the participants in an exchange.','Your email address stays in the authentication system. Use Settings to manage your public profile and notification preferences.']],terms:['Marketplace terms',['Create accurate listings for materials you have authority to exchange and follow applicable laws.','Users arrange payment and pickup directly. ReScrap provides listing, communication and pickup coordination tools.']]};
 const [heading,body]=pages[page];return <article className="shell section prose"><h1>{heading}</h1>{body.map(p=><p key={p}>{p}</p>)}</article>;
}
function StartupIntro(){
 const [visible,setVisible]=useState(()=>!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
 useEffect(()=>{
  if(!visible)return;
  const dismiss=()=>setVisible(false);
  const timeout=window.setTimeout(dismiss,1200);
  window.addEventListener('keydown',dismiss,{once:true});
  return ()=>{
   window.clearTimeout(timeout);
   window.removeEventListener('keydown',dismiss);
  };
 },[visible]);
 if(!visible)return null;
 return <div className="startup-intro" aria-hidden="true">
  <div className="startup-brand">
   <span className="startup-symbol"><Recycle size={38}/></span>
   <strong>Re<span>Scrap</span>.</strong>
   <span className="startup-track"/>
  </div>
 </div>;
}
function App(){
 const routerLocation=useLocation();
 const transitionPath=routerLocation.pathname.replace(/^\/(messages|exchanges)\/[^/]+\/?$/,'/$1');
 useEffect(()=>{window.scrollTo({top:0});},[routerLocation.pathname]);
 return <><StartupIntro/><a className="skip" href="#page-content" onClick={e=>{e.preventDefault();document.getElementById('page-content')?.focus();}}>Skip to content</a><Header/><main id="page-content" tabIndex={-1}>
 <Suspense fallback={<div className="shell section"><FetchState pending error={null}/></div>}>
 <div className="route-content" key={transitionPath}><Routes><Route index element={<Home/>}/>
 {['how-it-works','about','safety','privacy','terms'].map(p=><Route key={p} path={p} element={<Info page={p}/>}/>)}
 <Route path="demo" element={<Navigate to="/marketplace" replace/>}/>
 <Route path="marketplace" element={<Market mode="browse"/>}/><Route path="listing/:id" element={<Market mode="detail"/>}/>
 <Route path="post" element={<Require><Market mode="edit"/></Require>}/><Route path="post/:id" element={<Require><Market mode="edit"/></Require>}/>
 <Route path="my-listings" element={<Require><Market mode="mine"/></Require>}/><Route path="saved" element={<Require><Market mode="saved"/></Require>}/>
 {['signin','register','forgot','reset','profile/:id','settings'].map(path=><Route key={path} path={path} element={path==='settings'?<Require><Account mode={path}/></Require>:<Account key={path} mode={path}/>}/>)}
 {['dashboard','impact','notifications'].map(path=><Route key={path} path={path} element={<Require><Workspace mode={path}/></Require>}/>)}
 <Route path="messages/:id?" element={<Require><Messages/></Require>}/><Route path="exchanges/:id?" element={<Require><Exchanges/></Require>}/>
 <Route path="admin" element={<Require><Admin/></Require>}/>
 <Route path="*" element={<Empty title="Page unavailable"><Link to="/">Return home</Link></Empty>}/></Routes></div>
 </Suspense></main><Footer/></>;
}
createRoot(document.getElementById('root')!).render(<ErrorBoundary><QueryClientProvider client={queryClient}><SessionProvider><MotionConfig reducedMotion="user"><HashRouter><App/></HashRouter></MotionConfig></SessionProvider></QueryClientProvider></ErrorBoundary>);

