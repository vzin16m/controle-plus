package repository

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/vzin16m/controle-plus/internal/domain"
)

type GastoRepository struct {
	db *pgxpool.Pool
}

func NewGastoRepository(db *pgxpool.Pool) *GastoRepository {
	return &GastoRepository{db: db}
}

func (r *GastoRepository) Criar(ctx context.Context, g *domain.Gasto) error {
	query := `
		INSERT INTO gastos (usuario_id, produto_servico, valor, data_compra, observacao, categoria, forma_pagamento)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
		RETURNING id, criado_em`
	return r.db.QueryRow(ctx, query,
		g.UsuarioID, g.ProdutoServico, g.Valor, g.DataCompra, g.Observacao, g.Categoria, g.FormaPagamento,
	).Scan(&g.ID, &g.CriadoEm)
}

func (r *GastoRepository) Listar(ctx context.Context, usuarioID, categoria, busca string) ([]domain.Gasto, error) {
	query := `
		SELECT id, usuario_id, produto_servico, valor, TO_CHAR(data_compra, 'YYYY-MM-DD'),
		       COALESCE(observacao, ''), categoria, forma_pagamento, criado_em
		FROM gastos
		WHERE usuario_id = $1`
	args := []interface{}{usuarioID}
	idx := 2

	if categoria != "" && categoria != "Todas" {
		query += fmt.Sprintf(" AND categoria = $%d", idx)
		args = append(args, categoria)
		idx++
	}
	if busca != "" {
		query += fmt.Sprintf(" AND produto_servico ILIKE $%d", idx)
		args = append(args, "%"+busca+"%")
	}

	query += " ORDER BY data_compra DESC, criado_em DESC"

	rows, err := r.db.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	gastos := []domain.Gasto{}
	for rows.Next() {
		var g domain.Gasto
		if err := rows.Scan(&g.ID, &g.UsuarioID, &g.ProdutoServico, &g.Valor, &g.DataCompra, &g.Observacao, &g.Categoria, &g.FormaPagamento, &g.CriadoEm); err != nil {
			return nil, err
		}
		gastos = append(gastos, g)
	}
	return gastos, nil
}

func (r *GastoRepository) Atualizar(ctx context.Context, g *domain.Gasto) error {
	query := `
		UPDATE gastos
		SET produto_servico = $1, valor = $2, data_compra = $3, observacao = $4, categoria = $5, forma_pagamento = $6
		WHERE id = $7 AND usuario_id = $8`
	_, err := r.db.Exec(ctx, query,
		g.ProdutoServico, g.Valor, g.DataCompra, g.Observacao, g.Categoria, g.FormaPagamento, g.ID, g.UsuarioID,
	)
	return err
}

func (r *GastoRepository) Excluir(ctx context.Context, id, usuarioID string) error {
	_, err := r.db.Exec(ctx, `DELETE FROM gastos WHERE id = $1 AND usuario_id = $2`, id, usuarioID)
	return err
}

func (r *GastoRepository) TotalMesAtual(ctx context.Context, usuarioID string) (float64, error) {
	var total float64
	query := `
		SELECT COALESCE(SUM(valor), 0)
		FROM gastos
		WHERE usuario_id = $1
		  AND DATE_TRUNC('month', data_compra) = DATE_TRUNC('month', CURRENT_DATE)`
	err := r.db.QueryRow(ctx, query, usuarioID).Scan(&total)
	return total, err
}
func (r *GastoRepository) RelatorioPorCategoria(ctx context.Context, usuarioID string, meses int) ([]domain.CategoriaResumo, float64, error) {
	if meses <= 0 {
		meses = 1
	}

	query := `
		SELECT categoria, COALESCE(SUM(valor), 0) AS total
		FROM gastos
		WHERE usuario_id = $1
		  AND data_compra >= DATE_TRUNC('month', CURRENT_DATE) - (($2 - 1) * INTERVAL '1 month')
		GROUP BY categoria
		ORDER BY total DESC`

	rows, err := r.db.Query(ctx, query, usuarioID, meses)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	itens := []domain.CategoriaResumo{}
	var totalGeral float64

	for rows.Next() {
		var item domain.CategoriaResumo
		if err := rows.Scan(&item.Categoria, &item.Total); err != nil {
			return nil, 0, err
		}
		totalGeral += item.Total
		itens = append(itens, item)
	}

	if err := rows.Err(); err != nil {
		return nil, 0, err
	}

	for i := range itens {
		if totalGeral > 0 {
			itens[i].Percentual = (itens[i].Total / totalGeral) * 100
		}
	}

	return itens, totalGeral, nil
}
