import {createContext,useContext} from 'react';
import type {Usuario} from '../types';
export const EquipoPublicoContext=createContext<Usuario[]>([]);
export const useEquipoPublico=()=>useContext(EquipoPublicoContext);
