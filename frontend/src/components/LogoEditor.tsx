import {useState} from 'react';
import {api,getApiError} from '../services/api';
import {useLogo} from '../services/MarcaContext';
import {solicitarActualizacion} from '../services/tiempo-real';
import {ImageUploader} from './ImageUploader';
import {Button,Card} from './ui';
export default function LogoEditor(){
 const logo=useLogo(),[file,setFile]=useState<File|null>(null),[busy,setBusy]=useState(false),[mensaje,setMensaje]=useState(''),[error,setError]=useState('');
 return <Card className="space-y-3"><h2 className="font-display text-lg text-white">Logo de la barbería</h2><p className="text-sm text-gray-400">Los administradores pueden cambiar el logo que aparece en la web y el panel. Imagen JPG, PNG o WebP, hasta 5 MB.</p><ImageUploader initialUrl={logo} onSelect={setFile} label="Seleccionar logo"/><Button disabled={!file} loading={busy} onClick={async()=>{if(!file)return;setBusy(true);setError('');setMensaje('');try{const fd=new FormData();fd.append('logo_file',file);await api.put('/configuracion/logo',fd);setFile(null);setMensaje('Logo actualizado.');solicitarActualizacion(['configuracion']);}catch(e){setError(getApiError(e));}finally{setBusy(false);}}}>Guardar logo</Button>{error&&<p role="alert" className="text-sm text-red-300">{error}</p>}{mensaje&&<p role="status" className="text-sm text-green-300">{mensaje}</p>}</Card>;
}
