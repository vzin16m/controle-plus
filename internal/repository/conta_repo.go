package repository

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/vzin16m/controle-plus/internal/domain"
)

type ContaRepository struct {
	db *pgxpool.Pool
}

func NewContaRepository(db *pgxpool.Pool) *ContaRepository {
	return &ContaRepository{db: db}
}

func (r *ContaRepository) Criar(ctx context.Context, c *domain.Conta) error {
	query := `
		INSERT INTO contas (usuario_id, nome, valor, data_vencimento, observacao, recorrente, frequencia)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
		RETURNING id, criado_em`
	return r.db.QueryRow(ctx, query,
		c.UsuarioID, c.Nome, c.Valor, c.DataVencimento, c.Observacao, c.Recorrente, c.Frequencia,
	).Scan(&c.ID, &c.CriadoEm)
}

func (r *ContaRepository) Listar(ctx context.Context, usuarioID string) ([]domain.Conta, error) {
	query := `
		SELECT id, usuario_id, nome, valor, TO_CHAR(data_vencimento, 'YYYY-MM-DD'),
		       COALESCE(observacao, ''), recorrente, frequencia, paga, criado_em
		FROM contas
		WHERE usuario_id = $1
		ORDER BY data_vencimento ASC`

	rows, err := r.db.Query(ctx, query, usuarioID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	contas := []domain.Conta{}
	hoje := time.Now().Truncate(24 * time.Hour)

	for rows.Next() {
		var c domain.Conta
		if err := rows.Scan(&c.ID, &c.UsuarioID, &c.Nome, &c.Valor, &c.DataVencimento, &c.Observacao, &c.Recorrente, &c.Frequencia, &c.Paga, &c.CriadoEm); err != nil {
			return nil, err
		}
		c.Status = calcularStatusVencimento(c.DataVencimento, c.Paga, hoje)
		contas = append(contas, c)
	}
	return contas, nil
}

func (r *ContaRepository) Atualizar(ctx context.Context, c *domain.Conta) error {
	query := `
		UPDATE contas
		SET nome = $1, valor = $2, data_vencimento = $3, observacao = $4, recorrente = $5, frequencia = $6, paga = $7
		WHERE id = $8 AND usuario_id = $9`
	_, err := r.db.Exec(ctx, query,
		c.Nome, c.Valor, c.DataVencimento, c.Observacao, c.Recorrente, c.Frequencia, c.Paga, c.ID, c.UsuarioID,
	)
	return err
}

func (r *ContaRepository) Excluir(ctx context.Context, id, usuarioID string) error {
	_, err := r.db.Exec(ctx, `DELETE FROM contas WHERE id = $1 AND usuario_id = $2`, id, usuarioID)
	return err
}

func (r *ContaRepository) ContarProximas(ctx context.Context, usuarioID string, dias int) (int, error) {
	var count int
	query := `
		SELECT COUNT(*)
		FROM contas
		WHERE usuario_id = $1
		  AND paga = FALSE
		  AND data_vencimento BETWEEN CURRENT_DATE AND CURRENT_DATE + ($2 || ' days')::INTERVAL`
	err := r.db.QueryRow(ctx, query, usuarioID, dias).Scan(&count)
	return count, err
}

func calcularStatusVencimento(dataStr string, paga bool, hoje time.Time) string {
	if paga {
		return "Paga"
	}
	venc, err := time.Parse("2006-01-02", dataStr)
	if err != nil {
		return "Futura"
	}
	dias := int(venc.Sub(hoje).Hours() / 24)
	switch {
	case dias < 0:
		return "Vencida"
	case dias <= 7:
		return "Em breve"
	case dias <= 14:
		return "Próxima"
	default:
		return "Futura"
	}
}
