/**
 * APP CORE - Versão 75.0
 * Orquestrador Central com Canal de Pesquisadores Eméritos e Proteção de Dados.
 */
// Untrusted academic input: plain text, strict numeric identifiers and approved CRediT roles.
function lcmEscapeText(value) {
    return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function lcmText(value, max) {
    return typeof value === 'string' && value.length <= max ? value.trim() : null;
}
function lcmValidId(value) { return typeof value === 'number' && Number.isSafeInteger(value) && value > 0; }
function lcmValidDomain(value) { return [1,2,3,'1','2','3'].includes(value); }
function lcmRoles(value, allowed) {
    if (!Array.isArray(value) || value.some(x => !allowed.includes(x))) return null;
    return [...new Set(value)];
}
function lcmAcademicRecords(value, allowed) {
    if (!Array.isArray(value)) return [];
    const seen = new Set(), result = [];
    for (const p of value) {
        if (!p || !lcmValidId(p.id) || seen.has(p.id) || !lcmValidDomain(p.domainId) || !['andamento','futuro'].includes(p.status)) continue;
        const title=lcmText(p.title,300), description=lcmText(p.description??'',12000), author=lcmText(p.author,254), roles=lcmRoles(p.needsCredit??[],allowed);
        if (!title || description===null || !author || !roles) continue;
        seen.add(p.id);
        const manifests=[], ids=new Set();
        for (const m of Array.isArray(p.manifests)?p.manifests:[]) {
            if (!m || !lcmValidId(m.id) || ids.has(m.id)) continue;
            const author=lcmText(m.author,254), text=lcmText(m.text??'',6000), date=lcmText(m.date??'',40), roles=lcmRoles(m.roles,allowed);
            if (!author || text===null || date===null || !roles?.length) continue;
            ids.add(m.id); manifests.push({id:m.id,author,text,date,roles});
        }
        result.push({id:p.id,title,description,author,domainId:Number(p.domainId),status:p.status,needsCredit:roles,manifests});
    }
    return result;
}
function lcmNextId(records) {
    let id=Date.now();
    while(records.some(r=>r.id===id)) id++;
    return id;
}

// Public data: context-specific URL validation, then attribute encoding.
// Only absolute HTTP(S) destinations and explicit local image/PDF paths.
function lcmSafeUrl(value, localKind = '') {
    if (typeof value !== 'string') return '';
    const raw = value.trim();
    if (!raw || /[\u0000-\u0020\u007f\\<>"'\x60]/.test(raw)) return '';
    if (/^https?:\/\//i.test(raw)) {
        try {
            const u = new URL(raw);
            return ['http:','https:'].includes(u.protocol) && u.hostname && !u.username && !u.password ? u.href : '';
        } catch { return ''; }
    }
    if (localKind && !raw.startsWith('/') && !raw.includes(':') && !raw.includes('%')) {
        const path = raw.replace(/^\.\//,'');
        const extension = localKind === 'image' ? /\.(png|jpe?g|gif|webp|avif)$/i : /\.pdf$/i;
        const [name,query] = path.split('?');
        if (path.split('?').length<=2 && /^[\p{L}\p{N}_.\/-]+$/u.test(name) && !name.split('/').some(x=>!x||x==='.'||x==='..') && extension.test(name) && (query===undefined||/^[a-zA-Z0-9_=&.-]+$/.test(query))) return './'+path;
    }
    return '';
}
function lcmLinkAttr(value,kind='') {
    const url=lcmSafeUrl(value,kind);
    return url ? 'href="'+lcmEscapeText(url)+'" target="_blank" rel="noopener noreferrer"' : 'aria-disabled="true" title="Endereço indisponível"';
}
function lcmImageAttr(value,fallback='https://via.placeholder.com/150') {
    return lcmEscapeText(lcmSafeUrl(value,'image') || fallback);
}
function lcmIntroMarkup(value) {
    return lcmEscapeText(value).replace(/&lt;br\s*\/?&gt;/gi,'<br>');
}

function lcmApp() {
    let authClient=null, authController=null, initialized=false, signingOut=false, adminEpoch=0;
    return {
        // --- ESTADO INICIAL ---
        view: 'home', 
        lang: 'pt', 
        loading: true,
        mobileMenuOpen: false, 
        isLoggedIn: false, 
        currentUser: null,
        currentUserName: '',
        currentRole: null,
        authState: {phase:'login',error:'',message:'',secret:''},
        mfaCode: '',
        adminProfiles: [], adminPage: 0, adminMore: false, adminBusy: false, adminStatus: '',
        inviteBusy: false, inviteStatus: '', inviteForm: {displayName:'',email:'',role:'researcher',domainId:1},
        activeSlide: 0, 
        cnpSubView: 'coords', 
        researcherSubView: 'andamento',
        loginEmail: '', 
        loginPass: '',
        
        // --- DATA BUCKETS ---
        data: { news: [], researchers: [], theses: [], publications: [], ic: { coords: [], docs: [], students: [] }, coordinators: [], intro: {}, events: [], domains_info: [], emeriti: [] },
        projects: [], 

        // --- FORMULÁRIOS REATIVOS ---
        manifestForm: { text: '', selectedRoles: [] },
        selectedProject: null,
        showInterestModal: false,
        showProjectForm: false,
        newProj: { title: '', domainId: 1, description: '', needsCredit: [] },

        // --- DICIONÁRIOS DE INTERFACE ---
        uiLabels: {
            pt: { researcherArea: "Área do Pesquisador", loading: "Sincronizando...", plenos: "Pesquisadores Plenos (Doutores)", regular: "Pesquisadores", interest: "Apoiar", creditTitle: "Funções de Colaboração (CRediT)", confirm: "Confirmar Publicação" },
            en: { researcherArea: "Researcher Area", loading: "Syncing...", plenos: "PhD Researchers", regular: "Researchers", interest: "Support", creditTitle: "Contributor Roles (CRediT)", confirm: "Confirm Publication" },
            es: { researcherArea: "Área del Investigador", loading: "Sincronizando...", plenos: "Investigadores Plenos (Doctores)", regular: "Investigadores", interest: "Apoyar", creditTitle: "Roles de Colaboración (CRediT)", confirm: "Confirmar Publicación" }
        },

        menuLabels: {
            pt: { home: 'Início', domains: 'Domínios', emeriti: 'Eméritos', leadership: 'Coordenação', all_researchers: 'Integrantes', cnp: 'Capacitação de Novos Pesquisadores', theses: 'Produção Acadêmica', publications: 'Artigos Acadêmicos', events: 'Eventos', contact: 'Contato' },
            en: { home: 'Home', domains: 'Domains', emeriti: 'Emeritus', leadership: 'Leadership', all_researchers: 'Members', cnp: 'Training of New Researchers', theses: 'Academic Production', publications: 'Academic Articles', events: 'Events', contact: 'Contact' },
            es: { home: 'Inicio', domains: 'Dominios', emeriti: 'Eméritos', leadership: 'Coordinación', all_researchers: 'Integrantes', cnp: 'Capacitación de Nuevos Investigadores', theses: 'Producción Acadêmica', publications: 'Artículos Académicos', events: 'Eventos', contact: 'Contacto' }
        },

        // As 14 Funções Oficiais da Taxonomia CRediT
        creditOptions: [
            "Conceitualização", "Curadoria de Dados", "Análise Formal", "Obtenção de Financiamento", 
            "Investigação", "Metodologia", "Administração do Projeto", "Recursos", 
            "Software", "Supervisão", "Validação", "Visualização", 
            "Redação – rascunho original", "Redação – revisão e edição"
        ],

        // --- MÉTODOS DE CICLO DE VIDA ---
        async init() {
            if (initialized) return;
            initialized=true;
            this.initPortalAuth();
            await this.loadAllModules();
            this.loading = false;
        },

        async loadAllModules() {
            const endpoints = [
                ['news', 'data_news.json'], ['researchers', 'data_researchers.json'], 
                ['theses', 'data_theses.json'], ['publications', 'data_publications.json'], 
                ['ic', 'data_ic.json'], ['coordinators', 'data_coordinators.json'], 
                ['intro', 'data_intro.json'], ['events', 'data_events.json'], 
                ['domains_info', 'data_domains.json'],
                ['emeriti', 'data_emeriti.json']
            ];
            await Promise.all(endpoints.map(async ([key, file]) => {
                try {
                    const r = await fetch(`./${file}?v=${Date.now()}`);
                    this.data[key] = await r.json();
                } catch(e) { 
                    this.data[key] = (key === 'ic') ? { coords: [], docs: [], students: [] } : (key === 'intro' ? {} : []);
                }
            }));
        },

        // --- PERSISTÊNCIA HÍBRIDA ---
        loadPersistence() {
            this.projects=[];
            if(!this.isLoggedIn || !this.currentUser) return;
            try {
                const saved=localStorage.getItem('lcm_academic_hub_v2:'+this.currentUser);
                this.projects=lcmAcademicRecords(saved?JSON.parse(saved):[],this.creditOptions);
            } catch { this.projects=[]; }
        },
        savePersistence() {
            if(!this.isLoggedIn || !this.currentUser) return;
            try { localStorage.setItem('lcm_academic_hub_v2:'+this.currentUser,JSON.stringify(this.projects)); }
            catch { alert("Não foi possível guardar o registro neste navegador."); }
        },

        // --- MÉTODOS AUXILIARES CREDIT ---
        toggleRole(role) {
            if (!this.creditOptions.includes(role)) return;
            if (this.manifestForm.selectedRoles.includes(role)) {
                this.manifestForm.selectedRoles = this.manifestForm.selectedRoles.filter(r => r !== role);
            } else {
                this.manifestForm.selectedRoles.push(role);
            }
        },

        toggleNeedsCredit(role) {
            if (!this.creditOptions.includes(role)) return;
            if (this.newProj.needsCredit.includes(role)) {
                this.newProj.needsCredit = this.newProj.needsCredit.filter(r => r !== role);
            } else {
                this.newProj.needsCredit.push(role);
            }
        },

        // --- TRADUÇÃO REATIVA ---
        setLang(l) { 
            this.lang = l; 
            const current = this.view;
            this.view = ''; 
            setTimeout(() => { this.view = current; }, 50);
        },

        // --- AUTENTICAÇÃO SUPABASE ---
        initPortalAuth() {
            if(authController) return;
            try {
                if(!globalThis.supabase?.createClient || !globalThis.LCM_DEV_AUTH?.url || !globalThis.createLcmAuthController) throw Error("Auth unavailable");
                authClient=globalThis.supabase.createClient(LCM_DEV_AUTH.url,LCM_DEV_AUTH.publishableKey,{auth:{persistSession:false,autoRefreshToken:true,detectSessionInUrl:false}});
                authController=createLcmAuthController(authClient,state=>this.applyPortalAuth(state));
                authClient.auth.onAuthStateChange((event,session)=>{
                    if(event==="SIGNED_OUT") authController.signedOut();
                    else if(event==="TOKEN_REFRESHED" && authController.state.phase==="authorized") setTimeout(()=>authController.resolve(),0);
                });
            } catch { this.authState={phase:'unavailable',error:'Serviço de autenticação indisponível. Tente novamente.',message:'',secret:''}; }
        },
        applyPortalAuth(state) {
            const previous=this.currentUser;
            this.authState={phase:state.phase,error:state.error||'',message:state.message||'',secret:state.secret||''};
            if(state.phase==='authorized' && state.profile?.id){
                this.isLoggedIn=true;this.currentUser=state.profile.id;this.currentUserName=state.profile.name;this.currentRole=state.profile.role;
                if(previous!==this.currentUser)this.loadPersistence();
                if(this.view==='researcher_login')this.view='researcher_area';
            } else {
                this.isLoggedIn=false;this.currentUser=null;this.currentUserName='';this.currentRole=null;this.projects=[];
                adminEpoch++;this.adminProfiles=[];this.adminPage=0;this.adminMore=false;this.adminBusy=false;this.adminStatus='';this.inviteBusy=false;this.inviteStatus='';this.inviteForm={displayName:'',email:'',role:'researcher',domainId:1};
                this.showProjectForm=false;this.showInterestModal=false;this.selectedProject=null;
                this.newProj={title:'',domainId:1,description:'',needsCredit:[]};this.manifestForm={text:'',selectedRoles:[]};
                if(['researcher_area','admin_area'].includes(this.view))this.view='researcher_login';
            }
        },
        async handleLogin() {
            if(!authController)this.initPortalAuth();
            if(!authController)return;
            const email=this.loginEmail.trim(),password=this.loginPass;
            this.loginPass='';
            if(!email||!password)return alert("Preencha e-mail e senha.");
            await authController.login(email,password);
        },
        async beginMfa(){if(authController)await authController.startMfa();},
        async verifyMfa(){const code=this.mfaCode;this.mfaCode='';if(authController)await authController.verify(code);},
        async recoverPortalPassword(){
            if(!authController||!this.loginEmail.trim())return alert("Informe seu e-mail.");
            await authController.recover(this.loginEmail,new URL('auth-dev.html',location.href).href);
        },
        async logout() {
            if(signingOut)return;
            signingOut=true;
            this.loginEmail='';this.loginPass='';this.mfaCode='';
            this.applyPortalAuth({phase:'login'});
            this.view='home';
            try{if(authController)await authController.logout();}finally{signingOut=false;}
        },

        // --- GESTÃO ADMINISTRATIVA: sessão comum, autorização independente no servidor ---
        isPortalAdmin() {
            return this.isLoggedIn && this.currentRole==='administrator';
        },
        async openAdmin() {
            if(!this.isPortalAdmin()||!authClient)return;
            this.navigateTo('admin_area');
            await this.loadAdminProfiles(0);
        },
        async loadAdminProfiles(page=0) {
            if(!this.isPortalAdmin()||!authClient||!Number.isSafeInteger(page)||page<0||page>10000)return;
            const epoch=++adminEpoch;
            this.adminBusy=true;this.adminProfiles=[];this.adminMore=false;this.adminStatus='Consultando perfis...';
            try {
                const {data:live,error:sessionError}=await authClient.rpc('lcm_admin_session_valid');
                if(epoch!==adminEpoch||!this.isPortalAdmin())return;
                if(sessionError||live!==true)throw Error('authorization');
                const {data,error}=await authClient.from('lcm_profiles').select('user_id,display_name,role,domain_id,active').in('role',['researcher','coordinator']).order('display_name').order('user_id').range(page*25,page*25+25);
                if(epoch!==adminEpoch||!this.isPortalAdmin())return;
                if(error||!Array.isArray(data))throw Error('query');
                this.adminProfiles=data.slice(0,25);this.adminPage=page;this.adminMore=data.length>25;
                this.adminStatus=this.adminProfiles.length?'Perfis consultados.':'Nenhum perfil nesta página.';
            }catch{if(epoch===adminEpoch)this.adminStatus='Não foi possível consultar os perfis. Verifique sua sessão.';}
            finally{if(epoch===adminEpoch)this.adminBusy=false;}
        },
        async changeAdminProfile(index) {
            if(!this.isPortalAdmin()||!authClient||this.adminBusy||!Number.isSafeInteger(index))return;
            const p=this.adminProfiles[index];
            if(!p||!['researcher','coordinator'].includes(p.role)||p.user_id===this.currentUser||typeof p.active!=='boolean')return;
            if(!confirm((p.active?'Desativar':'Reativar')+' o acesso de '+p.display_name+'?'))return;
            const epoch=adminEpoch;this.adminBusy=true;this.adminStatus='Validando alteração...';
            try {
                const {data,error}=await authClient.rpc('lcm_set_profile_active',{p_subject:p.user_id,p_active:!p.active});
                if(epoch!==adminEpoch||!this.isPortalAdmin())return;
                if(error||data!==true)throw Error('mutation');
                await this.loadAdminProfiles(this.adminPage);
            }catch{if(epoch===adminEpoch)this.adminStatus='Alteração não confirmada. Atualize a lista.';}
            finally{if(epoch===adminEpoch)this.adminBusy=false;}
        },
        async sendPortalInvite() {
            if(!this.isPortalAdmin()||!authClient||this.inviteBusy)return;
            const f=this.inviteForm,displayName=lcmText(f.displayName,160),email=lcmText(f.email,254);
            if(!displayName||!email||!/^\S+@\S+\.\S+$/.test(email)||!['researcher','coordinator'].includes(f.role)||!lcmValidDomain(f.domainId)){this.inviteStatus='Verifique os dados do convite.';return;}
            // Independently verify the session, then let the Edge Function enforce AAL2 and rate limit.
            const identity=this.currentUser;this.inviteBusy=true;this.inviteStatus='Validando convite...';
            const stillCurrent=()=>this.isPortalAdmin()&&this.currentUser===identity;
            try {
                const {data:live,error:sessionError}=await authClient.rpc('lcm_admin_session_valid');
                if(!stillCurrent())return;
                if(sessionError||live!==true)throw Error('authorization');
                const {data,error}=await authClient.functions.invoke('lcm-invite',{body:{displayName,email,role:f.role,domainId:Number(f.domainId)}});
                if(!stillCurrent())return;
                if(error||data?.code!=='invitation_created')throw Error('invite');
                this.inviteForm={displayName:'',email:'',role:'researcher',domainId:1};this.inviteStatus='Convite registrado.';
                await this.loadAdminProfiles(0);
            }catch{if(stillCurrent())this.inviteStatus='Convite não confirmado. Verifique a disponibilidade do serviço e a situação antes de reenviar.';}
            finally{if(stillCurrent())this.inviteBusy=false;}
        },

        // --- GESTÃO DE PESQUISA ---
        confirmPublish() {
            if (!this.isLoggedIn || !this.currentUser) return;
            const title=lcmText(this.newProj.title,300), description=lcmText(this.newProj.description,12000), roles=lcmRoles(this.newProj.needsCredit,this.creditOptions);
            if (!title || description===null || !roles || !lcmValidDomain(this.newProj.domainId) || !['andamento','futuro'].includes(this.researcherSubView)) return alert("Verifique os dados da pesquisa.");
            const project = {
                title, description, domainId:Number(this.newProj.domainId),
                id:lcmNextId(this.projects), author:this.currentUser,
                manifests:[], status:this.researcherSubView, needsCredit:roles
            };
            this.projects.unshift(project);
            this.savePersistence();
            this.showProjectForm = false;
            this.newProj = { title: '', domainId: 1, description: '', needsCredit: [] };
        },
        deleteProject(id) {
            if (!this.isLoggedIn || !this.currentUser || !lcmValidId(id)) return;
            const p=this.projects.find(x=>x.id===id);
            if (!p || p.author!==this.currentUser) return;
            if (confirm("Excluir publicação?")) {
                this.projects=this.projects.filter(x=>x.id!==id);
                this.savePersistence();
            }
        },
        migrateToOngoing(id) {
            if (!this.isLoggedIn || !this.currentUser || !lcmValidId(id)) return;
            const p=this.projects.find(x=>x.id===id);
            if (p && p.author===this.currentUser && p.status==='futuro') {p.status='andamento';this.savePersistence();alert("Migrado!");}
        },
        submitManifest() {
            if (!this.isLoggedIn || !this.currentUser || !lcmValidId(this.selectedProject)) return;
            const proj=this.projects.find(p=>p.id===this.selectedProject);
            const roles=lcmRoles(this.manifestForm.selectedRoles,this.creditOptions), text=lcmText(this.manifestForm.text,6000);
            if (!proj || !roles?.length || text===null) return alert("Verifique a manifestação e selecione ao menos uma área CRediT.");
            proj.manifests.push({id:lcmNextId(proj.manifests),author:this.currentUser,roles,text,date:new Date().toLocaleDateString('pt-BR')});
            this.savePersistence();
            this.showInterestModal=false;
            this.manifestForm={text:'',selectedRoles:[]};
        },
        deleteManifest(projectId,manifestId) {
            if (!this.isLoggedIn || !this.currentUser || !lcmValidId(projectId) || !lcmValidId(manifestId)) return;
            const proj=this.projects.find(p=>p.id===projectId);
            if (!proj) return;
            const m=proj.manifests.find(m=>m.id===manifestId);
            if (!m || m.author!==this.currentUser) return;
            proj.manifests=proj.manifests.filter(m=>m.id!==manifestId);
            this.savePersistence();
        },

        // --- ROTEADOR E REATIVIDADE ---
        renderCurrentView() {
            if (this.loading || !this.view) return '';
            const router = {
                'home': () => renderHome(this), 
                'domains': () => renderDomains(this), 
                'emeriti': () => renderEmeriti(this),
                'leadership': () => renderLeadership(this),
                'all_researchers': () => renderResearchers(this), 
                'cnp': () => renderCNP(this), 
                'theses': () => renderTheses(this),
                'publications': () => renderPublications(this), 
                'events': () => renderEvents(this), 
                'contact': () => renderContact(this),
                'researcher_login': () => renderResearcherLogin(this), 
                'researcher_area': () => renderResearcherArea(this),
                'admin_area': () => renderPortalAdmin(this)
            };
            return router[this.view] ? router[this.view]() : '';
        },
        navigateTo(v) {
            this.view = v;
            this.mobileMenuOpen = false;
            if (typeof window !== 'undefined') window.scrollTo(0, 0);
        },
        setCnpSubView(v) { this.cnpSubView = v; }
    }
}

// --- COMPONENTES AUXILIARES GLOBAIS ---
function renderResearcherCard(r, lang) {
    if (!r) return "";
    return `<div class="flex flex-col items-center">
        <div class="circle-container shadow-md"><img src="${lcmImageAttr(r.photo)}" class="circle-img" onerror="this.onerror=null; this.src='https://via.placeholder.com/150'"></div>
        <h4 class="font-bold text-center text-[12px] h-10 flex items-center tracking-tighter">${lcmEscapeText(r.name)}</h4>
        <p class="text-[9px] text-[#c5a059] font-bold uppercase text-center mt-2">${lcmEscapeText(r.role?.[lang] || "")}</p>
        <a ${lcmLinkAttr(r.lattes)} class="text-[8px] font-bold border-2 border-[#1e3a2c] px-3 py-1 rounded-full mt-3">Lattes CV</a>
    </div>`;
}

function renderDocumentListFull(docs, lang) {
    if (!docs || docs.length === 0) return '<p class="text-center italic py-20 text-gray-400">Sem registros.</p>';
    const years = [...new Set(docs.map(d => d.year))].sort((a, b) => b - a);
    return `<div class="max-w-5xl mx-auto">${years.map(y => `
        <div class="mb-12">
            <div class="flex items-center mb-6"><span class="bg-black text-white px-5 py-1.5 rounded font-bold text-xs">${lcmEscapeText(y)}</span><div class="h-px bg-gray-200 flex-grow ml-4"></div></div>
            <div class="space-y-6">
                ${docs.filter(d => d.year == y).map(d => {
                    const keyFound = Object.keys(d).find(k => ['link', 'url', 'href', 'file_link'].includes(k.toLowerCase().trim()));
                    const targetUrl = keyFound ? d[keyFound] : '';

                    return `
                    <div class="bg-white border-l-8 border-[#1e3a2c] p-4 sm:p-8 shadow-md flex justify-between items-center gap-3 group hover:border-[#c5a059] transition-all">
                        <div class="flex-grow min-w-0 pr-2 sm:pr-10 break-words">
                            <h4 class="font-bold text-[17px] text-[#1e3a2c] uppercase">${lcmEscapeText(d.title || "Documento Sem Título")}</h4>
                            <div class="flex flex-wrap items-center mt-3 gap-2 sm:gap-4">
                                <span class="text-[10px] bg-[#c5a059]/10 text-[#c5a059] px-2 py-0.5 rounded font-bold uppercase border border-[#c5a059]/20">${lcmEscapeText(d.type?.[lang] || d.type || "Doc")}</span>
                                <span class="text-[10px] text-gray-400 font-bold uppercase italic">${lcmEscapeText(d.authors || '')}</span>
                            </div>
                        </div>
                        <a ${lcmLinkAttr(targetUrl,"pdf")} class="text-[#1e3a2c] text-4xl group-hover:scale-110 group-hover:text-[#c5a059] transition-all flex-shrink-0"><i class="fa-solid fa-file-pdf"></i></a>
                    </div>`;
                }).join('')}
            </div>
        </div>`).join('')}</div>`;
}
