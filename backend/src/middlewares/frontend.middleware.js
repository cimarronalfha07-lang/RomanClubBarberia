import express from 'express';
import path from 'node:path';
import {accessSync} from 'node:fs';

// Only the compiled public bundle is served, never the repository or its secrets.
export function servirFrontend(app,directory){
  if(!directory)return;
  const root=path.resolve(directory),index=path.join(root,'index.html');
  accessSync(index);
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
