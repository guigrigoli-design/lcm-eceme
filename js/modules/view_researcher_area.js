/**
 * MODULE: Researcher Area (Versão 66.0)
 * Correção Estrutural: Checkboxes do CRediT gerados via JavaScript (.map) para visibilidade garantida.
 */
function renderResearcherArea(app) {
    if (!app.isLoggedIn) return '';
    const projects = lcmAcademicRecords(app.projects, app.creditOptions).filter(p => p.status === app.researcherSubView);

    return `
        <div class="container mx-auto px-4 py-12">
            <div class="flex flex-wrap gap-3 justify-between items-center mb-10 border-b pb-6">
                <div><h2 class="text-2xl font-bold text-[#1e3a2c] uppercase">Painel Acadêmico LCM</h2><p class="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Sessão Ativa: ${lcmEscapeText(app.currentUserName || app.currentUser)}</p></div>
                <button @click="logout()" class="bg-red-700 text-white px-5 py-2 rounded text-[10px] font-bold uppercase shadow-md hover:bg-red-900 transition">Sair</button>
            </div>
            
            <p class="mb-5 text-xs border-l-4 border-eb-gold p-3 bg-yellow-50">Ambiente de desenvolvimento: registros acadêmicos locais a este navegador e separados por conta; não compartilhados. Acervo legado preservado, sem importação automática.</p>
            ${app.currentRole==='administrator'?'<p class="mb-4 text-sm"><button type="button" @click="openAdmin()" class="bg-[#1e3a2c] text-white rounded px-4 py-3 font-bold">Gestão administrativa</button></p>':''}
            <div class="flex flex-wrap justify-center gap-4 sm:gap-12 mb-12 border-b">
                <button @click="researcherSubView = 'andamento'" class="pb-3 text-xs font-bold uppercase ${app.researcherSubView === 'andamento' ? 'tab-active' : 'text-gray-400'}">Em Andamento</button>
                <button @click="researcherSubView = 'futuro'" class="pb-3 text-xs font-bold uppercase ${app.researcherSubView === 'futuro' ? 'tab-active' : 'text-gray-400'}">Projetos Futuros</button>
            </div>

            <div class="flex flex-wrap gap-3 justify-between items-center mb-8">
                <h3 class="text-xl font-bold text-[#1e3a2c] uppercase">${app.researcherSubView === 'andamento' ? 'Pesquisas Ativas' : 'Projetos de Pesquisa Futuros'}</h3>
                <button @click="showProjectForm = true" class="bg-eb-gold text-[#1e3a2c] px-6 py-2 rounded font-bold text-[10px] uppercase shadow">Publicar Pesquisa</button>
            </div>

            <div class="grid grid-cols-1 gap-10">
                ${projects.map(p => `
                    <div class="p-4 sm:p-8 min-w-0 break-words rounded-lg shadow-xl bg-white border-l-8 ${p.domainId == 1 ? 'border-blue-800' : (p.domainId == 2 ? 'border-green-800' : 'border-orange-800')}">
                        <div class="flex flex-wrap gap-3 justify-between mb-4">
                            <h4 class="text-xl font-bold uppercase text-[#1e3a2c]">${lcmEscapeText(p.title)}</h4>
                            <div class="flex flex-wrap gap-3">
                                ${p.author === app.currentUser ? `
                                    <button @click="deleteProject(${p.id})" class="text-red-700 hover:scale-110 transition"><i class="fa-solid fa-trash-can"></i></button>
                                    ${p.status === 'futuro' ? `<button @click="migrateToOngoing(${p.id})" class="text-blue-700 hover:scale-110 transition"><i class="fa-solid fa-rocket"></i></button>` : ''}
                                ` : ''}
                                <span class="bg-[#1e3a2c] text-white px-3 py-1 rounded-full text-[9px] font-bold uppercase">Domínio ${p.domainId}</span>
                            </div>
                        </div>
                        <p class="text-gray-700 italic border-t pt-4 mb-6 text-base">${lcmEscapeText(p.description)}</p>
                        
                        <div class="bg-gray-50 p-3 sm:p-6 rounded-lg border space-y-4 min-w-0">
                            <h5 class="text-[11px] font-bold uppercase mb-2 text-[#c5a059] flex items-center">
                                <i class="fa-solid fa-users-rectangle mr-2"></i> Colaboradores Interessados e Funções CRediT:
                            </h5>
                            <div class="grid grid-cols-1 gap-4">
                                ${p.manifests && p.manifests.length > 0 ? p.manifests.map(m => `
                                    <div class="bg-white p-4 rounded-lg border border-gray-200 shadow-sm relative">
                                        <div class="flex flex-wrap gap-2 justify-between items-center border-b pb-2 mb-2">
                                            <span class="font-bold text-[#1e3a2c] text-xs uppercase"><i class="fa-solid fa-user-check mr-1"></i> Colaborador: ${lcmEscapeText(m.author)}</span>
                                            <span class="text-[10px] text-gray-400 font-bold"><i class="fa-solid fa-calendar-alt mr-1"></i> ${lcmEscapeText(m.date)}</span>
                                        </div>
                                        <div class="mb-3">
                                            <span class="text-[9px] uppercase font-bold text-gray-400 tracking-wider block mb-1">Áreas de Atuação (Taxonomia CRediT):</span>
                                            <div class="flex flex-wrap gap-1.5">
                                                ${(m.roles || []).map(role => `<span class="bg-[#c5a059]/10 text-[#1e3a2c] text-[9px] px-2.5 py-0.5 rounded font-bold uppercase border border-[#c5a059]/20 shadow-xs">${lcmEscapeText(role)}</span>`).join('')}
                                            </div>
                                        </div>
                                        <p class="text-gray-600 text-[11px] italic bg-slate-50 p-2.5 rounded border border-gray-100 leading-relaxed">"${lcmEscapeText(m.text)}"</p>
                                        
                                        <div class="mt-2 pt-2 border-t border-dashed flex flex-wrap gap-2 justify-between items-center text-[9px] text-gray-400 font-bold uppercase tracking-tight">
                                            <span>Nome do Colaborador: ${lcmEscapeText(m.author)}</span>
                                            ${m.author === app.currentUser ? `
                                                <button @click="deleteManifest(${p.id}, ${m.id})" class="text-red-600 hover:text-red-800 font-bold transition flex items-center space-x-1 border border-red-200 px-2 py-0.5 rounded bg-red-50 shadow-xs">
                                                    <i class="fa-solid fa-circle-minus"></i> <span>Retirar Manifestação</span>
                                                </button>
                                            ` : ''}
                                        </div>
                                    </div>`).join('') : '<p class="text-[11px] text-gray-400 italic text-center py-2">Nenhum pesquisador manifestou intenção de participação até o momento.</p>'}
                            </div>
                        </div>

                        <div class="text-right mt-6">
                            <button @click="selectedProject = ${p.id}; showInterestModal = true" class="bg-[#1e3a2c] text-white px-8 py-2 rounded text-[10px] font-bold uppercase hover:bg-black transition shadow">
                                Manifestar Interesse
                            </button>
                        </div>
                    </div>`).join('')}
                ${projects.length === 0 ? '<p class="text-center py-20 text-gray-400 italic">Nenhum registro encontrado nesta seção.</p>' : ''}
            </div>

            <div x-show="showInterestModal" class="fixed inset-0 bg-black/90 flex items-center justify-center p-4 z-[110]" x-cloak>
                <div class="bg-white p-4 sm:p-8 rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl relative">
                    <button @click="showInterestModal = false" class="absolute top-4 right-4 text-2xl text-gray-400 hover:text-red-600">×</button>
                    <h3 class="text-xl font-bold uppercase mb-6 border-b pb-4 text-[#1e3a2c]">${app.uiLabels[app.lang].creditTitle}</h3>
                    
                    <div class="mb-6">
                        <label class="text-[11px] font-bold uppercase text-gray-400 block mb-2 tracking-wider">Menu de Seleção CRediT (Selecione as áreas em que deseja contribuir):</label>
                        <div class="grid grid-cols-1 md:grid-cols-2 gap-2 bg-slate-50 p-4 rounded-lg border max-h-56 overflow-y-auto shadow-inner">
                            ${app.creditOptions.map(role => `
                                <label class="flex items-center space-x-3 p-2 rounded hover:bg-white cursor-pointer text-xs font-bold text-gray-700 transition border border-transparent hover:border-gray-200">
                                    <input type="checkbox" 
                                           @change="toggleRole('${lcmEscapeText(role)}')"
                                           :checked="manifestForm.selectedRoles.includes('${lcmEscapeText(role)}')"
                                           class="rounded text-[#1e3a2c] focus:ring-[#1e3a2c] h-4 w-4 border-gray-300">
                                    <span>${lcmEscapeText(role)}</span>
                                </label>
                            `).join('')}
                        </div>
                    </div>

                    <textarea x-model="manifestForm.text" maxlength="6000" class="w-full border-2 p-4 rounded-lg text-sm h-28 mb-6 outline-none focus:border-eb-gold shadow-2xs" placeholder="Descreva pormenorizadamente sua intenção de cooperação acadêmica..."></textarea>
                    
                    <button @click="submitManifest()" class="w-full bg-[#c5a059] text-[#1e3a2c] font-bold py-4 rounded uppercase text-xs shadow-xl hover:bg-yellow-600 transition tracking-widest">
                        Enviar Manifestação de Interesse
                    </button>
                </div>
            </div>

            <div x-show="showProjectForm" class="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-[100]" x-cloak>
                <div class="bg-white p-4 sm:p-10 rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl">
                    <h3 class="text-xl font-bold uppercase mb-6 text-[#1e3a2c] border-b pb-4">Nova Publicação Acadêmica</h3>
                    <div class="space-y-4">
                        <input type="text" x-model="newProj.title" maxlength="300" placeholder="Título da Pesquisa Científica" class="w-full border-2 p-3 rounded text-sm outline-none focus:border-eb-gold">
                        <select x-model="newProj.domainId" class="w-full border-2 p-3 rounded text-sm bg-white outline-none">
                            <option value="1">Domínio 1 - Ciência, Tecnologia e Inovação</option>
                            <option value="2">Domínio 2 - Preparo e Emprego</option>
                            <option value="3">Domínio 3 - Ambiente Estratégico</option>
                        </select>
                        <textarea x-model="newProj.description" maxlength="12000" placeholder="Resumo Executivo / Metodologia Inicial" class="w-full border-2 p-3 rounded text-sm h-32 outline-none focus:border-eb-gold"></textarea>
                        
                        <div class="bg-gray-50 p-4 rounded-lg border mb-4">
                            <p class="text-[10px] font-bold uppercase text-gray-500 mb-2">Competências Necessárias para o Projeto:</p>
                            <div class="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-32 overflow-y-auto">
                                ${app.creditOptions.map(role => `
                                    <label class="flex items-center space-x-2 text-[10px] font-bold cursor-pointer hover:text-[#c5a059]">
                                        <input type="checkbox" @change="toggleNeedsCredit('${lcmEscapeText(role)}')" :checked="newProj.needsCredit.includes('${lcmEscapeText(role)}')" class="rounded text-[#1e3a2c]"> 
                                        <span>${lcmEscapeText(role)}</span>
                                    </label>
                                `).join('')}
                            </div>
                        </div>

                        <div class="flex flex-wrap gap-3 mt-6">
                            <button @click="confirmPublish()" class="bg-[#1e3a2c] text-white px-10 py-3 rounded font-bold uppercase text-xs shadow-lg">Confirmar Publicação</button>
                            <button @click="showProjectForm = false" class="bg-gray-300 px-6 py-3 rounded font-bold uppercase text-xs">Cancelar</button>
                        </div>
                    </div>
                </div>
            </div>
        </div>`;
}

