(() => {
  "use strict";

  const page = document.documentElement;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const mobileNav = matchMedia("(max-width: 39rem)");
  const staticArt = matchMedia("(max-width: 52rem)");
  page.classList.add("js");

  const menu = document.querySelector("#menu-toggle");
  const nav = document.querySelector("#navegacao");
  const menuIcon = menu.querySelector("use");

  function setMenu(open) {
    menu.hidden = !mobileNav.matches;
    nav.hidden = mobileNav.matches && !open;
    menu.setAttribute("aria-expanded", String(mobileNav.matches && open));
    menuIcon.setAttribute("href", open ? "#i-close" : "#i-menu");
  }

  menu.addEventListener("click", () => setMenu(menu.getAttribute("aria-expanded") !== "true"));
  nav.addEventListener("click", (event) => {
    const link = event.target.closest("a");
    if (link && mobileNav.matches) {
      const section = link.hash ? document.getElementById(link.hash.slice(1)) : null;
      setMenu(false);
      if (section) {
        section.setAttribute("tabindex", "-1");
        section.focus({ preventScroll: true });
      }
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && menu.getAttribute("aria-expanded") === "true") {
      setMenu(false);
      menu.focus();
    }
  });
  document.addEventListener("pointerdown", (event) => {
    if (menu.getAttribute("aria-expanded") === "true" && !nav.contains(event.target) && !menu.contains(event.target)) {
      setMenu(false);
    }
  });
  mobileNav.addEventListener("change", () => setMenu(false));
  setMenu(false);

  // Tema dinâmico do header: a faixa logo abaixo dele define claro/escuro.
  // Varredura por rect em vez de IntersectionObserver porque as seções
  // pinadas se sobrepõem no viewport e a ordem das entradas seria ambígua.
  const headerEl = document.querySelector(".site-header");
  const darkZones = Array.from(document.querySelectorAll("[data-header-dark]"));
  let themeFrame = 0;

  function updateHeaderTheme() {
    themeFrame = 0;
    const probeY = headerEl.getBoundingClientRect().bottom + 2;
    // elementFromPoint reflete o que esta visualmente sob a faixa do header,
    // inclusive estagios pinados cujo rect da secao nao acompanha o scrollcraft.
    // A pilha inteira e varrida: a primeira secao/footer encontrada define o tema.
    let dark = false;
    for (const el of document.elementsFromPoint(innerWidth / 2, Math.min(probeY, innerHeight - 1))) {
      if (el.closest("[data-header-dark]")) { dark = true; break; }
      if (el.closest("section, footer")) break;
    }
    headerEl.classList.toggle("on-dark", dark);
  }

  function scheduleHeaderTheme() {
    if (!themeFrame) themeFrame = requestAnimationFrame(updateHeaderTheme);
  }

  if (darkZones.length) {
    window.addEventListener("scroll", scheduleHeaderTheme, { passive: true });
    window.addEventListener("resize", scheduleHeaderTheme, { passive: true });
    window.addEventListener("pageshow", scheduleHeaderTheme);
    updateHeaderTheme();
  }

  const form = document.querySelector("#contact-form");
  const formButton = form.querySelector("#form-send");
  formButton.disabled = false;
  const formStatus = form.querySelector("#form-status");
  const mandatory = Array.from(form.querySelectorAll("input[required]"));
  let attempted = false;

  function validateField(field) {
    const missing = {
      nome: "Informe seu nome.",
      email: "Informe seu e-mail corporativo.",
      empresa: "Informe o nome da empresa.",
    };
    let message = "";
    if (!field.value.trim()) message = missing[field.id];
    else if (field.validity.typeMismatch) message = "Use o formato nome@empresa.com.";

    const feedback = document.getElementById(field.getAttribute("aria-describedby"));
    feedback.textContent = message;
    feedback.hidden = !message;
    if (message) field.setAttribute("aria-invalid", "true");
    else field.removeAttribute("aria-invalid");
    return !message;
  }

  function showFormStatus(state, message) {
    formStatus.dataset.result = state;
    formStatus.textContent = message;
    formStatus.hidden = false;
  }

  function tryForm() {
    attempted = true;
    const invalid = mandatory.filter((field) => !validateField(field));
    if (invalid.length) {
      showFormStatus("error", "Revise os campos sinalizados para continuar.");
      invalid[0].focus();
      return;
    }
    form.reset();
    attempted = false;
    showFormStatus("success", "Validação do formulário concluída. Nenhum dado foi enviado.");
  }

  mandatory.forEach((field) => {
    field.addEventListener("blur", () => {
      if (attempted || field.value.trim()) validateField(field);
    });
  });
  form.addEventListener("input", (event) => {
    formStatus.hidden = true;
    if (mandatory.includes(event.target) && event.target.hasAttribute("aria-invalid")) {
      validateField(event.target);
    }
  });
  form.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.isComposing && mandatory.includes(event.target)) {
      event.preventDefault();
      tryForm();
    }
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    tryForm();
  });
  formButton.disabled = false;

  // Simulador de cenários fictícios (#contato): independente do formulário de
  // validação. O painel abre somente por escolha explícita de cenário; o submit
  // do formulário nunca aciona nem altera a simulação, e nenhum campo é lido
  // ou preenchido por este bloco.
  const diagOutput = document.querySelector("#diag-output");
  if (diagOutput) {
    const diagTitle = diagOutput.querySelector("#diag-output-title");
    const diagSources = diagOutput.querySelector("#diag-output-sources");
    const diagSignals = diagOutput.querySelector("#diag-output-signals");
    const diagSectors = diagOutput.querySelector("#diag-output-sectors");
    const diagClear = document.querySelector("#diag-clear");
    const presetButtons = Array.from(document.querySelectorAll(".diag-preset-btn"));

    const PRESETS = {
      fiscal: {
        title: "Divergência entre documentos da mesma entrega",
        sources: ["NF-e", "CT-e", "Planilha do CD", "Retorno por e-mail"],
        signals: [
          "Diferença de peso ou quantidade de volumes entre NF-e e CT-e vinculados",
          "Data de entrega prevista no documento fiscal diferente da programação da doca",
          "Atualizações manuais de parceiros sem registro de origem ou horário"
        ],
        prioritySectors: ["Fiscal", "Transporte", "CD / Doca"]
      },
      doca: {
        title: "Risco na janela de recebimento e doca",
        sources: ["Agenda de docas", "NF-e", "Retorno por e-mail", "Registro de telefone"],
        signals: [
          "Carga sem confirmação de rota antes do horário limite de entrada no CD",
          "Nova previsão informada pela transportadora fora da janela reservada",
          "Atraso de entrega sem repasse prévio entre portaria, recebimento e financeiro"
        ],
        prioritySectors: ["CD / Doca", "Transporte", "Financeiro"]
      },
      semportal: {
        title: "Vácuo em malha sem integração direta",
        sources: ["NF-e / CT-e", "Cobrança por e-mail", "Registro de telefone", "Planilha operacional"],
        signals: [
          "Pedidos marcados como 'em trânsito' sem atualização de posição após despacho",
          "Contatos repetidos por telefone ou e-mail sem resposta vinculada ao pedido",
          "Disputa posterior de diária sem carimbo de horário e autor da última confirmação"
        ],
        prioritySectors: ["Transporte", "Financeiro", "Fiscal"]
      }
    };

    let activePreset = "";

    function fillList(listEl, items) {
      listEl.textContent = "";
      items.forEach((item) => {
        const li = document.createElement("li");
        li.textContent = item;
        listEl.appendChild(li);
      });
    }

    function renderDiagnostic(key) {
      const profile = PRESETS[key];
      diagTitle.textContent = profile.title;
      fillList(diagSignals, profile.signals);
      fillList(diagSources, profile.sources);
      fillList(diagSectors, profile.prioritySectors);
      diagOutput.hidden = false;
    }

    function setPressed(key) {
      presetButtons.forEach((btn) => {
        btn.setAttribute("aria-pressed", String(btn.dataset.diagPreset === key));
      });
    }

    presetButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.diagPreset;
        if (activePreset === key) {
          activePreset = "";
          setPressed("");
          diagOutput.hidden = true;
          return;
        }
        activePreset = key;
        setPressed(key);
        renderDiagnostic(key);
      });
    });

    if (diagClear) {
      diagClear.addEventListener("click", () => {
        activePreset = "";
        setPressed("");
        diagOutput.hidden = true;
      });
    }
  }


  const hero = document.querySelector(".hero-stage");
  const clamp = (value) => Math.max(0, Math.min(1, value));

  const header = document.querySelector(".site-header");
  const progressBar = header.querySelector(".reading-progress");
  const navLinks = Array.from(document.querySelectorAll(".site-nav a, .chapter-nav a"));
  const anchors = Array.from(new Set(navLinks.map((link) => link.hash).filter(Boolean)))
    .map((hash) => document.getElementById(hash.slice(1)))
    .filter(Boolean);
  let scheduled = false;
  let active = "";

  function updateScroll() {
    scheduled = false;
    const height = window.innerHeight;
    const maxScroll = Math.max(1, page.scrollHeight - height);
    progressBar.style.setProperty("--progress", clamp(window.scrollY / maxScroll));

    const readingLine = Math.max(header.offsetHeight + 12, height * 0.34);
    const section = anchors.reduce((latest, anchor) => {
      if (anchor.getBoundingClientRect().top >= readingLine) return latest;
      if (!latest || anchor.offsetTop > latest.offsetTop) return anchor;
      return latest;
    }, null);
    const hash = section ? "#" + section.id : "";
    if (hash !== active) {
      active = hash;
      navLinks.forEach((link) => {
        if (link.hash === hash) link.setAttribute("aria-current", "location");
        else link.removeAttribute("aria-current");
      });
    }

    const heroBounds = hero.getBoundingClientRect();
    // Let the whole scene enter the viewport on tall, stacked phone layouts.
    const leadIn = Math.max(0, heroBounds.height - height);
    const exit = clamp((header.offsetHeight - heroBounds.top - leadIn) / Math.min(heroBounds.height, height));
    hero.style.setProperty("--cloud-rise", (reducedMotion.matches ? 0 : exit * heroBounds.height * .92) + "px");
  }

  function scheduleScroll() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(updateScroll);
  }

  window.addEventListener("scroll", scheduleScroll, { passive: true });
  window.addEventListener("resize", scheduleScroll, { passive: true });
  reducedMotion.addEventListener("change", scheduleScroll);
  staticArt.addEventListener("change", scheduleScroll);
  scheduleScroll();

  const auditToggle = document.querySelector(".audit-toggle");
  const auditPanel = document.querySelector("#audit-panel");
  const auditNotes = Array.from(document.querySelectorAll(".audit-note"));
  const auditCurrentTitle = document.querySelector("#audit-current-title");
  const auditCurrentBody = document.querySelector("#audit-current-body");
  const auditEmptyTitle = "Selecione uma etiqueta para ver o que é dado real, ilustração ou hipótese.";
  const auditEmptyBody = "A explicação aparece aqui, sem sair da leitura.";

  function resetAuditSelection() {
    auditNotes.forEach((note) => note.setAttribute("aria-pressed", "false"));
    auditCurrentTitle.textContent = auditEmptyTitle;
    auditCurrentBody.textContent = auditEmptyBody;
  }

  function selectAuditNote(selected) {
    auditNotes.forEach((note) => note.setAttribute("aria-pressed", String(note === selected)));
    auditCurrentTitle.textContent = selected.dataset.auditTitle;
    auditCurrentBody.textContent = selected.dataset.auditBody;
  }

  const mobileDock = matchMedia("(max-width: 59.99rem)");
  let versoesVisible = false;
  let dockExplicitInVersoes = false;

  // No epílogo (.versoes-section) a doca fixa cobriria o inspetor em telas
  // estreitas: ela recolhe sozinha ao entrar na seção e só reabre por ação
  // explícita (ligar o modo ali ou tocar numa etiqueta). Ao sair da seção o
  // painel volta ao estado aberto, porque o modo continua ligado.
  function applyDockState() {
    const auditOn = auditToggle.getAttribute("aria-pressed") === "true";
    if (!auditOn) return;
    auditPanel.hidden = mobileDock.matches && versoesVisible && !dockExplicitInVersoes;
  }

  function setAuditMode(open) {
    document.body.classList.toggle("audit-on", open);
    auditToggle.setAttribute("aria-pressed", String(open));
    auditPanel.hidden = !open;
    if (open) {
      dockExplicitInVersoes = versoesVisible;
      applyDockState();
    } else {
      dockExplicitInVersoes = false;
    }
    resetAuditSelection();
  }

  if (auditToggle && auditPanel && auditCurrentTitle && auditCurrentBody) {
    auditToggle.addEventListener("click", () => {
      setAuditMode(auditToggle.getAttribute("aria-pressed") !== "true");
    });
    auditNotes.forEach((note) => {
      note.addEventListener("click", () => {
        if (note.getAttribute("aria-pressed") === "true") resetAuditSelection();
        else selectAuditNote(note);
        if (versoesVisible) {
          dockExplicitInVersoes = true;
          applyDockState();
        }
      });
    });
    const auditSections = [...new Set(auditNotes.map((note) => note.closest("section")).filter(Boolean))];
    if ("IntersectionObserver" in window && auditSections.length > 0) {
      const visibleSections = new Set();
      const zoneObserver = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) visibleSections.add(entry.target);
          else visibleSections.delete(entry.target);
        });
        document.body.classList.toggle("audit-zone", visibleSections.size > 0);
      });
      auditSections.forEach((section) => zoneObserver.observe(section));
    } else {
      document.body.classList.add("audit-zone");
    }

    const versoesSection = document.querySelector(".versoes-section");
    if (versoesSection && "IntersectionObserver" in window) {
      const epilogueObserver = new IntersectionObserver((entries) => {
        versoesVisible = entries[0].isIntersecting;
        if (!versoesVisible) dockExplicitInVersoes = false;
        applyDockState();
      });
      epilogueObserver.observe(versoesSection);
    }
    mobileDock.addEventListener("change", applyDockState);

    // Em tela estreita o acionador flutuante cobriria o centro dos botões do
    // inspetor de versões: enquanto o inspetor estiver visível ele sai da
    // tela. O modo auditor segue ligado e a etiqueta do epílogo reabre a doca.
    const versoesInspector = document.getElementById("versoes-inspector");
    let inspectorVisible = false;
    function applyTriggerState() {
      document.body.classList.toggle("audit-trigger-hidden", mobileDock.matches && inspectorVisible);
    }
    if (versoesInspector && "IntersectionObserver" in window) {
      const inspectorObserver = new IntersectionObserver((entries) => {
        inspectorVisible = entries[0].isIntersecting;
        applyTriggerState();
      });
      inspectorObserver.observe(versoesInspector);
    }
    mobileDock.addEventListener("change", applyTriggerState);

    const auditClose = auditPanel.querySelector(".audit-close");
    if (auditClose) {
      auditClose.addEventListener("click", () => {
        if (auditToggle.getAttribute("aria-pressed") === "true") {
          setAuditMode(false);
          auditToggle.focus();
        }
      });
    }

    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || auditToggle.getAttribute("aria-pressed") !== "true") return;
      const active = document.activeElement;
      const inAudit = active instanceof Element && Boolean(active.closest(".audit-panel") || active.closest(".audit-note") || active === auditToggle);
      setAuditMode(false);
      if (inAudit) auditToggle.focus();
    });
  }
  const inspector = document.getElementById('versoes-inspector');
  if (inspector) {
    const tabs = Array.from(inspector.querySelectorAll('.vi-tab'));
    const summaryTag = document.getElementById('vi-summary-tag');
    const summaryText = document.getElementById('vi-summary-text');

    const states = {
      isolated: {
        tag: 'SEM VERSÃO COMPARTILHADA',
        summary: 'Sem reconciliação no cenário Krona: cada setor age sobre uma data ou peso diferente, sem alerta cruzado.',
        sectors: {
          fiscal: {
            status: 'SEM ALERTA',
            title: 'NF-e registra 510 kg sem comparação',
            body: 'O faturamento segue com 510 kg e 10 volumes na NF-e 3526 enquanto o CT-e 5211 declara 520 kg e 12 volumes.'
          },
          transporte: {
            status: 'DISPERSO',
            title: 'Retorno preso em mensagem',
            body: 'A reconsolidação em Jundiaí (22/01 às 14:02) circula fora do pedido e não atualiza as demais áreas.'
          },
          doca: {
            status: 'DESALINHADO',
            title: 'CD espera carga em 20/01',
            body: 'Sem o aviso da nova previsão (25/01), a janela da doca fica bloqueada na data antiga (no cenário).'
          },
          financeiro: {
            status: 'SEM PROVA',
            title: 'Diária sem linha do tempo',
            body: 'Quando surge cobrança adicional, falta registro único ligando fonte fiscal, horário e confirmação.'
          }
        }
      },
      shared: {
        tag: 'VERSÃO COMPARTILHADA',
        summary: 'No cenário Krona, os quatro setores passam a agir sobre a mesma previsão (25/01), com fonte e horário em cada campo.',
        sectors: {
          fiscal: {
            status: 'COM FONTE',
            title: 'Divergência de peso sinalizada',
            body: 'NF-e 3526 (510 kg) e CT-e 5211 (520 kg) aparecem lado a lado com origem registrada.'
          },
          transporte: {
            status: 'REGISTRADO',
            title: 'Retorno ligado ao pedido',
            body: 'A atualização de 22/01 às 14:02 fica associada ao trecho, sem exigir portal na transportadora.'
          },
          doca: {
            status: 'ALINHADO',
            title: 'Janela ajustada para 25/01',
            body: 'O armazém recebe a nova data antes do caminhão chegar e evita fila ou espera ociosa (no cenário).'
          },
          financeiro: {
            status: 'RASTREÁVEL',
            title: 'Cronologia pronta para conferência',
            body: 'Cada correção preserva autor, canal e horário para eventual contestação de prazo ou diária.'
          }
        }
      }
    };

    function applyState(mode) {
      const data = states[mode];
      if (!data) return;
      inspector.dataset.viState = mode;
      tabs.forEach((btn) => {
        btn.setAttribute('aria-pressed', String(btn.dataset.viMode === mode));
      });
      if (summaryTag) summaryTag.textContent = data.tag;
      if (summaryText) summaryText.textContent = data.summary;

      inspector.querySelectorAll('.vi-cell').forEach((cell) => {
        const key = cell.dataset.viSector;
        const info = data.sectors[key];
        if (!info) return;
        const sEl = cell.querySelector('[data-vi-status]');
        const tEl = cell.querySelector('[data-vi-title]');
        const bEl = cell.querySelector('[data-vi-body]');
        if (sEl) sEl.textContent = info.status;
        if (tEl) tEl.textContent = info.title;
        if (bEl) bEl.textContent = info.body;
      });
    }

    tabs.forEach((tab, idx) => {
      tab.addEventListener('click', () => applyState(tab.dataset.viMode));
      tab.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        const nextIdx = e.key === 'ArrowRight'
          ? (idx + 1) % tabs.length
          : (idx - 1 + tabs.length) % tabs.length;
        const nextTab = tabs[nextIdx];
        nextTab.focus();
        applyState(nextTab.dataset.viMode);
      });
    });
  }

})();
