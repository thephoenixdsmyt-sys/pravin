
export const categories = ['Wood','Metal','Plastic','Paper','Cardboard','Electronics','Glass','Furniture','Textiles','Construction leftovers','Craft materials','Other reusable materials'];
export const accountTypes = ['Individual','Student','Household','Business','Artist','Recycler'];
export const conditions = ['Like new','Good','Fair','For parts'];
export const units = ['kg','g','pieces','litres','bundles','boxes','other'];
export const priceLabel = (p: number) => p === 0 ? 'Free' : new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:p%100 ? 2 : 0}).format(p/100);
export function toPaise(value: string) {
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(value.trim())) throw new Error('Enter a valid price with up to two decimal places.');
  const [whole, fraction=''] = value.trim().split('.');
  const result = Number(whole)*100 + Number(fraction.padEnd(2,'0'));
  if (result > 100000000) throw new Error('Price exceeds the listing limit.');
  return result;
}
export const formatDate = (date: string) => new Date(date).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'});
export const safeText = (value: FormDataEntryValue | null) => String(value ?? '').trim();
export type Listing = { id:string; seller_id:string; workspace_id:string|null; title:string; description:string; category:string; condition:string; quantity:number; unit:string; pricing:string; price:number; city:string; availability:string; images:string[]; sample_image:string|null; status:string; created_at:string };
export type Profile = { id:string; workspace_id:string|null; display_name:string; city:string; category:string; bio:string; avatar:string|null; created_at:string };
export type Conversation = { id:string; listing_id:string; buyer_id:string; seller_id:string; buyer_read_at:string|null; seller_read_at:string|null; created_at:string; listings?:Pick<Listing,'id'|'title'|'status'|'pricing'|'price'> };
export type Message = {id:string;sender_id:string;body:string;attachment:string|null;created_at:string;conversation_id:string};
export type Offer = {id:string;conversation_id:string;proposer_id:string;price:number;status:string;created_at:string;parent_id:string|null};
export type Exchange = {id:string;conversation_id:string;listing_id:string;price:number;quantity:number;unit:string;status:string;buyer_confirmed:boolean;seller_confirmed:boolean;created_at:string; listings?:Pick<Listing,'title'>; conversations?:Conversation};
export type Pickup = {id:string;proposer_id:string;transaction_id:string;scheduled_at:string;address:string;instructions:string;status:string};
export type Review = {id:string;reviewer_id:string;subject_id:string;transaction_id:string;rating:number;body:string;created_at:string};
export type Notification = {id:string;title:string;route:string;kind:string;read_at:string|null;created_at:string};
export type Context = {profile_id:string|null;workspace_id:string|null;admin:boolean;code:string|null;host:boolean;preferences:{notifications?:boolean;public_profile?:boolean};blocks:string[]};

