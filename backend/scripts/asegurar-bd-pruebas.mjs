import 'dotenv/config';
if(!/^roman_(club_ci_|qa_alertas_)/.test(process.env.DB_NAME || '')){
  console.error('Las pruebas deben usar una base aislada roman_club_ci_*; nunca la base del negocio. Consulta la configuración de CI.');
  process.exit(1);
}