function renderResearcherLogin(app) {
 const state=app.authState||{phase:"login"},phase=state.phase;
 const status=lcmEscapeText(state.error||state.message||"");
 const button='class="w-full bg-[#1e3a2c] text-white font-bold py-3 rounded uppercase text-xs"';
 let fields="";
 if(phase==="login")fields=`<form @submit.prevent="handleLogin()" class="space-y-5"><label for="portal-email">E-mail</label><input id="portal-email" type="email" autocomplete="username" x-model="loginEmail" placeholder="E-mail" required class="w-full border-2 p-3 rounded text-sm"><label for="portal-password">Senha</label><input id="portal-password" type="password" autocomplete="current-password" x-model="loginPass" placeholder="Senha" required class="w-full border-2 p-3 rounded text-sm"><button type="submit" ${button}>Entrar</button><button type="button" @click="recoverPortalPassword()" class="text-sm underline">Esqueci minha senha</button></form>`;
 else if(phase==="enroll")fields=`<p class="mb-4">Configure um aplicativo autenticador para continuar.</p><button @click="beginMfa()" ${button}>Configurar MFA</button>`;
 else if(phase==="challenge")fields=`<form @submit.prevent="verifyMfa()" class="space-y-4">${state.secret?'<p class="text-sm break-all select-all">Chave do autenticador: '+lcmEscapeText(state.secret)+'</p>':''}<label for="portal-code">Código de seis dígitos</label><input id="portal-code" inputmode="numeric" autocomplete="one-time-code" x-model="mfaCode" pattern="[0-9]{6}" required class="w-full border-2 p-3 rounded"><button ${button}>Verificar código</button></form>`;
 else if(phase==="busy")fields='<p role="status">Validando acesso...</p>';
 else if(phase==="unavailable")fields='<p>Recarregue a página para tentar novamente.</p>';
 return `<div class="px-4 py-12 sm:py-24 flex justify-center"><div class="bg-white p-6 sm:p-12 rounded-xl shadow-2xl border-t-8 border-eb-gold w-full max-w-md text-center"><h3 class="font-bold uppercase text-[#1e3a2c] text-xl mb-8">Autenticação Institucional</h3><p class="text-xs mb-5">Ambiente de desenvolvimento — acesso exclusivamente por convite.</p><p role="status" aria-live="polite" class="text-sm mb-4">${status}</p>${fields}${["enroll","challenge"].includes(phase)?'<button @click="logout()" class="mt-5 text-sm underline">Cancelar acesso</button>':''}</div></div>`;
}

