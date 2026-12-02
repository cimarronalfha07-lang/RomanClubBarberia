import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {configurarEntornoRailway} from '../../deploy/runtime-env.mjs';
import {servirFrontend} from '../src/middlewares/frontend.middleware.js';
import {correoConfigurado,enviarCodigo} from '../src/services/correo.service.js';
import {diagnosticoArranque} from '../src/utils/diagnostico-arranque.js';

test('Arranque: identifica errores agregados y etapas sin publicar SQL, credenciales ni mensajes internos',()=>{
  const agregado=new AggregateError([{code:'ECONNREFUSED',message:'password-private'}],'');
  assert.match(diagnosticoArranque(agregado,'conexión a MySQL'),/ECONNREFUSED/);
  assert.match(diagnosticoArranque({code:'ER_ACCESS_DENIED_ERROR'},'conexión a MySQL'),/DB_PASSWORD/);
  assert.doesNotMatch(diagnosticoArranque({message:'password-private SELECT secret FROM usuarios',code:'unknown-private'},'finanzas'),/password-private|SELECT|unknown-private/);
});

test('Railway conserva secretos y rutas configuradas, exige producción y usa almacenamiento persistente por defecto',()=>{
  const root=path.resolve('qa-release'),env={NODE_ENV:'development',JWT_SECRET:'private-test-only',FRONTEND_URL:'https://roman.example',UPLOADS_PATH:'/data/pictures',COOKIE_SAME_SITE:'none'};
  configurarEntornoRailway(env,root);
  assert.equal(env.NODE_ENV,'production');assert.equal(env.JWT_SECRET,'private-test-only');assert.equal(env.FRONTEND_URL,'https://roman.example');
  assert.equal(env.UPLOADS_PATH,'/data/pictures');assert.equal(env.WHATSAPP_AUTH_PATH,'/data/whatsapp');assert.equal(env.BACKUP_KEY_FILE,'/data/private/backup-recovery.key');
  assert.equal(env.FRONTEND_DIST_PATH,path.join(root,'frontend/dist'));assert.equal(env.COOKIE_SAME_SITE,'none');
  const clean={};configurarEntornoRailway(clean,root);assert.equal(clean.COOKIE_SAME_SITE,'lax');assert.equal(clean.TZ,'America/Bogota');
});

