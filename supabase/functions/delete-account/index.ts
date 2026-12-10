
import { createClient } from 'npm:@supabase/supabase-js@2.89.0';

const url=Deno.env.get('SUPABASE_URL')!;
const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const origin=Deno.env.get('RESCRAP_ORIGIN')!;
const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin'};
const response=(status:number,body:Record<string,unknown>)=>Response.json(body,{status,headers:cors});
Deno.serve(async request=>{
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(request.method!=='POST')return response(405,{error:'Use POST.'});
 const token=request.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
 if(!token)return response(401,{error:'Sign in first.'});
 if(request.headers.get('origin')&&request.headers.get('origin')!==origin)return response(403,{error:'Origin unavailable.'});
 try {
  const body=await request.json();
  if(body.confirm!==true)return response(400,{error:'Confirmation is required.'});
  const api=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data,error}=await api.auth.getUser(token);
  if(error||!data.user||data.user.is_anonymous)return response(401,{error:'Sign in with your account.'});
  const {data:media,error:prepareError}=await api.rpc('rescrap_prepare_delete',{target_user:data.user.id});
  if(prepareError)return response(409,{error:prepareError.message});
  for(const bucket of ['rescrap-avatars','rescrap-listings','rescrap-chat']){
   const paths=(media as {bucket:string;name:string}[]).filter(m=>m.bucket===bucket).map(m=>m.name);
   for(let offset=0;offset<paths.length;offset+=100){
    const {error:removeError}=await api.storage.from(bucket).remove(paths.slice(offset,offset+100));
    if(removeError)return response(503,{error:'Media cleanup is pending. Retry from the same session.'});
   }
  }
  const {error:deleteError}=await api.auth.admin.deleteUser(data.user.id);
  if(deleteError)return response(503,{error:'Account removal is pending. Retry from the same session.'});
  return response(200,{deleted:true});
 }catch{return response(400,{error:'Invalid account removal request.'});}
});
