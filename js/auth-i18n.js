(function(root){"use strict";
const catalog={
  "Laboratório de Ciências Militares": {
    "en": "Military Sciences Laboratory",
    "es": "Laboratorio de Ciencias Militares"
  },
  "ECEME — Ambiente de desenvolvimento": {
    "en": "ECEME — Development environment",
    "es": "ECEME — Entorno de desarrollo"
  },
  "ECEME — Acesso institucional": {
    "en": "ECEME — Institutional access",
    "es": "ECEME — Acceso institucional"
  },
  "Idioma": {
    "en": "Language",
    "es": "Idioma"
  },
  "Acesso institucional": {
    "en": "Institutional access",
    "es": "Acceso institucional"
  },
  "E-mail": {
    "en": "Email",
    "es": "Correo electrónico"
  },
  "Senha": {
    "en": "Password",
    "es": "Contraseña"
  },
  "Entrar": {
    "en": "Sign in",
    "es": "Iniciar sesión"
  },
  "Esqueci minha senha": {
    "en": "Forgot my password",
    "es": "Olvidé mi contraseña"
  },
  "Configure um aplicativo autenticador para continuar.": {
    "en": "Set up an authenticator app to continue.",
    "es": "Configure una aplicación de autenticación para continuar."
  },
  "Configurar MFA": {
    "en": "Set up MFA",
    "es": "Configurar MFA"
  },
  "Código de seis dígitos": {
    "en": "Six-digit code",
    "es": "Código de seis dígitos"
  },
  "Verificar código": {
    "en": "Verify code",
    "es": "Verificar código"
  },
  "Nova senha (mínimo de 12 caracteres)": {
    "en": "New password (at least 12 characters)",
    "es": "Nueva contraseña (mínimo 12 caracteres)"
  },
  "Definir senha": {
    "en": "Set password",
    "es": "Establecer contraseña"
  },
  "Acesso validado": {
    "en": "Access verified",
    "es": "Acceso validado"
  },
  "Identidade e perfil validados. O painel de projetos científicos ainda não está disponível nesta revisão. O MFA é opcional para pesquisadores.": {
    "en": "Identity and profile verified. The research projects dashboard is not available yet. MFA is optional for researchers.",
    "es": "Identidad y perfil verificados. El panel de proyectos científicos aún no está disponible. El MFA es opcional para investigadores."
  },
  "Administração — convites": {
    "en": "Administration — invitations",
    "es": "Administración — invitaciones"
  },
  "Emissão experimental. Envie convites somente a destinatários autorizados para homologação.": {
    "en": "Test invitations. Invite only authorized test recipients.",
    "es": "Invitaciones de prueba. Invite únicamente a destinatarios autorizados para pruebas."
  },
  "Envie convites somente a pesquisadores e coordenadores autorizados.": {
    "en": "Invite only authorized researchers and coordinators.",
    "es": "Invite únicamente a investigadores y coordinadores autorizados."
  },
  "Nome do pesquisador": {
    "en": "Researcher name",
    "es": "Nombre del investigador"
  },
  "E-mail do convidado": {
    "en": "Invitee email",
    "es": "Correo del invitado"
  },
  "Perfil de acesso": {
    "en": "Access role",
    "es": "Perfil de acceso"
  },
  "Pesquisador": {
    "en": "Researcher",
    "es": "Investigador"
  },
  "Coordenador": {
    "en": "Coordinator",
    "es": "Coordinador"
  },
  "Administrador": {
    "en": "Administrator",
    "es": "Administrador"
  },
  "Perfil": {
    "en": "Profile",
    "es": "Perfil"
  },
  "Domínio de pesquisa": {
    "en": "Research domain",
    "es": "Dominio de investigación"
  },
  "1 — Ciência, Tecnologia e Inovação": {
    "en": "1 — Science, Technology and Innovation",
    "es": "1 — Ciencia, Tecnología e Innovación"
  },
  "2 — Preparo e Emprego": {
    "en": "2 — Training and Employment",
    "es": "2 — Preparación y Empleo"
  },
  "3 — Ambiente Estratégico": {
    "en": "3 — Strategic Environment",
    "es": "3 — Entorno Estratégico"
  },
  "Enviar convite": {
    "en": "Send invitation",
    "es": "Enviar invitación"
  },
  "Administração — pesquisadores e coordenadores": {
    "en": "Administration — researchers and coordinators",
    "es": "Administración — investigadores y coordinadores"
  },
  "Consulte os perfis cadastrados e controle seu acesso. Nenhuma senha é exibida.": {
    "en": "View registered profiles and manage access. Passwords are never displayed.",
    "es": "Consulte los perfiles registrados y gestione su acceso. No se muestran contraseñas."
  },
  "Atualizar lista": {
    "en": "Refresh list",
    "es": "Actualizar lista"
  },
  "Encerrar sessão": {
    "en": "Sign out",
    "es": "Cerrar sesión"
  },
  "Voltar ao portal": {
    "en": "Return to the portal",
    "es": "Volver al portal"
  },
  "Ambiente de homologação. Utilize somente contas fictícias autorizadas.": {
    "en": "Test environment. Use only authorized synthetic accounts.",
    "es": "Entorno de pruebas. Utilice solo cuentas ficticias autorizadas."
  },
  "Convites estão desabilitados nesta revisão.": {
    "en": "Invitations are disabled in this revision.",
    "es": "Las invitaciones están deshabilitadas en esta revisión."
  },
  "Convites restritos à homologação autorizada.": {
    "en": "Invitations restricted to authorized testing.",
    "es": "Invitaciones restringidas a pruebas autorizadas."
  },
  "Acesso restrito a usuários autorizados. Não compartilhe suas credenciais.": {
    "en": "Access restricted to authorized users. Do not share your credentials.",
    "es": "Acceso restringido a usuarios autorizados. No comparta sus credenciales."
  },
  "Validando...": {
    "en": "Verifying...",
    "es": "Validando..."
  },
  "Insira esta chave manualmente no autenticador: {{secret}}": {
    "en": "Enter this key manually in your authenticator: {{secret}}",
    "es": "Introduzca esta clave manualmente en el autenticador: {{secret}}"
  },
  "Serviço de autenticação indisponível.": {
    "en": "Authentication service unavailable.",
    "es": "Servicio de autenticación no disponible."
  },
  "Ambiente de homologação não configurado.": {
    "en": "Authentication environment not configured.",
    "es": "Entorno de autenticación no configurado."
  },
  "Link inválido ou conta sem autorização. Solicite novas instruções.": {
    "en": "Invalid link or unauthorized account. Request new instructions.",
    "es": "Enlace inválido o cuenta no autorizada. Solicite nuevas instrucciones."
  },
  "Verifique os campos.": {
    "en": "Check the fields.",
    "es": "Revise los campos."
  },
  "Enviar convite de homologação ao endereço informado?": {
    "en": "Send a test invitation to this email address?",
    "es": "¿Enviar una invitación de prueba a este correo?"
  },
  "Enviar convite ao endereço informado?": {
    "en": "Send an invitation to this email address?",
    "es": "¿Enviar una invitación a este correo?"
  },
  "Validando autorização...": {
    "en": "Verifying authorization...",
    "es": "Validando autorización..."
  },
  "Sessão administrativa não autorizada. Entre novamente.": {
    "en": "Administrative session not authorized. Sign in again.",
    "es": "Sesión administrativa no autorizada. Inicie sesión de nuevo."
  },
  "Sessão administrativa indisponível. Entre novamente.": {
    "en": "Administrative session unavailable. Sign in again.",
    "es": "Sesión administrativa no disponible. Inicie sesión de nuevo."
  },
  "Convite enviado e perfil cadastrado.": {
    "en": "Invitation sent and profile registered.",
    "es": "Invitación enviada y perfil registrado."
  },
  "Destinatário não autorizado para esta homologação.": {
    "en": "Recipient not authorized for this test.",
    "es": "Destinatario no autorizado para esta prueba."
  },
  "Limite temporário de convites atingido.": {
    "en": "Temporary invitation limit reached.",
    "es": "Límite temporal de invitaciones alcanzado."
  },
  "Convites desabilitados.": {
    "en": "Invitations disabled.",
    "es": "Invitaciones deshabilitadas."
  },
  "Operação exige conferência administrativa. Não repita o envio.": {
    "en": "Operation requires administrative review. Do not resend.",
    "es": "La operación requiere revisión administrativa. No repita el envío."
  },
  "Envio não confirmado. Consulte a auditoria antes de repetir.": {
    "en": "Sending not confirmed. Check the audit log before retrying.",
    "es": "Envío no confirmado. Consulte la auditoría antes de repetir."
  },
  "Consultando perfis...": {
    "en": "Loading profiles...",
    "es": "Consultando perfiles..."
  },
  "{{count}} perfil(is) nesta consulta (até 100).": {
    "en": "{{count}} profile(s) returned (up to 100).",
    "es": "{{count}} perfil(es) en esta consulta (hasta 100)."
  },
  "Nenhum pesquisador ou coordenador cadastrado.": {
    "en": "No researchers or coordinators registered.",
    "es": "No hay investigadores ni coordinadores registrados."
  },
  "Domínio": {
    "en": "Domain",
    "es": "Dominio"
  },
  "não atribuído": {
    "en": "not assigned",
    "es": "no asignado"
  },
  "Ativo": {
    "en": "Active",
    "es": "Activo"
  },
  "Inativo": {
    "en": "Inactive",
    "es": "Inactivo"
  },
  "Desativar acesso": {
    "en": "Disable access",
    "es": "Desactivar acceso"
  },
  "Reativar acesso": {
    "en": "Reactivate access",
    "es": "Reactivar acceso"
  },
  "Desativar o acesso de {{name}}?": {
    "en": "Disable access for {{name}}?",
    "es": "¿Desactivar el acceso de {{name}}?"
  },
  "Reativar o acesso de {{name}}?": {
    "en": "Reactivate access for {{name}}?",
    "es": "¿Reactivar el acceso de {{name}}?"
  },
  "Validando alteração...": {
    "en": "Verifying change...",
    "es": "Validando cambio..."
  },
  "Alteração não confirmada. Atualize a lista.": {
    "en": "Change not confirmed. Refresh the list.",
    "es": "Cambio no confirmado. Actualice la lista."
  },
  "Não foi possível confirmar a alteração.": {
    "en": "Could not confirm the change.",
    "es": "No se pudo confirmar el cambio."
  },
  "Não foi possível consultar os perfis.": {
    "en": "Could not load profiles.",
    "es": "No se pudieron consultar los perfiles."
  },
  "Acesso não autorizado.": {
    "en": "Access not authorized.",
    "es": "Acceso no autorizado."
  },
  "Não foi possível validar o acesso. Tente novamente.": {
    "en": "Could not verify access. Try again.",
    "es": "No se pudo validar el acceso. Inténtelo de nuevo."
  },
  "Não foi possível autenticar. Verifique os dados ou tente novamente.": {
    "en": "Could not sign in. Check your credentials or try again.",
    "es": "No se pudo iniciar sesión. Verifique los datos o inténtelo de nuevo."
  },
  "Sessão local encerrada na interface; revogação remota não confirmada. Feche a página.": {
    "en": "Local session ended; remote revocation not confirmed. Close this page.",
    "es": "Sesión local cerrada; revocación remota no confirmada. Cierre la página."
  },
  "Não foi possível iniciar o MFA.": {
    "en": "Could not start MFA setup.",
    "es": "No se pudo iniciar la configuración de MFA."
  },
  "Informe o código de seis dígitos.": {
    "en": "Enter the six-digit code.",
    "es": "Introduzca el código de seis dígitos."
  },
  "Código inválido ou expirado.": {
    "en": "Invalid or expired code.",
    "es": "Código inválido o caducado."
  },
  "Se o endereço estiver autorizado, o serviço poderá enviar instruções. Verifique sua caixa de entrada.": {
    "en": "If the address is authorized, instructions may be sent. Check your inbox.",
    "es": "Si la dirección está autorizada, se podrán enviar instrucciones. Revise su bandeja de entrada."
  },
  "Use pelo menos 12 caracteres.": {
    "en": "Use at least 12 characters.",
    "es": "Utilice al menos 12 caracteres."
  },
  "Verificar acesso": {
    "en": "Verify access",
    "es": "Verificar acceso"
  },
  "Não foi possível definir a senha.": {
    "en": "Could not set the password.",
    "es": "No se pudo establecer la contraseña."
  }
};
const valid=lang=>["pt","en","es"].includes(lang)?lang:"pt";
function translate(lang,key,vars={}){return (valid(lang)==="pt"?key:catalog[key]?.[valid(lang)]||key).replace(/\{\{(\w+)\}\}/g,(_,name)=>String(vars[name]??""));}
root.LcmAuthI18n={catalog,valid,translate};
if(typeof module!=="undefined")module.exports=root.LcmAuthI18n;
})(typeof globalThis!=="undefined"?globalThis:this);
