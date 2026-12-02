import express from 'express';
import path from 'node:path';
import {accessSync} from 'node:fs';

// Only the compiled public bundle is served, never the repository or its secrets.
export function servirFrontend(app,directory){
  if(!directory)return;
  const root=path.resolve(directory),index=path.join(root,'index.html');
  accessSync(index);
  app.use((req,res,next)=>{
    if(req.path==='/admin'||req.path.startsWith('/admin/'))res.set('X-Robots-Tag','noindex, nofollow');
    const configurado=(process.env.FRONTEND_URL||'').split(',')[0]?.trim();
    if(process.env.NODE_ENV==='production'&&configurado&&['GET','HEAD'].includes(req.method)&&!req.path.startsWith('/api/')&&!req.path.startsWith('/uploads/')&&(!path.extname(req.path)||['/robots.txt','/sitemap.xml'].includes(req.path))){
      const destino=new URL(configurado);
      if(req.hostname!==destino.hostname)return res.redirect(308,destino.origin+req.originalUrl);
    }
    next();
  });
  app.use(express.static(root,{
    index:false,dotfiles:'deny',redirect:false,
    setHeaders(res,file){
      const hashed=path.dirname(file)===path.join(root,'assets');
      res.set('Cache-Control',hashed?'public, max-age=31536000, immutable':'no-cache');
    },
  }));
  app.get(['/', '/reservar', '/admin', '/admin/*'],(req,res,next)=>{
    let pathname;
    try{pathname=decodeURIComponent(req.path);}catch{return next();}
    if(path.extname(pathname)||pathname.split('/').some(part=>part.startsWith('.')))return next();
    res.set('Cache-Control','no-store');
    res.sendFile(index);
  });
}
