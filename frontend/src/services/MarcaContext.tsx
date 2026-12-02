import {createContext,useContext,useEffect,useState,type ReactNode} from 'react';
import {configApi} from './index';
import {useLiveQuery} from './tiempo-real';
import {resolveImg} from '../utils/format';
const Marca=createContext('/img/logo.webp');
export function MarcaProvider({children}:{children:ReactNode}){
 const [logo,setLogo]=useState('/img/logo.webp');
 const aplicar=(c:Record<string,string>)=>setLogo(c.logo_url?resolveImg(c.logo_url):'/img/logo.webp');
 useEffect(()=>{let vigente=true;configApi.publica().then(c=>{if(vigente)aplicar(c);}).catch(()=>{});return()=>{vigente=false;};},[]);
 useLiveQuery(['configuracion'],configApi.publica,aplicar);
 return <Marca.Provider value={logo}>{children}</Marca.Provider>;
}
export const useLogo=()=>useContext(Marca);
