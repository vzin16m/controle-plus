/**
 * Detecta automaticamente a URL base da API:
 * - Se servido pelo próprio Go (porta 8080), usa "/api" (zero problemas de CORS).
 * - Se aberto via Live Server ou arquivo local, aponta para ":8080/api".
 */
const API_BASE = (() => {
  const { protocol, hostname, port } = window.location;
  if (protocol.startsWith("http") && port === "8080") {
    return "/api";
  }
  const host = hostname || "127.0.0.1";
  return `http://${host}:8080/api`;
})();

// Estado da Aplicação
const state = {
  token: "",
  usuario: null,
  gastos: [],
  contas: [],
  viewAtual: "inicio",
  categoriaFiltro: "Todas",
  mesesRelatorio: 1,
};

// ============================================================================
// UTILITÁRIOS DE COERÇÃO E FORMATAÇÃO (EVITA ERROS DE TIPO ENTRE JS E GO)
// ============================================================================

const toNumber = (val, fallback = 0) => {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string") {
    const clean = val.replace(",", ".").trim();
    const parsed = parseFloat(clean);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
};

const toBool = (val) => {
  if (typeof val === "boolean") return val;
  if (typeof val === "string") return val.toLowerCase() === "true" || val === "1";
  return Boolean(val);
};

const todayISO = () => new Date().toISOString().split("T")[0];

const toISODate = (val) => {
  if (!val || typeof val !== "string") return todayISO();
  return val.slice(0, 10);
};

const formatBRL = (valor) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(toNumber(valor, 0));

const formatDataBR = (isoDate) => {
  const clean = toISODate(isoDate);
  const parts = clean.split("-");
  if (parts.length !== 3) return "-";
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

const escapeHTML = (str) =>
  String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

// Normalizadores de resposta do Backend Go
const normalizeGasto = (g) => ({
  id: String(g?.id ?? ""),
  produto_servico: String(g?.produto_servico ?? ""),
  valor: toNumber(g?.valor, 0),
  data_compra: toISODate(g?.data_compra),
  observacao: String(g?.observacao ?? ""),
  categoria: String(g?.categoria ?? "Outros"),
  forma_pagamento: String(g?.forma_pagamento ?? "Cartão"),
});

const normalizeConta = (c) => ({
  id: String(c?.id ?? ""),
  nome: String(c?.nome ?? ""),
  valor: toNumber(c?.valor, 0),
  data_vencimento: toISODate(c?.data_vencimento),
  observacao: String(c?.observacao ?? ""),
  recorrente: toBool(c?.recorrente),
  frequencia: String(c?.frequencia ?? "mensal"),
  paga: toBool(c?.paga),
  status: String(c?.status ?? "Futura"),
});

// ============================================================================
// GERENCIAMENTO DE SESSÃO E NOTIFICAÇÕES
// ============================================================================

function showToast(mensagem, isError = false) {
  const container = document.getElementById("toast-container");
  const el = document.createElement("div");
  el.className = `toast ${isError ? "toast-error" : ""}`;
  el.textContent = mensagem;
  container.appendChild(el);
  setTimeout(() => el.remove(), 4000);
}

function isTokenEstruturalmenteValido(jwtStr) {
  if (!jwtStr || typeof jwtStr !== "string") return false;
  const parts = jwtStr.split(".");
  if (parts.length !== 3) return false;
  try {
    const payload = JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")));
    if (payload.exp && Date.now() >= payload.exp * 1000) {
      return false; // Token já expirado localmente
    }
    return true;
  } catch (_) {
    return false;
  }
}

function salvarSessao(token, usuario, persistir = true) {
  state.token = token;
  state.usuario = usuario;
  const storage = persistir ? localStorage : sessionStorage;
  localStorage.removeItem("cp_token");
  localStorage.removeItem("cp_user");
  sessionStorage.removeItem("cp_token");
  sessionStorage.removeItem("cp_user");

  storage.setItem("cp_token", token);
  storage.setItem("cp_user", JSON.stringify(usuario));
}

function carregarSessaoSalva() {
  const token = localStorage.getItem("cp_token") || sessionStorage.getItem("cp_token") || "";
  const userRaw = localStorage.getItem("cp_user") || sessionStorage.getItem("cp_user") || "null";

  if (!isTokenEstruturalmenteValido(token)) {
    limparSessao();
    return false;
  }

  try {
    const usuario = JSON.parse(userRaw);
    if (!usuario || !usuario.email) {
      limparSessao();
      return false;
    }
    state.token = token;
    state.usuario = usuario;
    return true;
  } catch (_) {
    limparSessao();
    return false;
  }
}

function limparSessao() {
  state.token = "";
  state.usuario = null;
  state.gastos = [];
  state.contas = [];
  localStorage.removeItem("cp_token");
  localStorage.removeItem("cp_user");
  sessionStorage.removeItem("cp_token");
  sessionStorage.removeItem("cp_user");
}

function encerrarSessaoParaLogin(motivo = "") {
  limparSessao();
  document.getElementById("app-shell").classList.add("hidden");
  document.getElementById("auth-screen").classList.remove("hidden");
  if (motivo) {
    showToast(motivo, true);
  }
}

// ============================================================================
// CLIENTE HTTP CENTRALIZADO
// ============================================================================

async function apiRequest(endpoint, options = {}) {
  const isAuthEndpoint = endpoint.startsWith("/auth/");
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };

  if (!isAuthEndpoint && state.token) {
    headers.Authorization = `Bearer ${state.token}`;
  }

  let response;
  try {
    response = await fetch(`${API_BASE}${endpoint}`, {
      ...options,
      headers,
    });
  } catch (networkErr) {
    throw new Error(`Falha de conexão com o servidor (${API_BASE}). Verifique se o Go está rodando.`);
  }

  if (response.status === 204) {
    return null;
  }

  const rawText = await response.text();
  let data = {};
  if (rawText) {
    try {
      data = JSON.parse(rawText);
    } catch (_) {
      data = { erro: rawText };
    }
  }

  if (!response.ok) {
    if (response.status === 401 && !isAuthEndpoint) {
      encerrarSessaoParaLogin("Sua sessão expirou. Faça login novamente.");
      throw new Error("Não autorizado");
    }
    throw new Error(data.erro || `Erro HTTP ${response.status}`);
  }

  return data;
}

