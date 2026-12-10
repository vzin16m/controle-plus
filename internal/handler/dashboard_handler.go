package handler

import (
	"net/http"
	"strconv"

	"github.com/vzin16m/controle-plus/internal/domain"
	"github.com/vzin16m/controle-plus/internal/middleware"
	"github.com/vzin16m/controle-plus/internal/repository"
)

type DashboardHandler struct {
	usuarioRepo *repository.UsuarioRepository
	gastoRepo   *repository.GastoRepository
	contaRepo   *repository.ContaRepository
}

func NewDashboardHandler(u *repository.UsuarioRepository, g *repository.GastoRepository, c *repository.ContaRepository) *DashboardHandler {
	return &DashboardHandler{usuarioRepo: u, gastoRepo: g, contaRepo: c}
}

func (h *DashboardHandler) VisaoGeral(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	userID := middleware.GetUserID(ctx)

	usuario, err := h.usuarioRepo.BuscarPorID(ctx, userID)
	if err != nil {
		respondJSON(w, http.StatusNotFound, map[string]string{"erro": "usuário não encontrado"})
		return
	}

	gastosMes, _ := h.gastoRepo.TotalMesAtual(ctx, userID)
	contasProximas, _ := h.contaRepo.ContarProximas(ctx, userID, 14)

	economia := usuario.RendaMensal - gastosMes
	var pctComprometido, pctEconomizado float64

	if usuario.RendaMensal > 0 {
		pctComprometido = (gastosMes / usuario.RendaMensal) * 100
		pctEconomizado = 100 - pctComprometido
	}

	respondJSON(w, http.StatusOK, domain.DashboardResumo{
		RendaMensal:            usuario.RendaMensal,
		DinheiroTotal:          usuario.DinheiroTotal,
		GastosNoMes:            gastosMes,
		Economia:               economia,
		PercentualEconomizado:  pctEconomizado,
		PercentualComprometido: pctComprometido,
		ContasProximas14Dias:   contasProximas,
	})
}

func (h *DashboardHandler) Relatorios(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	userID := middleware.GetUserID(ctx)

	meses, err := strconv.Atoi(r.URL.Query().Get("meses"))
	if err != nil || meses <= 0 {
		meses = 1
	}

	usuario, _ := h.usuarioRepo.BuscarPorID(ctx, userID)
	categorias, totalGasto, err := h.gastoRepo.RelatorioPorCategoria(ctx, userID, meses)
	if err != nil {
		respondJSON(w, http.StatusInternalServerError, map[string]string{"erro": "erro ao gerar relatório"})
		return
	}

	maiorCategoria := "Nenhuma"
	if len(categorias) > 0 {
		maiorCategoria = categorias[0].Categoria
	}

	respondJSON(w, http.StatusOK, domain.RelatorioResponse{
		TotalGasto:     totalGasto,
		Economia:       (usuario.RendaMensal * float64(meses)) - totalGasto,
		MaiorCategoria: maiorCategoria,
		PorCategoria:   categorias,
	})
}
