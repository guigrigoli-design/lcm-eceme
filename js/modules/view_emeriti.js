/**
 * MODULE: Pesquisadores Eméritos (Versão 75.2)
 * Correção Crítica: Roteamento absoluto para imagens hospedadas na raiz do repositório.
 */
function renderEmeriti(app) {
    const { lang, data, menuLabels } = app;
    
    // Acoplamento seguro do bucket e ordenação alfabética estrita pelo nome
    const list = (data.emeriti || []).slice().sort((a, b) => {
        return (a.name || '').localeCompare(b.name || '', lang);
    });

    if (list.length === 0) {
        return `
        <div class="container mx-auto px-6 py-12">
            <h2 class="text-3xl font-bold text-[#1e3a2c] uppercase text-center mb-12 border-b-2 border-eb-gold inline-block pb-2">
                ${menuLabels[lang]?.emeriti || "Pesquisadores Eméritos"}
            </h2>
            <p class="text-center italic py-20 text-gray-400">Nenhum pesquisador emérito cadastrado no momento.</p>
        </div>`;
    }

    return `
        <div class="container mx-auto px-6 py-12">
            <h2 class="text-3xl font-bold text-[#1e3a2c] uppercase text-center mb-12 border-b-2 border-eb-gold inline-block pb-2">
                ${menuLabels[lang]?.emeriti || "Pesquisadores Eméritos"}
            </h2>
            
            <div class="max-w-5xl mx-auto space-y-12 mt-8">
                ${list.map(e => {
                    const biographicalText = e.bio?.[lang] || e.bio?.['pt'] || "";
                    
                    const cleanPhoto = LCMContent.image(e.photo);
                    return `
                    <div class="bg-white rounded-lg shadow-md border border-gray-100 p-8 flex flex-col md:flex-row items-center md:items-start gap-8 hover:shadow-lg transition-all">
                        <div class="flex flex-col items-center flex-shrink-0 w-44">
                            <div class="circle-container shadow-md border-2 border-[#1e3a2c]">
                                <img src="${LCMContent.escape(cleanPhoto)}" 
                                     class="circle-img" 
                                     alt="${LCMContent.escape(e.name)}"
                                     loading="lazy"
                                     onerror="this.onerror=null; this.src='https://via.placeholder.com/150?text=Ausente';">
                            </div>
                            <h3 class="font-bold text-center text-[14px] text-[#1e3a2c] mt-4 leading-tight tracking-tight h-10 flex items-center justify-center">
                                ${LCMContent.escape(e.name)}
                            </h3>
                            <a ${LCMContent.lattes(e.lattes) ? `href="${LCMContent.escape(LCMContent.lattes(e.lattes))}"` : 'aria-disabled="true"'} 
                               target="_blank" 
                               rel="noopener noreferrer" 
                               class="text-[9px] font-bold border-2 border-[#1e3a2c] hover:border-[#c5a059] hover:text-[#c5a059] px-4 py-1.5 rounded-full mt-4 transition-all uppercase tracking-wider">
                                Currículo Lattes
                            </a>
                        </div>
                        
                        <div class="flex-grow flex flex-col justify-between h-full pt-2">
                            <div>
                                <div class="text-[#c5a059] text-xs font-bold uppercase tracking-widest mb-2 border-b border-gray-100 pb-1">
                                    Pesquisador Emérito
                                </div>
                                <p class="text-gray-600 text-sm leading-relaxed text-justify whitespace-pre-line">
                                    ${LCMContent.escape(biographicalText)}
                                </p>
                            </div>
                        </div>
                    </div>`;
                }).join('')}
            </div>
        </div>`;
}
