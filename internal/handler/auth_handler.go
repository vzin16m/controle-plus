package handler

import (
	"encoding/json"
	"net/http"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/vzin16m/controle-plus/internal/domain"
	"github.com/vzin16m/controle-plus/internal/middleware"
	"github.com/vzin16m/controle-plus/internal/repository"
	"golang.org/x/crypto/bcrypt"
)

type AuthHandler struct {
	repo *repository.UsuarioRepository
}

func NewAuthHandler(repo *repository.UsuarioRepository) *AuthHandler {
	return &AuthHandler{repo: repo}
}

func (h *AuthHandler) Registrar(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Nome          string  `json:"nome"`
		Email         string  `json:"email"`
		Senha         string  `json:"senha"`
		RendaMensal   float64 `json:"renda_mensal"`
		DinheiroTotal float64 `json:"dinheiro_total"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respondJSON(w, http.StatusBadRequest, map[string]string{"erro": "payload inválido: " + err.Error()})
		return
	}

	if req.Nome == "" || req.Email == "" || req.Senha == "" {
		respondJSON(w, http.StatusBadRequest, map[string]string{"erro": "nome, e-mail e senha são obrigatórios"})
		return
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(req.Senha), bcrypt.DefaultCost)
	if err != nil {
		respondJSON(w, http.StatusInternalServerError, map[string]string{"erro": "erro ao processar senha"})
		return
	}

	u := &domain.Usuario{
		Nome:          req.Nome,
		Email:         req.Email,
		SenhaHash:     string(hash),
		RendaMensal:   req.RendaMensal,
		DinheiroTotal: req.DinheiroTotal,
	}

	if err := h.repo.Criar(r.Context(), u); err != nil {
		respondJSON(w, http.StatusBadRequest, map[string]string{"erro": "erro ao criar conta: " + err.Error()})
		return
	}

	respondJSON(w, http.StatusCreated, u)
}

func (h *AuthHandler) Login(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Email string `json:"email"`
		Senha string `json:"senha"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respondJSON(w, http.StatusBadRequest, map[string]string{"erro": "payload inválido"})
		return
	}

	u, err := h.repo.BuscarPorEmail(r.Context(), req.Email)
	if err != nil || bcrypt.CompareHashAndPassword([]byte(u.SenhaHash), []byte(req.Senha)) != nil {
		respondJSON(w, http.StatusUnauthorized, map[string]string{"erro": "credenciais inválidas"})
		return
	}

	token := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.MapClaims{
		"sub": u.ID,
		"exp": time.Now().Add(24 * time.Hour).Unix(),
	})
	tokenStr, _ := token.SignedString(middleware.JWTSecret())

	respondJSON(w, http.StatusOK, map[string]interface{}{
		"token":   tokenStr,
		"usuario": u,
	})
}

func (h *AuthHandler) Perfil(w http.ResponseWriter, r *http.Request) {
	userID := middleware.GetUserID(r.Context())
	u, err := h.repo.BuscarPorID(r.Context(), userID)
	if err != nil {
		respondJSON(w, http.StatusNotFound, map[string]string{"erro": "usuário não encontrado"})
		return
	}
	respondJSON(w, http.StatusOK, u)
}

func (h *AuthHandler) AtualizarPerfil(w http.ResponseWriter, r *http.Request) {
	userID := middleware.GetUserID(r.Context())
	var req struct {
		Nome          string  `json:"nome"`
		RendaMensal   float64 `json:"renda_mensal"`
		DinheiroTotal float64 `json:"dinheiro_total"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respondJSON(w, http.StatusBadRequest, map[string]string{"erro": "payload inválido"})
		return
	}

	if err := h.repo.AtualizarFinanceiro(r.Context(), userID, req.Nome, req.RendaMensal, req.DinheiroTotal); err != nil {
		respondJSON(w, http.StatusInternalServerError, map[string]string{"erro": "erro ao atualizar perfil"})
		return
	}
	respondJSON(w, http.StatusOK, map[string]string{"mensagem": "perfil atualizado"})
}

func respondJSON(w http.ResponseWriter, status int, payload interface{}) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(payload)
}
