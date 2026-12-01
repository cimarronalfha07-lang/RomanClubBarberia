import PanelFinanciero from './PanelFinanciero';
export default function FinancialReport({mesInicial}:{mesInicial?:string}){
  return <PanelFinanciero mesInicial={mesInicial} vistaInicial="NEGOCIO"/>;
}