// ============================================================================
// INICIALIZAÇÃO E EVENTOS
// ============================================================================

document.addEventListener("DOMContentLoaded", () => {
  const mesLabel = new Date()
    .toLocaleDateString("pt-BR", { month: "long", year: "numeric" })
    .toUpperCase();
  document.getElementById("current-month-label").textContent = mesLabel;

  bindAuthEvents();
  bindNavigationEvents();
  bindModalEvents();

  if (carregarSessaoSalva()) {
    entrarNoSistema();
  }
});

function setAlert(elementId, mensagem) {
  const el = document.getElementById(elementId);
  if (!mensagem) {
    el.textContent = "";
    el.classList.add("hidden");
  } else {
    el.textContent = mensagem;
    el.classList.remove("hidden");
  }
}

function bindAuthEvents() {
  const loginForm = document.getElementById("login-form");
  const registerForm = document.getElementById("register-form");

  document.getElementById("btn-ir-cadastro").addEventListener("click", (e) => {
    e.preventDefault();
    setAlert("login-alerta", "");
    loginForm.classList.add("hidden");
    registerForm.classList.remove("hidden");
  });

  document.getElementById("btn-ir-login").addEventListener("click", (e) => {
    e.preventDefault();
    setAlert("reg-alerta", "");
    registerForm.classList.add("hidden");
    loginForm.classList.remove("hidden");
  });

  document.getElementById("btn-esqueci-senha").addEventListener("click", (e) => {
    e.preventDefault();
    showToast("Solicite a redefinição de senha ao administrador do sistema.");
  });

  // Submit Login
  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    setAlert("login-alerta", "");

    const email = document.getElementById("login-email").value.trim();
    const senha = document.getElementById("login-senha").value;
    const lembrar = document.getElementById("lembrar-mim").checked;

    if (!email || !senha) {
      setAlert("login-alerta", "Preencha e-mail e senha.");
      return;
    }

    const btn = document.getElementById("btn-login-submit");
    btn.disabled = true;
    btn.textContent = "Entrando...";

    try {
      const res = await apiRequest("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, senha }),
      });

      if (!res || !res.token || !isTokenEstruturalmenteValido(res.token)) {
        throw new Error("Resposta de autenticação inválida recebida do servidor.");
      }

      salvarSessao(res.token, res.usuario, lembrar);
      entrarNoSistema();
    } catch (err) {
      setAlert("login-alerta", err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = "Entrar";
    }
  });

  // Submit Cadastro de Usuário
  registerForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    setAlert("reg-alerta", "");

    const nome = document.getElementById("reg-nome").value.trim();
    const email = document.getElementById("reg-email").value.trim();
    const senha = document.getElementById("reg-senha").value;
    const rendaMensal = toNumber(document.getElementById("reg-renda").value, 0);
    const dinheiroTotal = toNumber(document.getElementById("reg-dinheiro").value, 0);

    if (!nome || !email || senha.length < 4) {
      setAlert("reg-alerta", "Informe nome, e-mail válido e senha (mínimo 4 caracteres).");
      return;
    }

    const btn = document.getElementById("btn-reg-submit");
    btn.disabled = true;
    btn.textContent = "Criando conta...";

    try {
      await apiRequest("/auth/registrar", {
        method: "POST",
        body: JSON.stringify({
          nome,
          email,
          senha,
          renda_mensal: rendaMensal,
          dinheiro_total: dinheiroTotal,
        }),
      });

      // Login automático logo após criar a conta
      const loginRes = await apiRequest("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, senha }),
      });

      if (!loginRes || !loginRes.token) {
        throw new Error("Conta criada, mas houve falha ao iniciar sessão. Faça login manualmente.");
      }

      salvarSessao(loginRes.token, loginRes.usuario, true);
      showToast("Conta criada com sucesso!");
      entrarNoSistema();
    } catch (err) {
      setAlert("reg-alerta", err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = "Cadastrar e Entrar";
    }
  });

  document.getElementById("btn-logout").addEventListener("click", () => {
    encerrarSessaoParaLogin("Você saiu da sua conta.");
  });
}

