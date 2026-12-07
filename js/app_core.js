/**
 * APP CORE - Versão 75.0
 * Orquestrador Central com Canal de Pesquisadores Eméritos e Proteção de Dados.
 */
function lcmApp() {
    return {
        // --- ESTADO INICIAL ---
        view: 'home', 
        lang: 'pt', 
        loading: true,
        mobileMenuOpen: false, 
        isLoggedIn: false, 
        currentUser: null,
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
            await this.loadAllModules();
            // Restricted area suspended; existing browser records are intentionally untouched.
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
        setLang(l) { 
            this.lang = l; 
            const current = this.view;
            this.view = ''; 
            setTimeout(() => { this.view = current; }, 50);
        },

        // Emergency suspension: no client-side password verification or storage access.
        handleLogin() { this.isLoggedIn=false; this.currentUser=null; this.loginEmail=''; this.loginPass=''; this.view='researcher_login'; },
        logout() { this.isLoggedIn=false; this.currentUser=null; this.loginEmail=''; this.loginPass=''; this.view='home'; },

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
                'researcher_login': () => renderRestrictedMaintenance(this), 
                'researcher_area': () => renderRestrictedMaintenance(this)
            };
            return router[this.view] ? router[this.view]() : '';
        },
        navigateTo(v) {
            this.view = v === 'researcher_area' ? 'researcher_login' : v;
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
        <div class="circle-container shadow-md"><img src="${r.photo}" class="circle-img" onerror="this.src='https://via.placeholder.com/150'"></div>
        <h4 class="font-bold text-center text-[12px] h-10 flex items-center tracking-tighter">${r.name}</h4>
        <p class="text-[9px] text-[#c5a059] font-bold uppercase text-center mt-2">${r.role?.[lang] || ""}</p>
        <a href="${r.lattes}" target="_blank" class="text-[8px] font-bold border-2 border-[#1e3a2c] px-3 py-1 rounded-full mt-3">Lattes CV</a>
    </div>`;
}

function renderDocumentListFull(docs, lang) {
    if (!docs || docs.length === 0) return '<p class="text-center italic py-20 text-gray-400">Sem registros.</p>';
    const years = [...new Set(docs.map(d => d.year))].sort((a, b) => b - a);
    return `<div class="max-w-5xl mx-auto">${years.map(y => `
        <div class="mb-12">
            <div class="flex items-center mb-6"><span class="bg-black text-white px-5 py-1.5 rounded font-bold text-xs">${y}</span><div class="h-px bg-gray-200 flex-grow ml-4"></div></div>
            <div class="space-y-6">
                ${docs.filter(d => d.year == y).map(d => {
                    const keyFound = Object.keys(d).find(k => ['link', 'url', 'href'].includes(k.toLowerCase().trim()));
                    let targetUrl = keyFound ? String(d[keyFound]).trim() : '';
                    if (!targetUrl) {
                        const fallbackVal = Object.values(d).find(v => typeof v === 'string' && (/http/i.test(v) || /drive\.google/i.test(v)));
                        if (fallbackVal) targetUrl = fallbackVal.trim();
                    }
                    targetUrl = targetUrl.replace(/[\s\u200B\u200C\u200D\uFEFF]/g, '');
                    if (/http/i.test(targetUrl)) {
                        const httpIdx = targetUrl.toLowerCase().indexOf('http');
                        if (httpIdx >= 0) targetUrl = targetUrl.substring(httpIdx);
                    } else if (/drive\.google\.com/i.test(targetUrl)) {
                        targetUrl = 'https://' + targetUrl.replace(/^[\.\/]+/, '');
                    }
                    targetUrl = targetUrl.replace(/["']/g, '');
                    const finalHref = targetUrl ? targetUrl : 'javascript:void(0);';
                    const fallbackAlert = targetUrl ? '' : 'onclick="alert(\'Erro de Parâmetro: O endereço deste arquivo PDF não pôde ser lido.\'); return false;"';

                    return `
                    <div class="bg-white border-l-8 border-[#1e3a2c] p-4 sm:p-8 shadow-md flex justify-between items-center gap-3 group hover:border-[#c5a059] transition-all">
                        <div class="flex-grow min-w-0 pr-2 sm:pr-10 break-words">
                            <h4 class="font-bold text-[17px] text-[#1e3a2c] uppercase">${d.title || "Documento Sem Título"}</h4>
                            <div class="flex flex-wrap items-center mt-3 gap-2 sm:gap-4">
                                <span class="text-[10px] bg-[#c5a059]/10 text-[#c5a059] px-2 py-0.5 rounded font-bold uppercase border border-[#c5a059]/20">${d.type?.[lang] || d.type || "Doc"}</span>
                                <span class="text-[10px] text-gray-400 font-bold uppercase italic">${d.authors || ''}</span>
                            </div>
                        </div>
                        <a href="${finalHref}" ${fallbackAlert} target="_blank" rel="noopener noreferrer" class="text-[#1e3a2c] text-4xl group-hover:scale-110 group-hover:text-[#c5a059] transition-all flex-shrink-0"><i class="fa-solid fa-file-pdf"></i></a>
                    </div>`;
                }).join('')}
            </div>
        </div>`).join('')}</div>`;
}

function renderRestrictedMaintenance(app) {
 const copy={
  pt:["Área do Pesquisador","Acesso temporariamente suspenso","Estamos atualizando a segurança do acesso. As áreas públicas continuam disponíveis. Não informe senhas antigas. Aguarde as orientações institucionais.","Voltar ao início"],
  en:["Researcher Area","Access temporarily suspended","We are updating access security. Public sections remain available. Do not enter old passwords. Follow institutional guidance.","Back to home"],
  es:["Área del Investigador","Acceso temporalmente suspendido","Estamos actualizando la seguridad del acceso. Las secciones públicas siguen disponibles. No introduzca contraseñas antiguas. Siga las orientaciones institucionales.","Volver al inicio"]
 }[app.lang]||["Área do Pesquisador","Acesso temporariamente suspenso","A área pública permanece disponível.","Voltar ao início"];
 return `<section class="container mx-auto px-4 py-12 max-w-3xl"><div class="bg-white rounded-lg shadow border-t-4 border-[#c5a059] p-6 sm:p-10"><h2 class="text-xl font-bold text-[#1e3a2c] mb-4">${copy[0]}</h2><h3 class="font-bold text-lg mb-3" role="status">${copy[1]}</h3><p class="mb-6">${copy[2]}</p><button type="button" @click="navigateTo('home')" class="min-h-[44px] px-4 py-2 rounded bg-[#1e3a2c] text-white">${copy[3]}</button></div></section>`;
}
