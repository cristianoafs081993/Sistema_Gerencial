import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import {createClient} from 'npm:@supabase/supabase-js@2.94.1';
import {BOLSAS_DOCS_BUCKET, runBolsasPdfsCleanup} from '../_shared/bolsas_pdfs_cleanup.ts';
const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const admin=createClient(Deno.env.get('SUPABASE_URL')!,key,{auth:{persistSession:false,autoRefreshToken:false}});
const response=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
// Chamada pelo cron diário (segredo interno no Vault) ou manualmente com a service_role.
Deno.serve(async req=>{
  if(req.method!=='POST')return response({error:'Method not allowed'},405);
  const token=req.headers.get('x-cleanup-secret');
  const serviceAuth=req.headers.get('authorization')===`Bearer ${key}`;
  if(!serviceAuth){
    if(!token)return response({error:'Unauthorized'},401);
    const {data,error}=await admin.rpc('validate_bolsas_pdfs_cleanup_secret',{p_secret:token});
    if(error||!data)return response({error:'Unauthorized'},401);
  }
  try{
    const summary=await runBolsasPdfsCleanup({
      vencidos:async limit=>await admin.rpc('bolsa_pdfs_vencidos',{p_limit:limit}),
      remove:async paths=>await admin.storage.from(BOLSAS_DOCS_BUCKET).remove(paths),
      marcarApagado:async id=>await admin.rpc('bolsa_marcar_pdf_apagado',{p_documento_id:id}),
    });
    console.log('Bolsas PDFs cleanup',JSON.stringify(summary));
    return response(summary,summary.failedBatches?207:200);
  }catch(error){
    console.error('Bolsas PDFs cleanup failed',error instanceof Error?error.message:'unknown');
    return response({error:'Falha na limpeza dos PDFs das bolsas.'},500);
  }
});
