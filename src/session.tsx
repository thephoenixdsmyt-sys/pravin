
import {createContext,useContext,useEffect,useState,type ReactNode} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import type {Session} from '@supabase/supabase-js';
import {client,rpc} from './api';
import type {Context} from './domain';

type AuthState={session:Session|null; context:Context|undefined; loading:boolean; error:Error|null; refresh:()=>Promise<unknown>};
const Auth=createContext<AuthState>({session:null,context:undefined,loading:false,error:null,refresh:async()=>{}});
export const useAuth=()=>useContext(Auth);
export function SessionProvider({children}:{children:ReactNode}){
 const [session,setSession]=useState<Session|null>(null);
 const [ready,setReady]=useState(!client);
 const qc=useQueryClient();
 const activeSession=session?.user.is_anonymous ? null : session;
 const authId=activeSession?.user.id;
 const {data:context,isPending,error,refetch}=useQuery({queryKey:['context',authId],enabled:Boolean(authId),queryFn:()=>rpc<Context>('market','context'),staleTime:30_000});
 useEffect(()=>{
  if(!client)return;
  const {data:{subscription}}=client.auth.onAuthStateChange((event,newSession)=>{
    setSession(newSession);
    setReady(true);
    if(event==='SIGNED_OUT'){void qc.cancelQueries();qc.clear();}
  });
  return ()=>subscription.unsubscribe();
 },[qc]);
 useEffect(()=>{
  if(session?.user.is_anonymous&&client)void client.auth.signOut({scope:'local'});
 },[session]);
 useEffect(()=>{
  const pid=context?.profile_id;
  if(!client||!pid)return;
  const api=client;
  const channel=api.channel('rescrap-account-'+pid);
  for(const table of ['messages','conversations','offers','transactions','pickup_proposals','notifications']){
   channel.on('postgres_changes',{event:'*',schema:'public',table,...(table==='notifications'?{filter:'profile_id=eq.'+pid}:{})},()=>{
     void qc.invalidateQueries({queryKey:[table]});
     if(table==='messages')void qc.invalidateQueries({queryKey:['unread']});
   });
  }
  channel.subscribe(status=>{if(status==='SUBSCRIBED'){for(const table of ['messages','conversations','offers','transactions','pickup_proposals','notifications','unread'])void qc.invalidateQueries({queryKey:[table]});}});
  return ()=>{void api.removeChannel(channel);};
 },[context?.profile_id,qc]);
 return <Auth.Provider value={{session:activeSession,context,loading:!ready||Boolean(authId&&isPending),error,refresh:refetch}}>{children}</Auth.Provider>;
}

