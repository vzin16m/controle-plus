package repository

import (
	"context"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/vzin16m/controle-plus/internal/domain"
)

type UsuarioRepository struct {
	db *pgxpool.Pool
}

func NewUsuarioRepository(db *pgxpool.Pool) *UsuarioRepository {
	return &UsuarioRepository{db: db}
}

func (r *UsuarioRepository) Criar(ctx context.Context, u *domain.Usuario) error {
	query := `
		INSERT INTO usuarios (nome, email, senha_hash, renda_mensal, dinheiro_total)
		VALUES ($1, $2, $3, $4, $5)
		RETURNING id, criado_em`
	return r.db.QueryRow(ctx, query, u.Nome, u.Email, u.SenhaHash, u.RendaMensal, u.DinheiroTotal).
		Scan(&u.ID, &u.CriadoEm)
}

func (r *UsuarioRepository) BuscarPorEmail(ctx context.Context, email string) (*domain.Usuario, error) {
	u := &domain.Usuario{}
	query := `SELECT id, nome, email, senha_hash, renda_mensal, dinheiro_total, criado_em FROM usuarios WHERE email = $1`
	err := r.db.QueryRow(ctx, query, email).
		Scan(&u.ID, &u.Nome, &u.Email, &u.SenhaHash, &u.RendaMensal, &u.DinheiroTotal, &u.CriadoEm)
	return u, err
}

func (r *UsuarioRepository) BuscarPorID(ctx context.Context, id string) (*domain.Usuario, error) {
	u := &domain.Usuario{}
	query := `SELECT id, nome, email, renda_mensal, dinheiro_total, criado_em FROM usuarios WHERE id = $1`
	err := r.db.QueryRow(ctx, query, id).
		Scan(&u.ID, &u.Nome, &u.Email, &u.RendaMensal, &u.DinheiroTotal, &u.CriadoEm)
	return u, err
}

func (r *UsuarioRepository) AtualizarFinanceiro(ctx context.Context, id string, nome string, renda, dinheiroTotal float64) error {
	query := `UPDATE usuarios SET nome = $1, renda_mensal = $2, dinheiro_total = $3 WHERE id = $4`
	_, err := r.db.Exec(ctx, query, nome, renda, dinheiroTotal, id)
	return err
}