function entrarNoSistema() {
  document.getElementById("auth-screen").classList.add("hidden");
  document.getElementById("app-shell").classList.remove("hidden");

  const primeiroNome = (state.usuario?.nome || "Usuário").trim().split(/\s+/)[0];
  document.getElementById("welcome-title").textContent = `Olá, ${primeiroNome}!`;

  navegarPara("inicio");
}

// ============================================================================
// NAVEGAÇÃO E FILTROS
// ============================================================================

function bindNavigationEvents() {
  document.querySelectorAll(".nav-item[data-view]").forEach((btn) => {
    btn.addEventListener("click", () => navegarPara(btn.dataset.view));
  });

  document.querySelectorAll("[data-goto]").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.preventDefault();
      navegarPara(el.dataset.goto);
    });
  });

  document.getElementById("btn-back-home").addEventListener("click", () => navegarPara("inicio"));

  document.getElementById("btn-toggle-theme").addEventListener("click", () => {
    document.body.classList.toggle("light-theme");
  });

  document.getElementById("btn-ajuda").addEventListener("click", () => {
    showToast("Controle+: Cadastre sua renda no Perfil, registre gastos diários e acompanhe seus vencimentos.");
  });

  document.getElementById("btn-refresh-dash").addEventListener("click", () => carregarDashboard());
  document.getElementById("btn-refresh-rel").addEventListener("click", () => carregarRelatorios());

  // Filtro de categorias em Gastos
  document.querySelectorAll("#gastos-categorias-pills .pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      document.querySelectorAll("#gastos-categorias-pills .pill").forEach((p) => p.classList.remove("active"));
      pill.classList.add("active");
      state.categoriaFiltro = pill.dataset.cat;
      carregarGastos();
    });
  });

  let buscaTimer;
  document.getElementById("gastos-busca").addEventListener("input", () => {
    clearTimeout(buscaTimer);
    buscaTimer = setTimeout(() => carregarGastos(), 250);
  });

  // Filtro de períodos em Relatórios
  document.querySelectorAll("#relatorios-periodos .pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      document.querySelectorAll("#relatorios-periodos .pill").forEach((p) => p.classList.remove("active"));
      pill.classList.add("active");
      state.mesesRelatorio = toNumber(pill.dataset.meses, 1);
      carregarRelatorios();
    });
  });

  // Salvar Perfil
  document.getElementById("perfil-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("btn-perfil-submit");
    btn.disabled = true;

    try {
      const payload = {
        nome: document.getElementById("perfil-nome").value.trim(),
        renda_mensal: toNumber(document.getElementById("perfil-renda").value, 0),
        dinheiro_total: toNumber(document.getElementById("perfil-dinheiro").value, 0),
      };

      if (!payload.nome) throw new Error("O nome não pode ficar vazio.");

      await apiRequest("/perfil", {
        method: "PUT",
        body: JSON.stringify(payload),
      });

      state.usuario = { ...state.usuario, ...payload };
      salvarSessao(state.token, state.usuario, Boolean(localStorage.getItem("cp_token")));

      const primeiroNome = payload.nome.split(/\s+/)[0];
      document.getElementById("welcome-title").textContent = `Olá, ${primeiroNome}!`;
      showToast("Perfil atualizado com sucesso!");
    } catch (err) {
      showToast(err.message, true);
    } finally {
      btn.disabled = false;
    }
  });
}