function renderPortalAdmin(app) {
 if(!app.isPortalAdmin())return "";
 const button="min-h-[44px] px-4 py-2 rounded font-bold border border-[#1e3a2c]";
 return `<div class="container mx-auto px-4 py-10 max-w-5xl"><div class="flex flex-wrap justify-between items-center gap-3 mb-6"><div><h2 class="text-2xl text-[#1e3a2c] font-bold">Administração LCM</h2><p class="text-sm">${lcmEscapeText(app.currentUserName)}</p></div><button @click="navigateTo('researcher_area')" class="${button}">Voltar ao painel acadêmico</button><button @click="logout()" class="${button}">Sair</button></div>
 <div class="grid grid-cols-1 lg:grid-cols-2 gap-6"><section class="bg-white p-4 sm:p-5 rounded border shadow-sm min-w-0"><h3 class="font-bold text-lg mb-3">Emitir convite</h3><p class="text-xs mb-4">Ambiente experimental. Envie convites somente a destinatários autorizados para homologação.</p>
 <form @submit.prevent="sendPortalInvite()" class="space-y-3"><label class="block" for="admin-name">Nome do pesquisador</label><input id="admin-name" x-model="inviteForm.displayName" required maxlength="160" class="w-full border rounded p-3"><label class="block" for="admin-email">E-mail do convidado</label><input id="admin-email" type="email" x-model="inviteForm.email" required maxlength="254" class="w-full border rounded p-3"><label class="block" for="admin-role">Perfil</label><select id="admin-role" x-model="inviteForm.role" class="w-full border p-3 rounded"><option value="researcher">Pesquisador</option><option value="coordinator">Coordenador</option></select><label class="block" for="admin-domain">Domínio</label><select id="admin-domain" x-model="inviteForm.domainId" aria-describedby="admin-domain-help" class="w-full min-w-0 max-w-full border p-3 rounded text-sm"><option value="1">1 — CT&amp;I</option><option value="2">2 — Preparo e Emprego</option><option value="3">3 — Ambiente Estratégico</option></select><p id="admin-domain-help" class="text-xs break-words">Domínio 1: Ciência, Tecnologia e Inovação.</p><button type="submit" :disabled="inviteBusy" class="${button} bg-[#1e3a2c] text-white">Enviar convite</button><p role="status" class="text-sm" x-text="inviteStatus"></p></form></section>
 <section class="bg-white p-5 rounded border shadow-sm min-w-0"><h3 class="font-bold text-lg mb-3">Gerenciar pesquisadores</h3><button @click="loadAdminProfiles(adminPage)" :disabled="adminBusy" class="${button}">Atualizar lista</button><p role="status" class="text-sm py-3">${lcmEscapeText(app.adminStatus)}</p>
 <ul class="space-y-3">${app.adminProfiles.map((p,i)=>`<li class="border rounded p-3 break-words"><strong>${lcmEscapeText(p.display_name)}</strong><p class="text-sm">${p.role==="coordinator"?"Coordenador":"Pesquisador"} · Domínio ${lcmEscapeText(p.domain_id??"não atribuído")} · ${p.active?"Ativo":"Inativo"}</p><button @click="changeAdminProfile(${i})" :disabled="adminBusy" class="${button} mt-2">${p.active?"Desativar acesso":"Reativar acesso"}</button></li>`).join("")}</ul>
 <div class="flex flex-wrap gap-2 items-center mt-4"><button @click="loadAdminProfiles(adminPage-1)" :disabled="adminBusy || adminPage===0" class="${button}">Anterior</button><span class="text-sm">Página ${app.adminPage+1}</span><button @click="loadAdminProfiles(adminPage+1)" :disabled="adminBusy || !adminMore" class="${button}">Próxima</button></div></section></div></div>`;
}
