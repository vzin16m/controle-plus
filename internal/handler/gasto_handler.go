package handler

import (
	"encoding/json"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/vzin16m/controle-plus/internal/domain"
	"github.com/vzin16m/controle-plus/internal/middleware"
	"github.com/vzin16m/controle-plus/internal/repository"
)

type GastoHandler struct {
	repo *repository.GastoRepository
}

func NewGastoHandler(repo *repository.GastoRepository) *GastoHandler {
	return &GastoHandler{repo: repo}
}

func (h *GastoHandler) Criar(w http.ResponseWriter, r *http.Request) {
	var g domain.Gasto
	if err := json.NewDecoder(r.Body).Decode(&g); err != nil {
		respondJSON(w, http.StatusBadRequest, map[string]string{"erro": "dados inválidos"})
		return
	}
	g.UsuarioID = middleware.GetUserID(r.Context())

	if err := h.repo.Criar(r.Context(), &g); err != nil {
		respondJSON(w, http.StatusInternalServerError, map[string]string{"erro": "erro ao salvar gasto"})
		return
	}
	respondJSON(w, http.StatusCreated, g)
}

func (h *GastoHandler) Listar(w http.ResponseWriter, r *http.Request) {
	userID := middleware.GetUserID(r.Context())
	categoria := r.URL.Query().Get("categoria")
	busca := r.URL.Query().Get("busca")

	gastos, err := h.repo.Listar(r.Context(), userID, categoria, busca)
	if err != nil {
		respondJSON(w, http.StatusInternalServerError, map[string]string{"erro": "erro ao listar gastos"})
		return
	}
	respondJSON(w, http.StatusOK, gastos)
}

func (h *GastoHandler) Atualizar(w http.ResponseWriter, r *http.Request) {
	var g domain.Gasto
	if err := json.NewDecoder(r.Body).Decode(&g); err != nil {
		respondJSON(w, http.StatusBadRequest, map[string]string{"erro": "dados inválidos"})
		return
	}
	g.ID = chi.URLParam(r, "id")
	g.UsuarioID = middleware.GetUserID(r.Context())

	if err := h.repo.Atualizar(r.Context(), &g); err != nil {
		respondJSON(w, http.StatusInternalServerError, map[string]string{"erro": "erro ao atualizar gasto"})
		return
	}
	respondJSON(w, http.StatusOK, g)
}

func (h *GastoHandler) Excluir(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	userID := middleware.GetUserID(r.Context())

	if err := h.repo.Excluir(r.Context(), id, userID); err != nil {
		respondJSON(w, http.StatusInternalServerError, map[string]string{"erro": "erro ao excluir gasto"})
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