function navegarPara(view) {
  state.viewAtual = view;

  document.querySelectorAll(".view-section").forEach((sec) => sec.classList.add("hidden"));
  const target = document.getElementById(`view-${view}`);
  if (target) target.classList.remove("hidden");

  document.querySelectorAll(".nav-item[data-view]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === view);
  });

  const titulos = {
    inicio: "Início",
    gastos: "Gastos",
    contas: "Contas",
    relatorios: "Relatórios",
    perfil: "Perfil",
  };
  document.getElementById("breadcrumb-title").textContent = titulos[view] || "Início";
  document.getElementById("btn-back-home").classList.toggle("hidden", view === "inicio");

  if (view === "inicio") carregarDashboard();
  if (view === "gastos") carregarGastos();
  if (view === "contas") carregarContas();
  if (view === "relatorios") carregarRelatorios();
  if (view === "perfil") carregarPerfil();
}

// ============================================================================
// CARREGAMENTO DE DADOS POR TELA
// ============================================================================

async function carregarDashboard() {
  try {
    const [dashRaw, gastosRaw, contasRaw] = await Promise.all([
      apiRequest("/dashboard"),
      apiRequest("/gastos"),
      apiRequest("/contas"),
    ]);

    const renda = toNumber(dashRaw?.renda_mensal, 0);
    const extra = toNumber(dashRaw?.dinheiro_total, 0);
    const gastosMes = toNumber(dashRaw?.gastos_no_mes, 0);
    const economia = toNumber(dashRaw?.economia, renda - gastosMes);
    const prox14 = toNumber(dashRaw?.contas_proximas_14_dias, 0);

    state.gastos = Array.isArray(gastosRaw) ? gastosRaw.map(normalizeGasto) : [];
    state.contas = Array.isArray(contasRaw) ? contasRaw.map(normalizeConta) : [];

    document.getElementById("kpi-renda").textContent = formatBRL(renda);
    document.getElementById("kpi-saldo-extra").textContent = `Saldo extra: ${formatBRL(extra)}`;
    document.getElementById("kpi-gastos").textContent = formatBRL(gastosMes);
    document.getElementById("kpi-economia").textContent = formatBRL(economia);
    document.getElementById("dash-disponivel").textContent = `${formatBRL(economia)} disponíveis`;
    document.getElementById("kpi-contas-prox").textContent = `${prox14} ${prox14 === 1 ? "conta" : "contas"}`;

    let pctComp = renda > 0 ? Math.round((gastosMes / renda) * 100) : 0;
    pctComp = Math.max(0, Math.min(100, pctComp));
    const pctEcon = Math.max(0, 100 - pctComp);

    document.getElementById("kpi-economia-pct").textContent = `${pctEcon}% da sua renda`;
    document.getElementById("label-economizado").textContent = `${pctEcon}% economizado`;
    document.getElementById("label-comprometido").textContent = `${pctComp}% comprometido`;
    document.getElementById("bar-economizado").style.width = `${pctEcon}%`;
    document.getElementById("bar-comprometido").style.width = `${pctComp}%`;

    // Renderizar mini-lista de próximos vencimentos
    const listaContasEl = document.getElementById("dash-lista-contas");
    listaContasEl.innerHTML =
      state.contas
        .slice(0, 4)
        .map(
          (c) => `
          <div class="mini-item">
            <div>
              <strong>${escapeHTML(c.nome)}</strong>
              <div class="kpi-foot">Vence em ${formatDataBR(c.data_vencimento)} • ${escapeHTML(c.status)}</div>
            </div>
            <span class="text-red bold">${formatBRL(c.valor)}</span>
          </div>`
        )
        .join("") || `<p class="subtitle">Nenhuma conta cadastrada.</p>`;

    // Renderizar mini-lista de últimos gastos
    const listaGastosEl = document.getElementById("dash-lista-gastos");
    listaGastosEl.innerHTML =
      state.gastos
        .slice(0, 4)
        .map(
          (g) => `
          <div class="mini-item">
            <div>
              <strong>${escapeHTML(g.produto_servico)}</strong>
              <div class="kpi-foot">${escapeHTML(g.categoria)} • ${formatDataBR(g.data_compra)}</div>
            </div>
            <span class="text-red bold">${formatBRL(g.valor)}</span>
          </div>`
        )
        .join("") || `<p class="subtitle">Nenhum gasto registrado.</p>`;
  } catch (err) {
    if (err.message !== "Não autorizado") {
      showToast(err.message, true);
    }
  }
}

