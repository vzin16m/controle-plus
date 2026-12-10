package handler

import (
	"encoding/json"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/vzin16m/controle-plus/internal/domain"
	"github.com/vzin16m/controle-plus/internal/middleware"
	"github.com/vzin16m/controle-plus/internal/repository"
)

type ContaHandler struct {
	repo *repository.ContaRepository
}

func NewContaHandler(repo *repository.ContaRepository) *ContaHandler {
	return &ContaHandler{repo: repo}
}

func (h *ContaHandler) Criar(w http.ResponseWriter, r *http.Request) {
	var c domain.Conta
	if err := json.NewDecoder(r.Body).Decode(&c); err != nil {
		respondJSON(w, http.StatusBadRequest, map[string]string{"erro": "dados inválidos"})
		return
	}
	c.UsuarioID = middleware.GetUserID(r.Context())
	if c.Frequencia == "" {
		c.Frequencia = "mensal"
	}

	if err := h.repo.Criar(r.Context(), &c); err != nil {
		respondJSON(w, http.StatusInternalServerError, map[string]string{"erro": "erro ao cadastrar conta"})
		return
	}
	respondJSON(w, http.StatusCreated, c)
}

func (h *ContaHandler) Listar(w http.ResponseWriter, r *http.Request) {
	userID := middleware.GetUserID(r.Context())
	contas, err := h.repo.Listar(r.Context(), userID)
	if err != nil {
		respondJSON(w, http.StatusInternalServerError, map[string]string{"erro": "erro ao listar contas"})
		return
	}
	respondJSON(w, http.StatusOK, contas)
}

func (h *ContaHandler) Atualizar(w http.ResponseWriter, r *http.Request) {
	var c domain.Conta
	if err := json.NewDecoder(r.Body).Decode(&c); err != nil {
		respondJSON(w, http.StatusBadRequest, map[string]string{"erro": "dados inválidos"})
		return
	}
	c.ID = chi.URLParam(r, "id")
	c.UsuarioID = middleware.GetUserID(r.Context())

	if err := h.repo.Atualizar(r.Context(), &c); err != nil {
		respondJSON(w, http.StatusInternalServerError, map[string]string{"erro": "erro ao atualizar conta"})
		return
	}
	respondJSON(w, http.StatusOK, c)
}

func (h *ContaHandler) Excluir(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	userID := middleware.GetUserID(r.Context())

	if err := h.repo.Excluir(r.Context(), id, userID); err != nil {
		respondJSON(w, http.StatusInternalServerError, map[string]string{"erro": "erro ao excluir conta"})
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
