import type {AuthSql} from '../../repositories/auth.repository.js';
export const jsonDates=<T>(value:T):T=>JSON.parse(JSON.stringify(value));
const tables=new Set(['profiles','crm_job_requests','job_requests','crm_recordings','recordings','portfolio_settings']);
const identifier=(value:string)=>{if(!/^[a-z_]+$/.test(value))throw Error('Invalid SQL identifier');return `"${value}"`;};
/** Narrow compatibility adapter for retained legacy admin algorithms. Values are always bound. */
export class AdminSqlAdapter {
 constructor(private sql:AuthSql){}
 from(table:string){if(!tables.has(table))throw Error('Unsupported admin relation');return new AdminSqlQuery(this.sql,table);}
}
class AdminSqlQuery implements PromiseLike<{data:any;error:null}> {
 private fields='*';private predicates:string[]=[];private values:unknown[]=[];private orders:string[]=[];private maximum:number|undefined;private updateData:Record<string,unknown>|undefined;private single=false;
 constructor(private sql:AuthSql,private table:string){}
 select(fields:string){this.fields=fields==='*'?'*':fields.split(',').map(v=>identifier(v.trim())).join(',');return this;}
 eq(column:string,value:unknown){this.values.push(value);this.predicates.push(`${identifier(column)}=$${this.values.length}`);return this;}
 owned(user:string,email?:string|null){
  this.values.push(user);const id=`$${this.values.length}`;
  if(email){this.values.push(email);this.predicates.push(`(user_id=${id}::uuid OR (user_id IS NULL AND lower(btrim(email))=lower(btrim($${this.values.length}))))`);}else this.predicates.push(`user_id=${id}::uuid`);return this;
 }
 order(column:string,options:{ascending:boolean}){this.orders.push(`${identifier(column)} ${options.ascending?'ASC':'DESC'}`);return this;}
 limit(value:number){if(!Number.isSafeInteger(value)||value<0)throw Error('Invalid SQL limit');this.maximum=value;return this;}
 update(data:Record<string,unknown>){if(this.table!=='profiles'||Object.keys(data).some(key=>key!=='career_identity_data'))throw Error('Unsupported admin update');this.updateData=data;return this;}
 maybeSingle(){this.single=true;return this;}
 async execute(){
  if(this.table==='portfolio_settings'){const ready=await this.sql.query<{present:boolean}>("SELECT to_regclass('public.portfolio_settings') IS NOT NULL AS present");if(!ready.rows[0].present)return {data:this.single?null:[],error:null};}
  let statement:string;
  if(this.updateData){const sets=Object.entries(this.updateData).map(([column,value])=>{this.values.push(JSON.stringify(value));return `${identifier(column)}=$${this.values.length}::jsonb`;});statement=`UPDATE public.${identifier(this.table)} SET ${sets.join(',')}`;}
  else statement=`SELECT ${this.fields} FROM public.${identifier(this.table)}`;
  if(this.predicates.length)statement+=` WHERE ${this.predicates.join(' AND ')}`;
  if(!this.updateData){if(this.orders.length)statement+=` ORDER BY ${this.orders.join(',')}`;if(this.maximum!==undefined)statement+=` LIMIT ${this.maximum}`;}
  const rows=jsonDates((await this.sql.query<any>(statement,this.values)).rows);
  if(this.single&&rows.length>1)return {data:null,error:null};
  return {data:this.single?rows[0]??null:rows,error:null};
 }
 then<TResult1={data:any;error:null},TResult2=never>(resolve?:((value:{data:any;error:null})=>TResult1|PromiseLike<TResult1>)|null,reject?:((reason:any)=>TResult2|PromiseLike<TResult2>)|null):PromiseLike<TResult1|TResult2>{return this.execute().then(resolve,reject);}
}