async function carregarGastos() {
  try {
    const busca = document.getElementById("gastos-busca").value.trim();
    const params = new URLSearchParams();
    if (state.categoriaFiltro !== "Todas") params.append("categoria", state.categoriaFiltro);
    if (busca) params.append("busca", busca);

    const query = params.toString() ? `?${params.toString()}` : "";
    const lista = await apiRequest(`/gastos${query}`);
    state.gastos = Array.isArray(lista) ? lista.map(normalizeGasto) : [];

    const tbody = document.getElementById("tabela-gastos-body");
    tbody.innerHTML =
      state.gastos
        .map(
          (g) => `
          <tr>
            <td>
              <strong>${escapeHTML(g.produto_servico)}</strong>
              ${g.observacao ? `<div class="kpi-foot">${escapeHTML(g.observacao)}</div>` : ""}
            </td>
            <td><span class="badge">${escapeHTML(g.categoria)}</span></td>
            <td class="text-red bold">${formatBRL(g.valor)}</td>
            <td>${formatDataBR(g.data_compra)}</td>
            <td>${escapeHTML(g.forma_pagamento)}</td>
            <td class="text-right">
              <button type="button" class="action-link text-secondary" data-edit-gasto="${g.id}">Editar</button>
              <button type="button" class="action-link text-red" data-del-gasto="${g.id}">Excluir</button>
            </td>
          </tr>`
        )
        .join("") || `<tr><td colspan="6" class="subtitle">Nenhum gasto encontrado.</td></tr>`;
  } catch (err) {
    if (err.message !== "Não autorizado") showToast(err.message, true);
  }
}