test('Bundle de producción: rutas SPA, caché y archivos privados o API inexistente nunca devuelven HTML',async()=>{
  const dir=await mkdtemp(path.join(os.tmpdir(),'roman-web-'));
  let server;
  try{
    await mkdir(path.join(dir,'assets'));
    await writeFile(path.join(dir,'index.html'),'<!doctype html><title>Roman Club</title>');
    await writeFile(path.join(dir,'assets','index-abc.js'),'console.log("bundle")');
    const app=express();servirFrontend(app,dir);
    server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
    const url=`http://127.0.0.1:${server.address().port}`;
    for(const route of ['/','/reservar','/admin/login','/admin/notificaciones']){
      const r=await fetch(url+route);assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');assert.match(await r.text(),/Roman Club/);
    }
    const js=await fetch(url+'/assets/index-abc.js');assert.equal(js.status,200);assert.match(js.headers.get('cache-control'),/immutable/);
    for(const route of ['/api/no-existe','/uploads/no-existe','/.env','/admin/.env','/package.json','/src/server.js','/assets/no-existe.js']){
      const r=await fetch(url+route);assert.equal(r.status,404,route);assert.doesNotMatch(await r.text(),/<title>Roman Club/);
    }
    assert.throws(()=>servirFrontend(express(),path.join(dir,'missing')));
    const login=await fetch(url+'/admin/login');assert.equal(login.headers.get('x-robots-tag'),'noindex, nofollow');
    const oldEnv=process.env.NODE_ENV,oldOrigin=process.env.FRONTEND_URL;
    try{
      process.env.NODE_ENV='production';process.env.FRONTEND_URL='https://romanclubbarberia.com';
      const moved=await fetch(url+'/admin/login?next=citas',{redirect:'manual'});
      assert.equal(moved.status,308);assert.equal(moved.headers.get('location'),'https://romanclubbarberia.com/admin/login?next=citas');
    }finally{
      if(oldEnv===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=oldEnv;
      if(oldOrigin===undefined)delete process.env.FRONTEND_URL;else process.env.FRONTEND_URL=oldOrigin;
    }
  }finally{if(server)await new Promise(r=>server.close(r));await rm(dir,{recursive:true,force:true});}
});

test('Correo HTTPS: códigos de acceso y recuperación, fallos seguros sin exponer credenciales ni código',async()=>{
  const vars=['EMAIL_PROVIDER','RESEND_API_KEY','EMAIL_FROM'];
  const old=Object.fromEntries(vars.map(k=>[k,process.env[k]]));
  try{
    Object.assign(process.env,{EMAIL_PROVIDER:'resend',RESEND_API_KEY:'test-secret-only',EMAIL_FROM:'access@example.invalid'});
    assert.equal(correoConfigurado(),true);
    for(const proposito of ['LOGIN','RESET']){
      let sent=0;
      await enviarCodigo({email:'client@example.invalid',codigo:'123456',proposito},{fetchImpl:async(url,options)=>{
        sent++;assert.equal(url,'https://api.resend.com/emails');assert.equal(options.redirect,'error');assert(options.signal);
        const payload=JSON.parse(options.body);assert.equal(payload.to,'client@example.invalid');assert.match(payload.text,/123456/);
        assert.equal(payload.from,'Roman Club <access@example.invalid>');assert.match(payload.subject,proposito==='RESET'?/Recupera/:/Confirma/);
        return {ok:true};
      }});
      assert.equal(sent,1);
    }
    for(const fetchImpl of [async()=>({ok:false}),async()=>{throw new Error('test-secret-only 123456');}])
      await assert.rejects(enviarCodigo({email:'client@example.invalid',codigo:'123456',proposito:'LOGIN'},{fetchImpl}),e=>e.statusCode===503&&!/test-secret|123456/.test(e.message));
    delete process.env.RESEND_API_KEY;assert.equal(correoConfigurado(),false);
    await assert.rejects(enviarCodigo({email:'client@example.invalid',codigo:'123456',proposito:'LOGIN'}),e=>e.statusCode===503);
    process.env.EMAIL_PROVIDER='unsupported';assert.equal(correoConfigurado(),false);
  }finally{for(const k of vars){if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k];}}
});

test('Producción: salud verifica MySQL, cabeceras protegen el bundle y los errores no filtran detalles',async()=>{
  const anterior=process.env.NODE_ENV;
  process.env.NODE_ENV='production';
  const {default:app}=await import('../src/app.js');
  const {pool}=await import('../src/config/db.js');
  let server,cerrada=false;
  try{
    server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
    const url=`http://127.0.0.1:${server.address().port}`;
    const health=await fetch(url+'/healthz');assert.equal(health.status,200);assert.deepEqual(await health.json(),{ok:true});
    assert.equal(health.headers.get('x-powered-by'),null);
    assert.equal(health.headers.get('x-content-type-options'),'nosniff');
    const csp=health.headers.get('content-security-policy');
    assert.match(csp,/script-src 'self'/);assert.match(csp,/object-src 'none'/);assert.match(csp,/upgrade-insecure-requests/);
    assert.match(csp,/https:\/\/maps.google.com/);assert.match(csp,/img-src[^;]+blob:/);
    assert.equal((await fetch(url+'/api/alertas')).status,401);
    assert.equal((await fetch(url+'/api/',{headers:{Origin:'https://untrusted.example.invalid'}})).status,403);
    await pool.end();cerrada=true;
    const unavailable=await fetch(url+'/healthz');assert.equal(unavailable.status,503);assert.deepEqual(await unavailable.json(),{ok:false});
  }finally{
    if(server)await new Promise(r=>server.close(r));if(!cerrada)await pool.end();
    if(anterior===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=anterior;
  }
});
