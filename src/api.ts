
import { createClient } from '@supabase/supabase-js';
import { useQuery } from '@tanstack/react-query';

const {VITE_SUPABASE_URL: url,VITE_SUPABASE_PUBLISHABLE_KEY: key} = import.meta.env;
export const client = url && key ? createClient(url,key,{auth:{flowType:"pkce"}}) : null;
export function db() {
  if (!client) throw new Error('The ReScrap backend has not been configured.');
  return client;
}
export async function get<T>(request: PromiseLike<{data:unknown;error:{message:string}|null}>): Promise<T> {
  const {data,error}=await request;
  if(error) throw new Error(error.message);
  return data as T;
}
export async function signOut(): Promise<void> {
  const {error}=await db().auth.signOut();
  if(error) throw new Error(error.message);
}
export const rpc = <T=unknown>(area:string,op:string,p:Record<string,unknown>={}) =>
  get<T>(db().rpc('rescrap_'+area,{op,p}));

export function useImage(bucket: string,path: string|null,scope?:string|null) {
  return useQuery({queryKey:['media',scope,bucket,path],enabled:Boolean(path && client),
    staleTime:240_000,queryFn:async()=> (await get<{signedUrl:string}>(db().storage.from(bucket).createSignedUrl(path!,300))).signedUrl});
}

export async function uploadImage(bucket:string,profile:string,file:File,conversation?:string,square=false) {
  if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size>15*1024*1024) {
    throw new Error('Choose a JPG, PNG or WebP image under 15 MB.');
  }
  const bitmap=await createImageBitmap(file);
  const canvas=document.createElement('canvas');
  const sourceWidth=square?Math.min(bitmap.width,bitmap.height):bitmap.width;
  const sourceHeight=square?sourceWidth:bitmap.height;
  const scale=Math.min(1,(square?600:1600)/Math.max(sourceWidth,sourceHeight));
  canvas.width=Math.max(1,Math.round(sourceWidth*scale));
  canvas.height=Math.max(1,Math.round(sourceHeight*scale));
  const ctx=canvas.getContext('2d');
  if(!ctx){bitmap.close();throw new Error('Image processing is unavailable in this browser.');}
  ctx.drawImage(bitmap,(bitmap.width-sourceWidth)/2,(bitmap.height-sourceHeight)/2,sourceWidth,sourceHeight,0,0,canvas.width,canvas.height);
  bitmap.close();
  const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error('Could not process the image.')),'image/webp',0.84));
  const path=[profile,conversation,crypto.randomUUID()+'.webp'].filter(Boolean).join('/');
  await get(db().storage.from(bucket).upload(path,blob,{contentType:'image/webp'}));
  return path;
}