async function carregarContas() {
  try {
    const lista = await apiRequest("/contas");
    state.contas = Array.isArray(lista) ? lista.map(normalizeConta) : [];

    const vencem7Dias = state.contas.filter(
      (c) => !c.paga && (c.status === "Em breve" || c.status === "Vencida")
    ).length;
    const recorrentes = state.contas.filter((c) => c.recorrente).length;
    const totalPrevisto = state.contas.filter((c) => !c.paga).reduce((acc, c) => acc + c.valor, 0);

    document.getElementById("contas-kpi-7dias").textContent = `${vencem7Dias} contas`;
    document.getElementById("contas-kpi-recorrentes").textContent = `${recorrentes} contas`;
    document.getElementById("contas-kpi-total").textContent = formatBRL(totalPrevisto);

    const badgeClass = (status) => {
      if (status === "Em breve") return "badge badge-amber";
      if (status === "Vencida") return "badge badge-red";
      if (status === "Paga") return "badge badge-green";
      return "badge";
    };

    const tbody = document.getElementById("tabela-contas-body");
    tbody.innerHTML =
      state.contas
        .map(
          (c) => `
          <tr>
            <td>
              <strong>${escapeHTML(c.nome)}</strong>
              ${c.observacao ? `<div class="kpi-foot">${escapeHTML(c.observacao)}</div>` : ""}
            </td>
            <td class="text-red bold">${formatBRL(c.valor)}</td>
            <td>${formatDataBR(c.data_vencimento)}</td>
            <td>${c.recorrente ? escapeHTML(c.frequencia) : "Única"}</td>
            <td><span class="${badgeClass(c.status)}">${escapeHTML(c.status)}</span></td>
            <td class="text-right">
              <button type="button" class="action-link text-green" data-edit-conta="${c.id}">Editar</button>
              <button type="button" class="action-link text-red" data-del-conta="${c.id}">Excluir</button>
            </td>
          </tr>`
        )
        .join("") || `<tr><td colspan="6" class="subtitle">Nenhuma conta cadastrada.</td></tr>`;
  } catch (err) {
    if (err.message !== "Não autorizado") showToast(err.message, true);
  }
}

async function carregarRelatorios() {
  try {
    const rel = await apiRequest(`/relatorios?meses=${state.mesesRelatorio}`);

    const totalGasto = toNumber(rel?.total_gasto, 0);
    const economia = toNumber(rel?.economia, 0);
    const maiorCat = String(rel?.maior_categoria || "Nenhuma");
    const categorias = Array.isArray(rel?.por_categoria) ? rel.por_categoria : [];

    document.getElementById("rel-total-gasto").textContent = formatBRL(totalGasto);
    document.getElementById("rel-media-mes").textContent = formatBRL(totalGasto / state.mesesRelatorio);
    document.getElementById("rel-economia").textContent = formatBRL(economia);
    document.getElementById("rel-maior-cat").textContent = maiorCat;

    const maiorPct = categorias.length > 0 ? Math.round(toNumber(categorias[0].percentual, 0)) : 0;
    document.getElementById("rel-maior-cat-pct").textContent = `${maiorPct}% dos gastos registrados`;

    const cores = ["#A855F7", "#22C55E", "#3B82F6", "#F59E0B", "#EF4444", "#64748B"];

    document.getElementById("rel-lista-categorias").innerHTML =
      categorias
        .map((cat, idx) => {
          const pct = Math.round(toNumber(cat.percentual, 0));
          return `
            <div class="mini-item">
              <div style="display:flex;align-items:center;gap:8px;">
                <span style="width:10px;height:10px;border-radius:50%;background:${cores[idx % cores.length]}"></span>
                <strong>${escapeHTML(cat.categoria)}</strong>
              </div>
              <div>
                <span class="bold">${formatBRL(cat.total)}</span>
                <span class="kpi-foot"> (${pct}%)</span>
              </div>
            </div>`;
        })
        .join("") || `<p class="subtitle">Sem dados no período.</p>`;

    document.getElementById("chart-categorias").innerHTML =
      categorias
        .map((cat, idx) => {
          const pct = Math.max(0, Math.min(100, toNumber(cat.percentual, 0)));
          return `
            <div style="margin-top:14px;">
              <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:4px;">
                <span>${escapeHTML(cat.categoria)}</span>
                <span>${Math.round(pct)}%</span>
              </div>
              <div class="progress-bar-track">
                <div style="width:${pct}%;background:${cores[idx % cores.length]};"></div>
              </div>
            </div>`;
        })
        .join("") || `<p class="subtitle" style="margin-top:16px;">Registre gastos para visualizar os gráficos.</p>`;
  } catch (err) {
    if (err.message !== "Não autorizado") showToast(err.message, true);
  }
}

async function carregarPerfil() {
  try {
    const perfil = await apiRequest("/perfil");
    document.getElementById("perfil-nome").value = perfil.nome || "";
    document.getElementById("perfil-email").value = perfil.email || "";
    document.getElementById("perfil-renda").value = toNumber(perfil.renda_mensal, 0);
    document.getElementById("perfil-dinheiro").value = toNumber(perfil.dinheiro_total, 0);
  } catch (err) {
    if (err.message !== "Não autorizado") showToast(err.message, true);
  }
}

// ============================================================================
// MODAIS E DELEGAÇÃO DE EVENTOS (CRUD)
// ============================================================================

function bindModalEvents() {
  // Botões globais de abertura
  document.querySelectorAll('[data-action="novo-gasto"]').forEach((btn) => {
    btn.addEventListener("click", () => abrirModalGasto());
  });
  document.querySelectorAll('[data-action="nova-conta"]').forEach((btn) => {
    btn.addEventListener("click", () => abrirModalConta());
  });

  document.getElementById("btn-cancelar-gasto").addEventListener("click", fecharModalGasto);
  document.getElementById("btn-cancelar-conta").addEventListener("click", fecharModalConta);

  // Delegação de cliques nas tabelas (Editar / Excluir sem JSON inline no HTML)
  document.getElementById("tabela-gastos-body").addEventListener("click", async (e) => {
    const editId = e.target.dataset.editGasto;
    const delId = e.target.dataset.delGasto;

    if (editId) {
      const gasto = state.gastos.find((item) => item.id === editId);
      if (gasto) abrirModalGasto(gasto);
    }

    if (delId && confirm("Deseja realmente excluir este gasto?")) {
      try {
        await apiRequest(`/gastos/${delId}`, { method: "DELETE" });
        showToast("Gasto excluído.");
        await carregarGastos();
      } catch (err) {
        showToast(err.message, true);
      }
    }
  });

  document.getElementById("tabela-contas-body").addEventListener("click", async (e) => {
    const editId = e.target.dataset.editConta;
    const delId = e.target.dataset.delConta;

    if (editId) {
      const conta = state.contas.find((item) => item.id === editId);
      if (conta) abrirModalConta(conta);
    }

    if (delId && confirm("Deseja realmente excluir esta conta?")) {
      try {
        await apiRequest(`/contas/${delId}`, { method: "DELETE" });
        showToast("Conta excluída.");
        await carregarContas();
      } catch (err) {
        showToast(err.message, true);
      }
    }
  });

  // Submit Formulário Gasto
  document.getElementById("form-gasto").addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = document.getElementById("gasto-id").value;
    const payload = {
      produto_servico: document.getElementById("gasto-produto").value.trim(),
      valor: toNumber(document.getElementById("gasto-valor").value, 0),
      data_compra: toISODate(document.getElementById("gasto-data").value),
      observacao: document.getElementById("gasto-obs").value.trim(),
      categoria: document.getElementById("gasto-categoria").value,
      forma_pagamento: document.getElementById("gasto-pagamento").value,
    };

    if (!payload.produto_servico || payload.valor <= 0) {
      showToast("Informe o produto/serviço e um valor maior que zero.", true);
      return;
    }

    const btn = document.getElementById("btn-salvar-gasto");
    btn.disabled = true;

    try {
      if (id) {
        await apiRequest(`/gastos/${id}`, { method: "PUT", body: JSON.stringify(payload) });
        showToast("Gasto atualizado!");
      } else {
        await apiRequest("/gastos", { method: "POST", body: JSON.stringify(payload) });
        showToast("Gasto cadastrado!");
      }

      fecharModalGasto();
      if (state.viewAtual === "gastos") await carregarGastos();
      else await carregarDashboard();
    } catch (err) {
      showToast(err.message, true);
    } finally {
      btn.disabled = false;
    }
  });

  // Submit Formulário Conta
  document.getElementById("form-conta").addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = document.getElementById("conta-id").value;
    const payload = {
      nome: document.getElementById("conta-nome").value.trim(),
      valor: toNumber(document.getElementById("conta-valor").value, 0),
      data_vencimento: toISODate(document.getElementById("conta-vencimento").value),
      observacao: document.getElementById("conta-obs").value.trim(),
      recorrente: toBool(document.getElementById("conta-recorrente").value),
      frequencia: document.getElementById("conta-frequencia").value,
      paga: false,
    };

    if (!payload.nome || payload.valor <= 0) {
      showToast("Informe o nome da conta e um valor maior que zero.", true);
      return;
    }

    const btn = document.getElementById("btn-salvar-conta");
    btn.disabled = true;

    try {
      if (id) {
        await apiRequest(`/contas/${id}`, { method: "PUT", body: JSON.stringify(payload) });
        showToast("Conta atualizada!");
      } else {
        await apiRequest("/contas", { method: "POST", body: JSON.stringify(payload) });
        showToast("Conta cadastrada!");
      }

      fecharModalConta();
      if (state.viewAtual === "contas") await carregarContas();
      else await carregarDashboard();
    } catch (err) {
      showToast(err.message, true);
    } finally {
      btn.disabled = false;
    }
  });
}

function abrirModalGasto(gasto = null) {
  const form = document.getElementById("form-gasto");
  form.reset();

  if (gasto) {
    document.getElementById("modal-gasto-titulo").textContent = "Editar gasto";
    document.getElementById("gasto-id").value = gasto.id;
    document.getElementById("gasto-produto").value = gasto.produto_servico;
    document.getElementById("gasto-valor").value = gasto.valor;
    document.getElementById("gasto-data").value = gasto.data_compra;
    document.getElementById("gasto-obs").value = gasto.observacao;
    document.getElementById("gasto-categoria").value = gasto.categoria;
    document.getElementById("gasto-pagamento").value = gasto.forma_pagamento;
  } else {
    document.getElementById("modal-gasto-titulo").textContent = "Cadastrar gasto";
    document.getElementById("gasto-id").value = "";
    document.getElementById("gasto-data").value = todayISO();
  }

  document.getElementById("modal-gasto").classList.remove("hidden");
}

function fecharModalGasto() {
  document.getElementById("modal-gasto").classList.add("hidden");
}

function abrirModalConta(conta = null) {
  const form = document.getElementById("form-conta");
  form.reset();

  if (conta) {
    document.getElementById("modal-conta-titulo").textContent = "Editar conta";
    document.getElementById("conta-id").value = conta.id;
    document.getElementById("conta-nome").value = conta.nome;
    document.getElementById("conta-valor").value = conta.valor;
    document.getElementById("conta-vencimento").value = conta.data_vencimento;
    document.getElementById("conta-obs").value = conta.observacao;
    document.getElementById("conta-recorrente").value = String(conta.recorrente);
    document.getElementById("conta-frequencia").value = conta.frequencia;
  } else {
    document.getElementById("modal-conta-titulo").textContent = "Cadastrar conta";
    document.getElementById("conta-id").value = "";
    document.getElementById("conta-vencimento").value = todayISO();
  }

  document.getElementById("modal-conta").classList.remove("hidden");
}

function fecharModalConta() {
  document.getElementById("modal-conta").classList.add("hidden");
}
